import { escapeHtml } from './utils.js';

const fallbackSpinnerHtml = `<div class="spinner-small"></div><span>Loading...</span>`;

// Builds the video card HTML. The prefix keeps element ids unique when the
// same card list is rendered on the home page and on the watch page.
export function buildCardHtml(video, index, watchlist, options = {}) {
    const prefix = options.prefix || '';
    const rawTitle = video.title || 'Untitled video';
    const title = escapeHtml(rawTitle);
    const thumbnail = video.thumbnail || '';
    const link = video.link || video.url || '';
    const size = escapeHtml(video.size || '');
    const hasThumb = thumbnail !== '';

    const isSaved = (watchlist || []).some((v) =>
        (v.id === video.id) || (v.link === link) || (v.url === link)
    );
    const bClass = isSaved ? 'saved' : '';
    const bIcon = isSaved ? '🔖' : '🤍';

    const imgHtml = hasThumb
        ? `<img id="${prefix}img-${index}" data-index="${index}" data-source="remote" src="${escapeHtml(thumbnail)}" alt="thumb" loading="lazy">`
        : `<img id="${prefix}img-${index}" data-index="${index}" data-source="remote" alt="thumb" loading="lazy" style="display:none;">`;

    const svgCopy = `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
    const svgShare = `<svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>`;

    return `
        <div class="card" data-index="${index}">
            <div class="thumb-wrapper" data-play-index="${index}">
                <div class="fallback-thumb" id="${prefix}fb-${index}" style="${hasThumb ? 'display:none;' : 'display:flex;'}">
                    ${fallbackSpinnerHtml}
                </div>
                ${imgHtml}
                <button class="bookmark-btn ${bClass}" data-index="${index}" type="button">${bIcon}</button>
            </div>
            <div class="title-row">
                <div class="title">${title}</div>
                ${size ? `<div class="size-badge">📦 ${size}</div>` : ''}
            </div>
            <div class="action-row">
                <button type="button" class="play-btn" data-index="${index}">▶ PLAY</button>
                <button class="icon-btn copy-btn" data-index="${index}" type="button">${svgCopy}</button>
                <button class="icon-btn share-btn" data-index="${index}" type="button">${svgShare}</button>
            </div>
        </div>
    `;
}
