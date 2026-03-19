import { useEffect, useRef, useState } from 'react';
import { Recorder } from './components/Recorder';
import { SettingsModal } from './components/Settings';
import { useBarcodeScanner } from './services/BarcodeScanner';
import { Settings } from './types';
import { SlidersHorizontal } from 'lucide-react';

// ── Status config ──────────────────────────────────────────────────────────
type AppStatus = 'IDLE' | 'FETCHING' | 'READY_TO_RECORD' | 'FETCH_FAILED' | 'RECORDING';

const STATUS: Record<AppStatus, { label: string; dot: string; pulse?: boolean; dim?: boolean }> = {
    IDLE:            { label: 'STANDBY',    dot: '#2e2e3a', dim: true },
    FETCHING:        { label: 'SEARCHING',  dot: '#f59e0b', pulse: true },
    READY_TO_RECORD: { label: 'READY',      dot: '#10d97c' },
    FETCH_FAILED:    { label: 'NOT FOUND',  dot: '#e53535' },
    RECORDING:       { label: 'REC',        dot: '#e53535', pulse: true },
};

// ── Separator ──────────────────────────────────────────────────────────────
function Sep() {
    return <div style={{ width: 1, height: 18, background: 'var(--border-bright)', flexShrink: 0 }} />;
}

// ── App ────────────────────────────────────────────────────────────────────
function App(): JSX.Element {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [cancelSignal, setCancelSignal] = useState(0);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [currentTracking, setCurrentTracking] = useState('');
    const [productInfo, setProductInfo] = useState<{ name: string; image: string | null; items?: { sku: string; qty: number; image?: string | null }[] }>({ name: '', image: null });
    const [status, setStatus] = useState<AppStatus>('IDLE');
    const [itemsExpanded, setItemsExpanded] = useState(false);
    const [updateInfo, setUpdateInfo] = useState<{ version?: string } | null>(null);
    const [updateState, setUpdateState] = useState<'available' | 'downloading' | 'ready' | null>(null);
    const [downloadProgress, setDownloadProgress] = useState(0);

    // Refs for ws-message handler (avoid stale closures)
    const currentTrackingRef = useRef('');
    const statusRef = useRef<AppStatus>('IDLE');
    useEffect(() => { currentTrackingRef.current = currentTracking; }, [currentTracking]);
    useEffect(() => { statusRef.current = status; }, [status]);

    const [settings, setSettings] = useState<Settings>({
        savePath: 'D:\\RNP',
        hotkeyStop: 'Space',
        maxDuration: 120,
        minDuration: 5,
        audioFeedback: true,
        showMilliseconds: true,
        scrollingNews: false,
        productInfo: true,
        productImage: true,
        floatingLogo: false,
        floatingLogoPath: '',
        cameraDeviceId: '',
        folderStructure: 'none',
        overlayLayout: {},
        productPosition: 'bottom-left',
        overlayScale: 1.0,
        overlayOffsetY: 0,
        borderWidth: 5,
        flashSpeed: 'normal',
        overlayDuration: 5,
        hotkeyCancel: 'Escape',
        uiScale: 1.0,
    });

    // Apply UI scale
    useEffect(() => {
        document.documentElement.style.zoom = String(settings.uiScale || 1.0);
    }, [settings.uiScale]);

    // Auto-updater events from main process
    useEffect(() => {
        // @ts-ignore
        const ipc = window.electron.ipcRenderer;
        const onAvailable = (_: any, info: any) => { setUpdateInfo(info); setUpdateState('available'); };
        const onProgress  = (_: any, p: any)    => { setUpdateState('downloading'); setDownloadProgress(Math.round(p.percent || 0)); };
        const onDownloaded = (_: any, info: any) => { setUpdateInfo(info); setUpdateState('ready'); };
        ipc.on('updater:update-available', onAvailable);
        ipc.on('updater:download-progress', onProgress);
        ipc.on('updater:update-downloaded', onDownloaded);
        return () => {
            ipc.removeListener('updater:update-available', onAvailable);
            ipc.removeListener('updater:download-progress', onProgress);
            ipc.removeListener('updater:update-downloaded', onDownloaded);
        };
    }, []);

    // Load settings + devices
    useEffect(() => {
        (async () => {
            // @ts-ignore
            if (window.electron) {
                // @ts-ignore
                const saved = await window.electron.ipcRenderer.invoke('get-settings');
                if (saved) setSettings(prev => ({ ...prev, ...saved }));
            }
            const devs = await navigator.mediaDevices.enumerateDevices();
            setDevices(devs.filter(d => d.kind === 'videoinput'));
        })();
    }, []);

    // WebSocket messages from extension
    useEffect(() => {
        const handler = (_event: any, data: any) => {
            if (data.type === 'CONNECTED') {
                // Extension SW reconnected (MV3 SW gets killed ~30s after inactivity, drops WS)
                // If we have a pending lookup, resend it
                if (statusRef.current === 'FETCHING' && currentTrackingRef.current) {
                    // @ts-ignore
                    window.electron.ipcRenderer.send('send-to-extension', { type: 'LOOKUP', trackingNumber: currentTrackingRef.current });
                }
                return;
            }
            if (data.trackingNumber) {
                setProductInfo({
                    name: data.rawText || data.error || 'Unknown',
                    image: data.image || null,
                    items: data.items || [],
                });
                setStatus(data.found ? 'READY_TO_RECORD' : 'FETCH_FAILED');
            }
        };
        // @ts-ignore
        window.electron.ipcRenderer.on('ws-message', handler);
        // @ts-ignore
        return () => window.electron.ipcRenderer.removeListener('ws-message', handler);
    }, []);

    // Barcode scanner
    useBarcodeScanner((code) => {
        if (status === 'RECORDING') return;
        setCurrentTracking(code);
        setStatus('FETCHING');
        setProductInfo({ name: 'Searching…', image: null, items: [] });
        // @ts-ignore
        window.electron.ipcRenderer.send('send-to-extension', { type: 'LOOKUP', trackingNumber: code });
    });

    // Cancel all — stop recording + abort any pending lookup
    const cancelAll = () => {
        setCancelSignal(prev => prev + 1);
        setCurrentTracking('');
        setStatus('IDLE');
        setProductInfo({ name: '', image: null, items: [] });
    };

    // Cancel hotkey listener
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.code === settings.hotkeyCancel) {
                e.preventDefault();
                cancelAll();
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings.hotkeyCancel]);

    // Items expand toggle — I key
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.code === 'KeyI' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                setItemsExpanded(prev => !prev);
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, []);

    const handleSettingsSave = (newSettings: Settings) => {
        setSettings(newSettings);
        // @ts-ignore
        Object.entries(newSettings).forEach(([k, v]) => {
            // @ts-ignore
            window.electron.ipcRenderer.invoke('set-setting', k, v);
        });
        setSettingsOpen(false);
    };

    const handleRecordingChange = (isRecording: boolean) => {
        setStatus(isRecording ? 'RECORDING' : 'IDLE');
    };

    const cfg = STATUS[status];
    const hasProduct = !!productInfo.name && status !== 'IDLE';

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: 'var(--bg-base)', overflow: 'hidden', position: 'relative' }}>

            {/* ── Titlebar ─────────────────────────────────────────────── */}
            <header style={{
                height: 44,
                flexShrink: 0,
                background: 'var(--bg-surface)',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                padding: '0 14px',
                gap: 12,
            }}>
                {/* Brand */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <div style={{
                        width: 8, height: 8, borderRadius: '50%',
                        background: status === 'RECORDING' ? 'var(--red)' : 'var(--accent)',
                        ...(cfg.pulse ? { animation: 'dot-blink 1s ease-in-out infinite' } : {}),
                        flexShrink: 0,
                    }} />
                    <span style={{
                        fontFamily: 'var(--font-label)',
                        fontSize: 16, fontWeight: 700,
                        letterSpacing: '0.18em',
                        color: 'var(--text-primary)',
                    }}>
                        REC<span style={{ color: 'var(--accent)' }}>N</span>PACK
                    </span>
                </div>

                <Sep />

                {/* Status pill */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <div style={{
                        width: 5, height: 5, borderRadius: '50%',
                        background: cfg.dot, flexShrink: 0,
                        ...(cfg.pulse ? { animation: 'dot-blink 1s ease-in-out infinite' } : {}),
                    }} />
                    <span style={{
                        fontFamily: 'var(--font-label)',
                        fontSize: 12, fontWeight: 600,
                        letterSpacing: '0.14em',
                        color: cfg.dim ? 'var(--text-secondary)' : 'var(--text-primary)',
                    }}>
                        {cfg.label}
                    </span>
                </div>

                {/* AWB tag */}
                {currentTracking && (
                    <>
                        <Sep />
                        <span style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            color: 'var(--accent)',
                            background: 'var(--accent-dim)',
                            border: '1px solid var(--accent-border)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '2px 8px',
                            letterSpacing: '0.04em',
                            flexShrink: 0,
                        }}>
                            {currentTracking}
                        </span>
                    </>
                )}

                <div style={{ flex: 1 }} />

                {/* Cancel button — shown when something is active */}
                {status !== 'IDLE' && (
                    <>
                        <Sep />
                        <button
                            onClick={cancelAll}
                            title={`Cancel (${settings.hotkeyCancel})`}
                            style={{
                                background: 'transparent',
                                border: '1px solid var(--red-border)',
                                borderRadius: 'var(--radius-sm)',
                                padding: '5px 10px',
                                cursor: 'pointer',
                                color: 'var(--red)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                transition: 'all 0.15s',
                            }}
                            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(229,53,53,0.1)'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                        >
                            <span style={{ fontFamily: 'var(--font-label)', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em' }}>CANCEL</span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-secondary)' }}>{settings.hotkeyCancel}</span>
                        </button>
                    </>
                )}

                {/* Auto-updater badge */}
                {updateState && (
                    <>
                        <Sep />
                        <button
                            onClick={() => {
                                // @ts-ignore
                                const ipc = window.electron.ipcRenderer;
                                if (updateState === 'available') ipc.invoke('updater:download');
                                if (updateState === 'ready')     ipc.invoke('updater:install');
                            }}
                            disabled={updateState === 'downloading'}
                            title={updateState === 'ready' ? 'Click to restart and install' : updateState === 'downloading' ? `Downloading… ${downloadProgress}%` : `Update available: v${updateInfo?.version}`}
                            style={{
                                background: 'rgba(16,217,124,0.1)',
                                border: '1px solid rgba(16,217,124,0.35)',
                                borderRadius: 'var(--radius-sm)',
                                padding: '4px 10px',
                                cursor: updateState === 'downloading' ? 'default' : 'pointer',
                                display: 'flex', alignItems: 'center', gap: 6,
                                opacity: updateState === 'downloading' ? 0.7 : 1,
                                ...(updateState === 'available' ? { animation: 'dot-blink 2s ease-in-out infinite' } : {}),
                            }}
                        >
                            <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--green)', flexShrink: 0 }} />
                            <span style={{ fontFamily: 'var(--font-label)', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--green)' }}>
                                {updateState === 'available'   && `UPDATE v${updateInfo?.version}`}
                                {updateState === 'downloading' && `DOWNLOADING ${downloadProgress}%`}
                                {updateState === 'ready'       && 'RESTART TO UPDATE'}
                            </span>
                        </button>
                    </>
                )}

                {/* Hotkey + Settings */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        color: 'var(--text-secondary)',
                        letterSpacing: '0.04em',
                    }}>
                        STOP: <span style={{ color: 'var(--text-primary)' }}>{settings.hotkeyStop}</span>
                    </span>

                    <button
                        onClick={() => setSettingsOpen(true)}
                        title="Settings"
                        style={{
                            background: 'transparent',
                            border: '1px solid var(--border-bright)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '5px 7px',
                            cursor: 'pointer',
                            color: 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            transition: 'background 0.15s, color 0.15s, border-color 0.15s',
                        }}
                        onMouseEnter={e => {
                            const el = e.currentTarget;
                            el.style.background = 'var(--bg-elevated)';
                            el.style.color = 'var(--accent)';
                            el.style.borderColor = 'var(--accent-border)';
                        }}
                        onMouseLeave={e => {
                            const el = e.currentTarget;
                            el.style.background = 'transparent';
                            el.style.color = 'var(--text-secondary)';
                            el.style.borderColor = 'var(--border-bright)';
                        }}
                    >
                        <SlidersHorizontal size={14} />
                    </button>
                </div>
            </header>

            {/* ── Camera ───────────────────────────────────────────────── */}
            <main style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#000', minHeight: 0 }}>
                <Recorder
                    settings={settings}
                    trackingNumber={currentTracking}
                    productInfo={productInfo}
                    onRecordingChange={handleRecordingChange}
                    autoRecord={status === 'READY_TO_RECORD'}
                    onStop={() => {
                        setCurrentTracking('');
                        setStatus('IDLE');
                        setProductInfo({ name: '', image: null, items: [] });
                    }}
                    cancelSignal={cancelSignal}
                    onBarcodeScan={(code) => {
                        if (status === 'RECORDING') return;
                        setCurrentTracking(code);
                        setStatus('FETCHING');
                        setProductInfo({ name: 'Searching…', image: null, items: [] });
                        // @ts-ignore
                        window.electron.ipcRenderer.send('send-to-extension', { type: 'LOOKUP', trackingNumber: code });
                    }}
                />
            </main>

            {/* ── Items Expanded Panel ─────────────────────────────────── */}
            {itemsExpanded && productInfo.items && productInfo.items.length > 0 && (
                <div style={{
                    position: 'absolute',
                    bottom: 58,
                    left: 0,
                    width: 260,
                    background: 'rgba(8,8,12,0.95)',
                    border: '1px solid var(--border-bright)',
                    borderBottom: 'none',
                    borderLeft: 'none',
                    borderRadius: '0 8px 0 0',
                    boxShadow: '4px -4px 20px rgba(0,0,0,0.5)',
                    zIndex: 100,
                    overflow: 'hidden',
                }}>
                    <div style={{ padding: '8px 12px 6px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontFamily: 'var(--font-label)', fontSize: 10, color: 'var(--accent)', letterSpacing: '0.12em' }}>
                            ITEMS ({productInfo.items.length})
                        </span>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)' }}>[I] to close</span>
                    </div>
                    <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                        {productInfo.items.map((item, idx) => (
                            <div key={idx} style={{
                                display: 'flex', alignItems: 'center', gap: 10,
                                padding: '8px 12px',
                                borderBottom: '1px solid rgba(255,255,255,0.04)',
                            }}>
                                <div style={{ width: 36, height: 36, borderRadius: 6, overflow: 'hidden', flexShrink: 0, background: 'var(--bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {item.image
                                        ? <img src={item.image} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        : <span style={{ fontSize: 16 }}>📦</span>
                                    }
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {item.sku || 'Unknown'}
                                    </div>
                                    <div style={{ fontFamily: 'var(--font-label)', fontSize: 10, color: 'var(--accent)', marginTop: 2, letterSpacing: '0.06em' }}>
                                        ×{item.qty}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ── Product Strip ─────────────────────────────────────────── */}
            <footer style={{
                height: 58,
                flexShrink: 0,
                background: 'var(--bg-surface)',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                padding: '0 14px',
                gap: 12,
            }}>
                {/* Thumbnail */}
                <div style={{
                    width: 36, height: 36,
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-bright)',
                    overflow: 'hidden',
                    flexShrink: 0,
                    background: 'var(--bg-elevated)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                    {productInfo.image
                        ? <img src={productInfo.image} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <span style={{ fontSize: 16, opacity: status === 'IDLE' ? 0.2 : 0.6 }}>
                            {status === 'FETCHING' ? '⏳' : status === 'FETCH_FAILED' ? '✕' : '📦'}
                          </span>
                    }
                </div>

                {/* Items expand toggle */}
                {productInfo.items && productInfo.items.length > 0 && (
                    <button
                        onClick={() => setItemsExpanded(prev => !prev)}
                        title="Expand items [I]"
                        style={{
                            flexShrink: 0,
                            background: itemsExpanded ? 'var(--accent-dim)' : 'transparent',
                            border: `1px solid ${itemsExpanded ? 'var(--accent-border)' : 'var(--border-bright)'}`,
                            borderRadius: 'var(--radius-sm)',
                            padding: '3px 7px',
                            cursor: 'pointer',
                            color: itemsExpanded ? 'var(--accent)' : 'var(--text-secondary)',
                            fontFamily: 'var(--font-label)',
                            fontSize: 10,
                            letterSpacing: '0.1em',
                            transition: 'all 0.15s',
                        }}
                    >
                        LIST [I]
                    </button>
                )}

                {/* Product name / hint */}
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        fontWeight: 500,
                        color: hasProduct ? 'var(--text-primary)' : 'var(--text-dim)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        ...(hasProduct ? { animation: 'fade-up 0.2s ease both' } : {}),
                    }}>
                        {hasProduct ? productInfo.name : 'Scan a parcel to begin'}
                    </div>
                    {currentTracking && (
                        <div style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10,
                            color: 'var(--text-secondary)',
                            marginTop: 2,
                            letterSpacing: '0.03em',
                        }}>
                            {currentTracking}
                        </div>
                    )}
                </div>

                <Sep />

                {/* Save path indicator */}
                <div style={{ flexShrink: 0, textAlign: 'right' }}>
                    <div style={{ fontFamily: 'var(--font-label)', fontSize: 10, color: 'var(--text-dim)', letterSpacing: '0.1em' }}>SAVE PATH</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-secondary)', marginTop: 1 }}>
                        {settings.savePath}
                    </div>
                </div>
            </footer>

            {/* ── Settings modal ────────────────────────────────────────── */}
            {settingsOpen && (
                <SettingsModal
                    settings={settings}
                    onSave={handleSettingsSave}
                    onClose={() => setSettingsOpen(false)}
                    devices={devices}
                    onTestTracking={(code) => {
                        setCurrentTracking(code);
                        setStatus('FETCHING');
                        setProductInfo({ name: 'Searching…', image: null, items: [] });
                        // @ts-ignore
                        window.electron.ipcRenderer.send('send-to-extension', { type: 'LOOKUP', trackingNumber: code });
                    }}
                />
            )}
        </div>
    );
}

export default App;
