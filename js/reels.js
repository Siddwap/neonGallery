import { ReelsFeed } from './reels/feed.js';
import { ReelsPlayer } from './reels/player.js';

const tg = window.Telegram?.WebApp;
if (tg) {
    tg.ready();
    tg.expand();
    if (tg.BackButton) {
        tg.BackButton.show();
        tg.BackButton.onClick(() => {
            window.location.href = 'index.html';
        });
    }
}

const reelsContainer = document.getElementById('reelsContainer');
const loadMoreIndicator = document.getElementById('loadMoreIndicator');
const emptyState = document.getElementById('emptyState');
const emptyRetry = document.getElementById('emptyRetry');
const backBtn = document.getElementById('backBtn');
const tapToPlay = document.getElementById('tapToPlay');
const initialLoader = document.getElementById('initialLoader');
const networkError = document.getElementById('networkError');
const networkBanner = document.getElementById('networkBanner');
const networkRetryBtn = document.getElementById('networkRetryBtn');
const bannerRetryBtn = document.getElementById('bannerRetryBtn');

backBtn.addEventListener('click', () => {
    window.location.href = 'index.html';
});

let player;

const feed = new ReelsFeed({
    onReels: (reels) => player.addReels(reels),
    onLoadingChange: (isLoading) => player.setLoadingState(isLoading),
    onEmpty: () => player.showEmptyState(),
    onNetworkError: (hasContent) => player.showNetworkError(hasContent)
});

player = new ReelsPlayer({
    container: reelsContainer,
    tapToPlay: tapToPlay,
    initialLoader: initialLoader,
    loadMoreIndicator: loadMoreIndicator,
    emptyState: emptyState,
    networkError: networkError,
    networkBanner: networkBanner,
    feed: feed
});

const retryAfterNetworkError = () => {
    player.hideNetworkState();
    feed.retryInitial();
};
networkRetryBtn.addEventListener('click', retryAfterNetworkError);
bannerRetryBtn.addEventListener('click', retryAfterNetworkError);
window.addEventListener('online', () => {
    const shown = networkError.classList.contains('show') || networkBanner.classList.contains('show');
    if (shown) retryAfterNetworkError();
});

emptyRetry.addEventListener('click', () => {
    player.hideEmptyState();
    feed.retryInitial();
});

feed.loadMore();
