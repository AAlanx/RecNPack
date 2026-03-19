import clsx from 'clsx';
import { Settings } from '../types';

interface OverlayProps {
    settings: Settings;
    trackingNumber: string;
    productName: string;
    productImage: string | null;
    recording: boolean;
    time: Date;
    sessionId?: string;
}

export function Overlay({ settings, trackingNumber, productName, productImage, recording, time, sessionId }: OverlayProps) {
    // Format Time & Date
    const timeStr = time.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const msStr = settings.showMilliseconds ? `.${time.getMilliseconds().toString().padStart(3, '0')}` : '';

    // Date Format: 04 Feb 2026 (DD MMM YYYY)
    const dateStr = time.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    // Anti-AI Random String
    const displayId = sessionId || `ID-PREVIEW-${time.getSeconds()}`;

    // Layout
    const offsetY = settings.overlayOffsetY || 0;
    const bottomStyle = { bottom: `${24 + offsetY}px` }; // 24px (bottom-6) + offset

    // Border Animation Speed
    // Tailwind doesn't have pulse-fast by default, but we can simulate or use standard pulse for now.
    // If user wants faster, we can use inline style for duration or helper.
    let animDuration = '2s';
    if (settings.flashSpeed === 'fast') animDuration = '0.5s';
    if (settings.flashSpeed === 'normal') animDuration = '1.5s';
    if (settings.flashSpeed === 'slow') animDuration = '3s';

    const borderStyle = {
        borderWidth: `${settings.borderWidth || 5}px`,
        animationDuration: animDuration
    };

    return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden text-white font-bold drop-shadow-md text-shadow-black">
            {/* Recording Border */}
            {recording && (
                <div
                    className="absolute inset-[10px] border-red-600/90 z-50 rounded-lg shadow-[0_0_20px_rgba(220,38,38,0.5)] animate-pulse"
                    style={borderStyle}
                ></div>
            )}

            {/* Main Info Group - Center Bottom */}
            <div className="absolute left-0 right-0 flex flex-col items-center justify-center gap-1 z-40 transition-all duration-300" style={bottomStyle}>

                {/* Row 1: Tracking | Date | Time */}
                <div className="flex items-center gap-6 bg-black/70 px-8 py-3 rounded-2xl border border-white/10 backdrop-blur-md shadow-2xl">
                    {/* Tracking */}
                    <div className="flex items-center gap-2">
                        <span className="text-gray-400 text-xs uppercase tracking-wider font-sans">REF</span>
                        <span className="text-3xl font-mono tracking-widest text-yellow-400 font-bold">{trackingNumber || "---"}</span>
                    </div>

                    <div className="w-[1px] h-10 bg-white/20"></div>

                    {/* Date */}
                    <div className="text-xl font-sans text-gray-300 font-medium">
                        {dateStr}
                    </div>

                    <div className="w-[1px] h-10 bg-white/20"></div>

                    {/* Time */}
                    <div className="text-3xl font-mono font-variant-numeric tabular-nums text-white">
                        {timeStr}<span className="text-xl text-blue-400">{msStr}</span>
                    </div>
                </div>

                {/* Row 2: Anti-AI Security Hash */}
                <div className="text-[10px] font-mono text-gray-400 tracking-[0.5em] opacity-80 mt-1 select-none">
                    {displayId}
                </div>
            </div>

            {/* Product Info (Dynamic Position) */}
            {(settings.productInfo && productName) && (
                <div className={clsx("absolute max-w-[300px] bg-black/70 p-3 rounded-lg border-l-4 border-blue-500 flex gap-3 items-center animate-in fade-in duration-500 slide-in-from-bottom-2",
                    settings.productPosition?.includes('bottom') ? 'bottom-20' : '',
                    settings.productPosition === 'top-left' && 'top-20 left-4',
                    settings.productPosition === 'top-right' && 'top-20 right-4',
                    settings.productPosition === 'bottom-right' && 'bottom-20 right-4',
                    settings.productPosition === 'bottom-left' && 'bottom-20 left-4'
                )}>
                    {(settings.productImage && productImage) && (
                        <img src={productImage} className="w-16 h-16 object-cover rounded bg-white" />
                    )}
                    <div className="text-lg leading-tight font-medium line-clamp-2 shadow-black drop-shadow-sm">
                        {productName}
                    </div>
                </div>
            )}

            {/* Floating Logo */}
            {settings.floatingLogo && settings.floatingLogoPath && (
                <div className="absolute w-24 h-24 bottom-12 right-6 animate-bounce opacity-50">
                    <img
                        src={`file://${settings.floatingLogoPath}`}
                        className="w-full h-full object-contain"
                        alt="logo"
                    />
                </div>
            )}
        </div>
    );
}
