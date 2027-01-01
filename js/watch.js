// YouTube-style watch page. Plays one video in the built-in player and
// auto-loads more video cards below while the video plays.

import { HOME_CONFIG } from './config.js';
import { buildCardHtml } from './cards.js';
import { escapeHtml, copyToClipboard, shareLink, getPlayerUrl } from './utils.js';
import { ThumbnailQueue } from './thumbnailQueue.js';
import { getWatchlist, toggleWatchlist, addToHistory, updateLibraryThumbnail } from './storage.js';
import { VideoPlayer } from './player/player.js';
import { isTeraLink } from './player/source.js';
import { showRewardedAd } from './rewardedAd.js';

const { THUMB_API } = HOME_CONFIG;

const fallbackSpinnerHtml = `<div class="spinner-small"></div><span>Loading...</span>`;

function videoLink(video) {
    return (video && (video.link || video.url)) || '';
}

// Returns the link that should be shared/copied for a video. Prefer the
// Telegram player deep link for Terabox videos so the recipient can play it
// directly in the mini app.
function getWatchShareUrl(link) {
    if (!link) return '';
    if (isTeraLink(link)) {
        const playerUrl = getPlayerUrl(link);
        if (playerUrl && playerUrl !== HOME_CONFIG.BOT_BASE) return playerUrl;
    }
    return link;
}

function videoKey(video) {
    if (!video) return '';
    const link = videoLink(video);
    if (link) return link;
    return video.id !== undefined && video.id !== null ? `id:${video.id}` : '';
}

function isSameVideo(a, b) {
    if (!a || !b) return false;
    const al = videoLink(a);
    const bl = videoLink(b);
    if (al && bl && al === bl) return true;
    return a.id !== undefined && a.id !== null && b.id !== undefined && b.id !== null && String(a.id) === String(b.id);
}

export class WatchPage {
    constructor({ onClose, onWatchlistChange } = {}) {
        this.onClose = typeof onClose === 'function' ? onClose : null;
        this.onWatchlistChange = typeof onWatchlistChange === 'function' ? onWatchlistChange : null;

        this.page = document.getElementById('watchPage');
        this.playerContainer = document.getElementById('watchPlayer');
        this.backBtn = document.getElementById('watchBackBtn');
        this.titleEl = document.getElementById('watchTitle');
        this.sizeEl = document.getElementById('watchSize');
        this.saveBtn = document.getElementById('watchSaveBtn');
        this.saveLabel = document.getElementById('watchSaveLabel');
        this.shareBtn = document.getElementById('watchShareBtn');
        this.copyBtn = document.getElementById('watchCopyBtn');
        this.copyLabel = document.getElementById('watchCopyLabel');
        this.listEl = document.getElementById('watchList');
        this.loaderEl = document.getElementById('watchMoreLoader');
        this.loaderSpinner = document.getElementById('watchMoreSpinner');
        this.loaderText = document.getElementById('watchMoreText');

        this.opened = false;
        this.currentVideo = null;
        this.provider = null;
        this.videos = [];
        this.loadingMore = false;
        this.exhausted = false;
        this.loaderState = 'idle';
        this.thumbGeneration = 0;
        this.copyTimer = null;

        this.thumbQueue = new ThumbnailQueue({
            apiUrl: THUMB_API,
            delayMs: 500,
            onResult: (task, thumb) => this.handleThumbResult(task, thumb)
        });

        this.player = new VideoPlayer({
            container: this.playerContainer,
            isActive: () => this.opened
        });

        this.tgBackHandler = () => this.close();

        this.bind();
        this.setupObserver();
        this.setLoaderState('idle');
    }

    bind() {
        this.backBtn.addEventListener('click', () => this.close());

        this.saveBtn.addEventListener('click', () => {
            const video = this.currentVideo;
            if (!video) return;
            toggleWatchlist({
                id: video.id,
                title: video.title,
                thumbnail: video.thumbnail,
                size: video.size,
                link: videoLink(video)
            });
            this.updateSaveButton();
            this.refreshListBookmarks();
            if (this.onWatchlistChange) this.onWatchlistChange();
        });

        this.shareBtn.addEventListener('click', () => {
            const video = this.currentVideo;
            if (!video) return;
            shareLink(video.title || 'Untitled video', getWatchShareUrl(videoLink(video)));
        });

        this.copyBtn.addEventListener('click', () => {
            const video = this.currentVideo;
            if (!video) return;
            copyToClipboard(getWatchShareUrl(videoLink(video)));
            if (this.copyLabel) this.copyLabel.textContent = 'Copied';
            clearTimeout(this.copyTimer);
            this.copyTimer = setTimeout(() => {
                if (this.copyLabel) this.copyLabel.textContent = 'Copy link';
            }, 1400);
        });

        this.listEl.addEventListener('click', (event) => this.onListClick(event));

        this.listEl.addEventListener('load', (event) => {
            const img = event.target;
            if (!(img instanceof HTMLImageElement)) return;
            const fb = img.previousElementSibling;
            if (fb && fb.classList.contains('fallback-thumb')) fb.style.display = 'none';
            img.style.display = 'block';
        }, true);

        this.listEl.addEventListener('error', (event) => {
            const img = event.target;
            if (!(img instanceof HTMLImageElement)) return;
            const index = Number(img.dataset.index);
            const video = this.videos[index];
            if (!video) return;

            img.style.display = 'none';
            const firstLetter = (video.title || '?').trim().charAt(0).toUpperCase() || '?';

            if (img.dataset.source === 'fetched') {
                this.showFallbackLetter(index, firstLetter);
                return;
            }

            const fb = document.getElementById(`wfb-${index}`);
            if (fb) {
                fb.style.display = 'flex';
                fb.innerHTML = fallbackSpinnerHtml;
            }

            const link = videoLink(video);
            if (!link) {
                this.showFallbackLetter(index, firstLetter);
                return;
            }
            this.thumbQueue.enqueue({ index, link, firstLetter });
        }, true);

        this.loaderEl.addEventListener('click', () => {
            if (this.loaderState === 'error') this.maybeLoadMore();
        });

        document.addEventListener('keydown', (event) => {
            if (!this.opened || event.key !== 'Escape') return;
            const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
            if (fsEl) return;
            if (this.player && typeof this.player.isFullscreen === 'function' && this.player.isFullscreen()) return;
            this.close();
        });
    }

    setupObserver() {
        if (typeof IntersectionObserver !== 'function') return;
        this.observer = new IntersectionObserver((entries) => {
            const entry = entries[entries.length - 1];
            this.sentinelVisible = !!(entry && entry.isIntersecting);
            if (this.sentinelVisible && this.opened) this.maybeLoadMore();
        }, { root: this.page, rootMargin: '800px 0px', threshold: 0 });
        this.observer.observe(this.loaderEl);
    }

    // ─── Open / close ───

    open({ video, initialVideos, loadMore }) {
        if (!video) return;
        this.opened = true;
        this.currentVideo = video;
        this.provider = { loadMore: typeof loadMore === 'function' ? loadMore : null };
        this.exhausted = !this.provider.loadMore;
        this.loadingMore = false;
        this.sentinelVisible = false;
        this.loaderState = 'idle';

        this.clearThumbWork();
        this.videos = [];
        this.listEl.innerHTML = '';
        this.setLoaderState(this.exhausted ? 'done' : 'idle');

        this.appendVideos(initialVideos || []);
        this.updateDetails(video);
        this.playCurrent();

        this.page.classList.add('open');
        this.page.setAttribute('aria-hidden', 'false');
        document.body.classList.add('watch-open');
        this.page.scrollTop = 0;
        this.player.showControls();

        const tg = window.Telegram?.WebApp;
        if (tg && tg.BackButton) {
            tg.BackButton.show();
            tg.BackButton.onClick(this.tgBackHandler);
        }

        setTimeout(() => {
            if (!this.opened) return;
            // When nothing is rendered yet (e.g. shared video), load the first
            // page directly so the "More videos" section is not empty.
            if (this.videos.length === 0 && !this.exhausted) {
                this.maybeLoadMore();
                return;
            }
            if (this.sentinelVisible) this.maybeLoadMore();
        }, 150);
    }

    close() {
        if (!this.opened) return;
        this.opened = false;
        this.page.classList.remove('open');
        this.page.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('watch-open');

        this.player.stop();
        this.clearThumbWork();
        this.listEl.innerHTML = '';
        this.videos = [];
        this.currentVideo = null;
        this.provider = null;
        this.loadingMore = false;
        this.exhausted = false;
        this.loaderState = 'idle';
        this.setLoaderState('idle');
        clearTimeout(this.copyTimer);
        if (this.copyLabel) this.copyLabel.textContent = 'Copy link';

        const tg = window.Telegram?.WebApp;
        if (tg && tg.BackButton) {
            tg.BackButton.offClick(this.tgBackHandler);
        }

        if (this.onClose) this.onClose();
    }

    clearThumbWork() {
        this.thumbGeneration++;
        this.thumbQueue.reset();
    }

    // ─── Video selection ───

    playCurrent() {
        const video = this.currentVideo;
        if (!video) return;
        this.player.load(videoLink(video), { title: video.title || '' });
    }

    async playWithAd(video) {
        if (!video || !this.opened) return;
        // Call the ad first, inside the click handler, then play the video.
        await showRewardedAd();
        if (!this.opened) return;
        this.selectVideo(video);
    }

    selectVideo(video) {
        if (!video || !this.opened) return;
        this.currentVideo = video;
        this.updateDetails(video);
        this.syncCurrentCard();
        addToHistory(video);
        this.playCurrent();
        try {
            this.page.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (error) {
            this.page.scrollTop = 0;
        }
    }

    updateDetails(video) {
        this.titleEl.textContent = video.title || 'Untitled video';
        this.sizeEl.textContent = video.size ? `📦 ${video.size}` : '';
        this.updateSaveButton();
    }

    updateSaveButton() {
        const video = this.currentVideo;
        if (!video) return;
        const link = videoLink(video);
        const saved = getWatchlist().some((v) =>
            (v.id === video.id) || (v.link === link) || (v.url === link)
        );
        this.saveBtn.classList.toggle('active', saved);
        this.saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
        if (this.saveLabel) this.saveLabel.textContent = saved ? 'Saved' : 'Save';
    }

    refreshListBookmarks() {
        const watchlist = getWatchlist();
        this.listEl.querySelectorAll('.bookmark-btn').forEach((btn) => {
            const index = Number(btn.getAttribute('data-index'));
            const video = this.videos[index];
            if (!video) return;
            const link = videoLink(video);
            const saved = watchlist.some((v) =>
                (v.id === video.id) || (v.link === link) || (v.url === link)
            );
            btn.classList.toggle('saved', saved);
            btn.textContent = saved ? '🔖' : '🤍';
        });
    }

    syncCurrentCard() {
        this.listEl.querySelectorAll('.card').forEach((card) => {
            const index = Number(card.dataset.index);
            const video = this.videos[index];
            card.classList.toggle('is-current', isSameVideo(video, this.currentVideo));
        });
    }

    // ─── List rendering and auto-load ───

    appendVideos(list) {
        if (!Array.isArray(list) || !list.length) return 0;
        const seen = new Set();
        this.videos.forEach((v) => {
            const key = videoKey(v);
            if (key) seen.add(key);
        });
        const currentKey = videoKey(this.currentVideo);
        if (currentKey) seen.add(currentKey);

        const fresh = [];
        list.forEach((video) => {
            if (!video) return;
            const key = videoKey(video);
            if (!key || seen.has(key)) return;
            seen.add(key);
            fresh.push(video);
        });
        if (!fresh.length) return 0;

        const watchlist = getWatchlist();
        const start = this.videos.length;
        const indexed = fresh.map((video, offset) => ({ video, index: start + offset }));
        this.videos.push(...fresh);

        const html = indexed
            .map(({ video, index }) => buildCardHtml(video, index, watchlist, { prefix: 'w' }))
            .join('');
        this.listEl.insertAdjacentHTML('beforeend', html);

        indexed.forEach(({ video, index }) => {
            if (!video.thumbnail) {
                const link = videoLink(video);
                const firstLetter = (video.title || '?').trim().charAt(0).toUpperCase() || '?';
                if (link) {
                    this.thumbQueue.enqueue({ index, link, firstLetter });
                } else {
                    this.showFallbackLetter(index, firstLetter);
                }
            }
        });

        this.syncCurrentCard();
        return fresh.length;
    }

    setLoaderState(state) {
        this.loaderState = state;
        this.loaderEl.classList.toggle('can-retry', state === 'error');
        if (state === 'loading') {
            this.loaderSpinner.style.display = 'block';
            this.loaderText.textContent = 'Loading more videos…';
        } else if (state === 'error') {
            this.loaderSpinner.style.display = 'none';
            this.loaderText.textContent = 'Could not load more videos. Tap to retry.';
        } else if (state === 'done') {
            this.loaderSpinner.style.display = 'none';
            this.loaderText.textContent = this.exhausted ? 'No more videos' : '';
        } else {
            this.loaderSpinner.style.display = 'none';
            this.loaderText.textContent = '';
        }
    }

    async maybeLoadMore() {
        if (!this.opened || this.loadingMore || this.exhausted || !this.provider || !this.provider.loadMore) return;
        this.loadingMore = true;
        this.setLoaderState('loading');
        try {
            const more = await this.provider.loadMore();
            if (!this.opened) return;
            if (!more || !more.length) {
                this.exhausted = true;
                this.loadingMore = false;
                this.setLoaderState('done');
                return;
            }
            const added = this.appendVideos(more);
            this.loadingMore = false;
            this.setLoaderState(this.exhausted ? 'done' : 'idle');
            if (added === 0 && !this.exhausted) {
                // All items were duplicates. Try the next page.
                this.maybeLoadMore();
                return;
            }
            if (!this.exhausted && this.sentinelVisible) {
                setTimeout(() => {
                    if (this.opened && this.sentinelVisible) this.maybeLoadMore();
                }, 300);
            }
        } catch (error) {
            if (!this.opened) return;
            this.loadingMore = false;
            this.setLoaderState('error');
        }
    }

    // ─── Card actions ───

    onListClick(event) {
        const btn = event.target.closest('button');
        if (btn) {
            const index = Number(btn.getAttribute('data-index'));
            const video = this.videos[index];
            if (!video) return;
            const link = videoLink(video);

            if (btn.classList.contains('bookmark-btn')) {
                const isAdded = toggleWatchlist({
                    id: video.id,
                    title: video.title,
                    thumbnail: video.thumbnail,
                    size: video.size,
                    link: link
                });
                btn.classList.toggle('saved', isAdded);
                btn.textContent = isAdded ? '🔖' : '🤍';
                this.updateSaveButton();
                if (this.onWatchlistChange) this.onWatchlistChange();
            } else if (btn.classList.contains('copy-btn')) {
                copyToClipboard(getWatchShareUrl(link));
                btn.style.color = '#a3ff12';
                setTimeout(() => { btn.style.color = ''; }, 500);
            } else if (btn.classList.contains('share-btn')) {
                shareLink(video.title || 'Untitled video', getWatchShareUrl(link));
            } else if (btn.classList.contains('play-btn')) {
                this.playWithAd(video);
            }
            return;
        }

        const thumb = event.target.closest('.thumb-wrapper');
        if (thumb) {
            const index = Number(thumb.getAttribute('data-play-index'));
            const video = this.videos[index];
            if (video) this.playWithAd(video);
        }
    }

    // ─── Thumbnails ───

    queueMissingThumb(index, video) {
        const link = videoLink(video);
        const firstLetter = (video.title || '?').trim().charAt(0).toUpperCase() || '?';
        if (!link) {
            this.showFallbackLetter(index, firstLetter);
            return;
        }
        this.thumbQueue.enqueue({ index, link, firstLetter });
    }

    handleThumbResult(task, thumb) {
        if (!this.opened) return;
        if (thumb) {
            updateLibraryThumbnail(task.link, thumb);
            if (task.generation !== this.thumbQueue.generation) return;
            const img = document.getElementById(`wimg-${task.index}`);
            if (!img) return;
            const fb = document.getElementById(`wfb-${task.index}`);
            img.dataset.source = 'fetched';
            img.loading = 'eager';
            img.style.display = 'none';
            if (fb) {
                fb.style.display = 'flex';
                fb.innerHTML = fallbackSpinnerHtml;
            }
            img.src = thumb;
        } else {
            if (task.generation !== this.thumbQueue.generation) return;
            const img = document.getElementById(`wimg-${task.index}`);
            if (img) img.style.display = 'none';
            this.showFallbackLetter(task.index, task.firstLetter);
        }
    }

    showFallbackLetter(index, letter) {
        const fb = document.getElementById(`wfb-${index}`);
        if (!fb) return;
        fb.style.display = 'flex';
        fb.innerHTML = `<span class="fallback-letter">${escapeHtml(letter)}</span>`;
    }
}
