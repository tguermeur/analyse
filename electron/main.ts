import { app, BrowserWindow, desktopCapturer, ipcMain, globalShortcut, screen } from 'electron';
import * as path from 'path';

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let captureRunning = false;
let lastFrameHash = '';
let selectedSourceId: string | null = null;

function simpleHash(str: string): string {
  const sample = str.substring(0, 2000);
  let hash = 0;
  for (let i = 0; i < sample.length; i++) {
    const char = sample.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return hash.toString(36);
}

const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    title: 'GOP3 Assistant',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!app.isPackaged) {
    win.loadURL(DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  return win;
}

function createOverlayWindow(): BrowserWindow {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth } = primaryDisplay.workAreaSize;

  const win = new BrowserWindow({
    width: 720,
    height: 90,
    x: screenWidth - 740,
    y: 10,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setIgnoreMouseEvents(true, { forward: true });

  if (!app.isPackaged) {
    win.loadURL(`${DEV_URL}/overlay.html`);
  } else {
    win.loadFile(path.join(__dirname, '../dist/overlay.html'));
  }

  return win;
}

async function getSources() {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 200 },
    fetchWindowIcons: false,
  });
  return sources.map(s => ({
    id: s.id,
    name: s.name,
    thumbnail: s.thumbnail.toDataURL(),
  }));
}

async function captureLoop() {
  if (!captureRunning || !mainWindow) return;

  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 1440, height: 900 },
    });

    let source = selectedSourceId
      ? sources.find(s => s.id === selectedSourceId)
      : sources.find(s => s.id.startsWith('screen:')) || sources[0];

    if (!source) source = sources[0];
    if (!source) return;

    const frameBase64 = source.thumbnail.toDataURL();
    const frameHash = simpleHash(frameBase64);

    if (frameHash !== lastFrameHash) {
      lastFrameHash = frameHash;

      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('frame-update', frameBase64);
      }
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('frame-update', frameBase64);
      }
    }
  } catch (err) {
    console.error('Capture error:', err);
  }

  setTimeout(captureLoop, 600);
}

app.whenReady().then(() => {
  mainWindow = createMainWindow();
  overlayWindow = createOverlayWindow();

  globalShortcut.register('CommandOrControl+Shift+G', () => {
    if (overlayWindow) {
      if (overlayWindow.isVisible()) overlayWindow.hide();
      else overlayWindow.show();
    }
  });

  ipcMain.on('start-capture', () => {
    if (!captureRunning) {
      captureRunning = true;
      captureLoop();
    }
  });

  ipcMain.on('stop-capture', () => {
    captureRunning = false;
  });

  ipcMain.on('set-source', (_event, sourceId: string) => {
    selectedSourceId = sourceId;
    lastFrameHash = '';
  });

  ipcMain.handle('get-sources', async () => {
    return await getSources();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    captureRunning = false;
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
