import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { autoUpdater } from 'electron-updater'
import { setupIPC } from './ipc';
import { startWebSocketServer, closeWebSocketServer } from './services/WebSocketServer';
// import icon from '../../resources/icon.png?asset' // Todo: add icon later

function createWindow(): void {
    // Create the browser window.
    const mainWindow = new BrowserWindow({
        width: 1280,
        height: 720,
        show: false,
        autoHideMenuBar: true,
        // icon,
        webPreferences: {
            preload: join(__dirname, '../preload/index.js'),
            sandbox: false, // We need node access for some features, or use IPC strictly
            nodeIntegration: true, // For development ease initially, will lock down later
            contextIsolation: false // Temporary for rapid proto, switch to true + preload later
        }
    })

    // Initialize Services
    setupIPC();
    startWebSocketServer(mainWindow);

    mainWindow.on('ready-to-show', () => {
        mainWindow.show();
        // Check for updates silently after window shows (only in production)
        if (!is.dev) {
            autoUpdater.autoDownload = false;
            autoUpdater.autoInstallOnAppQuit = true;
            autoUpdater.on('update-available', (info) => {
                mainWindow.webContents.send('updater:update-available', info);
            });
            autoUpdater.on('download-progress', (progress) => {
                mainWindow.webContents.send('updater:download-progress', progress);
            });
            autoUpdater.on('update-downloaded', (info) => {
                mainWindow.webContents.send('updater:update-downloaded', info);
            });
            autoUpdater.on('error', (err) => {
                console.warn('AutoUpdater error:', err.message);
            });
            autoUpdater.checkForUpdates().catch(() => {/* silent fail */});
        }
    })

    mainWindow.webContents.setWindowOpenHandler((details) => {
        shell.openExternal(details.url)
        return { action: 'deny' }
    })

    // HMR for renderer base on electron-vite cli.
    // Load the remote URL for development or the local html file for production.
    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
        mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
        mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
    // Set app user model id for windows
    electronApp.setAppUserModelId('com.electron')

    // Default open or close DevTools by F12 in development
    // and ignore CommandOrControl + R in production.
    // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
    app.on('browser-window-created', (_, window) => {
        optimizer.watchWindowShortcuts(window)
    })

    createWindow()

    app.on('activate', function () {
        // On macOS it's common to re-create a window in the app when the
        // dock icon is clicked and there are no other windows open.
        if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
})

// Fix #6: Close WebSocket server before app exits so port 11223 is freed for next launch
app.on('before-quit', () => {
    closeWebSocketServer();
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})
