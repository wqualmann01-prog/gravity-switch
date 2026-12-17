(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  const TILE = 30;
  const COLS = W / TILE, ROWS = H / TILE;
  const $ = (id) => document.getElementById(id);

  const SAVE_KEY = "gravitySwitchSave_v1";
  const defaultSave = { crystals: 0, bestLevel: 1, upgrades: { heart: 0, magnet: 0, flip: 0 } };
  let save = loadSave();
  let level = 1, map = [], crystals = [], hazards = [], bots = [], portal = null;
  let player, cameraShake = 0, state = "menu", lastTime = 0, elapsed = 0;
  let keys = {}, flipCooldown = 0, levelCrystals = 0, totalCollected = 0;
  let particles = [], floatingTexts = [], lastCheckpoint = null;

  const upgradeInfo = {
    heart: { cost: 8, max: 2 },
    magnet: { cost: 6, max: 3 },
    flip: { cost: 10, max: 2 }
  };

  function loadSave() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (raw && raw.upgrades) return { ...defaultSave, ...raw, upgrades: { ...defaultSave.upgrades, ...raw.upgrades } };
    } catch (_) {}
    return structuredClone(defaultSave);
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) {}
    updateUI();
  }
  function updateUI() {
    $("levelLabel").textContent = level;
    $("crystalLabel").textContent = save.crystals;
    $("bestLabel").textContent = save.bestLevel;
    $("upgradeCurrency").textContent = save.crystals;
    for (const key of Object.keys(upgradeInfo)) {
      const button = document.querySelector(`[data-upgrade="${key}"]`);
      const rank = save.upgrades[key];
      button.disabled = rank >= upgradeInfo[key].max || save.crystals < upgradeInfo[key].cost;
      button.textContent = rank >= upgradeInfo[key].max ? "MAX" : `◆ ${upgradeInfo[key].cost}`;
      $(`${key}Level`).textContent = `${rank}/${upgradeInfo[key].max}`;
    }
  }

  function setStatus(text) { $("statusText").textContent = text; }
  function showOverlay(title, text, buttonText, eyebrow = "GRAVITY SWITCH") {
    $("overlayTitle").textContent = title;
    $("overlayText").textContent = text;
    $("overlayEyebrow").textContent = eyebrow;
    $("startButton").textContent = buttonText;
    $("overlay").classList.remove("hidden");
  }
  function hideOverlay() { $("overlay").classList.add("hidden"); }

  function emptyMap() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  }
  function setTile(x, y, value = 1) {
    if (x >= 0 && x < COLS && y >= 0 && y < ROWS) map[y][x] = value;
  }
  function solidAt(px, py) {
    const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return true;
    return map[y][x] === 1;
  }
  function rectHitsSolid(x, y, w, h) {
    const points = [[x + 2, y + 2], [x + w - 2, y + 2], [x + 2, y + h - 2], [x + w - 2, y + h - 2]];
    return points.some(([px, py]) => solidAt(px, py));
  }

  // Procedural layout: a safe starting floor, a ceiling route, and shuffled ledges.
  function generateLevel(n) {
    map = emptyMap(); crystals = []; hazards = []; bots = []; particles = []; floatingTexts = [];
    const floorY = ROWS - 2;
    for (let x = 0; x < COLS; x++) setTile(x, floorY);
    // Side walls and top boundary keep the player in the playfield.
    for (let y = 0; y < ROWS; y++) { setTile(0, y); setTile(COLS - 1, y); }
    for (let x = 0; x < COLS; x++) setTile(x, 0);

    // Ceiling platforms make gravity flipping essential.
    for (let x = 4; x < COLS - 3; x += 5 + Math.floor(Math.random() * 3)) {
      const length = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < length; k++) setTile(x + k, 2 + Math.floor(Math.random() * 2));
    }
    // Floating platforms with varied heights.
    const platformXs = [6, 12, 18, 24];
    platformXs.forEach((x, i) => {
      const y = 9 + Math.floor(Math.random() * 4);
      const len = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < len; k++) setTile(x + k, y);
      if (i > 0 && Math.random() > 0.45) {
        for (let k = 0; k < 2; k++) setTile(x - 2 + k, y - 3);
      }
    });

    // A few hazard tiles are placed on the floor, away from the start and exit.
    const hazardCount = Math.min(2 + Math.floor(n / 2), 7);
    for (let i = 0; i < hazardCount; i++) {
      const x = 5 + Math.floor(Math.random() * (COLS - 11));
      if (Math.abs(x - 2) > 2 && Math.abs(x - (COLS - 3)) > 2) hazards.push({ x: x * TILE + 4, y: floorY * TILE - 12, w: 22, h: 12 });
    }

    // Crystals are sprinkled on reachable platforms and the floor.
    const crystalCount = 7 + Math.min(n, 8);
    for (let i = 0; i < crystalCount; i++) {
      const x = 3 + Math.floor(Math.random() * (COLS - 6));
      const yChoices = [floorY - 1, 7, 10, 13, 4];
      const y = yChoices[Math.floor(Math.random() * yChoices.length)];
      crystals.push({ x: x * TILE + TILE / 2, y: y * TILE + 8, taken: false, bob: Math.random() * 6 });
    }

    // Roaming bots patrol short platforms/floor sections.
    for (let i = 0; i < Math.min(1 + Math.floor(n / 3), 4); i++) {
      const x = (9 + i * 6) * TILE;
      bots.push({ x, y: floorY * TILE - 23, w: 22, h: 20, vx: Math.random() > .5 ? 42 : -42, left: x - 55, right: x + 70, alive: true });
    }

    portal = { x: (COLS - 3) * TILE, y: (floorY - 2) * TILE - 6, w: 26, h: 54, pulse: 0 };
    player = {
      x: 2 * TILE, y: floorY * TILE - 24, w: 20, h: 24,
      vx: 0, vy: 0, gravity: 1, grounded: true,
      hp: 2 + save.upgrades.heart, invuln: 0, facing: 1, anim: 0
    };
    lastCheckpoint = { x: player.x, y: player.y };
    flipCooldown = 0; levelCrystals = 0;
    $("levelLabel").textContent = level;
    setStatus(`Level ${level}: find the portal.`);
    updateUI();
  }

  function startGame() {
    level = 1;
    generateLevel(level);
    state = "playing";
    hideOverlay();
    setStatus("Find crystals, flip gravity, and reach the portal.");
  }

  function restartLevel() {
    generateLevel(level);
    state = "playing";
    hideOverlay();
    setStatus("Level restarted.");
  }

  function nextLevel() {
    save.bestLevel = Math.max(save.bestLevel, level + 1);
    persist();
    level++;
    generateLevel(level);
    state = "playing";
    hideOverlay();
    setStatus(`Level ${level}: the layout has changed!`);
    showFloatingText("LEVEL " + level, W / 2, 100, "#ffd166");
  }

  function flipGravity() {
    if (state !== "playing" || flipCooldown > 0) return;
    player.gravity *= -1;
    player.vy = player.gravity * 115;
    player.grounded = false;
    flipCooldown = Math.max(0.22, 0.62 - save.upgrades.flip * 0.16);
    burst(player.x + player.w / 2, player.y + player.h / 2, "#a58bff", 12);
    setStatus(player.gravity === 1 ? "Gravity: DOWN" : "Gravity: UP");
  }

  function moveAndCollide(dt) {
    const accel = 850, maxSpeed = 220;
    const direction = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    if (direction) {
      player.vx += direction * accel * dt;
      player.facing = direction;
    } else player.vx *= Math.pow(0.001, dt);
    player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, player.vx));

    // Horizontal collision.
    player.x += player.vx * dt;
    if (rectHitsSolid(player.x, player.y, player.w, player.h)) {
      const step = Math.sign(player.vx) || 1;
      while (rectHitsSolid(player.x, player.y, player.w, player.h)) player.x -= step;
      player.vx = 0;
    }

    // Vertical movement and collision, with gravity direction.
    player.vy += player.gravity * 900 * dt;
    player.vy = Math.max(-480, Math.min(480, player.vy));
    player.y += player.vy * dt;
    player.grounded = false;
    if (rectHitsSolid(player.x, player.y, player.w, player.h)) {
      const step = Math.sign(player.vy) || player.gravity;
      while (rectHitsSolid(player.x, player.y, player.w, player.h)) player.y -= step;
      player.grounded = true;
      player.vy = 0;
    }
  }

  function hurt() {
    if (player.invuln > 0) return;
    player.hp--;
    player.invuln = 1.25;
    cameraShake = 8;
    burst(player.x + player.w / 2, player.y + player.h / 2, "#ff647c", 16);
    if (player.hp <= 0) {
      state = "dead";
      setStatus("Out of energy. Try the level again!");
      showOverlay("ENERGY DEPLETED", "That level got the better of you. Your collected crystals are safe, so you can try again.", "RETRY LEVEL", "SYSTEM FAILURE");
    } else {
      setStatus(`Ouch! ${player.hp} energy left.`);
    }
  }

  function showFloatingText(text, x, y, color) {
    floatingTexts.push({ text, x, y, life: 1, color });
  }
  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, speed = 35 + Math.random() * 140;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .5, color, size: 2 + Math.random() * 3 });
    }
  }

  function update(dt) {
    elapsed += dt;
    if (state !== "playing") return;
    flipCooldown = Math.max(0, flipCooldown - dt);
    player.invuln = Math.max(0, player.invuln - dt);
    player.anim += dt * (Math.abs(player.vx) > 10 ? 12 : 3);
    portal.pulse += dt * 3;
    moveAndCollide(dt);

    // Crystal magnet upgrade increases pickup radius.
    const magnetRadius = 18 + save.upgrades.magnet * 15;
    for (const c of crystals) {
      if (c.taken) continue;
      c.bob += dt * 4;
      const dx = (player.x + player.w / 2) - c.x;
      const dy = (player.y + player.h / 2) - c.y;
      if (Math.hypot(dx, dy) < magnetRadius + 12) {
        c.taken = true;
        save.crystals++;
        levelCrystals++;
        totalCollected++;
        persist();
        burst(c.x, c.y, "#6ef5cf", 8);
        showFloatingText("+1 CRYSTAL", c.x, c.y - 8, "#6ef5cf");
      }
    }

    for (const bot of bots) {
      if (!bot.alive) continue;
      bot.x += bot.vx * dt;
      if (bot.x < bot.left || bot.x + bot.w > bot.right) bot.vx *= -1;
      if (overlap(player, bot)) {
        if (player.vy * player.gravity < -35 && player.y + player.h < bot.y + 12) {
          bot.alive = false;
          player.vy = -player.gravity * 220;
          burst(bot.x + bot.w / 2, bot.y + bot.h / 2, "#ffb36b", 12);
          showFloatingText("BOT DISABLED", bot.x, bot.y - 5, "#ffb36b");
        } else hurt();
      }
    }
    for (const h of hazards) if (overlap(player, h)) hurt();

    if (overlap(player, portal)) {
      state = "won";
      setStatus(`Portal reached! ${levelCrystals} crystals collected this level.`);
      showOverlay("LEVEL COMPLETE!", `You made it through level ${level}. You collected ${levelCrystals} crystals. The next map will be different.`, "NEXT LEVEL", "PORTAL ACTIVATED");
      burst(portal.x + 13, portal.y + 25, "#ffd166", 28);
    }

    // Fall recovery (normally prevented by side walls).
    if (player.y > H + 60 || player.y < -100) hurt();
    particles = particles.filter(p => (p.life -= dt) > 0);
    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 150 * dt; });
    floatingTexts = floatingTexts.filter(t => (t.life -= dt) > 0);
    floatingTexts.forEach(t => t.y -= 24 * dt);
    if (cameraShake > 0) cameraShake = Math.max(0, cameraShake - 30 * dt);
  }

  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function drawBackground() {
    ctx.fillStyle = "#0a1122"; ctx.fillRect(0, 0, W, H);
    // Star grid and faint circuit-like lines.
    for (let y = 18; y < H; y += 36) {
      for (let x = 18; x < W; x += 36) {
        const twinkle = .35 + .25 * Math.sin(elapsed * 1.4 + x * .02 + y * .03);
        ctx.fillStyle = `rgba(102,145,205,${twinkle})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.strokeStyle = "#172846"; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 120) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  }

  function drawTile(x, y) {
    const px = x * TILE, py = y * TILE;
    ctx.fillStyle = "#24385d"; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = "#36527e"; ctx.fillRect(px, py, TILE, 5);
    ctx.fillStyle = "#1a2947"; ctx.fillRect(px + 3, py + 8, 7, 3);
    ctx.fillStyle = "#314a72"; ctx.fillRect(px + 17, py + 15, 8, 4);
    ctx.fillStyle = "#172541"; ctx.fillRect(px + 5, py + 23, 4, 3);
  }

  function drawPlayer() {
    if (player.invuln > 0 && Math.floor(elapsed * 14) % 2 === 0) return;
    const x = Math.round(player.x), y = Math.round(player.y);
    // Pixel-art explorer with a little animated leg movement.
    ctx.fillStyle = "#20395a"; ctx.fillRect(x + 3, y + 2, 14, 20);
    ctx.fillStyle = "#58e1e8"; ctx.fillRect(x + 4, y + 3, 12, 13);
    ctx.fillStyle = "#d9fbff"; ctx.fillRect(x + (player.facing > 0 ? 12 : 5), y + 6, 3, 3);
    ctx.fillStyle = "#a58bff"; ctx.fillRect(x + 2, y + 15, 16, 5);
    const leg = Math.floor(player.anim) % 2;
    ctx.fillStyle = "#eaf1ff";
    ctx.fillRect(x + 4, y + 20, 5, 4 + leg);
    ctx.fillRect(x + 11, y + 20, 5, 5 - leg);
    // Direction indicator.
    ctx.fillStyle = "#ffd166";
    if (player.gravity < 0) ctx.fillRect(x + 8, y - 5, 4, 3);
    else ctx.fillRect(x + 8, y + 25, 4, 3);
  }

  function draw() {
    ctx.save();
    if (cameraShake) ctx.translate((Math.random() - .5) * cameraShake, (Math.random() - .5) * cameraShake);
    drawBackground();
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (map[y][x]) drawTile(x, y);

    // Spikes.
    hazards.forEach(h => {
      ctx.fillStyle = "#ff647c";
      for (let x = h.x; x < h.x + h.w; x += 8) {
        ctx.beginPath(); ctx.moveTo(x, h.y + h.h); ctx.lineTo(x + 4, h.y); ctx.lineTo(x + 8, h.y + h.h); ctx.fill();
      }
      ctx.fillStyle = "#9e354d"; ctx.fillRect(h.x, h.y + h.h - 2, h.w, 3);
    });

    // Collectibles.
    crystals.forEach(c => {
      if (c.taken) return;
      const bobY = Math.sin(c.bob) * 3;
      ctx.save(); ctx.translate(c.x, c.y + bobY); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#6ef5cf"; ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = "#d6fff4"; ctx.fillRect(-3, -3, 5, 5);
      ctx.restore();
    });

    // Patrol bots.
    bots.forEach(b => {
      if (!b.alive) return;
      ctx.fillStyle = "#ff9c69"; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = "#7b3550"; ctx.fillRect(b.x + 3, b.y + 4, 16, 10);
      ctx.fillStyle = "#fff0c7"; ctx.fillRect(b.x + (b.vx > 0 ? 13 : 5), b.y + 7, 4, 4);
      ctx.fillStyle = "#4a3151"; ctx.fillRect(b.x + 3, b.y + 18, 5, 3); ctx.fillRect(b.x + 15, b.y + 18, 5, 3);
    });

    // Portal.
    ctx.save();
    ctx.shadowBlur = 18; ctx.shadowColor = "#ffd166";
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(portal.x + 13, portal.y + 27, 11 + Math.sin(portal.pulse) * 2, 25, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(165,139,255,.22)"; ctx.beginPath(); ctx.ellipse(portal.x + 13, portal.y + 27, 7, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    drawPlayer();

    particles.forEach(p => { ctx.globalAlpha = Math.max(0, p.life * 1.5); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); });
    ctx.globalAlpha = 1;
    floatingTexts.forEach(t => { ctx.globalAlpha = Math.min(1, t.life * 2); ctx.fillStyle = t.color; ctx.font = "bold 11px monospace"; ctx.textAlign = "center"; ctx.fillText(t.text, t.x, t.y); });
    ctx.globalAlpha = 1;

    // In-canvas status strip.
    ctx.fillStyle = "#081020d9"; ctx.fillRect(12, 12, 176, 42);
    ctx.fillStyle = "#91a2c7"; ctx.font = "10px monospace"; ctx.textAlign = "left";
    ctx.fillText("ENERGY", 22, 28);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < player.hp ? "#58e1e8" : "#293550";
      ctx.fillRect(22 + i * 18, 35, 13, 10);
    }
    ctx.fillStyle = "#91a2c7"; ctx.fillText(player.gravity > 0 ? "GRAVITY: DOWN" : "GRAVITY: UP", 94, 44);
    ctx.restore();
  }

  function loop(timestamp) {
    const dt = Math.min(.033, (timestamp - lastTime) / 1000 || 0);
    lastTime = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function keyDown(e) {
    const code = e.code;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(code)) e.preventDefault();
    keys[code] = true;
    if ((code === "Space" || code === "ArrowUp" || code === "KeyW") && !e.repeat) flipGravity();
    if (code === "KeyR" && !e.repeat && state !== "menu") restartLevel();
    if (code === "Escape" && !e.repeat) {
      if (state === "playing") {
        state = "paused";
        showOverlay("PAUSED", "Take a breather. Your progress in this level is waiting.", "RESUME", "SYSTEM PAUSED");
      } else if (state === "paused") { state = "playing"; hideOverlay(); }
    }
  }
  function keyUp(e) { keys[e.code] = false; }

  $("startButton").addEventListener("click", () => {
    if (state === "menu") startGame();
    else if (state === "won") nextLevel();
    else if (state === "paused") { state = "playing"; hideOverlay(); }
    else if (state === "dead") restartLevel();
  });

  document.querySelectorAll("[data-upgrade]").forEach(button => {
    button.addEventListener("click", () => {
      const key = button.dataset.upgrade, info = upgradeInfo[key];
      if (save.upgrades[key] >= info.max || save.crystals < info.cost) return;
      save.crystals -= info.cost;
      save.upgrades[key]++;
      persist();
      setStatus(`${key.toUpperCase()} upgraded!`);
    });
  });

  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", () => { keys = {}; });
  generateLevel(level);
  state = "menu";
  showOverlay("FLIP YOUR WORLD", "Switch gravity to walk on the ceiling, dodge hazards, collect crystals, and reach the portal.", "START GAME", "WELCOME, EXPLORER");
  updateUI();
  requestAnimationFrame(loop);
})();
