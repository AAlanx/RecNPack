# RecNPack

**Packing recorder for BigSeller orders.** Automatically fetches order details when you scan a parcel barcode, records a video of the packing process with an overlay showing items, SKUs, and quantities.

---

## Download

Go to the [**Releases**](../../releases) page and download the latest `RecNPack Setup x.x.x.exe`.

---

## What's Included

| File | Description |
|------|-------------|
| `RecNPack Setup x.x.x.exe` | Windows installer (recommended) |

---

## Installation

### 1. Install the App

Run `RecNPack Setup x.x.x.exe` and follow the installer. Creates a desktop shortcut and Start Menu entry.

### 2. Install the Chrome Extension

The app bundles the required Chrome extension. After installing:

1. Open Chrome or Edge and go to `chrome://extensions`
2. Enable **Developer mode** (toggle in top-right)
3. Click **Load unpacked**
4. Select the extension folder — the app will show you the exact path in **Settings → Extension**

### 3. Connect to BigSeller

- Open BigSeller in Chrome (must stay open while using RecNPack)
- The extension badge should show `✓` when connected to RecNPack

---

## Usage

1. Launch RecNPack
2. Open BigSeller in Chrome
3. Scan a parcel barcode — the app fetches order info automatically
4. Recording starts and stops automatically (or press your configured hotkey)
5. Video saved to your configured save path

**Keyboard shortcuts:**
- `Space` — stop recording
- `Escape` — cancel / abort
- `I` — toggle item list panel

---

## Requirements

- Windows 10/11 (64-bit)
- Google Chrome or Microsoft Edge
- BigSeller account (must be logged in)
- Webcam / camera

---

## Changelog

### v1.0.0
- Initial release
- BigSeller order lookup via Chrome extension
- Auto-recording with item overlay (SKU, qty, product image)
- MP4 output with full seek support
- Cancel hotkey, item list expand shortcut
- NSIS installer with bundled extension
