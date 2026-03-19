import { useState, useRef, useEffect } from 'react';
import Draggable from 'react-draggable';
import { Settings, FolderStructure } from '../types';
import { X, FolderOpen, Monitor, Layers, Sliders, Image as ImageIcon, TestTube, GripHorizontal, Puzzle, Copy, Check } from 'lucide-react';

interface Props {
    settings: Settings;
    onSave: (newSettings: Settings) => void;
    onClose: () => void;
    devices: MediaDeviceInfo[];
    onTestTracking: (code: string) => void;
}

const getReadableKey = (code: string) => {
    if (code === 'Listening...') return 'Press any key...';
    const map: Record<string, string> = {
        'Space': 'Spacebar', 'Backquote': '` (Backtick)',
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
        'ArrowUp': '↑', 'ArrowDown': '↓', 'ArrowLeft': '←', 'ArrowRight': '→',
    };
    return map[code] || code;
};

// ── Shared sub-components ────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ fontFamily: 'var(--font-label)', fontSize: 10, fontWeight: 600, letterSpacing: '0.14em', color: 'var(--text-secondary)', marginBottom: 8 }}>
            {children}
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <SectionLabel>{label}</SectionLabel>
            {children}
        </div>
    );
}

const inputStyle: React.CSSProperties = {
    width: '100%',
    background: 'var(--bg-input)',
    border: '1px solid var(--border-bright)',
    borderRadius: 'var(--radius-sm)',
    padding: '9px 12px',
    fontFamily: 'var(--font-mono)',
    fontSize: 12,
    color: 'var(--text-primary)',
    outline: 'none',
    transition: 'border-color 0.15s',
};

const selectStyle: React.CSSProperties = {
    ...inputStyle,
    cursor: 'pointer',
    appearance: 'none' as any,
    WebkitAppearance: 'none' as any,
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%236b6b80' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 10px center',
    paddingRight: 28,
};

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
    return (
        <label style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 12px',
            background: checked ? 'var(--accent-dim)' : 'var(--bg-elevated)',
            border: `1px solid ${checked ? 'var(--accent-border)' : 'var(--border-bright)'}`,
            borderRadius: 'var(--radius-sm)',
            cursor: 'pointer',
            transition: 'all 0.15s',
        }}>
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: checked ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{label}</span>
            <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
        </label>
    );
}

// ── Main Modal ───────────────────────────────────────────────────────────────

export function SettingsModal({ settings, onSave, onClose, devices, onTestTracking }: Props) {
    const [formData, setFormData] = useState<Settings>({ ...settings });
    const [activeTab, setActiveTab] = useState<'general' | 'overlay' | 'camera' | 'extension'>('general');
    const [testCode, setTestCode] = useState('');
    const [isListening, setIsListening] = useState<false | 'stop' | 'cancel'>(false);
    const [extPath, setExtPath] = useState('');
    const [copied, setCopied] = useState(false);
    const nodeRef = useRef(null);
    const capturedKeyRef = useRef<string | null>(null);

    useEffect(() => {
        // @ts-ignore
        window.electron.ipcRenderer.invoke('get-extension-path').then((p: string) => setExtPath(p));
    }, []);

    function handleChange(key: keyof Settings, value: any) {
        setFormData(prev => ({ ...prev, [key]: value }));
    }

    async function handleBrowse() {
        // @ts-ignore
        const path = await window.electron.ipcRenderer.invoke('select-folder');
        if (path) handleChange('savePath', path);
    }

    async function handleBrowseLogo() {
        // @ts-ignore
        const path = await window.electron.ipcRenderer.invoke('select-file');
        if (path) handleChange('floatingLogoPath', path);
    }

    const startListening = () => {
        capturedKeyRef.current = null;
        setIsListening('stop');
    };

    const handleHotkeyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (isListening !== 'stop') return;
        e.preventDefault();
        e.stopPropagation();
        if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
        const newKey = e.code;
        capturedKeyRef.current = newKey;
        setFormData(prev => ({ ...prev, hotkeyStop: newKey }));
        setIsListening(false);
        (e.target as HTMLInputElement).blur();
    };

    const handleHotkeyBlur = () => {
        if (isListening === 'stop' && !capturedKeyRef.current) {
            setFormData(prev => ({ ...prev, hotkeyStop: settings.hotkeyStop }));
        }
        if (isListening === 'stop') setIsListening(false);
    };

    const handleSave = () => onSave(formData);

    // Tab button
    const Tab = ({ id, icon: Icon, label }: { id: 'general' | 'overlay' | 'camera' | 'extension'; icon: any; label: string }) => {
        const active = activeTab === id;
        return (
            <button
                onClick={() => setActiveTab(id)}
                style={{
                    display: 'flex', alignItems: 'center', gap: 8,
                    width: '100%', padding: '9px 12px',
                    background: active ? 'var(--accent-dim)' : 'transparent',
                    border: `1px solid ${active ? 'var(--accent-border)' : 'transparent'}`,
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer',
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    fontFamily: 'var(--font-label)',
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: '0.12em',
                    transition: 'all 0.15s',
                    textAlign: 'left',
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'var(--bg-elevated)'; }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent'; }}
            >
                <Icon size={14} />
                {label}
            </button>
        );
    };

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <Draggable handle=".drag-handle" nodeRef={nodeRef}>
                <div ref={nodeRef} style={{
                    width: 680,
                    height: '80vh',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-bright)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: '0 32px 80px rgba(0,0,0,0.7), 0 0 0 1px rgba(255,255,255,0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    pointerEvents: 'auto',
                }}>

                    {/* Header */}
                    <div className="drag-handle" style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        padding: '14px 18px',
                        background: 'var(--bg-elevated)',
                        borderBottom: '1px solid var(--border)',
                        cursor: 'grab',
                        flexShrink: 0,
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <GripHorizontal size={14} color="var(--text-dim)" />
                            <span style={{ fontFamily: 'var(--font-label)', fontSize: 15, fontWeight: 700, letterSpacing: '0.18em', color: 'var(--text-primary)' }}>
                                SETTINGS
                            </span>
                        </div>
                        <button
                            onClick={onClose}
                            style={{ background: 'transparent', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)', padding: '4px 6px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', transition: 'all 0.15s' }}
                            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-panel)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                        >
                            <X size={14} />
                        </button>
                    </div>

                    {/* Body */}
                    <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

                        {/* Sidebar */}
                        <div style={{ width: 160, background: 'var(--bg-base)', borderRight: '1px solid var(--border)', padding: 12, display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
                            <Tab id="general" icon={Sliders} label="GENERAL" />
                            <Tab id="camera" icon={Monitor} label="CAMERA" />
                            <Tab id="overlay" icon={Layers} label="OVERLAY" />
                            <Tab id="extension" icon={Puzzle} label="EXTENSION" />
                        </div>

                        {/* Content */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>

                            {/* ── GENERAL ── */}
                            {activeTab === 'general' && (<>

                                {/* Test Connection */}
                                <div style={{ padding: '14px 16px', background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                        <TestTube size={13} color="var(--accent)" />
                                        <span style={{ fontFamily: 'var(--font-label)', fontSize: 11, fontWeight: 600, letterSpacing: '0.12em', color: 'var(--accent)' }}>TEST BIGSELLER</span>
                                    </div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type="text"
                                            placeholder="Enter tracking number..."
                                            value={testCode}
                                            onChange={e => setTestCode(e.target.value)}
                                            style={{ ...inputStyle, flex: 1 }}
                                            onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        />
                                        <button
                                            onClick={() => onTestTracking(testCode)}
                                            style={{ background: 'var(--accent)', border: 'none', borderRadius: 'var(--radius-sm)', padding: '0 14px', cursor: 'pointer', fontFamily: 'var(--font-label)', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', color: '#000', flexShrink: 0, transition: 'opacity 0.15s' }}
                                            onMouseEnter={e => { e.currentTarget.style.opacity = '0.85'; }}
                                            onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
                                        >
                                            TEST
                                        </button>
                                    </div>
                                </div>

                                {/* Save Path */}
                                <Field label="SAVE RECORDINGS TO">
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type="text"
                                            value={formData.savePath}
                                            onChange={e => handleChange('savePath', e.target.value)}
                                            style={{ ...inputStyle, flex: 1 }}
                                            onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        />
                                        <button
                                            onClick={handleBrowse}
                                            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)', padding: '0 12px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', transition: 'all 0.15s', flexShrink: 0 }}
                                            onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent)'; e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        >
                                            <FolderOpen size={15} />
                                        </button>
                                    </div>
                                </Field>

                                {/* Duration */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                    <Field label="MIN DURATION (s)">
                                        <input
                                            type="number" min="1" max="60"
                                            value={formData.minDuration}
                                            onChange={e => handleChange('minDuration', parseInt(e.target.value) || 1)}
                                            style={inputStyle}
                                            onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        />
                                    </Field>
                                    <Field label="MAX DURATION (s)">
                                        <input
                                            type="number" min="30" max="7200"
                                            value={formData.maxDuration}
                                            onChange={e => handleChange('maxDuration', parseInt(e.target.value) || 30)}
                                            style={inputStyle}
                                            onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        />
                                    </Field>
                                </div>

                                {/* Folder structure */}
                                <Field label="FOLDER ORGANIZATION">
                                    <select
                                        value={formData.folderStructure}
                                        onChange={e => handleChange('folderStructure', e.target.value as FolderStructure)}
                                        style={selectStyle}
                                        onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                        onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                    >
                                        <option value="none">Standard — Root / Tracking / File.mp4</option>
                                        <option value="date">Date — Root / DD-MM-YY / Tracking / ...</option>
                                        <option value="daydate">Day Date — Root / Day DD-MM-YY / Tracking / ...</option>
                                    </select>
                                </Field>

                                {/* Hotkey */}
                                <Field label="STOP RECORDING HOTKEY">
                                    <div style={{ position: 'relative' }}>
                                        <input
                                            type="text"
                                            readOnly
                                            value={isListening === 'stop' ? 'Press any key...' : getReadableKey(formData.hotkeyStop)}
                                            onClick={startListening}
                                            onKeyDown={handleHotkeyKeyDown}
                                            onBlur={handleHotkeyBlur}
                                            style={{
                                                ...inputStyle,
                                                textAlign: 'center',
                                                cursor: 'pointer',
                                                letterSpacing: '0.1em',
                                                borderColor: isListening === 'stop' ? 'var(--accent)' : 'var(--border-bright)',
                                                color: isListening === 'stop' ? 'var(--accent)' : 'var(--text-primary)',
                                                animation: isListening === 'stop' ? 'dot-blink 1s ease-in-out infinite' : 'none',
                                            }}
                                        />
                                    </div>
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', marginTop: 6, textAlign: 'center' }}>
                                        Click box → press key → Save Changes
                                    </div>
                                </Field>

                                {/* Cancel Hotkey */}
                                <Field label="CANCEL / ABORT HOTKEY">
                                    <div style={{ position: 'relative' }}>
                                        <input
                                            type="text"
                                            readOnly
                                            value={isListening === 'cancel' ? 'Press any key...' : getReadableKey(formData.hotkeyCancel || 'Escape')}
                                            onClick={() => { capturedKeyRef.current = null; setIsListening('cancel'); }}
                                            onKeyDown={e => {
                                                if (isListening !== 'cancel') return;
                                                e.preventDefault(); e.stopPropagation();
                                                if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
                                                capturedKeyRef.current = e.code;
                                                setFormData(prev => ({ ...prev, hotkeyCancel: e.code }));
                                                setIsListening(false);
                                                (e.target as HTMLInputElement).blur();
                                            }}
                                            onBlur={() => { if (isListening === 'cancel') setIsListening(false); }}
                                            style={{
                                                ...inputStyle,
                                                textAlign: 'center',
                                                cursor: 'pointer',
                                                letterSpacing: '0.1em',
                                                borderColor: isListening === 'cancel' ? 'var(--accent)' : 'var(--border-bright)',
                                                color: isListening === 'cancel' ? 'var(--accent)' : 'var(--text-primary)',
                                                animation: isListening === 'cancel' ? 'dot-blink 1s ease-in-out infinite' : 'none',
                                            }}
                                        />
                                    </div>
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', marginTop: 6, textAlign: 'center' }}>
                                        Stops recording + clears scan. Click → press key → Save
                                    </div>
                                </Field>

                                {/* UI Scale */}
                                <Field label="UI SCALE">
                                    <select
                                        value={formData.uiScale ?? 1.0}
                                        onChange={e => handleChange('uiScale', parseFloat(e.target.value))}
                                        style={selectStyle}
                                        onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                        onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                    >
                                        <option value={0.70}>70% — Very Small</option>
                                        <option value={0.80}>80% — Small</option>
                                        <option value={0.90}>90% — Compact</option>
                                        <option value={1.00}>100% — Default</option>
                                        <option value={1.10}>110% — Large</option>
                                        <option value={1.25}>125% — Extra Large</option>
                                    </select>
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', marginTop: 4 }}>
                                        Resizes the entire app UI. Takes effect immediately on save.
                                    </div>
                                </Field>

                                {/* Audio Feedback */}
                                <ToggleRow label="Audio Feedback (Beep on start)" checked={formData.audioFeedback} onChange={v => handleChange('audioFeedback', v)} />

                            </>)}

                            {/* ── CAMERA ── */}
                            {activeTab === 'camera' && (<>

                                <Field label="SELECT CAMERA">
                                    <select
                                        value={formData.cameraDeviceId}
                                        onChange={e => handleChange('cameraDeviceId', e.target.value)}
                                        style={selectStyle}
                                        onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                        onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                    >
                                        {devices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || d.deviceId}</option>)}
                                    </select>
                                </Field>

                                <div style={{ padding: '12px 14px', background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)' }}>
                                    <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--text-secondary)' }}>
                                        Higher resolutions are selected automatically when available.
                                    </span>
                                </div>

                            </>)}

                            {/* ── OVERLAY ── */}
                            {activeTab === 'overlay' && (<>

                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                    <ToggleRow label="Show Product Name" checked={formData.productInfo} onChange={v => handleChange('productInfo', v)} />
                                    <ToggleRow label="Show Milliseconds" checked={formData.showMilliseconds} onChange={v => handleChange('showMilliseconds', v)} />
                                    <ToggleRow label="Floating Logo (DVD)" checked={formData.floatingLogo} onChange={v => handleChange('floatingLogo', v)} />
                                </div>

                                {/* Logo path */}
                                {formData.floatingLogo && (
                                    <Field label="LOGO IMAGE PATH">
                                        <div style={{ display: 'flex', gap: 8 }}>
                                            <input
                                                type="text"
                                                readOnly
                                                placeholder="Select image file..."
                                                value={formData.floatingLogoPath}
                                                style={{ ...inputStyle, flex: 1 }}
                                            />
                                            <button
                                                onClick={handleBrowseLogo}
                                                style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)', padding: '0 12px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', flexShrink: 0, transition: 'all 0.15s' }}
                                                onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent)'; e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                                onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                            >
                                                <ImageIcon size={15} />
                                            </button>
                                        </div>
                                    </Field>
                                )}

                                {/* Product position */}
                                <Field label="PRODUCT NAME POSITION">
                                    <select
                                        value={formData.productPosition || 'bottom-left'}
                                        onChange={e => handleChange('productPosition', e.target.value)}
                                        style={selectStyle}
                                        onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                        onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                    >
                                        <option value="top-left">Top Left</option>
                                        <option value="top-right">Top Right</option>
                                        <option value="bottom-left">Bottom Left</option>
                                        <option value="bottom-right">Bottom Right</option>
                                    </select>
                                </Field>

                                {/* Overlay duration */}
                                <Field label="ITEMS PANEL DURATION IN REC (seconds)">
                                    <input
                                        type="number" min="0" max="30"
                                        value={formData.overlayDuration ?? 5}
                                        onChange={e => handleChange('overlayDuration', parseInt(e.target.value) || 0)}
                                        style={inputStyle}
                                        onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                        onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                    />
                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-dim)', marginTop: 4 }}>
                                        0 = always visible during recording
                                    </div>
                                </Field>

                                {/* Overlay vertical offset */}
                                <Field label={`TRACKING/DATE VERTICAL OFFSET — ${formData.overlayOffsetY || 0}px`}>
                                    <input
                                        type="range" min="0" max="300"
                                        value={formData.overlayOffsetY || 0}
                                        onChange={e => handleChange('overlayOffsetY', parseInt(e.target.value))}
                                        style={{ width: '100%' }}
                                    />
                                </Field>

                                {/* Border */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                    <Field label={`REC BORDER WIDTH — ${formData.borderWidth || 5}px`}>
                                        <input
                                            type="range" min="1" max="20"
                                            value={formData.borderWidth || 5}
                                            onChange={e => handleChange('borderWidth', parseInt(e.target.value))}
                                            className="red"
                                            style={{ width: '100%' }}
                                        />
                                    </Field>
                                    <Field label="BORDER FLASH SPEED">
                                        <select
                                            value={formData.flashSpeed || 'normal'}
                                            onChange={e => handleChange('flashSpeed', e.target.value)}
                                            style={selectStyle}
                                            onFocus={e => { e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onBlur={e => { e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        >
                                            <option value="slow">Slow</option>
                                            <option value="normal">Normal</option>
                                            <option value="fast">Fast</option>
                                        </select>
                                    </Field>
                                </div>

                            </>)}

                            {/* ── EXTENSION ── */}
                            {activeTab === 'extension' && (<>

                                {/* Status banner */}
                                <div style={{ padding: '14px 16px', background: 'rgba(245,158,11,0.08)', border: '1px solid var(--accent-border)', borderRadius: 'var(--radius-md)', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                                    <Puzzle size={18} color="var(--accent)" style={{ flexShrink: 0, marginTop: 1 }} />
                                    <div>
                                        <div style={{ fontFamily: 'var(--font-label)', fontSize: 13, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--accent)' }}>CHROME EXTENSION REQUIRED</div>
                                        <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.6 }}>
                                            RecNPack uses a browser extension to fetch order data from BigSeller. You need to install it once in Chrome/Edge.
                                        </div>
                                    </div>
                                </div>

                                {/* Extension folder */}
                                <Field label="EXTENSION FOLDER">
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type="text"
                                            readOnly
                                            value={extPath || 'Loading...'}
                                            style={{ ...inputStyle, flex: 1, color: 'var(--text-secondary)', fontSize: 11 }}
                                        />
                                        <button
                                            onClick={() => {
                                                navigator.clipboard.writeText(extPath);
                                                setCopied(true);
                                                setTimeout(() => setCopied(false), 2000);
                                            }}
                                            title="Copy path"
                                            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)', padding: '0 10px', cursor: 'pointer', color: copied ? 'var(--green)' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', flexShrink: 0, transition: 'all 0.15s' }}
                                        >
                                            {copied ? <Check size={14} /> : <Copy size={14} />}
                                        </button>
                                        <button
                                            onClick={() => (window as any).electron.ipcRenderer.invoke('open-extension-folder')}
                                            title="Open folder in Explorer"
                                            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)', padding: '0 12px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', flexShrink: 0, transition: 'all 0.15s' }}
                                            onMouseEnter={e => { e.currentTarget.style.color = 'var(--accent)'; e.currentTarget.style.borderColor = 'var(--accent-border)'; }}
                                            onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.borderColor = 'var(--border-bright)'; }}
                                        >
                                            <FolderOpen size={15} />
                                        </button>
                                    </div>
                                </Field>

                                {/* Steps */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    <SectionLabel>INSTALLATION STEPS</SectionLabel>
                                    {[
                                        { n: '1', title: 'Open Extensions Page', desc: 'In Chrome or Edge, navigate to chrome://extensions', code: 'chrome://extensions' },
                                        { n: '2', title: 'Enable Developer Mode', desc: 'Toggle the "Developer mode" switch in the top-right corner of the page', code: null },
                                        { n: '3', title: 'Load Unpacked Extension', desc: 'Click "Load unpacked" button, then select the folder below', code: null },
                                        { n: '4', title: 'Select the Extension Folder', desc: 'Navigate to the path shown above and click Select Folder', code: null },
                                    ].map(step => (
                                        <div key={step.n} style={{ display: 'flex', gap: 12, padding: '12px 14px', background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)' }}>
                                            <div style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                <span style={{ fontFamily: 'var(--font-label)', fontSize: 12, fontWeight: 700, color: '#000' }}>{step.n}</span>
                                            </div>
                                            <div>
                                                <div style={{ fontFamily: 'var(--font-label)', fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-primary)' }}>{step.title}</div>
                                                <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{step.desc}</div>
                                                {step.code && (
                                                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--accent)', marginTop: 4, padding: '2px 6px', background: 'var(--accent-dim)', borderRadius: 3, display: 'inline-block' }}>{step.code}</div>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div style={{ padding: '10px 14px', background: 'var(--bg-elevated)', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)' }}>
                                    <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Note:</span> The extension only needs to be installed once. After updating RecNPack, reload the extension if lookups stop working — click "Update" on the extension card in chrome://extensions.
                                    </div>
                                </div>

                            </>)}
                        </div>
                    </div>

                    {/* Footer */}
                    <div style={{
                        padding: '12px 18px',
                        background: 'var(--bg-elevated)',
                        borderTop: '1px solid var(--border)',
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: 10,
                        flexShrink: 0,
                    }}>
                        <button
                            onClick={onClose}
                            style={{ background: 'transparent', border: '1px solid var(--border-bright)', borderRadius: 'var(--radius-sm)', padding: '8px 18px', cursor: 'pointer', fontFamily: 'var(--font-label)', fontSize: 12, fontWeight: 600, letterSpacing: '0.12em', color: 'var(--text-secondary)', transition: 'all 0.15s' }}
                            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-panel)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                        >
                            CANCEL
                        </button>
                        <button
                            onClick={handleSave}
                            style={{ background: 'var(--accent)', border: 'none', borderRadius: 'var(--radius-sm)', padding: '8px 20px', cursor: 'pointer', fontFamily: 'var(--font-label)', fontSize: 12, fontWeight: 700, letterSpacing: '0.12em', color: '#000', transition: 'opacity 0.15s' }}
                            onMouseEnter={e => { e.currentTarget.style.opacity = '0.85'; }}
                            onMouseLeave={e => { e.currentTarget.style.opacity = '1'; }}
                        >
                            SAVE CHANGES
                        </button>
                    </div>
                </div>
            </Draggable>
        </div>
    );
}
