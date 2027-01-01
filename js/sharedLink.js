// Reads a shared video link from the page URL or the Telegram start parameter.
// ?url=<full link>        → use the link as it is
// ?id=<terabox video id>  → complete to https://1024terabox.com/s/<id>
// Telegram startapp=<id>  → same as ?id=<id>
// Telegram startapp=u_<base64url(url)> → full URL (use when sharing a non-Terabox link)
// Telegram startapp can carry up to 512 chars, so most full URLs fit.

import { HOME_CONFIG } from './config.js';
import { isTeraLink } from './player/source.js';
import { getPlayerUrl } from './utils.js';

const TERA_VIEW_BASE = 'https://1024terabox.com/s/';
const BOT_BASE = HOME_CONFIG.BOT_BASE;
const MAX_STARTAPP = 512;

// Telegram start_param only allows A-Z a-z 0-9 _ -, so a full URL must be
// encoded. We use base64url with a "u_" prefix to mark it as a full URL.
function base64UrlDecode(value) {
    if (!value) return '';
    let b64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    try {
        return decodeURIComponent(escape(atob(b64)));
    } catch (error) {
        try { return atob(b64); } catch (e) { return ''; }
    }
}

function normalizeSharedValue(value) {
    if (value === null || value === undefined) return '';
    let raw = String(value).trim();
    if (!raw) return '';
    try {
        raw = decodeURIComponent(raw);
    } catch (error) {
        // Keep the raw value when it is not encoded.
    }
    // Full URL encoded as base64url with a "u_" marker (used for startapp).
    if (raw.startsWith('u_')) {
        const decoded = base64UrlDecode(raw.slice(2));
        if (/^https?:\/\//i.test(decoded)) return decoded;
    }
    if (/^https?:\/\//i.test(raw)) return raw;
    // Only a video id was given. Complete the Terabox link.
    const id = raw.replace(/^\/+|\/+$/g, '');
    if (!id) return '';
    return TERA_VIEW_BASE + id;
}

// Encodes a string as base64url (no padding) for use in Telegram startapp.
export function base64UrlEncode(value) {
    if (!value) return '';
    try {
        const b64 = btoa(unescape(encodeURIComponent(String(value))));
        return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (error) {
        return '';
    }
}

// Builds a Telegram bot deep link that opens the mini app for any video link.
// Terabox links use the short player id form; other links are embedded as a
// base64url "u_" token. Returns '' when the result would exceed Telegram's
// 512-char startapp limit (caller should fall back to a normal web link).
export function getBotPlayUrl(link) {
    if (!link) return '';
    if (isTeraLink(link)) {
        const playerUrl = getPlayerUrl(link);
        if (playerUrl && playerUrl !== BOT_BASE) return playerUrl;
    }
    const token = 'u_' + base64UrlEncode(link);
    const candidate = BOT_BASE + token;
    if (candidate.length <= MAX_STARTAPP) return candidate;
    return '';
}

function getStartParam() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('tgWebAppStartParam');
    if (fromQuery && fromQuery.trim()) return fromQuery;

    const hash = String(window.location.hash || '').replace(/^#/, '');
    if (hash) {
        const fromHash = new URLSearchParams(hash).get('tgWebAppStartParam');
        if (fromHash && fromHash.trim()) return fromHash;
    }

    const tgParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param;
    if (typeof tgParam === 'string' && tgParam.trim()) return tgParam;
    return '';
}

// Returns { link, ... } for the shared video, or null when there is none.
export function getSharedVideo() {
    try {
        const params = new URLSearchParams(window.location.search);
        let link = '';
        let source = '';

        const urlParam = params.get('url');
        const idParam = params.get('id');

        if (urlParam && urlParam.trim()) {
            link = normalizeSharedValue(urlParam);
            source = 'url';
        } else if (idParam && idParam.trim()) {
            link = normalizeSharedValue(idParam);
            source = 'id';
        } else {
            const startParam = getStartParam();
            if (startParam) {
                link = normalizeSharedValue(startParam);
                source = 'startapp';
            }
        }

        if (!link) return null;
        return {
            id: null,
            title: 'Shared video',
            thumbnail: '',
            size: '',
            link: link,
            sharedSource: source
        };
    } catch (error) {
        return null;
    }
}
