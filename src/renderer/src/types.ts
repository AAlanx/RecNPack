export type FolderStructure = 'none' | 'date' | 'daydate';

export interface Settings {
    savePath: string;
    hotkeyStop: string;
    maxDuration: number;
    minDuration: number;
    audioFeedback: boolean;
    showMilliseconds: boolean;
    scrollingNews: boolean;
    productInfo: boolean;
    productImage: boolean;
    floatingLogo: boolean;
    floatingLogoPath: string;
    cameraDeviceId: string;
    folderStructure: FolderStructure;
    overlayLayout: any;
    productPosition: 'bottom-left' | 'top-left' | 'top-right' | 'bottom-right';
    overlayScale: number;
    overlayOffsetY: number;
    borderWidth: number;
    flashSpeed: 'slow' | 'normal' | 'fast';
    overlayDuration: number;
    hotkeyCancel: string;
    uiScale: number;
}
