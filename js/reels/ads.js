import { REELS_CONFIG } from '../config.js';

let adInitialized = false;

// Monetag In-App interstitial. It is initialized only once, after the first user tap.
export function initMonetagInApp() {
    const adConfig = REELS_CONFIG.AD_CONFIG;
    if (!adConfig.ENABLED || adInitialized) return;

    const showFn = window['show_12609529'];
    if (typeof showFn !== 'function') {
        console.warn('Monetag SDK not loaded');
        return;
    }

    try {
        showFn({
            type: 'inApp',
            inAppSettings: adConfig.IN_APP_SETTINGS
        }).then(() => {
            adInitialized = true;
            console.log('Monetag In-App initialized:', adConfig.IN_APP_SETTINGS);
        }).catch((error) => {
            console.warn('Monetag In-App init failed:', error);
        });
    } catch (error) {
        console.warn('Monetag In-App error:', error);
    }
}
