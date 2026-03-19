import { ipcMain, shell, dialog, app } from 'electron';
import { autoUpdater } from 'electron-updater';
import store from './services/SettingsStore';
import { sendToExtension } from './services/WebSocketServer';
import fs from 'fs';
import path from 'path';


function getExtensionPath(): string {
    return app.isPackaged
        ? path.join(process.resourcesPath, 'extension')
        : path.join(app.getAppPath(), 'extension');
}

export function setupIPC() {
    // Settings IPC
    ipcMain.handle('get-settings', () => store.store);
    ipcMain.handle('set-setting', (_, key, value) => {
        console.log(`[IPC] set-setting: ${key} =`, value);
        store.set(key, value);
    });

    // WebSocket / Extension IPC
    ipcMain.on('send-to-extension', (_, data) => {
        sendToExtension(data);
    });

    // Extension folder
    ipcMain.handle('get-extension-path', () => getExtensionPath());
    ipcMain.handle('open-extension-folder', () => shell.openPath(getExtensionPath()));

    // Updater actions (triggered by renderer)
    ipcMain.handle('updater:download', () => autoUpdater.downloadUpdate());
    ipcMain.handle('updater:install', () => {
        autoUpdater.autoInstallOnAppQuit = true;
        setImmediate(() => autoUpdater.quitAndInstall(true, true));
    });
    ipcMain.handle('updater:get-version', () => app.getVersion());

    // File System IPC
    ipcMain.handle('select-folder', async () => {
        const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
        if (result.canceled) return null;
        return result.filePaths[0];
    });

    ipcMain.handle('select-file', async () => {
        const result = await dialog.showOpenDialog({
            properties: ['openFile'],
            filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }]
        });
        if (result.canceled) return null;
        return result.filePaths[0];
    });

    // Handle reading file to base64 (for local images in renderer)
    ipcMain.handle('read-file-base64', async (_, filePath) => {
        try {
            if (!filePath) return null;
            const data = fs.readFileSync(filePath);
            const ext = filePath.split('.').pop();
            return `data:image/${ext};base64,${data.toString('base64')}`;
        } catch (e) {
            console.error("Failed to read file", filePath, e);
            return null;
        }
    });

    ipcMain.handle('save-file', async (_, { buffer, relativeFolder, fileNameBase, ext }) => {
        try {
            const savePath = store.get('savePath') as string;
            // Native path.join handles separators correctly for Windows
            const targetFolder = path.join(savePath, relativeFolder);

            if (!fs.existsSync(targetFolder)) {
                fs.mkdirSync(targetFolder, { recursive: true });
            }

            const fileName = `${fileNameBase}.${ext || 'webm'}`;
            const fullPath = path.join(targetFolder, fileName);

            // Node buffer from ArrayBuffer
            const data = Buffer.from(buffer);
            fs.writeFileSync(fullPath, data);

            return { success: true, path: fullPath };
        } catch (err: any) {
            console.error('Save error:', err);
            return { success: false, error: err.message };
        }
    });
}
