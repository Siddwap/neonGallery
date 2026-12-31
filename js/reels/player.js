import { ReelSlide } from './slide.js';
import { initMonetagInApp } from './ads.js';
import { getReelsMuted, setReelsMuted } from '../storage.js';

const SCROLL_IDLE_MS = 90;

// Controls which reel is active, plays only that reel, and preloads only its neighbors.
export class ReelsPlayer {
    constructor({ container, tapToPlay, initialLoader, loadMoreIndicator, emptyState, networkError, networkBanner, feed }) {
        this.container = container;
        this.tapToPlay = tapToPlay;
        this.initialLoader = initialLoader;
        this.loadMoreIndicator = loadMoreIndicator;
        this.emptyState = emptyState;
        this.networkError = networkError;
        this.networkBanner = networkBanner;
        this.feed = feed;

        this.slides = [];
        this.activeIndex = -1;
        this.likedIds = new Set();

        this.audioUnlocked = false;
        this.userMuted = getReelsMuted();
        this.isVisible = !document.hidden;
        this.adShowing = false;
        this.adCheckTimer = null;

        this.scrollIdleTimer = null;
        this.resizeTimer = null;

        this.slideContext = {
            isLiked: (id) => this.likedIds.has(id),
            setLiked: (id, liked) => {
                if (liked) this.likedIds.add(id);
                else this.likedIds.delete(id);
            },
            onTapToPlay: (slide) => this.onTapToPlay(slide),
            onVideoTap: (slide) => this.onVideoTap(slide),
            onMuteClick: () => this.toggleMute(),
            onNeedsResume: (slide) => this.onNeedsResume(slide)
        };

        this.bind();
    }

    get activeSlide() {
        return this.activeIndex >= 0 ? this.slides[this.activeIndex] : null;
    }

    get hasSlides() {
        return this.slides.length > 0;
    }

    bind() {
        this.container.addEventListener('scroll', () => this.onScroll(), { passive: true });
        this.tapToPlay.addEventListener('click', () => this.unlock());

        window.addEventListener('resize', () => this.onResize());
        window.addEventListener('orientationchange', () => this.onResize());
        document.addEventListener('visibilitychange', () => this.onVisibility());
        document.addEventListener('keydown', (event) => this.onKeyDown(event));

        this.checkAdOverlay = this.checkAdOverlay.bind(this);
        this.adCheckTimer = setInterval(this.checkAdOverlay, 200);
    }

    // ─── AD OVERLAY ───
    // Monetag In-App ads cover the page with a full-screen iframe.
    // Pause the reel while that iframe is on screen, and resume when it closes.
    getVisibleAdFrame() {
        const frames = document.querySelectorAll('iframe');
        if (!frames.length) return null;
        const width = window.innerWidth;
        const height = window.innerHeight;
        for (const frame of frames) {
            const rect = frame.getBoundingClientRect();
            if (rect.width < width * 0.5 || rect.height < height * 0.5) continue;
            if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= height || rect.left >= width) continue;
            const style = window.getComputedStyle(frame);
            if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) continue;
            if (document.elementFromPoint(width / 2, height / 2) === frame) return frame;
        }
        return null;
    }

    checkAdOverlay() {
        const adVisible = !!this.getVisibleAdFrame();
        if (adVisible === this.adShowing) return;
        this.adShowing = adVisible;
        if (adVisible) {
            const slide = this.activeSlide;
            if (slide) slide.pause();
        } else if (this.audioUnlocked && this.isVisible) {
            this.playActive();
        }
    }

    // ─── FEED EVENTS ───
    setLoadingState(isLoading) {
        const showInitial = isLoading && !this.hasSlides;
        const showMore = isLoading && this.hasSlides;
        this.initialLoader.classList.toggle('show', showInitial);
        this.loadMoreIndicator.classList.toggle('show', showMore);
    }

    showEmptyState() {
        this.initialLoader.classList.remove('show');
        this.loadMoreIndicator.classList.remove('show');
        this.hideNetworkState();
        this.emptyState.classList.add('show');
    }

    hideEmptyState() {
        this.emptyState.classList.remove('show');
    }

    // First load failed: full-screen No internet screen.
    // Later page failed: keep playing and show a small Retry banner.
    showNetworkError(hasContent) {
        this.initialLoader.classList.remove('show');
        this.loadMoreIndicator.classList.remove('show');
        this.emptyState.classList.remove('show');
        this.networkError.classList.toggle('show', !hasContent);
        this.networkBanner.classList.toggle('show', !!hasContent);
    }

    hideNetworkState() {
        this.networkError.classList.remove('show');
        this.networkBanner.classList.remove('show');
    }

    addReels(reels) {
        if (!reels || reels.length === 0) return;
        this.hideNetworkState();
        this.emptyState.classList.remove('show');

        const isFirstBatch = this.slides.length === 0;
        const startIndex = this.slides.length;

        reels.forEach((reel, i) => {
            const slide = new ReelSlide(reel, startIndex + i, this.slideContext);
            this.slides.push(slide);
            this.container.appendChild(slide.el);
        });

        if (isFirstBatch) this.activate(0);
    }

    // ─── ACTIVE REEL ───
    activate(index, { force = false } = {}) {
        if (index < 0 || index >= this.slides.length) return;
        if (index === this.activeIndex && !force) return;

        const previous = this.activeSlide;
        if (previous) {
            previous.setActive(false);
            previous.pause();
        }

        this.activeIndex = index;
        const current = this.slides[index];
        current.setActive(true);
        this.updateWindow();

        if (this.audioUnlocked && this.isVisible && !this.adShowing) {
            current.play({ muted: this.userMuted });
        }
        this.maybeLoadMore();
    }

    // Active + next reel are buffered, previous keeps metadata only, all others are freed.
    updateWindow() {
        const active = this.activeIndex;
        this.slides.forEach((slide, index) => {
            const distance = index - active;
            if (distance === 0) slide.ensureLoaded('auto');
            else if (distance === 1) slide.ensureLoaded('auto');
            else if (distance === -1) slide.ensureLoaded('metadata');
            else slide.unload();
        });
    }

    playActive() {
        const slide = this.activeSlide;
        if (!slide || !this.audioUnlocked || !this.isVisible || this.adShowing) return;
        slide.play({ muted: this.userMuted });
    }

    unlock() {
        if (this.audioUnlocked) return;
        this.audioUnlocked = true;
        this.tapToPlay.classList.add('hide');
        initMonetagInApp();
        this.playActive();
    }

    onTapToPlay(slide) {
        if (slide !== this.activeSlide) return;
        if (!this.audioUnlocked) {
            this.unlock();
            return;
        }
        this.playActive();
    }

    onNeedsResume(slide) {
        if (slide === this.activeSlide && this.audioUnlocked && this.isVisible && !this.adShowing) {
            this.playActive();
        }
    }

    onVideoTap(slide) {
        if (!this.audioUnlocked || slide !== this.activeSlide) return;
        const video = slide.video;
        if (video.paused) {
            slide.flashIndicator('▶');
            this.playActive();
        } else {
            video.pause();
            slide.flashIndicator('⏸');
        }
    }

    toggleMute() {
        if (!this.audioUnlocked) return;
        this.userMuted = !this.userMuted;
        setReelsMuted(this.userMuted);
        this.slides.forEach((slide) => slide.applyMute(this.userMuted));
    }

    // ─── SCROLL ───
    onScroll() {
        if (this.scrollIdleTimer) clearTimeout(this.scrollIdleTimer);
        this.scrollIdleTimer = setTimeout(() => {
            this.scrollIdleTimer = null;
            this.settle();
        }, SCROLL_IDLE_MS);
        this.maybeLoadMore();
    }

    settle() {
        if (!this.slides.length) return;
        const height = this.container.clientHeight;
        if (!height) return;
        const index = Math.max(0, Math.min(this.slides.length - 1, Math.round(this.container.scrollTop / height)));
        if (index !== this.activeIndex) this.activate(index);
    }

    maybeLoadMore() {
        if (!this.feed.hasMore || this.feed.isLoading || !this.slides.length) return;
        if (this.activeIndex >= this.slides.length - 4) this.feed.loadMore();
    }

    onResize() {
        if (this.resizeTimer) clearTimeout(this.resizeTimer);
        this.resizeTimer = setTimeout(() => {
            this.resizeTimer = null;
            if (this.activeIndex < 0) return;
            const height = this.container.clientHeight;
            if (height > 0) this.container.scrollTop = this.activeIndex * height;
        }, 150);
    }

    onVisibility() {
        this.isVisible = !document.hidden;
        if (!this.isVisible) {
            const slide = this.activeSlide;
            if (slide) slide.pause();
        } else if (this.audioUnlocked) {
            this.playActive();
        }
    }

    onKeyDown(event) {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        if (!this.slides.length) return;
        event.preventDefault();
        const target = this.activeIndex + (event.key === 'ArrowDown' ? 1 : -1);
        if (target < 0 || target >= this.slides.length) return;
        const height = this.container.clientHeight;
        this.container.scrollTo({ top: target * height, behavior: 'smooth' });
    }
}
