// Resolves a video link to a playable stream URL.
// Terabox links go through the stream API. Direct media links are used as is.
// The stream is sniffed because some API links report ".m3u8" but send an MKV file.

import { HOME_CONFIG } from '../config.js';

const TERA_HOST_RE = /terabox|1024tera|terashare|terafile|4funbox|mirrobox|nephobox|momerybox|tibibox|freeterabox/i;
const DIRECT_EXT_RE = /\.(mp4|m4v|webm|mkv|mov|m3u8|mpd|flv|ts|m2ts|mts|ogv|ogg|3gp|3g2|avi|wmv|mpg|mpeg)(?:$|[?#])/i;

export function isTeraLink(link) {
    try {
        return TERA_HOST_RE.test(new URL(link).hostname);
    } catch (error) {
        return false;
    }
}

export function isDirectMediaUrl(link) {
    try {
        const u = new URL(link);
        return DIRECT_EXT_RE.test(u.pathname + u.search);
    } catch (error) {
        return DIRECT_EXT_RE.test(String(link || ''));
    }
}

// Returns { url, kind, usedApi }. kind is one of:
// hls, dash, flv, ts, native, error
export async function resolveVideo(link, { onStatus, signal } = {}) {
    if (!link) throw new Error('Video link is missing.');
    const notify = (text) => {
        try {
            if (onStatus) onStatus(text);
        } catch (error) {
            // Status display must never break playback.
        }
    };

    let finalUrl = link;
    let usedApi = false;
    const shouldUseApi = isTeraLink(link) || !isDirectMediaUrl(link);

    if (shouldUseApi) {
        notify('Fetching video link…');
        try {
            finalUrl = await fetchTeraStream(link, signal);
            usedApi = true;
        } catch (error) {
            if (isTeraLink(link)) throw error;
            // Unknown link type: try it as a media URL directly.
            finalUrl = link;
        }
    }

    notify('Loading video…');
    const kind = await sniffKind(finalUrl, signal);
    return { url: finalUrl, kind, usedApi };
}

async function fetchTeraStream(link, signal) {
    const apiUrl = HOME_CONFIG.TERA_API + encodeURIComponent(link);
    let res;
    try {
        res = await fetch(apiUrl, { signal });
    } catch (error) {
        if (error && error.name === 'AbortError') throw error;
        throw new Error('Could not reach the video server. Check your connection and try again.');
    }
    if (!res.ok) throw new Error('Video server is not responding. Try again.');

    let json;
    try {
        json = await res.json();
    } catch (error) {
        throw new Error('Unexpected reply from the video server. Try again.');
    }

    const result = json && json.result;
    const list = result && Array.isArray(result.response) ? result.response : [];
    const item = list.find((entry) => entry && (entry.fast_stream_url || entry.stream_url || entry.download_url));

    if (!json || json.success === false || (result && result.status === false) || !item) {
        const message = String((result && result.message) || (json && json.error) || '');
        if (/error|fail|invalid|not found/i.test(message)) {
            throw new Error('This video is not available right now. Try again.');
        }
        throw new Error('Video stream was not found for this link.');
    }

    return item.fast_stream_url || item.stream_url || item.download_url;
}

function extensionOf(url) {
    try {
        const u = new URL(url);
        const name = u.pathname.split('/').pop() || '';
        const queryFile = u.searchParams.get('file_name') || '';
        const source = (name.includes('.') ? name : queryFile) || '';
        const match = source.match(/\.([a-z0-9]{2,5})(?:$|[?#])/i);
        return match ? match[1].toLowerCase() : '';
    } catch (error) {
        const match = String(url || '').match(/\.([a-z0-9]{2,5})(?:$|[?#])/i);
        return match ? match[1].toLowerCase() : '';
    }
}

function kindFromExtension(ext) {
    if (ext === 'm3u8') return 'hls';
    if (ext === 'mpd') return 'dash';
    if (ext === 'flv') return 'flv';
    if (ext === 'ts' || ext === 'm2ts' || ext === 'mts') return 'ts';
    return 'native';
}

async function sniffKind(url, signal) {
    const ext = extensionOf(url);
    const fallback = kindFromExtension(ext);
    const head = await readHead(url, signal);
    if (!head || head.length < 16) return fallback;

    const text = new TextDecoder('utf-8', { fatal: false }).decode(head.slice(0, 1024));
    const trimmed = text.replace(/^\uFEFF/, '').trimStart();

    if (trimmed.startsWith('#EXTM3U')) return 'hls';
    if (/<MPD[\s>]/i.test(text)) return 'dash';

    // EBML header: MKV / WebM
    if (head[0] === 0x1A && head[1] === 0x45 && head[2] === 0xDF && head[3] === 0xA3) return 'native';
    // FLV
    if (head[0] === 0x46 && head[1] === 0x4C && head[2] === 0x56) return 'flv';
    // MP4 family: "ftyp" at offset 4
    if (head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return 'native';
    // Ogg
    if (head[0] === 0x4F && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53) return 'native';
    // MPEG-TS: sync byte 0x47 every 188 bytes
    if (head[0] === 0x47 && (head.length <= 188 || head[188] === 0x47)) return 'ts';
    // MPEG program stream
    if (head[0] === 0x00 && head[1] === 0x00 && (head[2] === 0x01 || head[2] === 0x02) && (head[3] === 0xBA || head[3] === 0xB3)) {
        return 'native';
    }
    // HTML page sent instead of media
    if (/^<(!doctype|html)/i.test(trimmed)) return 'error';

    return fallback;
}

// Reads the first bytes of a stream with a small Range request so the full
// video is never downloaded. Returns null when sniffing is not possible.
async function readHead(url, signal) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const onAbort = () => ctrl.abort();
    if (signal) {
        if (signal.aborted) ctrl.abort();
        else signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
        const res = await fetch(url, {
            headers: { Range: 'bytes=0-8191' },
            signal: ctrl.signal,
            cache: 'no-store'
        });
        if (!res.ok && res.status !== 206) return null;
        if (!res.body || !res.body.getReader) {
            const buf = await res.arrayBuffer();
            return new Uint8Array(buf).slice(0, 8192);
        }
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        while (total < 8192) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value && value.length) {
                chunks.push(value);
                total += value.length;
            }
        }
        try { await reader.cancel(); } catch (error) { /* already closed */ }
        const out = new Uint8Array(Math.min(total, 8192));
        let offset = 0;
        for (const chunk of chunks) {
            if (offset >= out.length) break;
            const take = Math.min(chunk.length, out.length - offset);
            out.set(chunk.subarray(0, take), offset);
            offset += take;
        }
        return out;
    } catch (error) {
        if (signal && signal.aborted) {
            const abort = new Error('Aborted');
            abort.name = 'AbortError';
            throw abort;
        }
        return null;
    } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
    }
}
