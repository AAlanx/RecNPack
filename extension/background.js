const WS_URL = 'ws://127.0.0.1:11223'; // Using IP is more reliable than localhost
let socket = null;
let connectionAttempts = 0;
const MAX_SILENT_RETRIES = 3;
const MAX_RETRIES = 20; // Fix #12: Stop retrying after this many attempts (prevents infinite loop)

// Safe badge update
function updateBadge(text, color) {
    if (chrome.action && chrome.action.setBadgeText) {
        chrome.action.setBadgeText({ text });
        chrome.action.setBadgeBackgroundColor({ color });
    }
}

function connect() {
    connectionAttempts++;
    console.log(`🔌 Connecting to ${WS_URL}... (Attempt ${connectionAttempts})`);

    try {
        socket = new WebSocket(WS_URL);
    } catch (e) {
        console.error("WebSocket creation failed:", e);
        scheduleReconnect();
        return;
    }

    socket.onopen = () => {
        connectionAttempts = 0;
        console.log('✅ Connected to RecNPack App');
        updateBadge('✓', '#22c55e');
    };

    socket.onmessage = (event) => {
        console.log('📥 Received from App:', event.data);
        try {
            const message = JSON.parse(event.data);

            if (message.type === 'LOOKUP' && message.trackingNumber) {
                console.log('🔍 Performing lookup for:', message.trackingNumber);
                performLookup(message.trackingNumber);
            } else if (message.type === 'CONNECTED') {
                console.log('🤝 Handshake received from App');
            }
        } catch (e) {
            console.error('Failed to parse message:', e);
        }
    };

    socket.onclose = (event) => {
        if (connectionAttempts > MAX_SILENT_RETRIES) {
            console.log(`❌ Disconnected (Code: ${event.code}). Retrying...`);
        }
        updateBadge('?', '#f59e0b');
        scheduleReconnect();
    };

    socket.onerror = (err) => {
        if (connectionAttempts > MAX_SILENT_RETRIES) {
            console.warn('⚠️ Connection error. Is RecNPack running?');
        }
    };
}

function scheduleReconnect() {
    if (connectionAttempts >= MAX_RETRIES) {
        // Don't stop forever — reset and retry every 30s in case app starts later
        console.warn(`⚠️ Max retries reached. Will keep trying every 30s.`);
        updateBadge('?', '#6b7280');
        connectionAttempts = 0;
        setTimeout(connect, 30000);
        return;
    }
    const delay = Math.min(2000 * Math.pow(1.5, connectionAttempts - 1), 30000);
    setTimeout(connect, delay);
}

// Fix #13: Wrap all socket.send calls in try-catch to handle race between readyState check and send
function safeSend(payload) {
    try {
        if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(payload));
        }
    } catch (e) {
        console.warn('Failed to send WS message:', e);
    }
}

function performLookup(trackingNumber) {
    chrome.tabs.query({ url: "*://www.bigseller.com/*" }, (tabs) => {
        if (tabs.length === 0) {
            const error = "BigSeller tab not found. Please open BigSeller in a browser tab first.";
            console.warn('⚠️', error);
            safeSend({ found: false, error, trackingNumber });
            return;
        }

        const tabId = tabs[0].id;
        console.log('Sending search request to tab:', tabId);

        chrome.tabs.sendMessage(tabId, { action: "SEARCH", trackingNumber }, (response) => {
            if (chrome.runtime.lastError) {
                // Content script not injected (tab was open before extension loaded) — inject it and retry
                console.warn('Content script not found, injecting on-demand...');
                chrome.scripting.executeScript(
                    { target: { tabId }, files: ['content.js'] },
                    () => {
                        if (chrome.runtime.lastError) {
                            console.error('Injection failed:', chrome.runtime.lastError.message);
                            safeSend({ found: false, error: 'Could not inject content script. Refresh the BigSeller tab.', trackingNumber });
                            return;
                        }
                        // Retry after injection — short delay so the content script is ready
                        setTimeout(() => {
                        chrome.tabs.sendMessage(tabId, { action: "SEARCH", trackingNumber }, (retryResponse) => {
                            if (chrome.runtime.lastError) {
                                safeSend({ found: false, error: 'Content script loaded but failed to respond. Try again.', trackingNumber });
                                return;
                            }
                            if (retryResponse) safeSend({ ...retryResponse, trackingNumber });
                        });
                        }, 250);
                    }
                );
                return;
            }

            console.log('📤 Response from content script:', response);
            if (response) safeSend({ ...response, trackingNumber });
        });
    });
}

// Start connection
connect();

// Set initial badge
updateBadge('?', '#6b7280');
console.log('🚀 Ext loaded. connecting to 127.0.0.1:11223...');
