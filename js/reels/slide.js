import { escapeHtml, formatNumber, formatTime } from '../utils.js';
import { REELS_CONFIG } from '../config.js';
import { getCommentCount, openComments } from './comments.js';

// One full-screen reel: video element, overlay UI, timeline, like/share/mute actions.
// The video source is attached only when the reel is near the active position.
export class ReelSlide {
    constructor(reel, index, ctx) {
        this.reel = reel;
        this.index = index;
        this.ctx = ctx;

        this.videoUrl = reel.video_url || '';
        this.posterUrl = reel.poster_url || '';

        this.liked = ctx.isLiked(reel.id);
        this.likes = (reel.likes_count || 0) + (this.liked ? 1 : 0);

        this.isActive = false;
        this.isLoaded = false;
        this.isUnloading = false;
        this.isSeeking = false;
        this.loading = false;
        this.errorShown = false;

        this.retryCount = 0;
        this.retryTimer = null;
        this.indicatorTimer = null;

        this.build();
        this.cacheElements();
        this.bindVideo();
        this.bindActions();
        this.bindTimeline();
    }

    build() {
        const reel = this.reel;
        const idAttr = escapeHtml(String(reel.id ?? `reel-${this.index}`));
        const title = escapeHtml(reel.title || 'Untitled');
        const likeText = formatNumber(this.likes);
        const likeIcon = this.liked ? '❤️' : '🤍';
        const commentCount = getCommentCount(reel);

        const item = document.createElement('div');
        item.className = 'reel-item';
        item.dataset.id = reel.id ?? `reel-${this.index}`;
        item.dataset.index = String(this.index);

        item.innerHTML = `
            <video class="reel-video" playsinline webkit-playsinline loop muted preload="none" poster="${escapeHtml(this.posterUrl)}"></video>
            <div class="video-loader"></div>
            <div class="play-pause-indicator">▶</div>
            <div class="reel-overlay">
                <div class="reel-info">
                    <div class="reel-user">@DesiReels</div>
                    <div class="reel-title">${title}</div>
                    <div class="reel-stats">
                        <span>👁️ ${formatNumber(reel.views_count || 0)}</span>
                        <span>❤️ ${likeText}</span>
                    </div>
                </div>
                <div class="reel-actions">
                    <button class="action-btn like-btn ${this.liked ? 'liked' : ''}" data-id="${idAttr}" type="button">
                        <div class="action-icon">${likeIcon}</div>
                        <div class="action-count like-count">${likeText}</div>
                    </button>
                    <button class="action-btn comment-btn" data-id="${idAttr}" type="button">
                        <div class="action-icon">💬</div>
                        <div class="action-count comment-count">${commentCount}</div>
                    </button>
                    <button class="action-btn share-btn" data-id="${idAttr}" type="button">
                        <div class="action-icon">📤</div>
                        <div class="action-count">Share</div>
                    </button>
                    <button class="action-btn mute-btn" type="button">
                        <div class="action-icon mute-icon">🔇</div>
                    </button>
                </div>
                <div class="timeline-wrapper">
                    <div class="timeline-track">
                        <div class="timeline-buffer"></div>
                        <div class="timeline-fill"></div>
                        <div class="timeline-thumb"></div>
                    </div>
                    <div class="timeline-times">
                        <span class="time-current">0:00</span>
                        <span class="time-total">${formatTime(reel.duration || 0)}</span>
                    </div>
                </div>
            </div>
            <div class="reel-error">
                <div class="reel-error-icon">⚠️</div>
                <div class="reel-error-text">Couldn't load this video.</div>
                <button class="reel-retry-btn" type="button">Tap to Retry</button>
            </div>
            <div class="tap-play-overlay">
                <div class="play-circle">▶</div>
                <div class="tap-text">Tap to Play</div>
            </div>
        `;

        this.el = item;
    }

    cacheElements() {
        const q = (selector) => this.el.querySelector(selector);
        this.video = q('.reel-video');
        this.loader = q('.video-loader');
        this.indicator = q('.play-pause-indicator');
        this.tapOverlay = q('.tap-play-overlay');
        this.errorOverlay = q('.reel-error');
        this.retryBtn = q('.reel-retry-btn');

        this.likeBtn = q('.like-btn');
        this.likeIcon = q('.like-btn .action-icon');
        this.likeCountEl = q('.like-count');
        this.commentBtn = q('.comment-btn');
        this.commentCountEl = q('.comment-count');
        this.shareBtn = q('.share-btn');
        this.muteBtn = q('.mute-btn');
        this.muteIcon = q('.mute-icon');
        this.statLikes = q('.reel-stats span:nth-child(2)');

        this.timelineWrapper = q('.timeline-wrapper');
        this.timelineTrack = q('.timeline-track');
        this.timelineBuffer = q('.timeline-buffer');
        this.timelineFill = q('.timeline-fill');
        this.timelineThumb = q('.timeline-thumb');
        this.timeCurrent = q('.time-current');
        this.timeTotal = q('.time-total');
    }

    // ─── VIDEO SOURCE ───
    ensureLoaded(preload = 'auto') {
        if (!this.videoUrl) return;
        const video = this.video;

        if (!this.isLoaded) {
            this.isUnloading = false;
            this.isLoaded = true;
            video.preload = preload;
            video.src = this.videoUrl;
            video.load();
            return;
        }
        if (preload === 'auto') video.preload = 'auto';
    }

    reload() {
        if (!this.videoUrl) return;
        this.clearRetry();
        this.hideError();
        this.isUnloading = false;
        this.isLoaded = true;

        const video = this.video;
        video.pause();
        video.preload = 'auto';
        video.src = this.videoUrl;
        video.load();
        if (this.isActive) this.setLoading(true);
    }

    // Frees the decoder and network stream for reels that are far from the screen.
    unload() {
        if (!this.isLoaded || this.isActive) return;
        this.clearRetry();
        this.isUnloading = true;
        this.isLoaded = false;

        const video = this.video;
        video.pause();
        this.hideError();
        this.hideTapOverlay();
        this.setLoading(false);
        video.removeAttribute('src');
        video.preload = 'none';
        try {
            video.load();
        } catch (error) {
            // Ignore: some old WebViews throw here.
        }
        this.resetTimeline();
    }

    // ─── PLAYBACK ───
    async play({ muted = true } = {}) {
        if (!this.videoUrl || !this.isActive) return false;
        const video = this.video;

        this.hideError();
        this.ensureLoaded('auto');
        if (video.error) this.reload();

        const targetMuted = !!muted;
        if (video.muted !== targetMuted) video.muted = targetMuted;
        this.setMutedIcon(video.muted);

        let playPromise;
        try {
            playPromise = video.play();
        } catch (error) {
            playPromise = Promise.reject(error);
        }

        try {
            await playPromise;
            if (!this.isActive) {
                video.pause();
                return false;
            }
            return true;
        } catch (error) {
            if (!error || error.name === 'AbortError' || !this.isActive) return false;

            // Browsers may block unmuted autoplay. Play muted first, then ask for a tap.
            if (error.name === 'NotAllowedError') {
                if (!video.muted) {
                    video.muted = true;
                    this.setMutedIcon(true);
                    try {
                        await video.play();
                        if (!this.isActive) {
                            video.pause();
                            return false;
                        }
                        return true;
                    } catch (mutedError) {
                        // Fall through to the tap overlay.
                    }
                }
                if (this.isActive) this.showTapOverlay();
                return false;
            }

            this.scheduleRetry();
            return false;
        }
    }

    pause() {
        this.clearRetry();
        if (!this.video.paused) this.video.pause();
        this.setLoading(false);
    }

    setActive(active) {
        this.isActive = active;
        if (!active) this.setLoading(false);
    }

    // ─── LOADING / ERROR STATE ───
    setLoading(loading) {
        this.loading = loading;
        this.el.classList.toggle('loading', loading && this.isActive && !this.errorShown);
    }

    showError() {
        this.errorShown = true;
        this.loading = false;
        this.el.classList.remove('loading');
        this.errorOverlay.classList.add('show');
    }

    hideError() {
        this.errorShown = false;
        this.errorOverlay.classList.remove('show');
    }

    showTapOverlay() {
        this.tapOverlay.classList.add('show');
    }

    hideTapOverlay() {
        this.tapOverlay.classList.remove('show');
    }

    clearRetry() {
        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    }

    handleError() {
        if (this.isUnloading || !this.isLoaded) return;
        if (!this.isActive) return; // It will be reloaded when it becomes active.
        this.scheduleRetry();
    }

    scheduleRetry() {
        if (!this.isActive) return;
        if (this.retryCount >= 2) {
            this.showError();
            return;
        }
        this.retryCount++;
        this.setLoading(true);
        this.clearRetry();
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            if (!this.isActive) return;
            this.reload();
            this.ctx.onNeedsResume(this);
        }, 700 * this.retryCount);
    }

    retry() {
        if (!this.isActive) return;
        this.retryCount = 0;
        this.hideError();
        this.reload();
        this.ctx.onTapToPlay(this);
    }

    // ─── MUTE ───
    setMutedIcon(muted) {
        this.muteIcon.textContent = muted ? '🔇' : '🔊';
    }

    applyMute(muted) {
        if (this.isLoaded) this.video.muted = muted;
        this.setMutedIcon(muted);
    }

    // ─── TIMELINE ───
    updateTimeline() {
        const video = this.video;
        if (!video.duration || !isFinite(video.duration)) return;
        const pct = Math.max(0, Math.min(100, (video.currentTime / video.duration) * 100));
        this.timelineFill.style.width = pct + '%';
        this.timelineThumb.style.left = pct + '%';
        this.timeCurrent.textContent = formatTime(video.currentTime);
    }

    updateBuffer() {
        const video = this.video;
        if (!video.duration || !isFinite(video.duration)) return;
        let end = 0;
        const buffered = video.buffered;
        for (let i = 0; i < buffered.length; i++) {
            if (buffered.start(i) <= video.currentTime + 0.5) end = Math.max(end, buffered.end(i));
        }
        if (!end && buffered.length) end = buffered.end(buffered.length - 1);
        const pct = Math.min(100, (end / video.duration) * 100);
        this.timelineBuffer.style.width = pct + '%';
    }

    resetTimeline() {
        this.timelineFill.style.width = '0%';
        this.timelineBuffer.style.width = '0%';
        this.timelineThumb.style.left = '0%';
        this.timeCurrent.textContent = '0:00';
    }

    bindTimeline() {
        const wrapper = this.timelineWrapper;
        const track = this.timelineTrack;

        const seek = (clientX) => {
            const rect = track.getBoundingClientRect();
            if (!rect.width) return;
            let pct = (clientX - rect.left) / rect.width;
            pct = Math.max(0, Math.min(1, pct));
            const video = this.video;
            if (video.duration && isFinite(video.duration)) {
                video.currentTime = pct * video.duration;
                this.updateTimeline();
            }
        };

        wrapper.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            this.isSeeking = true;
            try {
                wrapper.setPointerCapture(event.pointerId);
            } catch (error) {
                // Pointer capture is optional.
            }
            seek(event.clientX);
        });

        wrapper.addEventListener('pointermove', (event) => {
            if (!this.isSeeking) return;
            event.preventDefault();
            seek(event.clientX);
        });

        const endSeek = (event) => {
            if (!this.isSeeking) return;
            this.isSeeking = false;
            try {
                if (wrapper.hasPointerCapture?.(event.pointerId)) {
                    wrapper.releasePointerCapture(event.pointerId);
                }
            } catch (error) {
                // Ignore.
            }
        };
        wrapper.addEventListener('pointerup', endSeek);
        wrapper.addEventListener('pointercancel', endSeek);
    }

    // ─── VIDEO EVENTS ───
    bindVideo() {
        const video = this.video;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'none';

        video.addEventListener('loadstart', () => {
            if (this.isActive) this.setLoading(true);
        });
        video.addEventListener('waiting', () => {
            if (this.isActive) this.setLoading(true);
        });
        video.addEventListener('stalled', () => {
            if (this.isActive) this.setLoading(true);
        });
        video.addEventListener('canplay', () => this.setLoading(false));
        video.addEventListener('canplaythrough', () => this.setLoading(false));
        video.addEventListener('playing', () => {
            this.setLoading(false);
            this.hideError();
            this.hideTapOverlay();
            this.retryCount = 0;
        });
        video.addEventListener('pause', () => this.setLoading(false));
        video.addEventListener('loadedmetadata', () => {
            if (video.duration && isFinite(video.duration)) {
                this.timeTotal.textContent = formatTime(video.duration);
            }
        });
        video.addEventListener('timeupdate', () => {
            if (!this.isSeeking) this.updateTimeline();
        });
        video.addEventListener('progress', () => this.updateBuffer());
        video.addEventListener('error', () => this.handleError());
        video.addEventListener('click', () => this.ctx.onVideoTap(this));

        this.tapOverlay.addEventListener('click', (event) => {
            event.stopPropagation();
            this.hideTapOverlay();
            this.ctx.onTapToPlay(this);
        });
        this.retryBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            this.retry();
        });
    }

    // ─── ACTION BUTTONS ───
    bindActions() {
        const reel = this.reel;

        this.likeBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            this.liked = !this.liked;
            if (this.liked) this.likes += 1;
            else this.likes = Math.max(0, this.likes - 1);

            this.likeBtn.classList.toggle('liked', this.liked);
            this.likeIcon.textContent = this.liked ? '❤️' : '🤍';
            this.likeCountEl.textContent = formatNumber(this.likes);
            if (this.statLikes) this.statLikes.textContent = `❤️ ${formatNumber(this.likes)}`;
            this.ctx.setLiked(reel.id, this.liked);
        });

        this.commentBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            openComments(reel, {
                onCountChange: (count) => {
                    if (this.commentCountEl) this.commentCountEl.textContent = String(count);
                }
            });
        });

        this.shareBtn.addEventListener('click', async (event) => {
            event.stopPropagation();
            const shareUrl = REELS_CONFIG.SHARE_URL;
            const shareData = { title: reel.title || 'Desi Reels', text: 'Watch this amazing reel!', url: shareUrl };
            if (navigator.share) {
                try {
                    await navigator.share(shareData);
                } catch (error) {
                    // User closed the share sheet.
                }
            } else {
                try {
                    await navigator.clipboard.writeText(shareUrl);
                    alert('🔗 Link copied!');
                } catch (error) {
                    window.open(`https://t.me/share/url?url=${encodeURIComponent(window.location.href)}`, '_blank');
                }
            }
        });

        this.muteBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            this.ctx.onMuteClick(this);
        });
    }

    flashIndicator(symbol) {
        this.indicator.textContent = symbol;
        this.indicator.classList.add('show');
        clearTimeout(this.indicatorTimer);
        this.indicatorTimer = setTimeout(() => {
            this.indicator.classList.remove('show');
        }, 600);
    }
}
