import { useEffect } from 'react';

// Barcode Scanners usually act like keyboards.
// They type characters rapidly and end with 'Enter'.

export function useBarcodeScanner(onScan: (barcode: string) => void) {
    useEffect(() => {
        let buffer = '';
        let lastKeyTime = Date.now();
        const TIMEOUT = 50; // ms between keys for it to be considered "rapid input"

        const handleKeyDown = (e: KeyboardEvent) => {
            const now = Date.now();
            const isRapid = now - lastKeyTime < TIMEOUT;

            // If manual typing detected (slow), reset buffer unless it's the very first char
            if (!isRapid && buffer.length > 0) {
                buffer = '';
            }
            lastKeyTime = now;

            if (e.key === 'Enter') {
                if (buffer.length > 3) { // Min length filter
                    onScan(buffer);
                    buffer = '';
                }
                return;
            }

            // Ignore functional keys
            if (e.key.length === 1) {
                buffer += e.key;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onScan]);
}
