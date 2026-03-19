import { WebSocketServer, WebSocket } from 'ws';
import { BrowserWindow } from 'electron';

let wss: WebSocketServer | null = null;

export function startWebSocketServer(mainWindow: BrowserWindow) {
    // Fix #1: Catch port-in-use errors so the app doesn't crash on restart
    try {
        wss = new WebSocketServer({ port: 11223 });
    } catch (err) {
        console.error('WebSocket Server failed to start (port 11223 in use?):', err);
        mainWindow.webContents.send('ws-error', 'Port 11223 already in use. Restart the app.');
        return;
    }

    wss.on('connection', (ws) => {
        console.log('Extension connected to WS');

        // Tell renderer the extension is (re)connected — renderer resends any pending LOOKUP
        mainWindow.webContents.send('ws-message', { type: 'CONNECTED' });

        ws.on('error', (err) => {
            console.warn('WebSocket client error:', err.message);
        });

        ws.on('message', (message) => {
            try {
                const data = JSON.parse(message.toString());
                mainWindow.webContents.send('ws-message', data);
            } catch (err) {
                console.warn('WS received invalid JSON:', message.toString().slice(0, 100));
            }
        });

        ws.send(JSON.stringify({ type: 'CONNECTED' }));
    });

    console.log('WebSocket Server started on port 11223');
}

export function sendToExtension(data: any) {
    if (!wss) return;
    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            // Fix #4 (background.js corollary): wrap send in try-catch for race between check and send
            try {
                client.send(JSON.stringify(data));
            } catch (err) {
                console.warn('Failed to send to client:', err);
            }
        }
    });
}

// Fix #5: Export close function so the app can clean up on exit
export function closeWebSocketServer() {
    if (!wss) return;
    wss.close(() => console.log('WebSocket Server closed'));
    wss = null;
}
