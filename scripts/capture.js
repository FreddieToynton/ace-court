// Renders marketing hero shot + app icon using the real game (run: npx electron scripts/capture.js)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1600, height: 900, show: false, webPreferences: { offscreen: false } });
  await win.loadFile(path.join(__dirname, '..', 'site', 'play', 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));
  await win.webContents.executeJavaScript(`(async () => {
    const { game } = window.__ace;
    document.getElementById('menu').classList.add('hidden');
    document.querySelector('[data-go=quick]').click(); document.getElementById('qPlay').click();
    document.getElementById('panel').classList.add('hidden');
    game.players[0].ctrl = 'ai'; game.players[0].diff = { ...game.players[1].diff }; game.autoReplay = false; game.introT = 99;
    for (let i = 0; i < 60 * 40; i++) { game.update(1/60, i/60); if (game.phase === 'rally' && game.rally.hits >= 4 && game.ball.pos.z > 3 && game.ball.pos.y > 1) break; }
    for (const id of ['hud','intro-title','toasts']) document.getElementById(id).classList.add('hidden');
    game.camMode = 'custom';
    const p = game.players[0];
    game.camera.position.set(p.pos.x + 3.2, 1.6, p.pos.z + 4.6);
    game.camera.lookAt(p.pos.x - 0.5, 1.4, p.pos.z - 6);
    game.camera.fov = 50; game.camera.updateProjectionMatrix();
    game.update = () => {};
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 800));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', 'site', 'img', 'hero.jpg'), img.toJPEG(84));
  // icon
  const iconWin = new BrowserWindow({ width: 1024, height: 1024, show: false, transparent: true, frame: false });
  await iconWin.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent"><canvas id=c width=1024 height=1024></canvas><script>
    const g=c.getContext('2d');
    const r=g.createLinearGradient(0,0,0,1024); r.addColorStop(0,'#1f6b3a'); r.addColorStop(1,'#0b2414');
    g.fillStyle=r; g.beginPath(); g.roundRect(64,64,896,896,200); g.fill();
    g.strokeStyle='#e3c35a'; g.lineWidth=18; g.stroke();
    const b=g.createRadialGradient(440,420,40,512,512,300); b.addColorStop(0,'#f4ff8a'); b.addColorStop(1,'#a8c414');
    g.fillStyle=b; g.beginPath(); g.arc(512,512,290,0,7); g.fill();
    g.strokeStyle='#fff'; g.lineWidth=30; g.lineCap='round';
    g.beginPath(); g.arc(150,512,300,-0.85,0.85); g.stroke();
    g.beginPath(); g.arc(874,512,300,Math.PI-0.85,Math.PI+0.85); g.stroke();
  </script></body></html>`));
  await new Promise((r) => setTimeout(r, 400));
  const ic = await iconWin.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), ic.resize({ width: 1024, height: 1024 }).toPNG());
  app.quit();
});
