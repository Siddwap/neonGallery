import { REELS_CONFIG } from '../config.js';

// Loads reels from the same API as before, one random page at a time.
export class ReelsFeed {
    constructor({ onReels, onLoadingChange, onEmpty }) {
        this.onReels = onReels;
        this.onLoadingChange = onLoadingChange;
        this.onEmpty = onEmpty;

        this.offset = 0;
        this.hasMore = true;
        this.isLoading = false;
        this.emittedCount = 0;

        this.seenKeys = new Set();
        this.usedOffsets = new Set();

        this.retryTimer = null;
        this.retryDelay = 2000;
    }

    generateRandomOffset() {
        let attempts = 0;
        const maxAttempts = 20;
        while (attempts < maxAttempts) {
            const randomPage = Math.floor(Math.random() * (REELS_CONFIG.MAX_RANDOM_PAGE + 1));
            const newOffset = (randomPage * REELS_CONFIG.LIMIT) + REELS_CONFIG.LIMIT;
            if (!this.usedOffsets.has(newOffset)) {
                this.usedOffsets.add(newOffset);
                return newOffset;
            }
            attempts++;
        }
        const fallbackOffset = this.offset + REELS_CONFIG.LIMIT;
        this.usedOffsets.add(fallbackOffset);
        return fallbackOffset;
    }

    clearRetry() {
        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    }

    async loadMore() {
        if (this.isLoading || !this.hasMore) return;
        this.clearRetry();
        this.isLoading = true;
        this.onLoadingChange(true);

        const collected = [];
        try {
            let attempts = 0;
            // If a random page only has reels we already loaded, try another page.
            while (attempts < 4) {
                attempts++;
                const requestOffset = this.generateRandomOffset();
                const url = `${REELS_CONFIG.API_BASE}&offset=${requestOffset}&limit=${REELS_CONFIG.LIMIT}`;
                const res = await fetch(url);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();

                const videos = Array.isArray(data.videos) ? data.videos : [];
                if (videos.length === 0) {
                    this.hasMore = false;
                    break;
                }

                this.offset = requestOffset + videos.length;
                if (data.has_more === false || videos.length < REELS_CONFIG.LIMIT) this.hasMore = false;

                for (const reel of videos) {
                    if (!reel || !reel.video_url) continue;
                    const key = reel.id != null ? `id:${reel.id}` : `url:${reel.video_url}`;
                    if (this.seenKeys.has(key)) continue;
                    this.seenKeys.add(key);
                    collected.push(reel);
                }

                if (collected.length > 0 || !this.hasMore) break;
            }

            if (collected.length > 0) {
                this.emittedCount += collected.length;
                this.retryDelay = 2000;
                this.onReels(collected);
            } else if (this.emittedCount === 0) {
                this.onEmpty();
            }
        } catch (error) {
            console.error('Fetch reels failed:', error);
            if (this.emittedCount === 0) {
                this.hasMore = true;
                this.onEmpty();
            } else if (this.hasMore) {
                // Later page failed: try again after a short pause.
                this.clearRetry();
                this.retryTimer = setTimeout(() => {
                    this.retryTimer = null;
                    this.loadMore();
                }, this.retryDelay);
                this.retryDelay = Math.min(this.retryDelay * 2, 10000);
            }
        } finally {
            this.isLoading = false;
            this.onLoadingChange(false);
        }
    }

    retryInitial() {
        this.hasMore = true;
        this.loadMore();
    }
}
