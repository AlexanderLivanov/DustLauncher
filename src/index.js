const { app, BrowserWindow, Menu, ipcMain } = require("electron");
const { Notification } = require('electron');
const path = require("path");
const os = require("os");
const fs = require("fs");
const { spawn } = require("child_process");
const { URL } = require("url");

let splashWindow;
let mainWindow;

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 600,
    height: 600,
    frame: false,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  splashWindow.loadFile(path.join(__dirname, "splash.html"));
  splashWindow.show();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    frame: false,
    fullscreen: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.show();
  
  // Открываем DevTools
  // mainWindow.webContents.openDevTools();

  if (splashWindow) {
    splashWindow.close();
  }
}

ipcMain.on("splash-done", () => {
  createMainWindow();
});

// Добавить игру в загрузки
ipcMain.handle("add-game-download", async (event, gameData) => {
  try {
    console.log('[Main] add-game-download called with:', gameData);
    
    const downloadId = `${gameData.id}-${Date.now()}`;
    const downloadsDir = path.join(
      os.homedir(),
      'AppData',
      'Local',
      'DustLauncher',
      'games'
    );
    
    console.log('[Main] Creating download entry:', downloadId);
    
    activeDownloads.set(downloadId, {
      id: downloadId,
      gameId: gameData.id,
      gameName: gameData.name,
      developer: gameData.developer,
      status: 'downloading',
      progress: 0,
      downloadDir: downloadsDir,
      process: null
    });
    
    // Отправляем события в renderer
    if (mainWindow && mainWindow.webContents) {
      console.log('[Main] Sending download-added event');
      mainWindow.webContents.send('download-added', {
        id: downloadId,
        gameName: gameData.name,
        gameId: gameData.id
      });
    }
    
    // Запускаем Python окно для скачивания
    setImmediate(() => {
      console.log('[Main] Starting download window');
      startDownloadWindow(downloadId, gameData);
    });
    
    console.log('[Main] Returning success');
    return { 
      downloadId, 
      message: 'Download window opened',
      status: 'success'
    };
  } catch (error) {
    console.error('[Main] Error in add-game-download:', error);
    throw new Error(`Failed to add download: ${error.message}`);
  }
});

// Запустить окно скачивания Python
function startDownloadWindow(downloadId, gameData) {
  const download = activeDownloads.get(downloadId);
  if (!download) return;

  try {
    const downloadsDir = path.join(
      os.homedir(),
      'AppData',
      'Local',
      'DustLauncher',
      'games'
    );

    console.log('[Main] Starting Python download window');

    if (!process.env.S3_ACCESS_KEY || !process.env.S3_SECRET_KEY) {
      process.env.S3_ACCESS_KEY = '7QBONCR6C6AA9CDZFMRI';
      process.env.S3_SECRET_KEY = 'HfIRtjxB2K0aVJODNO5qWdmrNhCdiOoSWLAiApJY';
    }

    const envVars = Object.assign({}, process.env); // Передаем все переменные окружения

    // Запускаем Python скрипт
    const pythonProcess = spawn(
      'C:\\Users\\leo\\AppData\\Local\\Programs\\Python\\Python313\\python.exe',
      [
        path.join(__dirname, 'downloader.py'),
        gameData.id,
        gameData.name,
        gameData.developer,
        downloadsDir
      ],
      {
        env: envVars,
        detached: false,
        shell: true // важно для Windows
      }
    );

    download.process = pythonProcess;

    console.log('[Main] Python window process started, PID:', pythonProcess.pid);

    pythonProcess.stdout.on('data', (data) => {
    const text = data.toString().trim();
    console.log(`[Python stdout] ${text}`);

    if (text === 'DOWNLOAD_COMPLETE') {
      download.status = 'completed';
      download.progress = 100;

      // Уведомление
      if (Notification.isSupported()) {
        new Notification({
          title: 'DustLauncher',
          body: `Игра "${gameData.name}" успешно скачана!`
        }).show();
      }

      // Сообщаем renderer
      if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('download-completed', {
          downloadId,
          downloadDir: download.downloadDir
        });
      }

      // Python сам закроется через sys.exit(0)
    }
  });

    pythonProcess.stderr.on('data', (data) => {
      console.error(`[Python stderr] ${data.toString()}`);
    });

    pythonProcess.on('close', (code) => {
    console.log('[Main] Python window closed with code:', code);

    if (code === 0) {
      download.status = 'completed';
      download.progress = 100;

      // Уведомление
      if (Notification.isSupported()) {
        new Notification({
          title: 'DustLauncher',
          body: `Игра "${gameData.name}" успешно скачана!`
        }).show();
      }

      // Сообщаем renderer
      if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('download-completed', {
          downloadId,
          downloadDir: download.downloadDir
        });
      }
    } else {
      download.status = 'error';
      download.error = `Python exited with code ${code}`;

      if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('download-error', {
          downloadId,
          error: download.error
        });
      }
    }
  });

    pythonProcess.on('error', (error) => {
      console.error('[Main] Python window error:', error);
      download.status = 'error';
      download.error = error.message;

      if (mainWindow && mainWindow.webContents) {
        mainWindow.webContents.send('download-error', {
          downloadId,
          error: error.message
        });
      }
    });

  } catch (error) {
    console.error('[Main] Error starting download window:', error);
    download.status = 'error';
    download.error = error.message;

    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('download-error', {
        downloadId,
        error: error.message
      });
    }
  }
}

// Window controls
ipcMain.handle("minimize-window", () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.handle("close-window", () => {
  if (mainWindow) mainWindow.close();
});

// Получить директорию загрузок
ipcMain.handle("get-downloads-dir", (event, gameId) => {
  const downloadsDir = path.join(
    os.homedir(),
    'AppData',
    'Local',
    'DustLauncher',
    'games',
    gameId
  );
  
  if (!fs.existsSync(downloadsDir)) {
    fs.mkdirSync(downloadsDir, { recursive: true });
  }
  
  return downloadsDir;
});

// Открыть папку загрузок
ipcMain.handle("open-downloads-folder", (event, gameId) => {
  const { shell } = require('electron');
  const downloadsDir = path.join(
    os.homedir(),
    'AppData',
    'Local',
    'DustLauncher',
    'games',
    gameId
  );
  
  if (fs.existsSync(downloadsDir)) {
    shell.openPath(downloadsDir);
  }
});

// Глобальное хранилище активных загрузок
let activeDownloads = new Map();

app.name = "DustLauncher";

app.whenReady().then(createSplashWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});