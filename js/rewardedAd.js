// Monetag Rewarded Interstitial (main zone 12609529).
// Call showRewardedAd() directly inside a click handler. The ad opens first,
// then the returned Promise resolves so the video can start.

import { HOME_CONFIG } from './config.js';

let pending = null;

export function showRewardedAd() {
    const adConfig = HOME_CONFIG.AD_CONFIG;
    if (!adConfig.ENABLED) return Promise.resolve();

    const showFn = window[adConfig.SDK_FUNCTION];
    if (typeof showFn !== 'function') {
        console.warn('Monetag SDK not loaded');
        return Promise.resolve();
    }

    // An ad is already open. Wait for the same Promise.
    if (pending) return pending;

    let call;
    try {
        // No options: default type is "end", which is Rewarded Interstitial.
        call = showFn();
    } catch (error) {
        console.warn('Monetag Rewarded Interstitial error:', error);
        return Promise.resolve();
    }

    if (!call || typeof call.then !== 'function') return Promise.resolve();

    pending = Promise.resolve(call)
        .then((result) => {
            // The Promise also resolves when the user closes the ad early.
            console.log('Rewarded Interstitial closed:', result && result.reward_event_type);
            return result;
        })
        .catch((error) => {
            // Ad failed to load, was not verified, or the click was not a user gesture.
            console.warn('Monetag Rewarded Interstitial failed:', error);
            return null;
        })
        .finally(() => {
            pending = null;
        });

    return pending;
}
