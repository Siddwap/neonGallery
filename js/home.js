import { HOME_CONFIG } from './config.js';
import { escapeHtml, copyToClipboard, shareLink, getPlayerUrl } from './utils.js';
import { buildCardHtml } from './cards.js';
import { WatchPage } from './watch.js';
import { showRewardedAd } from './rewardedAd.js';
import {
    getWatchlist,
    getHistory,
    toggleWatchlist,
    addToHistory,
    updateLibraryThumbnail
} from './storage.js';
import { ThumbnailQueue } from './thumbnailQueue.js';
import { getSharedVideo } from './sharedLink.js';
import { isTeraLink, isDirectMediaUrl } from './player/source.js';

const tg = window.Telegram?.WebApp;
if (tg) {
    tg.ready();
    tg.expand();
}

const { API_BASE, SEARCH_API, THUMB_API, PER_PAGE, LOCAL_PER_PAGE, MAX_PAGE_BUTTONS } = HOME_CONFIG;

// ─── DOM ───
const videoContainer = document.getElementById('videoContainer');
const sharedSection = document.getElementById('sharedSection');
const pageNumbersEl = document.getElementById('pageNumbers');
const gotoInput = document.getElementById('gotoInput');
const gotoBtn = document.getElementById('gotoBtn');
const paginationSection = document.getElementById('paginationSection');
const totalVideosEl = document.getElementById('totalVideos');
const currentPageInfoEl = document.getElementById('currentPageInfo');
const lastPageInfoEl = document.getElementById('lastPageInfo');

const navHome = document.getElementById('navHome');
const navRefresh = document.getElementById('navRefresh');
const navReels = document.getElementById('navReels');
const navHistory = document.getElementById('navHistory');
const navWatchlist = document.getElementById('navWatchlist');

const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const homeBtn = document.getElementById('homeBtn');

// ─── STATE ───
let homeCurrentPage = 1;
let currentPage = 1;
let totalPages = 1;
let isSearchMode = false;
let isWatchlistMode = false;
let isHistoryMode = false;
let currentSearchQuery = '';
let currentVideosData = [];
let homeScrollPosition = 0;

let homeCache = { page: 0, totalPages: 1, totalVideos: 0, data: null };
let homeApiTotalPages = 1;

let renderGeneration = 0;
let missingThumbTimer = null;
let sharedVideo = null;

// ─── HELPERS ───
function setActiveNav(activeBtn) {
    document.querySelectorAll('.nav-item').forEach((btn) => btn.classList.remove('active'));
    if (activeBtn) activeBtn.classList.add('active');
}

function toggleTGButton(show) {
    if (!tg || !tg.BackButton) return;
    if (show) tg.BackButton.show();
    else tg.BackButton.hide();
}

function cancelThumbWork() {
    if (missingThumbTimer) {
        clearTimeout(missingThumbTimer);
        missingThumbTimer = null;
    }
    renderGeneration++;
    thumbQueue.reset();
}

function showLoadingUI() {
    cancelThumbWork();
    videoContainer.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>Loading...</span></div>`;
    window.scrollTo(0, 0);
}

const fallbackSpinnerHtml = `<div class="spinner-small"></div><span>Loading...</span>`;

function showFallbackLetter(index, letter) {
    const fb = document.getElementById(`fb-${index}`);
    if (!fb) return;
    fb.style.display = 'flex';
    fb.innerHTML = `<span class="fallback-letter">${escapeHtml(letter)}</span>`;
}

// ─── THUMBNAILS ───
const thumbQueue = new ThumbnailQueue({
    apiUrl: THUMB_API,
    delayMs: 500,
    onResult: handleThumbResult
});

function handleThumbResult(task, thumb) {
    if (thumb) {
        updateLibraryThumbnail(task.link, thumb);
        if (task.generation !== renderGeneration) return;
        const img = document.getElementById(`img-${task.index}`);
        if (!img) return;
        const fb = document.getElementById(`fb-${task.index}`);
        img.dataset.source = 'fetched';
        img.loading = 'eager';
        img.style.display = 'none';
        if (fb) {
            fb.style.display = 'flex';
            fb.innerHTML = fallbackSpinnerHtml;
        }
        img.src = thumb;
    } else {
        if (task.generation !== renderGeneration) return;
        const img = document.getElementById(`img-${task.index}`);
        if (img) img.style.display = 'none';
        showFallbackLetter(task.index, task.firstLetter);
    }
}

videoContainer.addEventListener('load', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const fb = img.previousElementSibling;
    if (fb && fb.classList.contains('fallback-thumb')) fb.style.display = 'none';
    img.style.display = 'block';
}, true);

videoContainer.addEventListener('error', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const index = Number(img.dataset.index);
    const video = currentVideosData[index];
    if (!video) return;

    img.style.display = 'none';
    const firstLetter = (video.title || '?').trim().charAt(0).toUpperCase() || '?';

    // The thumbnail API already gave us this URL and it failed. Do not ask again.
    if (img.dataset.source === 'fetched') {
        showFallbackLetter(index, firstLetter);
        return;
    }

    const fb = document.getElementById(`fb-${index}`);
    if (fb) {
        fb.style.display = 'flex';
        fb.innerHTML = fallbackSpinnerHtml;
    }

    const link = video.link || video.url;
    if (!link) {
        showFallbackLetter(index, firstLetter);
        return;
    }
    thumbQueue.enqueue({ index, link, firstLetter });
}, true);

// ─── RENDER ───
function renderVideos(videos) {
    currentVideosData = videos;
    cancelThumbWork();

    if (!videos || videos.length === 0) {
        videoContainer.innerHTML = `<div class="loading-box" style="color:#88ddff;border-color:#88ddff44"><span>✨ No videos found here.</span></div>`;
        return;
    }

    const watchlist = getWatchlist();
    videoContainer.innerHTML = videos.map((video, index) => buildCardHtml(video, index, watchlist)).join('');

    const missing = [];
    videos.forEach((video, index) => {
        if (!video.thumbnail || video.thumbnail === '') {
            const rawTitle = video.title || '?';
            missing.push({
                index: index,
                link: video.link || video.url,
                firstLetter: rawTitle.trim().charAt(0).toUpperCase() || '?'
            });
        }
    });

    if (missing.length > 0) {
        const gen = renderGeneration;
        missingThumbTimer = setTimeout(() => {
            missingThumbTimer = null;
            if (gen !== renderGeneration) return;
            missing.forEach((task) => thumbQueue.enqueue(task));
        }, 500);
    }
}

// ─── WATCH PAGE ───
const watchPage = new WatchPage({
    onClose: () => {
        refreshHomeBookmarks();
        toggleTGButton(isSearchMode || isWatchlistMode || isHistoryMode);
    },
    onWatchlistChange: () => refreshHomeBookmarks()
});

function refreshHomeBookmarks() {
    const watchlist = getWatchlist();
    videoContainer.querySelectorAll('.bookmark-btn').forEach((btn) => {
        const index = Number(btn.getAttribute('data-index'));
        const video = currentVideosData[index];
        if (!video) return;
        const link = video.link || video.url;
        const isSaved = watchlist.some((v) =>
            (v.id === video.id) || (v.link === link) || (v.url === link)
        );
        btn.classList.toggle('saved', isSaved);
        btn.textContent = isSaved ? '🔖' : '🤍';
    });
    if (sharedVideo) {
        const btn = sharedSection.querySelector('.bookmark-btn');
        if (btn) {
            const isSaved = watchlist.some((v) =>
                (v.id === sharedVideo.id) || (v.link === sharedVideo.link) || (v.url === sharedVideo.link)
            );
            btn.classList.toggle('saved', isSaved);
            btn.textContent = isSaved ? '🔖' : '🤍';
        }
    }
}

async function fetchVideosRaw(page) {
    const res = await fetch(`${API_BASE}${page}&per_page=${PER_PAGE}`);
    const json = await res.json();
    if (!json || !json.data) throw new Error('Invalid format');
    return json;
}

function createWatchFeed() {
    if (isSearchMode) {
        const query = currentSearchQuery;
        let nextPage = currentPage + 1;
        let maxPages = totalPages;
        return {
            initial: currentVideosData,
            loadMore: async () => {
                if (nextPage > maxPages) return [];
                const res = await fetch(`${SEARCH_API}${encodeURIComponent(query)}&page=${nextPage}&limit=${PER_PAGE}`);
                const json = await res.json();
                if (!json.ok) throw new Error('Search failed');
                maxPages = json.lastPage || maxPages;
                nextPage++;
                return json.results || [];
            }
        };
    }

    if (isWatchlistMode || isHistoryMode) {
        const initial = isWatchlistMode ? getWatchlist() : getHistory();
        let nextPage = 1;
        let maxPages = homeApiTotalPages;
        return {
            initial,
            loadMore: async () => {
                if (nextPage > maxPages) return [];
                const json = await fetchVideosRaw(nextPage);
                maxPages = json.last_page || maxPages;
                nextPage++;
                return json.data || [];
            }
        };
    }

    let nextPage = currentPage + 1;
    let maxPages = totalPages;
    return {
        initial: currentVideosData,
        loadMore: async () => {
            if (nextPage > maxPages) return [];
            const json = await fetchVideosRaw(nextPage);
            maxPages = json.last_page || maxPages;
            nextPage++;
            return json.data || [];
        }
    };
}

async function playWithAd(video) {
    if (!video) return;
    // Call the ad first, inside the click handler, then open the player.
    await showRewardedAd();
    openWatch(video);
}

function openWatch(video) {
    if (!video) return;
    const link = video.link || video.url;
    if (!link) return;
    addToHistory(video);
    const feed = createWatchFeed();
    watchPage.open({
        video,
        initialVideos: feed.initial,
        loadMore: feed.loadMore
    });
}

// ─── SHARED VIDEO (URL / TELEGRAM START PARAM) ───

async function fetchStreamMeta(link) {
    if (!link) return null;
    // Stream API is used for terabox links and non-direct URLs (same as player).
    const useApi = isTeraLink(link) || !isDirectMediaUrl(link);
    if (!useApi) return null;
    try {
        const res = await fetch(HOME_CONFIG.TERA_API + encodeURIComponent(link));
        const json = await res.json();
        const result = json && json.result;
        const list = result && Array.isArray(result.response) ? result.response : [];
        const item = list.find((entry) => entry && (entry.file_name || entry.file_size || entry.fast_stream_url || entry.stream_url || entry.download_url));
        if (!item) return null;
        return {
            title: item.file_name || '',
            size: item.file_size || '',
            thumbnail: item.thumbnail || ''
        };
    } catch (error) {
        return null;
    }
}

async function loadSharedThumb() {
    if (!sharedVideo) return;
    const letter = (sharedVideo.title || '?').trim().charAt(0).toUpperCase() || '?';
    const showLetter = () => {
        const fb = document.getElementById('sfb-0');
        if (!fb) return;
        fb.style.display = 'flex';
        fb.innerHTML = `<span class="fallback-letter">${escapeHtml(letter)}</span>`;
    };
    // If stream API already gave a thumbnail, use it directly.
    if (sharedVideo.thumbnail) {
        const img = document.getElementById('simg-0');
        const fb = document.getElementById('sfb-0');
        if (img) {
            img.onload = () => { img.style.display = 'block'; if (fb) fb.style.display = 'none'; };
            img.onerror = () => { img.style.display = 'none'; showLetter(); };
            img.src = sharedVideo.thumbnail;
        }
        return;
    }
    try {
        const res = await fetch(THUMB_API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: sharedVideo.link })
        });
        const data = await res.json();
        const thumb = (data && data.status && data.response && data.response[0] && data.response[0].thumbnail) || '';
        const img = document.getElementById('simg-0');
        const fb = document.getElementById('sfb-0');
        if (!thumb || !img) {
            showLetter();
            return;
        }
        sharedVideo.thumbnail = thumb;
        img.onload = () => {
            img.style.display = 'block';
            if (fb) fb.style.display = 'none';
        };
        img.onerror = () => {
            img.style.display = 'none';
            showLetter();
        };
        img.src = thumb;
    } catch (error) {
        showLetter();
    }
}

async function setupSharedVideo() {
    const shared = getSharedVideo();
    if (!shared) return;
    // Show only the shared video card first; hide home list/pagination.
    const infoBar = document.getElementById('infoBar');
    if (infoBar) infoBar.style.display = 'none';
    paginationSection.style.display = 'none';
    videoContainer.innerHTML = '';
    sharedSection.style.display = 'flex';
    sharedSection.style.flexDirection = 'column';
    sharedSection.style.gap = '0.75rem';
    sharedSection.style.marginBottom = '1.5rem';
    sharedSection.innerHTML = `<div style="font-size:0.85rem;color:#00ffff;">Loading video details…</div>`;
    // Fetch real title and size from the stream API when available.
    const meta = await fetchStreamMeta(shared.link);
    if (meta) {
        if (meta.title) shared.title = meta.title;
        if (meta.size) shared.size = meta.size;
        if (meta.thumbnail && !shared.thumbnail) shared.thumbnail = meta.thumbnail;
    }
    const hasDetails = !!(meta && (meta.title || meta.size));
    const headerText = hasDetails ? 'Shared video' : 'Your Video is ready';
    sharedVideo = shared;
    sharedSection.style.display = 'flex';
    sharedSection.style.flexDirection = 'column';
    sharedSection.style.gap = '0.75rem';
    sharedSection.style.marginBottom = '1.5rem';
    sharedSection.innerHTML = `<div style="font-size:0.85rem;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#00ffff;text-shadow:0 0 8px rgba(0,255,255,0.4);">${headerText}</div>` +
        buildCardHtml(shared, 0, getWatchlist(), { prefix: 's' });
    loadSharedThumb();
}

function getSharedShareUrl(link) {
    if (!link) return '';
    // Prefer the Telegram player deep link for Terabox videos so the recipient
    // opens the mini app and can play directly.
    if (isTeraLink(link)) {
        const playerUrl = getPlayerUrl(link);
        if (playerUrl && playerUrl !== HOME_CONFIG.BOT_BASE) return playerUrl;
    }
    // Otherwise share the shared-card page URL, keeping the direct video link.
    try {
        const url = new URL(window.location.href);
        url.search = '';
        url.hash = '';
        url.searchParams.set('url', link);
        return url.toString();
    } catch (error) {
        return link;
    }
}

async function playSharedWithAd() {
    if (!sharedVideo) return;
    // Call the ad first, inside the click handler, then open the player.
    await showRewardedAd();
    openSharedWatch(sharedVideo);
}

function createHomeFeedFromPageOne() {
    let nextPage = 1;
    let maxPages = 1;
    return {
        initial: [],
        loadMore: async () => {
            if (nextPage > maxPages) return [];
            const json = await fetchVideosRaw(nextPage);
            maxPages = json.last_page || maxPages;
            nextPage++;
            return json.data || [];
        }
    };
}

function openSharedWatch(video) {
    if (!video || !video.link) return;
    addToHistory({
        id: video.id,
        title: video.title,
        thumbnail: video.thumbnail,
        size: video.size,
        link: video.link
    });
    const inHomeMode = !isSearchMode && !isWatchlistMode && !isHistoryMode;
    const feed = (inHomeMode && homeCache.data) ? createWatchFeed() : createHomeFeedFromPageOne();
    watchPage.open({
        video,
        initialVideos: feed.initial,
        loadMore: feed.loadMore
    });
}

sharedSection.addEventListener('click', (event) => {
    if (!sharedVideo) return;
    const btn = event.target.closest('button');
    if (btn) {
        if (btn.classList.contains('bookmark-btn')) {
            const isAdded = toggleWatchlist({
                id: sharedVideo.id,
                title: sharedVideo.title,
                thumbnail: sharedVideo.thumbnail,
                size: sharedVideo.size,
                link: sharedVideo.link
            });
            btn.classList.toggle('saved', isAdded);
            btn.textContent = isAdded ? '🔖' : '🤍';
        } else if (btn.classList.contains('copy-btn')) {
            copyToClipboard(getSharedShareUrl(sharedVideo.link));
            btn.style.color = '#a3ff12';
            setTimeout(() => { btn.style.color = ''; }, 500);
        } else if (btn.classList.contains('share-btn')) {
            shareLink(sharedVideo.title, getSharedShareUrl(sharedVideo.link));
        } else if (btn.classList.contains('play-btn')) {
            playSharedWithAd();
        }
        return;
    }
    const thumb = event.target.closest('.thumb-wrapper');
    if (thumb) playSharedWithAd();
});

// ─── CARD ACTIONS ───
videoContainer.addEventListener('click', (event) => {
    const btn = event.target.closest('button');
    if (btn) {
        const index = Number(btn.getAttribute('data-index'));
        const video = currentVideosData[index];
        if (!video) return;
        const link = video.link || video.url;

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
        } else if (btn.classList.contains('copy-btn')) {
            copyToClipboard(link);
            btn.style.color = '#a3ff12';
            setTimeout(() => { btn.style.color = ''; }, 500);
        } else if (btn.classList.contains('share-btn')) {
            shareLink(video.title, link);
        } else if (btn.classList.contains('play-btn')) {
            playWithAd(video);
        }
        return;
    }

    const thumb = event.target.closest('.thumb-wrapper');
    if (thumb) {
        const index = Number(thumb.getAttribute('data-play-index'));
        const video = currentVideosData[index];
        if (video) playWithAd(video);
    }
});

// ─── PAGINATION ───
function buildPageButtons() {
    paginationSection.style.display = 'flex';
    pageNumbersEl.innerHTML = '';
    const half = Math.floor(MAX_PAGE_BUTTONS / 2);
    let start = Math.max(1, currentPage - half);
    let end = start + MAX_PAGE_BUTTONS - 1;
    if (start === 1) end = MAX_PAGE_BUTTONS;
    if (end > totalPages) end = totalPages;
    if (start > end) start = Math.max(1, end - MAX_PAGE_BUTTONS + 1);

    const createBtn = (txt, p, active = false, disabled = false) => {
        const b = document.createElement('button');
        b.className = 'page-btn' + (active ? ' active' : '');
        b.innerHTML = txt;
        b.disabled = disabled;
        if (!disabled && !active) b.onclick = () => goToPage(p);
        return b;
    };

    pageNumbersEl.appendChild(createBtn('&#9664;', currentPage - 1, false, currentPage <= 1));
    for (let p = start; p <= end; p++) pageNumbersEl.appendChild(createBtn(p, p, p === currentPage));
    pageNumbersEl.appendChild(createBtn('&#9654;', currentPage + 1, false, currentPage >= totalPages));
}

// ─── DATA LOADING ───
async function fetchPage(page, forceRefresh = false) {
    if (page < 1) return;
    if (!isSearchMode && !isWatchlistMode && !isHistoryMode) homeScrollPosition = window.scrollY;

    // Cached page: restore instantly and go back to the old scroll position.
    if (!forceRefresh && homeCache.page === page && homeCache.data) {
        isSearchMode = false;
        isWatchlistMode = false;
        isHistoryMode = false;
        setActiveNav(navHome);
        toggleTGButton(false);
        currentPage = page;
        homeCurrentPage = page;
        totalPages = homeCache.totalPages;
        totalVideosEl.textContent = homeCache.totalVideos;
        currentPageInfoEl.textContent = page;
        lastPageInfoEl.textContent = totalPages.toLocaleString();
        paginationSection.style.display = 'flex';
        renderVideos(homeCache.data);
        buildPageButtons();
        setTimeout(() => { window.scrollTo(0, homeScrollPosition); }, 50);
        return;
    }

    isSearchMode = false;
    isWatchlistMode = false;
    isHistoryMode = false;
    setActiveNav(navHome);
    toggleTGButton(false);
    currentPage = page;
    homeCurrentPage = page;
    showLoadingUI();
    paginationSection.style.display = 'flex';
    pageNumbersEl.innerHTML = '';
    homeScrollPosition = 0;

    try {
        const res = await fetch(`${API_BASE}${page}&per_page=${PER_PAGE}`);
        const json = await res.json();
        if (!json.data) throw new Error('Invalid format');
        totalPages = json.last_page || 1;
        const totalVidStr = json.total ? json.total.toLocaleString() : 0;
        totalVideosEl.textContent = totalVidStr;
        currentPageInfoEl.textContent = page;
        lastPageInfoEl.textContent = totalPages.toLocaleString();
        homeCache = { page: page, totalPages: totalPages, totalVideos: totalVidStr, data: json.data };
        homeApiTotalPages = totalPages;
        renderVideos(json.data);
        buildPageButtons();
    } catch (error) {
        cancelThumbWork();
        videoContainer.innerHTML = `<div class="loading-box" style="color:#ff6b9d;border-color:#ff6b9d44"><span>❌ Failed to load videos.</span></div>`;
    } finally {
        navRefresh.classList.remove('spin');
    }
}

async function fetchSearch(query, page = 1) {
    if (!query) return;
    isSearchMode = true;
    isWatchlistMode = false;
    isHistoryMode = false;
    setActiveNav(null);
    toggleTGButton(true);
    currentSearchQuery = query;
    currentPage = page;
    showLoadingUI();
    paginationSection.style.display = 'flex';
    pageNumbersEl.innerHTML = '';

    try {
        const res = await fetch(`${SEARCH_API}${encodeURIComponent(query)}&page=${page}&limit=${PER_PAGE}`);
        const json = await res.json();
        if (!json.ok) throw new Error('Invalid search format');
        totalPages = json.lastPage || 1;
        totalVideosEl.textContent = json.total ? json.total.toLocaleString() : 0;
        currentPageInfoEl.textContent = json.currentPage || 1;
        lastPageInfoEl.textContent = totalPages.toLocaleString();
        renderVideos(json.results);
        buildPageButtons();
    } catch (error) {
        cancelThumbWork();
        videoContainer.innerHTML = `<div class="loading-box" style="color:#ff6b9d;border-color:#ff6b9d44"><span>❌ Search failed.</span></div>`;
    } finally {
        navRefresh.classList.remove('spin');
    }
}

function showWatchlist(page = 1) {
    if (!isSearchMode && !isWatchlistMode && !isHistoryMode) homeScrollPosition = window.scrollY;
    isWatchlistMode = true;
    isSearchMode = false;
    isHistoryMode = false;
    setActiveNav(navWatchlist);
    toggleTGButton(true);
    currentPage = page;

    const fullList = getWatchlist();
    totalPages = Math.ceil(fullList.length / LOCAL_PER_PAGE) || 1;
    const startIndex = (page - 1) * LOCAL_PER_PAGE;
    const paginatedList = fullList.slice(startIndex, startIndex + LOCAL_PER_PAGE);
    totalVideosEl.textContent = fullList.length;
    currentPageInfoEl.textContent = page;
    lastPageInfoEl.textContent = totalPages;

    if (fullList.length === 0) {
        cancelThumbWork();
        videoContainer.innerHTML = `<div class="loading-box" style="color:#88ddff;border-color:#88ddff44"><span>📭 Your watch list is empty.</span></div>`;
    } else {
        renderVideos(paginatedList);
    }
    buildPageButtons();
    window.scrollTo(0, 0);
}

function showHistory(page = 1) {
    if (!isSearchMode && !isWatchlistMode && !isHistoryMode) homeScrollPosition = window.scrollY;
    isHistoryMode = true;
    isWatchlistMode = false;
    isSearchMode = false;
    setActiveNav(navHistory);
    toggleTGButton(true);
    currentPage = page;

    const fullList = getHistory();
    totalPages = Math.ceil(fullList.length / LOCAL_PER_PAGE) || 1;
    const startIndex = (page - 1) * LOCAL_PER_PAGE;
    const paginatedList = fullList.slice(startIndex, startIndex + LOCAL_PER_PAGE);
    totalVideosEl.textContent = fullList.length;
    currentPageInfoEl.textContent = page;
    lastPageInfoEl.textContent = totalPages;

    if (fullList.length === 0) {
        cancelThumbWork();
        videoContainer.innerHTML = `<div class="loading-box" style="color:#88ddff;border-color:#88ddff44"><span>🕒 You haven't watched any videos yet.</span></div>`;
    } else {
        renderVideos(paginatedList);
    }
    buildPageButtons();
    window.scrollTo(0, 0);
}

function goToPage(page) {
    if (isWatchlistMode) showWatchlist(page);
    else if (isHistoryMode) showHistory(page);
    else if (isSearchMode) fetchSearch(currentSearchQuery, page);
    else fetchPage(page);
}

// ─── NAVIGATION ───
navHome.addEventListener('click', () => fetchPage(homeCurrentPage));
navHistory.addEventListener('click', () => showHistory(1));
navWatchlist.addEventListener('click', () => showWatchlist(1));

navReels.addEventListener('click', () => {
    window.location.href = 'reelsPlayer.html';
});

navRefresh.addEventListener('click', () => {
    navRefresh.classList.remove('spin');
    if (isWatchlistMode) {
        showWatchlist(currentPage);
        setTimeout(() => navRefresh.classList.remove('spin'), 500);
    } else if (isHistoryMode) {
        showHistory(currentPage);
        setTimeout(() => navRefresh.classList.remove('spin'), 500);
    } else if (isSearchMode) {
        fetchSearch(currentSearchQuery, 1);
    } else {
        homeCache.page = 0;
        fetchPage(homeCurrentPage, true);
    }
});

function doSearch() {
    const q = searchInput.value.trim();
    if (q) fetchSearch(q, 1);
}
searchBtn.addEventListener('click', doSearch);
searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') doSearch();
});

homeBtn.addEventListener('click', () => fetchPage(1));

gotoBtn.addEventListener('click', () => {
    const p = parseInt(gotoInput.value.trim(), 10);
    if (p >= 1 && p <= totalPages) {
        gotoInput.value = '';
        goToPage(p);
    }
});
gotoInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') gotoBtn.click();
});

// ─── START ───
const hasShared = !!getSharedVideo();
setupSharedVideo();
if (!hasShared) fetchPage(1);
