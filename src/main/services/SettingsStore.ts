import Store from 'electron-store';

interface Schema {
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
    folderStructure: 'none' | 'date' | 'daydate';
    overlayLayout: any;
}

const schema: any = {
    savePath: { type: 'string', default: 'D:\\RNP' },
    hotkeyStop: { type: 'string', default: 'Space' },
    maxDuration: { type: 'number', default: 120 },
    minDuration: { type: 'number', default: 5 },
    audioFeedback: { type: 'boolean', default: true },
    showMilliseconds: { type: 'boolean', default: true },
    scrollingNews: { type: 'boolean', default: false },
    productInfo: { type: 'boolean', default: true },
    productImage: { type: 'boolean', default: true },
    floatingLogo: { type: 'boolean', default: false },
    floatingLogoPath: { type: 'string', default: '' },
    cameraDeviceId: { type: 'string', default: '' },
    folderStructure: { type: 'string', default: 'none' }, // 'none', 'date', 'daydate'
    overlayLayout: { type: 'object', default: {} },
    productPosition: { type: 'string', default: 'bottom-left' },
    overlayScale: { type: 'number', default: 1.0 },
    overlayOffsetY: { type: 'number', default: 0 },
    borderWidth: { type: 'number', default: 5 },
    flashSpeed: { type: 'string', default: 'normal' } // slow, normal, fast
};

const store = new Store<Schema>({ schema });

export default store;
