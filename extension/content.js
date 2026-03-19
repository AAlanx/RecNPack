// RecNPack Content Script — BigSeller API-based lookup (no DOM automation)
// Fetches order data via BigSeller's internal API using the existing session cookies.
// The page is never touched — no search box typing, no navigation, no disruption.

// Guard against duplicate injection (re-inject on reconnect creates duplicate listeners)
if (window.__rnpContentLoaded) {
    // Already loaded — skip re-registration
} else {
window.__rnpContentLoaded = true;

console.log('🔌 RecNPack Content Script Loaded on:', window.location.href);

let currentOverlay = null;
let overlayDismissTimer = null;
let countdownInterval = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('📨 Content script received message:', request);

    if (request.action === 'SEARCH') {
        let responded = false;
        const respond = (result) => {
            if (responded) return;
            responded = true;
            console.log('📤 Sending result:', result);
            sendResponse(result);
        };

        const timeoutId = setTimeout(() => {
            respond({ found: false, error: 'Search Timed Out (10s limit)', trackingNumber: request.trackingNumber });
        }, 10000);

        fetchOrderByAWB(request.trackingNumber)
            .then(result => {
                clearTimeout(timeoutId);
                if (result.found) showOverlay(result);
                respond(result);
            })
            .catch(err => {
                clearTimeout(timeoutId);
                console.error('❌ Search error:', err);
                respond({ found: false, error: err.toString(), trackingNumber: request.trackingNumber });
            });

        return true; // Keep channel open for async response
    }

    if (request.action === 'DISMISS_OVERLAY') {
        dismissOverlay();
        sendResponse({ ok: true });
        return false;
    }
});

// ─── API Fetch ────────────────────────────────────────────────────────────────

async function fetchOrderByAWB(trackingNumber) {
    console.log('🔍 Fetching order from BigSeller API for AWB:', trackingNumber);

    const response = await fetch('https://www.bigseller.com/api/v1/order/new/pageList.json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include', // reuses existing BigSeller session — no separate auth needed
        body: JSON.stringify({
            searchType: 'tackingNo', // BigSeller's own typo — do not fix
            searchContent: trackingNumber,
            inquireType: 2,
            timeType: 1,
            days: '',
            allOrder: true,
            historyOrder: 0,
            showLogisticsArr: 0,
            showStoreArr: 0,
            blacklist: '',
            desc: 1,
            orderBy: 'orderTime',
            pageNo: 1,
            pageSize: 50
        })
    });

    if (!response.ok) {
        throw new Error(`BigSeller API HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!data.data?.page?.rows?.length) {
        return { found: false, error: 'Order not found in BigSeller', trackingNumber };
    }

    const order = data.data.page.rows[0];
    const items = (order.orderItemList || order.packageItemList || order.itemList || []).map(i => ({
        sku: i.varSku || i.itemSku || '',
        name: i.varName || i.itemName || '',
        qty: i.quantity || 1,
        image: i.image || null,
        price: i.varDiscountedPrice || 0
    }));

    // Summary string for desktop app recording overlay
    const summary = items.map(i => `${i.qty}x ${i.sku || i.name}`).join(', ');
    const firstImage = items.find(i => i.image)?.image || null;

    return {
        found: true,
        trackingNumber,
        packageNo: order.packageNo || '',
        platformOrderId: order.platformOrderId || '',
        shopName: order.shopName || '',
        rawText: summary || 'Order Found',
        image: firstImage,
        items
    };
}

// ─── Floating Overlay ─────────────────────────────────────────────────────────

function dismissOverlay() {
    if (overlayDismissTimer) { clearTimeout(overlayDismissTimer); overlayDismissTimer = null; }
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
    if (!currentOverlay) return;

    const el = currentOverlay;
    currentOverlay = null;
    el.style.opacity = '0';
    el.style.transform = 'translateX(20px)';
    setTimeout(() => el.remove(), 300);
}

function showOverlay(data) {
    dismissOverlay(); // Remove any existing overlay first

    const overlay = document.createElement('div');
    currentOverlay = overlay;

    overlay.style.cssText = `
        position: fixed !important;
        top: 80px !important;
        right: 20px !important;
        width: 320px !important;
        background: #0f172a !important;
        border: 1px solid #1e40af !important;
        border-radius: 12px !important;
        box-shadow: 0 8px 32px rgba(0,0,0,0.6) !important;
        z-index: 2147483647 !important;
        font-family: -apple-system, BlinkMacSystemFont, sans-serif !important;
        font-size: 13px !important;
        color: white !important;
        overflow: hidden !important;
        opacity: 0 !important;
        transform: translateX(20px) !important;
        transition: opacity 0.25s ease, transform 0.25s ease !important;
    `;

    const itemsHtml = data.items.map(item => `
        <div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.06);">
            ${item.image
                ? `<img src="${item.image}" style="width:42px;height:42px;object-fit:cover;border-radius:6px;flex-shrink:0;" />`
                : `<div style="width:42px;height:42px;background:#1e293b;border-radius:6px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:18px;">📦</div>`
            }
            <div style="flex:1;min-width:0;">
                <div style="font-weight:600;color:#e2e8f0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${item.sku}">${item.sku || item.name || 'Unknown SKU'}</div>
                <div style="color:#64748b;font-size:11px;margin-top:2px;">
                    Qty: <span style="color:#94a3b8;font-weight:600;">${item.qty}</span>
                    ${item.price ? `<span style="margin-left:6px;">· <span style="color:#34d399;">RM${Number(item.price).toFixed(2)}</span></span>` : ''}
                </div>
            </div>
        </div>
    `).join('');

    overlay.innerHTML = `
        <div style="background:linear-gradient(135deg,#1e3a8a,#1e1b4b);padding:12px 14px;display:flex;justify-content:space-between;align-items:flex-start;">
            <div style="flex:1;min-width:0;">
                <div style="font-weight:700;font-size:13px;color:#60a5fa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    📦 ${data.packageNo || data.platformOrderId || 'Order Found'}
                </div>
                ${data.shopName ? `<div style="font-size:11px;color:#94a3b8;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${data.shopName}</div>` : ''}
            </div>
            <button id="rnp-close" style="background:rgba(255,255,255,0.08);border:none;color:#64748b;cursor:pointer;font-size:14px;padding:3px 8px;border-radius:6px;margin-left:8px;flex-shrink:0;line-height:1;" title="Dismiss">✕</button>
        </div>

        <div style="padding:10px 14px;">
            <div style="font-family:monospace;font-size:11px;color:#475569;margin-bottom:8px;padding:4px 8px;background:#1e293b;border-radius:4px;">${data.trackingNumber}</div>
            <div style="max-height:220px;overflow-y:auto;padding-right:2px;">
                ${itemsHtml || '<div style="color:#64748b;text-align:center;padding:14px 0;">No items found</div>'}
            </div>
        </div>

        <div style="padding:6px 14px 10px;display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:10px;color:#334155;">${data.items.length} item type${data.items.length !== 1 ? 's' : ''}</span>
            <span style="font-size:10px;color:#334155;">Auto-close in <span id="rnp-countdown" style="color:#475569;font-weight:600;">8</span>s</span>
        </div>
    `;

    document.body.appendChild(overlay);

    // Animate in on next frame
    requestAnimationFrame(() => {
        overlay.style.opacity = '1';
        overlay.style.transform = 'translateX(0)';
    });

    overlay.querySelector('#rnp-close').addEventListener('click', dismissOverlay);

    // Countdown display
    let countdown = 8;
    const countdownEl = overlay.querySelector('#rnp-countdown');
    countdownInterval = setInterval(() => {
        countdown--;
        if (countdownEl) countdownEl.textContent = countdown;
        if (countdown <= 0) clearInterval(countdownInterval);
    }, 1000);

    // Auto-dismiss after 8 seconds
    overlayDismissTimer = setTimeout(dismissOverlay, 8000);
}

} // end window.__rnpContentLoaded guard
