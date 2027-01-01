// Built-in YouTube-style video player.
// Handles HLS (m3u8), DASH (mpd), FLV, TS and native formats (mp4, webm, mkv, mov).

import { resolveVideo } from './source.js';
import { loadScript } from './loader.js';

const CDN = {
    hls: 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js',
    dash: 'https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js',
    mpegts: 'https://cdn.jsdelivr.net/npm/mpegts.js@1.8.0/dist/mpegts.min.js'
};

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const ICONS = {
    play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
    replay: '<svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>',
    skip: '<svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7c3.3 0 6 2.7 6 6s-2.7 6-6 6-6-2.7-6-6H4c0 4.4 3.6 8 8 8s8-3.6 8-8-3.6-8-8-8z"/></svg>',
    volumeOn: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1-3.29-2.5-4.03v8.05c1.5-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>',
    volumeOff: '<svg viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/></svg>',
    pip: '<svg viewBox="0 0 24 24"><path d="M19 7h-8v6h8V7zm2-4H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18v14z"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>',
    exitFullscreen: '<svg viewBox="0 0 24 24"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>',
    rotate: '<svg viewBox="0 0 24 24"><path d="M7.5 5.6L10 7V2H5l1.6 1.6C5 5 4 6.9 4 9c0 2.6 1.6 4.9 4 5.7l.7-1.9C7 12.2 6 10.7 6 9c0-1.3.5-2.5 1.5-3.4zM12 4v2h4v-2h-4zm0 4v2h4V8h-4zm0 4v2h4v-2h-4zm6-8h2v12h-2z"/></svg>'
};

function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

export class VideoPlayer {
    constructor({ container, isActive }) {
        this.container = container;
        this.isActive = typeof isActive === 'function' ? isActive : () => true;
        this.current = null;
        this.loadToken = 0;
        this.duration = 0;
        this.previewRatio = null;
        this.hls = null;
        this.dash = null;
        this.mpegts = null;
        this.abortCtrl = null;
        this.loading = false;
        this.loadingText = 'Loading video…';
        this.errorActive = false;
        this.wantPlay = false;
        this.autoplayBlocked = false;
        this.kind = 'native';
        this.speed = 1;
        this.qualityOptions = [];
        this.qualityValue = -1;
        this.hideTimer = null;
        this.lastVolume = 1;
        this.lastTap = null;
        this.tapTimer = null;
        this.skipFlashTimer = null;
        this.fauxFs = false;
        this.tgNativeFs = false;
        this.rotated = false;

        this.render();
        this.bindDom();
        this.bindVideo();
        this.bindKeyboard();
    }

    render() {
        const speedItems = SPEEDS.map((speed) =>
            `<button type="button" class="vp-menu-item" data-speed="${speed}">${speed}x</button>`
        ).join('');

        this.container.innerHTML = `
            <div class="vp">
                <video class="vp-video" playsinline preload="metadata"></video>
                <div class="vp-spinner-wrap">
                    <div class="vp-spinner"></div>
                    <span class="vp-loading-text">Loading video…</span>
                </div>
                <div class="vp-center">
                    <button type="button" class="vp-big-play" aria-label="Play">
                        <span class="vp-big-icon icon-play">${ICONS.play}</span>
                        <span class="vp-big-icon icon-replay">${ICONS.replay}</span>
                    </button>
                </div>
                <div class="vp-error" role="alert">
                    <div class="vp-error-icon">⚠️</div>
                    <p class="vp-error-text"></p>
                    <button type="button" class="vp-retry">Retry</button>
                </div>
                <div class="vp-controls">
                    <div class="vp-progress" role="slider" aria-label="Seek" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
                        <div class="vp-progress-track">
                            <div class="vp-buffered"></div>
                            <div class="vp-played"><div class="vp-thumb"></div></div>
                        </div>
                    </div>
                    <div class="vp-buttons">
                        <button type="button" class="vp-btn vp-play-btn" aria-label="Play or pause">
                            <span class="icon-play">${ICONS.play}</span>
                            <span class="icon-pause">${ICONS.pause}</span>
                        </button>
                        <button type="button" class="vp-btn vp-skip-btn vp-rew" aria-label="Back 10 seconds">
                            ${ICONS.skip}<span class="vp-skip-num">10</span>
                        </button>
                        <button type="button" class="vp-btn vp-skip-btn vp-fwd" aria-label="Forward 10 seconds">
                            ${ICONS.skip}<span class="vp-skip-num">10</span>
                        </button>
                        <div class="vp-volume">
                            <button type="button" class="vp-btn vp-mute-btn" aria-label="Mute">${ICONS.volumeOn}</button>
                            <input class="vp-volume-range" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume">
                        </div>
                        <div class="vp-time">
                            <span class="vp-cur">0:00</span>
                            <span class="vp-sep">/</span>
                            <span class="vp-dur">0:00</span>
                        </div>
                        <div class="vp-spacer"></div>
                        <button type="button" class="vp-btn vp-text-btn vp-speed-btn" aria-label="Playback speed">1x</button>
                        <button type="button" class="vp-btn vp-text-btn vp-quality-btn" aria-label="Video quality" hidden>Auto</button>
                        <button type="button" class="vp-btn vp-pip-btn" aria-label="Picture in picture">${ICONS.pip}</button>
                        <button type="button" class="vp-btn vp-rotate-btn" aria-label="Rotate screen" style="display:none">${ICONS.rotate}</button>
                        <button type="button" class="vp-btn vp-fs-btn" aria-label="Fullscreen">${ICONS.fullscreen}</button>
                    </div>
                </div>
                <div class="vp-menu vp-speed-menu" hidden>${speedItems}</div>
                <div class="vp-menu vp-quality-menu" hidden></div>
                <div class="vp-skip-flash vp-skip-flash-left">${ICONS.skip}<span>10 seconds</span></div>
                <div class="vp-skip-flash vp-skip-flash-right">${ICONS.skip}<span>10 seconds</span></div>
            </div>
        `;

        const q = (sel) => this.container.querySelector(sel);
        this.root = q('.vp');
        this.video = q('.vp-video');
        this.dom = {
            spinnerText: q('.vp-loading-text'),
            bigPlay: q('.vp-big-play'),
            error: q('.vp-error'),
            errorText: q('.vp-error-text'),
            retry: q('.vp-retry'),
            controls: q('.vp-controls'),
            progress: q('.vp-progress'),
            buffered: q('.vp-buffered'),
            played: q('.vp-played'),
            playBtn: q('.vp-play-btn'),
            rew: q('.vp-rew'),
            fwd: q('.vp-fwd'),
            muteBtn: q('.vp-mute-btn'),
            volumeRange: q('.vp-volume-range'),
            cur: q('.vp-cur'),
            dur: q('.vp-dur'),
            speedBtn: q('.vp-speed-btn'),
            qualityBtn: q('.vp-quality-btn'),
            pipBtn: q('.vp-pip-btn'),
            rotateBtn: q('.vp-rotate-btn'),
            fsBtn: q('.vp-fs-btn'),
            speedMenu: q('.vp-speed-menu'),
            qualityMenu: q('.vp-quality-menu'),
            skipFlashLeft: q('.vp-skip-flash-left'),
            skipFlashRight: q('.vp-skip-flash-right')
        };

        const hidePip = !document.pictureInPictureEnabled || typeof this.video.requestPictureInPicture !== 'function';
        if (hidePip) this.dom.pipBtn.style.display = 'none';
        this.applySpeedUI();
    }

    bindDom() {
        const d = this.dom;

        d.bigPlay.addEventListener('click', (event) => {
            event.stopPropagation();
            this.userPlay();
        });

        d.retry.addEventListener('click', (event) => {
            event.stopPropagation();
            if (this.current) this.load(this.current.link, { title: this.current.title });
        });

        d.playBtn.addEventListener('click', () => this.togglePlay());
        d.rew.addEventListener('click', () => this.seekBy(-10));
        d.fwd.addEventListener('click', () => this.seekBy(10));

        d.muteBtn.addEventListener('click', () => this.toggleMute());
        d.volumeRange.addEventListener('input', () => {
            const value = Number(d.volumeRange.value);
            this.video.volume = value;
            this.video.muted = value === 0;
            if (value > 0) this.lastVolume = value;
        });

        d.speedBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            this.toggleMenu('speed');
        });
        d.qualityBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            this.toggleMenu('quality');
        });

        d.speedMenu.addEventListener('click', (event) => {
            const item = event.target.closest('[data-speed]');
            if (!item) return;
            this.setSpeed(Number(item.dataset.speed));
            this.closeMenus();
        });

        d.qualityMenu.addEventListener('click', (event) => {
            const item = event.target.closest('[data-quality]');
            if (!item) return;
            this.setQuality(Number(item.dataset.quality));
            this.closeMenus();
        });

        d.pipBtn.addEventListener('click', () => this.togglePiP());
        d.rotateBtn.addEventListener('click', () => this.toggleRotate());
        d.fsBtn.addEventListener('click', () => this.toggleFullscreen());

        // Show controls on mouse movement.
        this.root.addEventListener('pointermove', (event) => {
            if (event.pointerType === 'touch') return;
            this.showControls();
        });

        // Tap on the video area: single tap toggles controls (auto hide 3s).
        // Double tap on left half goes back 10s, right half goes forward 10s.
        this.root.addEventListener('click', (event) => {
            if (event.target.closest('.vp-controls, .vp-menu, .vp-big-play, .vp-error, .vp-skip-flash')) return;
            if (this.errorActive || !this.current) return;
            const rect = this.root.getBoundingClientRect();
            const side = (event.clientX - rect.left) < rect.width / 2 ? 'left' : 'right';
            const now = Date.now();
            const last = this.lastTap;
            if (last && now - last.time <= 300 && last.side === side) {
                clearTimeout(this.tapTimer);
                this.tapTimer = null;
                this.lastTap = null;
                this.doubleTapSkip(side);
                return;
            }
            this.lastTap = { time: now, side };
            clearTimeout(this.tapTimer);
            this.tapTimer = setTimeout(() => {
                this.tapTimer = null;
                this.lastTap = null;
                if (this.errorActive) return;
                if (this.video.paused) {
                    this.showControls();
                    return;
                }
                if (this.root.classList.contains('vp-controls-hidden')) this.showControls();
                else this.hideControlsNow();
            }, 310);
        });

        // Close menus when tapping anywhere else.
        this.root.addEventListener('pointerdown', (event) => {
            if (event.target.closest('.vp-menu, .vp-speed-btn, .vp-quality-btn')) return;
            this.closeMenus();
        }, true);

        this.bindProgress();

        document.addEventListener('fullscreenchange', () => this.updateFullscreenUI());
        document.addEventListener('webkitfullscreenchange', () => this.updateFullscreenUI());

        // Telegram fullscreen mode: sync UI when Telegram exits full screen on its own.
        const tg = this.tgWebApp();
        if (tg && typeof tg.onEvent === 'function') {
            tg.onEvent('fullscreenChanged', () => {
                this.updateFullscreenUI();
                // Only leave the in-app layout when native fullscreen was actually active.
                if (this.tgNativeFs && !tg.isFullscreen && this.fauxFs) this.exitFauxFullscreen(false);
                if (!tg.isFullscreen) this.tgNativeFs = false;
            });
            tg.onEvent('fullscreenFailed', () => {
                // Keep the in-app fullscreen layout when native fullscreen is unavailable.
                this.tgNativeFs = false;
                if (this.fauxFs) this.updateFullscreenUI();
            });
        }
    }

    bindProgress() {
        const bar = this.dom.progress;
        let dragging = false;

        const ratioFromEvent = (event) => {
            const rect = bar.getBoundingClientRect();
            // The progress bar may be drawn vertically (rotated layout). Detect
            // that from its rendered shape so seeking follows the long axis.
            const vertical = this.rotated || rect.height > rect.width;
            if (vertical) {
                if (!rect.height) return 0;
                return Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
            }
            if (!rect.width) return 0;
            return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        };

        const preview = (ratio) => {
            this.previewRatio = ratio;
            this.renderProgress(ratio);
            this.updateTime();
        };

        const finish = (event) => {
            if (!dragging) return;
            dragging = false;
            bar.classList.remove('dragging');
            const ratio = ratioFromEvent(event);
            this.previewRatio = null;
            if (this.duration && isFinite(this.duration)) {
                const target = Math.min(Math.max(0, ratio * this.duration), Math.max(0, this.duration - 0.05));
                try { this.video.currentTime = target; } catch (error) { /* ignore */ }
            }
            this.renderProgress();
            this.updateTime();
            this.showControls();
        };

        bar.addEventListener('pointerdown', (event) => {
            if (!this.current || this.errorActive || !this.duration) return;
            event.preventDefault();
            dragging = true;
            bar.classList.add('dragging');
            try { bar.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
            preview(ratioFromEvent(event));
        });
        bar.addEventListener('pointermove', (event) => {
            if (dragging) preview(ratioFromEvent(event));
        });
        bar.addEventListener('pointerup', finish);
        bar.addEventListener('pointercancel', () => {
            if (!dragging) return;
            dragging = false;
            bar.classList.remove('dragging');
            this.previewRatio = null;
            this.renderProgress();
            this.updateTime();
        });
    }

    bindVideo() {
        const v = this.video;

        v.addEventListener('loadedmetadata', () => {
            this.updateDuration();
            if (this.wantPlay && v.paused && !this.autoplayBlocked && !this.errorActive) {
                this.attemptPlay(this.loadToken);
            }
        });

        v.addEventListener('durationchange', () => this.updateDuration());

        v.addEventListener('play', () => {
            if (!this.current) return;
            this.wantPlay = true;
            this.root.classList.add('vp-playing');
            this.showBigPlay(false);
            this.showControls();
        });

        v.addEventListener('playing', () => {
            if (!this.current) return;
            this.autoplayBlocked = false;
            this.errorActive = false;
            this.root.classList.remove('vp-has-error', 'is-ended');
            this.setLoading(false);
            this.showBigPlay(false);
            this.root.classList.add('vp-playing');
            this.showControls();
        });

        v.addEventListener('pause', () => {
            if (!this.current) return;
            this.wantPlay = false;
            this.root.classList.remove('vp-playing');
            if (v.ended) {
                this.root.classList.add('is-ended');
                this.showBigPlay(true);
            } else if (!this.errorActive) {
                this.showBigPlay(true);
            }
            this.showControls();
        });

        v.addEventListener('ended', () => {
            if (!this.current) return;
            this.root.classList.remove('vp-playing');
            this.root.classList.add('is-ended');
            this.showBigPlay(true);
            this.setLoading(false);
            this.updateProgress();
        });

        v.addEventListener('waiting', () => {
            if (!this.current || this.errorActive) return;
            if (!v.paused) {
                this.setLoading(true, 'Buffering…');
                this.showBigPlay(false);
            }
        });

        v.addEventListener('canplay', () => {
            if (!this.current || this.errorActive) return;
            if (!v.seeking) this.setLoading(false);
            if (this.wantPlay && v.paused && !this.autoplayBlocked) {
                this.attemptPlay(this.loadToken);
            }
        });

        v.addEventListener('seeking', () => {
            if (!this.current || this.errorActive) return;
            this.setLoading(true, 'Loading…');
            this.showBigPlay(false);
        });

        v.addEventListener('seeked', () => {
            if (!this.current || this.errorActive) return;
            if (v.readyState >= 3) {
                this.setLoading(false);
                if (v.paused) this.showBigPlay(true);
            }
        });

        v.addEventListener('timeupdate', () => {
            if (this.previewRatio !== null) return;
            this.updateProgress();
            this.updateTime();
        });

        v.addEventListener('progress', () => {
            if (this.previewRatio === null) this.updateBuffered();
        });

        v.addEventListener('volumechange', () => this.updateVolumeUI());
        v.addEventListener('ratechange', () => {
            this.speed = v.playbackRate || 1;
            this.applySpeedUI();
        });

        v.addEventListener('error', () => this.onVideoError());
    }

    bindKeyboard() {
        document.addEventListener('keydown', (event) => {
            if (!this.isActive() || !this.current) return;
            const tag = (event.target && event.target.tagName) || '';
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (event.target && event.target.isContentEditable)) return;
            if (event.ctrlKey || event.metaKey || event.altKey) return;

            const key = event.key;
            let handled = true;
            if (key === ' ' || key === 'k' || key === 'K') {
                this.togglePlay();
            } else if (key === 'ArrowLeft') {
                this.seekBy(-5);
            } else if (key === 'ArrowRight') {
                this.seekBy(5);
            } else if (key === 'j' || key === 'J') {
                this.seekBy(-10);
            } else if (key === 'l' || key === 'L') {
                this.seekBy(10);
            } else if (key === 'ArrowUp') {
                this.setVolume(Math.min(1, this.video.volume + 0.1));
            } else if (key === 'ArrowDown') {
                this.setVolume(Math.max(0, this.video.volume - 0.1));
            } else if (key === 'm' || key === 'M') {
                this.toggleMute();
            } else if (key === 'f' || key === 'F') {
                this.toggleFullscreen();
            } else if (key >= '0' && key <= '9') {
                const ratio = Number(key) / 10;
                if (this.duration && isFinite(this.duration)) {
                    this.seekTo(ratio * this.duration);
                }
            } else {
                handled = false;
            }
            if (handled) {
                event.preventDefault();
                this.showControls();
            }
        });
    }

    // ─── Public API ───

    async load(link, options = {}) {
        const token = ++this.loadToken;
        this.destroyEngine();
        this.current = { link, title: options.title || '' };
        this.rotated = false;
        this.errorActive = false;
        this.autoplayBlocked = false;
        this.wantPlay = true;
        this.duration = 0;
        this.previewRatio = null;
        this.kind = 'native';

        this.root.classList.remove('vp-has-error', 'is-ended', 'vp-playing');
        this.root.classList.add('vp-controls-hidden');
        this.closeMenus();
        this.dom.errorText.textContent = '';
        this.showBigPlay(false);
        this.setQualityOptions([]);
        this.resetVideoElement();
        this.applyRotation();
        this.dom.played.style.width = '0%';
        this.dom.buffered.style.width = '0%';
        this.dom.cur.textContent = '0:00';
        this.dom.dur.textContent = '0:00';
        this.setLoading(true, 'Loading video…');

        const ctrl = new AbortController();
        this.abortCtrl = ctrl;

        try {
            const resolved = await resolveVideo(link, {
                signal: ctrl.signal,
                onStatus: (text) => {
                    if (token !== this.loadToken) return;
                    this.setLoading(true, text);
                }
            });
            if (token !== this.loadToken) return;
            await this.attachSource(resolved, token);
        } catch (error) {
            if (token !== this.loadToken) return;
            if (error && error.name === 'AbortError') return;
            this.setLoading(false);
            this.showError((error && error.message) || 'Video could not be loaded. Try again.');
        } finally {
            if (this.abortCtrl === ctrl) this.abortCtrl = null;
        }
    }

    stop() {
        this.loadToken++;
        this.destroyEngine();
        this.current = null;
        this.rotated = false;
        this.errorActive = false;
        this.wantPlay = false;
        this.autoplayBlocked = false;
        this.duration = 0;
        this.previewRatio = null;
        this.setLoading(false);
        this.root.classList.remove('vp-has-error', 'is-ended', 'vp-playing', 'vp-controls-hidden');
        this.showBigPlay(false);
        this.closeMenus();
        this.setQualityOptions([]);
        this.resetVideoElement();
        this.applyRotation();
        this.dom.played.style.width = '0%';
        this.dom.buffered.style.width = '0%';
        this.dom.cur.textContent = '0:00';
        this.dom.dur.textContent = '0:00';
        clearTimeout(this.hideTimer);
        clearTimeout(this.tapTimer);
        clearTimeout(this.skipFlashTimer);
        this.lastTap = null;
        this.tapTimer = null;
        this.skipFlashTimer = null;
        this.dom.skipFlashLeft.classList.remove('show');
        this.dom.skipFlashRight.classList.remove('show');
        this.exitFauxFullscreen(true);
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        if (fsEl) {
            try {
                if (document.exitFullscreen) document.exitFullscreen();
                else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
            } catch (error) { /* ignore */ }
        }
    }

    isPlaying() {
        return !!(this.current && !this.video.paused && !this.video.ended);
    }

    // ─── Source playback ───

    async attachSource({ url, kind }, token) {
        if (token !== this.loadToken) return;
        this.kind = kind;
        this.setLoading(true, 'Loading video…');

        if (kind === 'error') {
            throw new Error('The video server returned an error page. Try again.');
        }

        if (kind === 'hls') {
            await this.attachHls(url, token);
            return;
        }
        if (kind === 'dash') {
            await this.attachDash(url, token);
            return;
        }
        if (kind === 'flv' || kind === 'ts') {
            await this.attachMpegts(url, kind, token);
            return;
        }
        this.attachNative(url, token);
    }

    async attachHls(url, token) {
        let scriptOk = true;
        try {
            await loadScript(CDN.hls);
        } catch (error) {
            scriptOk = false;
        }
        if (token !== this.loadToken) return;

        const HlsLib = window.Hls;
        if (scriptOk && HlsLib && HlsLib.isSupported()) {
            const hls = new HlsLib({
                enableWorker: true,
                lowLatencyMode: false,
                maxBufferLength: 30,
                maxMaxBufferLength: 60,
                backBufferLength: 30,
                startFragPrefetch: true,
                capLevelToPlayerSize: true
            });
            this.hls = hls;
            let networkRetries = 0;
            let mediaRetries = 0;

            hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
                if (token !== this.loadToken) return;
                this.setupHlsLevels(hls);
                this.attemptPlay(token);
            });

            hls.on(HlsLib.Events.LEVEL_SWITCHED, () => {
                if (token !== this.loadToken) return;
                this.updateQualityLabel();
            });

            hls.on(HlsLib.Events.ERROR, (event, data) => {
                if (token !== this.loadToken || !data || !data.fatal) return;
                if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
                    networkRetries++;
                    hls.startLoad();
                    return;
                }
                if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
                    mediaRetries++;
                    hls.recoverMediaError();
                    return;
                }
                this.setLoading(false);
                this.showError('This stream could not be played. Try again.');
            });

            hls.loadSource(url);
            hls.attachMedia(this.video);
            return;
        }

        if (this.video.canPlayType('application/vnd.apple.mpegurl')) {
            this.attachNative(url, token);
            return;
        }
        throw new Error('HLS playback is not supported on this device.');
    }

    setupHlsLevels(hls) {
        const levels = hls.levels || [];
        const hasQualityInfo = levels.some((level) => level && (level.height || level.bitrate));
        if (!hasQualityInfo) {
            // Single unknown-quality stream: no quality menu needed.
            this.qualityValue = -1;
            this.setQualityOptions([]);
            return;
        }
        const options = [{ label: 'Auto', value: -1 }];
        const seen = new Set();
        levels.forEach((level, index) => {
            const label = level.height
                ? `${level.height}p`
                : `${Math.round((level.bitrate || 0) / 1000)} kbps`;
            if (seen.has(label)) return;
            seen.add(label);
            options.push({ label, value: index });
        });
        this.qualityValue = -1;
        this.setQualityOptions(options.length > 1 ? options : []);
        this.updateQualityLabel();
    }

    setQualityOptions(options) {
        this.qualityOptions = options || [];
        const btn = this.dom.qualityBtn;
        const menu = this.dom.qualityMenu;
        if (!this.qualityOptions.length) {
            btn.hidden = true;
            menu.hidden = true;
            menu.innerHTML = '';
            return;
        }
        btn.hidden = false;
        menu.innerHTML = this.qualityOptions.map((opt) =>
            `<button type="button" class="vp-menu-item${opt.value === this.qualityValue ? ' active' : ''}" data-quality="${opt.value}">${opt.label}</button>`
        ).join('');
        this.updateQualityLabel();
    }

    updateQualityLabel() {
        const btn = this.dom.qualityBtn;
        if (!this.qualityOptions.length) return;
        if (this.qualityValue === -1 && this.hls && this.hls.autoLevelEnabled && this.hls.currentLevel >= 0) {
            const level = this.hls.levels[this.hls.currentLevel];
            btn.textContent = level && level.height ? `Auto (${level.height}p)` : 'Auto';
        } else {
            const active = this.qualityOptions.find((opt) => opt.value === this.qualityValue);
            btn.textContent = active ? active.label : 'Auto';
        }
        this.dom.qualityMenu.querySelectorAll('[data-quality]').forEach((item) => {
            item.classList.toggle('active', Number(item.dataset.quality) === this.qualityValue);
        });
    }

    setQuality(value) {
        this.qualityValue = value;
        if (this.hls) {
            try { this.hls.currentLevel = value; } catch (error) { /* ignore */ }
        }
        this.updateQualityLabel();
        this.showControls();
    }

    async attachDash(url, token) {
        try {
            await loadScript(CDN.dash);
        } catch (error) {
            throw new Error('Player library could not be loaded. Check your connection and try again.');
        }
        if (token !== this.loadToken) return;
        const dashjs = window.dashjs;
        if (!dashjs) throw new Error('DASH playback is not supported on this device.');

        const player = dashjs.MediaPlayer().create();
        this.dash = player;
        try {
            player.updateSettings({
                streaming: {
                    buffer: {
                        fastSwitchEnabled: true,
                        bufferTimeAtTopQuality: 20,
                        bufferTimeAtTopQualityLongForm: 30,
                        bufferTimeDefault: 20,
                        initialBufferLevel: 2,
                        stableBufferTime: 20
                    }
                }
            });
        } catch (error) {
            // Older dash.js builds use different setting names. Defaults still work.
        }
        player.on('error', () => {
            if (token !== this.loadToken) return;
            this.setLoading(false);
            this.showError('This stream could not be played. Try again.');
        });
        player.initialize(this.video, url, false);
        this.attemptPlay(token);
    }

    async attachMpegts(url, kind, token) {
        try {
            await loadScript(CDN.mpegts);
        } catch (error) {
            throw new Error('Player library could not be loaded. Check your connection and try again.');
        }
        if (token !== this.loadToken) return;
        const mpegts = window.mpegts;
        if (!mpegts || !mpegts.isSupported()) {
            throw new Error('This video format is not supported on this device.');
        }
        const player = mpegts.createPlayer(
            { type: kind === 'flv' ? 'flv' : 'mpegts', isLive: false, url },
            { enableWorker: true, lazyLoad: true, reuseRedirectedURL: true }
        );
        this.mpegts = player;
        player.on(mpegts.Events.ERROR, () => {
            if (token !== this.loadToken) return;
            this.setLoading(false);
            this.showError('This stream could not be played. Try again.');
        });
        player.attachMediaElement(this.video);
        player.load();
        this.attemptPlay(token);
    }

    attachNative(url, token) {
        const v = this.video;
        v.preload = 'metadata';
        v.src = url;
        v.load();
        this.attemptPlay(token);
    }

    resetVideoElement() {
        const v = this.video;
        try { v.pause(); } catch (error) { /* ignore */ }
        try {
            v.removeAttribute('src');
            v.load();
        } catch (error) {
            // Ignore reset failures.
        }
    }

    destroyEngine() {
        if (this.abortCtrl) {
            try { this.abortCtrl.abort(); } catch (error) { /* ignore */ }
            this.abortCtrl = null;
        }
        if (this.hls) {
            try { this.hls.destroy(); } catch (error) { /* ignore */ }
            this.hls = null;
        }
        if (this.dash) {
            try { this.dash.reset(); } catch (error) { /* ignore */ }
            this.dash = null;
        }
        if (this.mpegts) {
            try {
                this.mpegts.pause();
                this.mpegts.unload();
                this.mpegts.detachMediaElement();
                this.mpegts.destroy();
            } catch (error) { /* ignore */ }
            this.mpegts = null;
        }
        this.qualityOptions = [];
    }

    // ─── Playback control ───

    attemptPlay(token) {
        if (token !== this.loadToken || !this.current || this.errorActive || !this.wantPlay) return;
        let promise;
        try {
            promise = this.video.play();
        } catch (error) {
            return;
        }
        if (promise && promise.catch) {
            promise.catch((error) => {
                if (token !== this.loadToken) return;
                if (error && error.name === 'NotAllowedError') {
                    this.autoplayBlocked = true;
                    if (this.video.readyState >= 3) this.setLoading(false);
                    this.showBigPlay(true);
                }
            });
        }
    }

    userPlay() {
        if (!this.current || this.errorActive) return;
        this.autoplayBlocked = false;
        this.wantPlay = true;
        this.closeMenus();
        let promise;
        try {
            promise = this.video.play();
        } catch (error) {
            return;
        }
        if (promise && promise.catch) {
            promise.catch((error) => {
                if (error && error.name === 'NotAllowedError') {
                    this.autoplayBlocked = true;
                    this.showBigPlay(true);
                }
            });
        }
        this.showControls();
    }

    togglePlay() {
        if (!this.current || this.errorActive) return;
        if (this.video.paused || this.video.ended) {
            if (this.video.ended) {
                try { this.video.currentTime = 0; } catch (error) { /* ignore */ }
            }
            this.userPlay();
        } else {
            this.wantPlay = false;
            this.video.pause();
        }
    }

    seekTo(time) {
        if (!this.current || !this.duration) return;
        const target = Math.min(Math.max(0, time), Math.max(0, this.duration - 0.05));
        try { this.video.currentTime = target; } catch (error) { /* ignore */ }
    }

    seekBy(delta) {
        if (!this.current) return;
        const current = this.video.currentTime || 0;
        const target = this.duration ? current + delta : Math.max(0, current + delta);
        this.seekTo(target);
        this.showControls();
    }

    doubleTapSkip(side) {
        if (!this.current || this.errorActive) return;
        this.seekBy(side === 'left' ? -10 : 10);
        this.flashSkip(side);
    }

    flashSkip(side) {
        const left = this.dom.skipFlashLeft;
        const right = this.dom.skipFlashRight;
        left.classList.toggle('show', side === 'left');
        right.classList.toggle('show', side === 'right');
        clearTimeout(this.skipFlashTimer);
        this.skipFlashTimer = setTimeout(() => {
            left.classList.remove('show');
            right.classList.remove('show');
        }, 650);
    }

    setVolume(value) {
        const v = this.video;
        const volume = Math.min(1, Math.max(0, value));
        v.volume = volume;
        v.muted = volume === 0;
        if (volume > 0) this.lastVolume = volume;
    }

    toggleMute() {
        const v = this.video;
        if (v.muted || v.volume === 0) {
            v.muted = false;
            if (v.volume === 0) v.volume = this.lastVolume || 1;
        } else {
            this.lastVolume = v.volume;
            v.muted = true;
        }
    }

    setSpeed(speed) {
        this.speed = speed;
        try { this.video.playbackRate = speed; } catch (error) { /* ignore */ }
        this.applySpeedUI();
        this.showControls();
    }

    applySpeedUI() {
        const label = `${this.speed}x`;
        this.dom.speedBtn.textContent = label;
        this.dom.speedMenu.querySelectorAll('[data-speed]').forEach((item) => {
            item.classList.toggle('active', Number(item.dataset.speed) === this.speed);
        });
    }

    async togglePiP() {
        if (!document.pictureInPictureEnabled) return;
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else if (this.current) {
                await this.video.requestPictureInPicture();
            }
        } catch (error) {
            // Picture in picture can fail on some devices. Nothing else to do.
        }
    }

    tgWebApp() {
        const tg = window.Telegram && window.Telegram.WebApp;
        if (!tg || !tg.platform || tg.platform === 'unknown') return null;
        return tg;
    }

    isFullscreen() {
        return this.fauxFs || !!(document.fullscreenElement || document.webkitFullscreenElement);
    }

    toggleFullscreen() {
        const root = this.root;
        const tg = this.tgWebApp();
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;

        // Telegram WebView blocks the browser fullscreen API on mobile.
        // Inside Telegram, use Telegram fullscreen (Bot API 8.0+) plus an in-app fullscreen layout.
        if (tg) {
            if (this.fauxFs) {
                this.exitFauxFullscreen(true);
                this.tgNativeFs = false;
            } else {
                try { if (typeof tg.expand === 'function') tg.expand(); } catch (error) { /* ignore */ }
                try { if (typeof tg.disableVerticalSwipes === 'function') tg.disableVerticalSwipes(); } catch (error) { /* ignore */ }
                this.enterFauxFullscreen();
                if (typeof tg.requestFullscreen === 'function' && typeof tg.isVersionAtLeast === 'function' && tg.isVersionAtLeast('8.0') && !tg.isFullscreen) {
                    this.tgNativeFs = true;
                    try { tg.requestFullscreen(); } catch (error) { this.tgNativeFs = false; /* ignore */ }
                }
            }
            return;
        }

        if (fsEl) {
            try {
                if (document.exitFullscreen) document.exitFullscreen();
                else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
            } catch (error) { /* ignore */ }
            return;
        }
        if (this.fauxFs) {
            this.exitFauxFullscreen(false);
            return;
        }
        try {
            if (root.requestFullscreen) {
                const result = root.requestFullscreen();
                if (result && typeof result.catch === 'function') {
                    result.catch(() => {
                        if (!this.isFullscreen()) this.enterFauxFullscreen();
                    });
                }
            } else if (root.webkitRequestFullscreen) {
                root.webkitRequestFullscreen();
            } else if (this.video.webkitEnterFullscreen) {
                this.video.webkitEnterFullscreen();
            } else {
                this.enterFauxFullscreen();
            }
        } catch (error) {
            this.enterFauxFullscreen();
        }
    }

    enterFauxFullscreen() {
        if (this.fauxFs) return;
        this.fauxFs = true;
        this.root.classList.add('vp-faux-fs');
        this.showControls();
        this.updateFullscreenUI();
    }

    exitFauxFullscreen(exitTelegram) {
        if (!this.fauxFs) return;
        this.tgNativeFs = false;
        this.fauxFs = false;
        this.root.classList.remove('vp-faux-fs');
        this.updateFullscreenUI();
        if (exitTelegram) {
            const tg = this.tgWebApp();
            if (tg && tg.isFullscreen && typeof tg.exitFullscreen === 'function') {
                try { tg.exitFullscreen(); } catch (error) { /* ignore */ }
            }
        }
    }

    updateFullscreenUI() {
        const isFs = this.isFullscreen();
        this.dom.fsBtn.innerHTML = isFs ? ICONS.exitFullscreen : ICONS.fullscreen;
        this.dom.fsBtn.setAttribute('aria-label', isFs ? 'Exit fullscreen' : 'Fullscreen');
        if (this.dom.rotateBtn) {
            this.dom.rotateBtn.style.display = isFs ? '' : 'none';
        }
        if (!isFs && this.rotated) {
            this.rotated = false;
            this.applyRotation();
        }
    }

    toggleRotate() {
        this.rotated = !this.rotated;
        this.applyRotation();
        this.showControls();
    }

    applyRotation() {
        const root = this.root;
        if (!root) return;
        if (this.rotated) {
            // Force a landscape layout without scaling, so nothing zooms and the
            // timeline/controls stay usable (works in Telegram mini app too).
            root.classList.add('vp-rotated');
            root.style.position = 'fixed';
            root.style.top = '0';
            root.style.left = '0';
            root.style.width = '100vh';
            root.style.height = '100vw';
            root.style.transform = 'rotate(90deg) translateY(-100%)';
            root.style.transformOrigin = 'top left';
        } else {
            root.classList.remove('vp-rotated');
            root.style.position = '';
            root.style.top = '';
            root.style.left = '';
            root.style.width = '';
            root.style.height = '';
            root.style.transform = '';
            root.style.transformOrigin = '';
        }
        if (this.video) {
            this.video.style.transform = '';
            this.video.style.transformOrigin = '';
        }
        // Best-effort native orientation lock; ignore when unsupported.
        try {
            if (this.rotated && screen.orientation && typeof screen.orientation.lock === 'function') {
                screen.orientation.lock('landscape').catch(() => {});
            } else if (!this.rotated && screen.orientation && typeof screen.orientation.unlock === 'function') {
                screen.orientation.unlock();
            }
        } catch (error) { /* ignore */ }

    }

    // ─── UI state ───

    setLoading(show, text) {
        this.loading = !!show;
        this.root.classList.toggle('vp-is-loading', this.loading);
        if (text) {
            this.loadingText = text;
            this.dom.spinnerText.textContent = text;
        }
        if (this.loading) {
            this.showBigPlay(false);
        }
    }

    showError(message) {
        this.errorActive = !!message;
        this.root.classList.toggle('vp-has-error', this.errorActive);
        if (message) {
            this.dom.errorText.textContent = message;
            this.setLoading(false);
            this.showBigPlay(false);
            this.showControls();
        }
    }

    showBigPlay(show) {
        this.dom.bigPlay.classList.toggle('show', !!show);
    }

    showControls() {
        clearTimeout(this.hideTimer);
        this.root.classList.remove('vp-controls-hidden');
        if (this.isPlaying() && !this.loading && !this.errorActive && !this.isMenuOpen()) {
            this.hideTimer = setTimeout(() => {
                if (this.isPlaying() && !this.isMenuOpen()) {
                    this.root.classList.add('vp-controls-hidden');
                }
            }, 3000);
        }
    }

    hideControlsNow() {
        if (!this.isPlaying() || this.isMenuOpen()) return;
        clearTimeout(this.hideTimer);
        this.root.classList.add('vp-controls-hidden');
    }

    isMenuOpen() {
        return !this.dom.speedMenu.hidden || !this.dom.qualityMenu.hidden;
    }

    closeMenus() {
        this.dom.speedMenu.hidden = true;
        this.dom.qualityMenu.hidden = true;
    }

    toggleMenu(which) {
        const menu = which === 'speed' ? this.dom.speedMenu : this.dom.qualityMenu;
        const other = which === 'speed' ? this.dom.qualityMenu : this.dom.speedMenu;
        other.hidden = true;
        menu.hidden = !menu.hidden;
        clearTimeout(this.hideTimer);
        this.root.classList.remove('vp-controls-hidden');
    }

    updateDuration() {
        const d = this.video.duration;
        this.duration = isFinite(d) && d > 0 ? d : 0;
        this.dom.dur.textContent = formatTime(this.duration);
    }

    updateProgress() {
        this.renderProgress();
        this.updateBuffered();
    }

    renderProgress(previewRatio) {
        const v = this.video;
        let ratio = previewRatio;
        if (ratio === null || ratio === undefined) {
            ratio = this.duration ? v.currentTime / this.duration : 0;
        }
        ratio = Math.min(1, Math.max(0, ratio || 0));
        this.dom.played.style.width = `${ratio * 100}%`;
        this.dom.progress.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    }

    updateTime() {
        const v = this.video;
        const current = this.previewRatio !== null && this.duration
            ? this.previewRatio * this.duration
            : v.currentTime;
        this.dom.cur.textContent = formatTime(current || 0);
        this.dom.dur.textContent = formatTime(this.duration || 0);
    }

    updateBuffered() {
        const v = this.video;
        let end = 0;
        try {
            for (let i = 0; i < v.buffered.length; i++) {
                const item = v.buffered.end(i);
                if (item > end) end = item;
            }
        } catch (error) {
            end = 0;
        }
        const ratio = this.duration ? Math.min(1, end / this.duration) : 0;
        this.dom.buffered.style.width = `${ratio * 100}%`;
    }

    updateVolumeUI() {
        const v = this.video;
        const muted = v.muted || v.volume === 0;
        this.dom.muteBtn.innerHTML = muted ? ICONS.volumeOff : ICONS.volumeOn;
        this.dom.muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
        this.dom.volumeRange.value = String(muted ? 0 : v.volume);
    }

    onVideoError() {
        if (!this.current || this.errorActive) return;
        if (!this.video.getAttribute('src') && !this.hls && !this.dash && !this.mpegts) return;
        const err = this.video.error;
        let message = 'Video could not be played. Try again.';
        if (err) {
            if (err.code === 2) message = 'Network error while loading the video. Check your connection and try again.';
            else if (err.code === 3) message = 'This video format is not supported on this device.';
            else if (err.code === 4) message = 'This video is not available right now. Try again.';
        }
        this.setLoading(false);
        this.showError(message);
    }
}
