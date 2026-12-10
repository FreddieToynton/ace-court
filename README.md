# Ace Court 🎾

A 3D grass-court tennis game for Windows and Mac (and the browser). It has career levels, a 100-level season pass, daily challenges, slow-mo replays and LAN multiplayer.

- **Website / downloads:** see the Vercel deployment (`site/`)
- **Play in browser:** `site/play/`
- **Desktop app:** Electron (`electron/`). Windows ships as a portable `.exe` (no installer, no admin/UAC prompt), and Mac ships as an ad-hoc signed `.app` in a zip.

## Develop
```
npm install
npm start            # run desktop app
npm run dist:mac     # build Mac zips
npm run dist:win     # build Windows portable exe (on Windows)
```
Pushing a tag like `v1.0.1` makes GitHub Actions build both platforms and attach them to a GitHub Release, which the website's download buttons link to.

## Controls
WASD/Arrows move · J Drive · K Topspin · L Slice · I Lob · U Drop · Space Serve · R Replay · C Camera · Esc Pause
