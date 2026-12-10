// Ace Court desktop shell: loads the game and runs the LAN host server.
const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const os = require('os');
const dgram = require('dgram');
const { WebSocketServer } = require('ws');

const GAME_PORT = 47800;
const DISCOVERY_PORT = 47801;

let win = null;
let wss = null;
let beacon = null;
let beaconTimer = null;
let listener = null;

function localIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}

function stopHost() {
  if (beaconTimer) clearInterval(beaconTimer);
  beaconTimer = null;
  if (beacon) { try { beacon.close(); } catch {} beacon = null; }
  if (wss) {
    for (const c of wss.clients) { try { c.close(); } catch {} }
    try { wss.close(); } catch {}
    wss = null;
  }
}

// Simple relay: host renderer + one guest. Every message is forwarded to the other side.
function startHost(name) {
  stopHost();
  return new Promise((resolve) => {
    wss = new WebSocketServer({ port: GAME_PORT, host: '0.0.0.0' });
    wss.on('error', (err) => resolve({ ok: false, error: String(err.message || err) }));
    wss.on('listening', () => {
      // Broadcast a beacon so guests can find this match automatically.
      beacon = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      beacon.bind(() => {
        try { beacon.setBroadcast(true); } catch {}
        beaconTimer = setInterval(() => {
          const msg = Buffer.from(JSON.stringify({ game: 'acecourt', name, port: GAME_PORT }));
          try { beacon.send(msg, DISCOVERY_PORT, '255.255.255.255'); } catch {}
        }, 1000);
      });
      resolve({ ok: true, port: GAME_PORT, ips: localIPs() });
    });
    wss.on('connection', (ws) => {
      if (wss.clients.size > 2) { ws.close(); return; }
      ws.on('message', (data) => {
        for (const c of wss.clients) if (c !== ws && c.readyState === 1) c.send(data.toString());
      });
    });
  });
}

function discover(ms = 2500) {
  return new Promise((resolve) => {
    const found = new Map();
    try { if (listener) listener.close(); } catch {}
    listener = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    listener.on('message', (msg, rinfo) => {
      try {
        const d = JSON.parse(msg.toString());
        if (d.game === 'acecourt') found.set(rinfo.address, { ip: rinfo.address, name: d.name, port: d.port });
      } catch {}
    });
    listener.on('error', () => {});
    listener.bind(DISCOVERY_PORT);
    setTimeout(() => {
      try { listener.close(); } catch {}
      listener = null;
      resolve([...found.values()]);
    }, ms);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 960, minHeight: 600,
    backgroundColor: '#0b2414', title: 'Ace Court', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, '..', 'site', 'play', 'index.html'));
}

ipcMain.handle('lan:host', (_e, name) => startHost(name || 'Ace Court match'));
ipcMain.handle('lan:stop', () => { stopHost(); return true; });
ipcMain.handle('lan:discover', () => discover());
ipcMain.handle('lan:ips', () => localIPs());
ipcMain.handle('app:fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); return true; });
ipcMain.handle('app:quit', () => app.quit());

app.whenReady().then(() => {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { stopHost(); app.quit(); });
