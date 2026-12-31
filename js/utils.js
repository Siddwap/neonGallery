import { HOME_CONFIG } from './config.js';

const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
};

export function escapeHtml(value) {
    if (value === null || value === undefined || value === '') return '';
    return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

export function formatNumber(n) {
    if (!n) return '0';
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return String(n);
}

export function formatTime(sec) {
    if (!sec || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
}

// Builds the Telegram player (bot) deep link for a video link.
export function getPlayerUrl(link) {
    if (!link) return HOME_CONFIG.BOT_BASE;
    let id = '';
    try {
        if (link.includes('surl=')) id = new URLSearchParams(link.split('?')[1]).get('surl');
        if (!id) id = new URL(link).pathname.split('/').filter(Boolean).pop();
    } catch (error) {
        id = link.split('surl=')[1] ? link.split('surl=')[1].split('&')[0] : link.split('/').pop().split('?')[0];
    }
    return HOME_CONFIG.BOT_BASE + (id || '').split('?')[0].split('&')[0].split('/')[0];
}

export function copyToClipboard(text) {
    if (navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    } else {
        fallbackCopy(text);
    }
}

function fallbackCopy(text) {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
}

export async function shareLink(title, url) {
    const shareText = `Watch "${title}" on Desi Gallery!`;
    if (navigator.share) {
        try {
            await navigator.share({ title: title, text: shareText, url: url });
            return;
        } catch (err) {
            if (err.name !== 'AbortError') console.log('Native share failed', err);
        }
    }
    const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`;
    window.open(tgShareUrl, '_blank');
}
