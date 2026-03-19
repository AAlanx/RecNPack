import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Settings } from '../types';

interface Props {
    settings: Settings;
    onStop: () => void;
    onRecordingChange?: (isRecording: boolean) => void;
    autoRecord?: boolean;
    trackingNumber: string;
    productInfo: { name: string; image: string | null; items?: { sku: string; qty: number; image?: string | null }[] };
    onBarcodeScan?: (code: string) => void;
    cancelSignal?: number;
}

export function Recorder({ settings, onStop, onRecordingChange, autoRecord, trackingNumber, productInfo, onBarcodeScan, cancelSignal }: Props) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const startTimeRef = useRef<number>(0);

    const [recording, setRecording] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [sessionId, setSessionId] = useState('');

    // Logo Logic (DVD Bounce)
    const logoImgRef = useRef<HTMLImageElement | null>(null);
    const logoState = useRef({ x: 100, y: 100, dx: 2, dy: 2 });

    // Per-item images for canvas overlay
    const itemImgsRef = useRef<Array<HTMLImageElement | null>>([]);

    // Elapsed ref — mirrors elapsed state without triggering draw loop re-creation
    const elapsedRef = useRef(0);

    // Device pixel ratio — set canvas buffer to physical pixels for crisp rendering
    const dprRef = useRef(window.devicePixelRatio || 1);
    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = window.devicePixelRatio || 1;
        dprRef.current = dpr;
        canvas.width = Math.round(1280 * dpr);
        canvas.height = Math.round(720 * dpr);
    }, []);

    // Generate a random ID (for preview or recording)
    const generateRandomId = () => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let result = '';
        for (let i = 0; i < 8; i++) {
            if (i === 4) result += '-';
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return result;
    };

    // 1. Load Logo Image (via IPC for local files)
    useEffect(() => {
        if (settings.floatingLogo && settings.floatingLogoPath) {
            (async () => {
                // @ts-ignore
                const base64 = await window.electron.ipcRenderer.invoke('read-file-base64', settings.floatingLogoPath);
                if (base64) {
                    const img = new Image();
                    img.src = base64;
                    img.onload = () => { logoImgRef.current = img; };
                    img.onerror = () => { console.warn("Failed to load logo img"); logoImgRef.current = null; };
                } else {
                    console.warn("IPC failed to read logo");
                }
            })();
        } else {
            logoImgRef.current = null;
        }
    }, [settings.floatingLogo, settings.floatingLogoPath]);

    // 1b. Preload all item images for canvas overlay
    useEffect(() => {
        const items = productInfo.items || [];
        itemImgsRef.current = new Array(items.length).fill(null);
        items.forEach((item, i) => {
            if (!item.image) return;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.src = item.image;
            img.onload = () => { itemImgsRef.current[i] = img; };
            img.onerror = () => { itemImgsRef.current[i] = null; };
        });
    }, [productInfo.items]);

    // 1c. Auto-record when a scan succeeds
    useEffect(() => {
        if (autoRecord && !recording) {
            startRecording();
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoRecord]);

    // 1d. Force-stop from cancel signal
    useEffect(() => {
        if (cancelSignal && cancelSignal > 0) stopRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cancelSignal]);

    // 1e. Camera BarcodeDetector scanning
    useEffect(() => {
        if (!onBarcodeScan) return;
        // @ts-ignore
        if (typeof BarcodeDetector === 'undefined') return;
        // @ts-ignore
        const detector = new BarcodeDetector({ formats: ['code_128', 'qr_code', 'code_39', 'ean_13', 'ean_8', 'itf', 'data_matrix', 'aztec', 'pdf417'] });
        let lastCode = '';
        let lastTime = 0;
        const DEBOUNCE_MS = 3000;

        const scan = async () => {
            if (recording) return;
            if (!videoRef.current || videoRef.current.readyState < 2) return;
            try {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes.length > 0) {
                    const code = barcodes[0].rawValue;
                    const now = Date.now();
                    if (code !== lastCode || (now - lastTime) > DEBOUNCE_MS) {
                        lastCode = code;
                        lastTime = now;
                        onBarcodeScan(code);
                    }
                }
            } catch { /* ignore */ }
        };

        const id = setInterval(scan, 700);
        return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [onBarcodeScan, recording]);

    // 2. Start Camera
    // Fix #7: Stop previous stream tracks on camera change/unmount so the camera LED turns off
    useEffect(() => {
        let currentStream: MediaStream | null = null;
        async function startCamera() {
            if (!videoRef.current) return;
            try {
                const constraints = settings.cameraDeviceId
                    ? { video: { deviceId: { exact: settings.cameraDeviceId } } }
                    : { video: true };
                const stream = await navigator.mediaDevices.getUserMedia(constraints);
                currentStream = stream;
                videoRef.current.srcObject = stream;
                await videoRef.current.play();
            } catch (err) {
                console.error("Camera Error", err);
            }
        }
        startCamera();
        return () => {
            currentStream?.getTracks().forEach(t => t.stop());
        };
    }, [settings.cameraDeviceId]);

    // 3. Draw Loop (Canvas Only)
    useEffect(() => {
        let animId: number;
        const draw = () => {
            if (!videoRef.current || !canvasRef.current) return;
            const ctx = canvasRef.current.getContext('2d');
            if (!ctx) return;

            // Apply DPR transform so all drawing uses logical 1280×720 coordinates
            // but renders at native physical resolution (no upscale blur)
            const dpr = dprRef.current;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const width = 1280;
            const height = 720;

            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';

            // -- DRAW VIDEO --
            ctx.drawImage(videoRef.current, 0, 0, width, height);

            // -- DRAW RED BORDER (Inset, Flashing) --
            if (recording) {
                // Use settings.flashSpeed
                const speedMap: Record<string, number> = { slow: 4, normal: 10, fast: 20 };
                const speed = speedMap[settings.flashSpeed || 'normal'] || 10;
                // Alpha pulses between 0.4 and 1.0 for visibility
                const alpha = (Math.sin(Date.now() / (1000 / speed)) + 1) / 2 * 0.6 + 0.4;

                const borderW = settings.borderWidth || 5;
                const inset = borderW + 2; // Slight extra inset so it doesn't touch edge

                ctx.strokeStyle = `rgba(220, 38, 38, ${alpha})`; // Red
                ctx.lineWidth = borderW;
                ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
            }

            // Reset shadow for text
            ctx.shadowColor = "black";
            ctx.shadowBlur = 4;
            ctx.shadowOffsetX = 2;
            ctx.shadowOffsetY = 2;

            // -- OVERLAY (All White, Dynamic Spacing) --
            const now = new Date();
            const timeStr = now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
            const msStr = settings.showMilliseconds ? `.${String(now.getMilliseconds()).padStart(3, '0')}` : '';
            const fullTime = timeStr + msStr;
            const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

            // Session ID: Random for preview too, but static once generated
            const displayId = sessionId || 'PREVIEW';

            const offsetY = settings.overlayOffsetY || 0;
            const pillY = height - 100 - offsetY;

            ctx.textBaseline = "middle";
            ctx.textAlign = "center";

            // Measure Texts
            ctx.font = "bold 28px Consolas,'Courier New',monospace";
            const trackingExp = trackingNumber || "---";
            const trackingW = ctx.measureText(trackingExp).width;

            ctx.font = "bold 20px 'Segoe UI',Arial,sans-serif";
            const dateW = ctx.measureText(dateStr).width;

            ctx.font = "bold 26px Consolas,'Courier New',monospace";
            const timeW = ctx.measureText(fullTime).width;

            const gap = 50;
            const totalWidthAll = trackingW + gap + dateW + gap + timeW;
            const startX = (width - totalWidthAll) / 2;
            let curX = startX;

            // Draw Tracking
            ctx.font = "bold 28px Consolas,'Courier New',monospace";
            ctx.fillStyle = "#FFFFFF";
            ctx.textAlign = "left";
            ctx.fillText(trackingExp, curX, pillY + 35);
            curX += trackingW + gap / 2;

            // Separator 1
            ctx.fillStyle = "rgba(255,255,255,0.5)";
            ctx.fillRect(curX, pillY + 20, 2, 30);
            curX += gap / 2;

            // Draw Date
            ctx.font = "bold 20px 'Segoe UI',Arial,sans-serif";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(dateStr, curX, pillY + 35);
            curX += dateW + gap / 2;

            // Separator 2
            ctx.fillStyle = "rgba(255,255,255,0.5)";
            ctx.fillRect(curX, pillY + 20, 2, 30);
            curX += gap / 2;

            // Draw Time
            ctx.font = "bold 26px Consolas,'Courier New',monospace";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(fullTime, curX, pillY + 35);

            // Anti-AI Hash / Session ID
            ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
            ctx.font = "14px Consolas,'Courier New',monospace";
            ctx.textAlign = "center";
            ctx.fillText(displayId, width / 2, pillY + 65);

            // -- ITEMS PANEL (upper-left) --
            // Outside recording: always visible. During recording: show only for overlayDuration seconds (0 = always)
            const overlayDur = settings.overlayDuration ?? 5;
            const showItemsPanel = settings.productInfo && productInfo.name && productInfo.name !== 'Searching…'
                && (!recording || overlayDur === 0 || elapsedRef.current < overlayDur);
            if (showItemsPanel) {
                const items = productInfo.items || [];
                const panelX = 16;
                const panelY = 16;
                const panelW = 330;
                const headerH = 28;
                const rowH = 44;
                const thumbSize = 34;
                const rowCount = Math.min(items.length, 5);
                const panelH = headerH + rowCount * rowH + 10;

                // No shadow for panel shapes
                ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;

                // Panel background
                ctx.fillStyle = 'rgba(8,8,10,0.82)';
                ctx.beginPath();
                ctx.roundRect(panelX, panelY, panelW, panelH, 7);
                ctx.fill();

                // Amber left accent bar
                ctx.fillStyle = '#f59e0b';
                ctx.beginPath();
                ctx.roundRect(panelX, panelY, 3, panelH, [3, 0, 0, 3]);
                ctx.fill();

                // Header: product name
                ctx.shadowColor = 'black'; ctx.shadowBlur = 3; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
                ctx.fillStyle = '#f59e0b';
                ctx.font = "bold 13px 'Segoe UI',Arial,sans-serif";
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                const maxW = panelW - 22;
                let displayName = productInfo.name;
                while (ctx.measureText(displayName).width > maxW && displayName.length > 4) {
                    displayName = displayName.slice(0, -1);
                }
                if (displayName !== productInfo.name) displayName += '…';
                ctx.fillText(displayName, panelX + 12, panelY + headerH / 2);

                // Separator line
                ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                ctx.fillStyle = 'rgba(255,255,255,0.08)';
                ctx.fillRect(panelX + 12, panelY + headerH - 1, panelW - 24, 1);

                // Item rows
                items.slice(0, 5).forEach((item, idx) => {
                    const rowY = panelY + headerH + idx * rowH;
                    const thumbX = panelX + 10;
                    const thumbY = rowY + (rowH - thumbSize) / 2;

                    // Thumbnail
                    const img = itemImgsRef.current[idx];
                    if (img) {
                        ctx.save();
                        ctx.beginPath();
                        ctx.roundRect(thumbX, thumbY, thumbSize, thumbSize, 3);
                        ctx.clip();
                        ctx.drawImage(img, thumbX, thumbY, thumbSize, thumbSize);
                        ctx.restore();
                    } else {
                        ctx.fillStyle = 'rgba(255,255,255,0.07)';
                        ctx.beginPath();
                        ctx.roundRect(thumbX, thumbY, thumbSize, thumbSize, 3);
                        ctx.fill();
                        ctx.fillStyle = 'rgba(255,255,255,0.25)';
                        ctx.font = "16px 'Segoe UI Emoji','Apple Color Emoji',sans-serif";
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText('📦', thumbX + thumbSize / 2, thumbY + thumbSize / 2);
                    }

                    // SKU text
                    ctx.shadowColor = 'black'; ctx.shadowBlur = 2; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
                    const textX = thumbX + thumbSize + 8;
                    const maxSkuW = panelW - thumbSize - 58;
                    ctx.font = "11px Consolas,'Courier New',monospace";
                    ctx.fillStyle = 'rgba(255,255,255,0.9)';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    let skuDisplay = item.sku || '—';
                    while (ctx.measureText(skuDisplay).width > maxSkuW && skuDisplay.length > 3) {
                        skuDisplay = skuDisplay.slice(0, -1);
                    }
                    if (item.sku && skuDisplay !== item.sku) skuDisplay += '…';
                    ctx.fillText(skuDisplay, textX, rowY + rowH * 0.38);

                    // Qty badge (amber pill)
                    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    const qtyText = `×${item.qty}`;
                    ctx.font = "bold 11px Consolas,'Courier New',monospace";
                    const qtyW = ctx.measureText(qtyText).width + 10;
                    const qtyX = panelX + panelW - qtyW - 10;
                    const qtyY = rowY + rowH * 0.62 - 9;
                    ctx.fillStyle = 'rgba(245,158,11,0.18)';
                    ctx.beginPath();
                    ctx.roundRect(qtyX - 2, qtyY, qtyW + 4, 18, 4);
                    ctx.fill();
                    ctx.fillStyle = '#f59e0b';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'top';
                    ctx.fillText(qtyText, qtyX, qtyY + 3);

                    // Row divider
                    if (idx < rowCount - 1) {
                        ctx.fillStyle = 'rgba(255,255,255,0.05)';
                        ctx.fillRect(panelX + 10, rowY + rowH - 1, panelW - 20, 1);
                    }
                });

                if (items.length > 5) {
                    ctx.shadowColor = 'black'; ctx.shadowBlur = 2; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
                    ctx.fillStyle = 'rgba(255,255,255,0.35)';
                    ctx.font = "10px 'Segoe UI',Arial,sans-serif";
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`+${items.length - 5} more items`, panelX + 12, panelY + panelH - 8);
                }

                // Restore shadow for subsequent draws
                ctx.shadowColor = 'black'; ctx.shadowBlur = 4; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 2;
            }

            // -- LOGO --
            if (settings.floatingLogo && logoImgRef.current) {
                const logo = logoState.current;
                const img = logoImgRef.current;
                const size = 100;
                logo.x += logo.dx;
                logo.y += logo.dy;
                if (logo.x + size > width || logo.x < 0) logo.dx = -logo.dx;
                if (logo.y + size > height || logo.y < 0) logo.dy = -logo.dy;

                ctx.globalAlpha = 1.0;
                ctx.drawImage(img, logo.x, logo.y, size, size);
            }

            animId = requestAnimationFrame(draw);
        };
        draw();
        return () => cancelAnimationFrame(animId);
    }, [trackingNumber, productInfo, settings, sessionId, recording]);


    // ID Generation - Generate on mount AND when recording starts
    useEffect(() => {
        // Generate initial preview ID
        setSessionId(generateRandomId());
    }, []);

    useEffect(() => {
        if (recording) {
            // Generate new ID when recording starts
            setSessionId(generateRandomId());
        }
    }, [recording]);

    const startRecording = () => {
        // Fix #8: Guard against double-click creating two MediaRecorder instances
        if (recording) return;
        if (!canvasRef.current) return;
        const stream = canvasRef.current.captureStream(30);
        let mimeType = 'video/mp4;codecs=avc1';
        if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm;codecs=vp9';
        if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm;codecs=vp8';
        const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';

        const mr = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 });
        mediaRecorderRef.current = mr;
        chunksRef.current = [];
        startTimeRef.current = Date.now();

        mr.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
        };

        mr.onstop = async () => {
            // Capture chunks and clear ref BEFORE any awaits
            const savedChunks = [...chunksRef.current];
            chunksRef.current = [];

            // Reset UI state IMMEDIATELY — unblocks the barcode scanner right away
            // (file save continues async below without touching state)
            setRecording(false);
            onRecordingChange?.(false);
            setElapsed(0);
            elapsedRef.current = 0;
            onStop();

            // Async file save — uses captured closure values (trackingNumber, settings, mimeType)
            // which are safe because they were captured when startRecording() was called
            const blob = new Blob(savedChunks, { type: mimeType });
            const buffer = await blob.arrayBuffer();
            const now = new Date();
            const day = String(now.getDate()).padStart(2, '0');
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const yearShort = String(now.getFullYear()).slice(-2);
            const dateStr = `${day}-${month}-${yearShort}`;
            const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()];

            let relativeFolder = trackingNumber;
            if (settings.folderStructure === 'date') relativeFolder = `${dateStr}/${trackingNumber}`;
            else if (settings.folderStructure === 'daydate') relativeFolder = `${dayName} ${dateStr}/${trackingNumber}`;

            (window as any).electron.ipcRenderer.invoke('save-file', {
                buffer, trackingNumber, relativeFolder, ext,
                fileNameBase: `${trackingNumber}_${day}${month}${yearShort}_${now.toTimeString().split(' ')[0].replace(/:/g, '')}`
            });
        };

        mr.start(1000);
        setRecording(true);
        onRecordingChange?.(true);
        // Fix #9: Use Web Audio API to generate beep — the hardcoded base64 was truncated and silently failed
        if (settings.audioFeedback) {
            try {
                const audioCtx = new AudioContext();
                const oscillator = audioCtx.createOscillator();
                const gainNode = audioCtx.createGain();
                oscillator.connect(gainNode);
                gainNode.connect(audioCtx.destination);
                oscillator.frequency.value = 880;
                gainNode.gain.setValueAtTime(0.4, audioCtx.currentTime);
                gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.15);
                oscillator.start(audioCtx.currentTime);
                oscillator.stop(audioCtx.currentTime + 0.15);
            } catch (e) {
                console.log('Audio feedback failed:', e);
            }
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && recording) {
            mediaRecorderRef.current.stop();
        }
    };

    // Fix #10: Remove `elapsed` from deps — it was causing a new interval every second (stale closure).
    // Use functional setElapsed to get the latest value for the max duration check.
    useEffect(() => {
        if (!recording) return;
        const int = setInterval(() => {
            setElapsed(prev => {
                const next = prev + 1;
                elapsedRef.current = next;
                if (next >= settings.maxDuration) stopRecording();
                return next;
            });
        }, 1000);
        return () => clearInterval(int);
    }, [recording, settings.maxDuration]);

    // Hotkey listener
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            console.log("Hotkey Check:", e.code, "vs", settings.hotkeyStop);
            if (recording) {
                if (e.code === settings.hotkeyStop) {
                    e.preventDefault();
                    stopRecording();
                }
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [recording, settings.hotkeyStop]);

    // Helper to display readable key name
    const getReadableKey = (code: string) => {
        const map: Record<string, string> = {
            'Space': 'Spacebar',
            'KeyA': 'A', 'KeyB': 'B', 'KeyC': 'C', 'KeyD': 'D', 'KeyE': 'E',
            'KeyF': 'F', 'KeyG': 'G', 'KeyH': 'H', 'KeyI': 'I', 'KeyJ': 'J',
            'KeyK': 'K', 'KeyL': 'L', 'KeyM': 'M', 'KeyN': 'N', 'KeyO': 'O',
            'KeyP': 'P', 'KeyQ': 'Q', 'KeyR': 'R', 'KeyS': 'S', 'KeyT': 'T',
            'KeyU': 'U', 'KeyV': 'V', 'KeyW': 'W', 'KeyX': 'X', 'KeyY': 'Y', 'KeyZ': 'Z',
            'Digit1': '1', 'Digit2': '2', 'Digit3': '3', 'Digit4': '4', 'Digit5': '5',
            'Digit6': '6', 'Digit7': '7', 'Digit8': '8', 'Digit9': '9', 'Digit0': '0',
            'F1': 'F1', 'F2': 'F2', 'F3': 'F3', 'F4': 'F4', 'F5': 'F5', 'F6': 'F6',
            'F7': 'F7', 'F8': 'F8', 'F9': 'F9', 'F10': 'F10', 'F11': 'F11', 'F12': 'F12',
            'Escape': 'Esc', 'Enter': 'Enter', 'Backspace': 'Backspace',
        };
        return map[code] || code;
    };

    const fmtElapsed = (() => {
        const m = Math.floor(elapsed / 60);
        const s = elapsed % 60;
        return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
    })();

    return (
        <div style={{ position: 'relative', width: '100%', height: '100%', background: '#000', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            className="group">
            <video ref={videoRef} style={{ display: 'none' }} muted playsInline />

            {/* 16:9 canvas container — outline shows the recording frame (UI only, not recorded) */}
            <div style={{
                position: 'relative', maxWidth: '100%', maxHeight: '100%', aspectRatio: '16/9',
                outline: recording
                    ? '2px solid rgba(229,53,53,0.5)'
                    : '2px solid rgba(255,255,255,0.07)',
                outlineOffset: '2px',
                transition: 'outline-color 0.3s ease',
            }}>
                <canvas ref={canvasRef} width={1280} height={720} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            </div>

            {/* STOP button — only shown when recording */}
            {recording && (
            <div style={{
                position: 'absolute',
                bottom: 28,
                left: '50%',
                transform: 'translateX(-50%)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                zIndex: 60,
                opacity: 0,
                transition: 'opacity 0.25s ease',
            }}
                className="group-hover:!opacity-100"
            >
                {(
                    <button
                        onClick={stopRecording}
                        style={{
                            display: 'flex', alignItems: 'center', gap: 10,
                            background: 'rgba(10,10,15,0.85)',
                            border: '1px solid var(--red-border)',
                            borderRadius: 100,
                            padding: '10px 22px',
                            cursor: 'pointer',
                            backdropFilter: 'blur(12px)',
                            boxShadow: '0 0 24px var(--red-glow)',
                            transition: 'all 0.2s ease',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(229,53,53,0.12)'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(10,10,15,0.85)'; }}
                    >
                        <div style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--text-primary)', flexShrink: 0 }} />
                        <span style={{ fontFamily: 'var(--font-label)', fontSize: 14, fontWeight: 700, letterSpacing: '0.14em', color: 'var(--text-primary)' }}>
                            STOP
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-secondary)', letterSpacing: '0.04em' }}>
                            {getReadableKey(settings.hotkeyStop)}
                        </span>
                        <div style={{ width: 1, height: 14, background: 'var(--border-bright)' }} />
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 500, color: 'var(--red)', letterSpacing: '0.04em' }}>
                            {fmtElapsed}
                        </span>
                    </button>
                )}
            </div>
            )}
        </div>
    );
}
