# Gravity Switch

A pixel-art 2D platform game built with plain HTML, CSS, and JavaScript. No frameworks, build tools, or dependencies are required.

## Play locally

1. Download or clone this repository.
2. Keep `index.html`, `style.css`, and `game.js` in the same folder.
3. Open `index.html` in a modern browser.

## Publish with GitHub Pages

1. Create a new GitHub repository.
2. Upload `index.html`, `style.css`, and `game.js` (you can also upload this README).
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select the `main` branch and `/ (root)` folder, then save.
6. Wait for GitHub Pages to publish. Your game URL will appear in the Pages section.

## Controls

- **A / D** or **← / →**: Move
- **W**, **↑**, or **SPACE**: Flip gravity
- **R**: Restart the current level
- **ESC**: Pause / resume

## Features

- Gravity switching with a short cooldown
- Procedurally arranged platforms, crystals, hazards, and patrol bots
- Increasingly challenging levels
- Crystal currency and three permanent upgrades
- Browser-local saving for crystals, upgrades, and best level
- Pixel-style canvas graphics and responsive page layout

## Notes

- Progress is saved in the browser using `localStorage`. Clearing browser site data resets it.
- The level generator uses random placement, so layouts differ between runs.
- The game uses a canvas resolution of 960 × 540 and scales to fit the page.
