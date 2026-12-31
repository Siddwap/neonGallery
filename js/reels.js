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

backBtn.addEventListener('click', () => {
    window.location.href = 'index.html';
});

let player;

const feed = new ReelsFeed({
    onReels: (reels) => player.addReels(reels),
    onLoadingChange: (isLoading) => player.setLoadingState(isLoading),
    onEmpty: () => player.showEmptyState()
});

player = new ReelsPlayer({
    container: reelsContainer,
    tapToPlay: tapToPlay,
    initialLoader: initialLoader,
    loadMoreIndicator: loadMoreIndicator,
    emptyState: emptyState,
    feed: feed
});

emptyRetry.addEventListener('click', () => {
    player.hideEmptyState();
    feed.retryInitial();
});

feed.loadMore();
