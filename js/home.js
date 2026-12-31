import { HOME_CONFIG } from './config.js';
import { escapeHtml, getPlayerUrl, copyToClipboard, shareLink } from './utils.js';
import {
    getWatchlist,
    getHistory,
    toggleWatchlist,
    addToHistory,
    updateLibraryThumbnail
} from './storage.js';
import { ThumbnailQueue } from './thumbnailQueue.js';

const tg = window.Telegram?.WebApp;
if (tg) {
    tg.ready();
    tg.expand();
}

const { API_BASE, SEARCH_API, THUMB_API, PER_PAGE, LOCAL_PER_PAGE, MAX_PAGE_BUTTONS } = HOME_CONFIG;

// ─── DOM ───
const videoContainer = document.getElementById('videoContainer');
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

let renderGeneration = 0;
let missingThumbTimer = null;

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
function buildCardHtml(video, index, watchlist) {
    const rawTitle = video.title || 'Untitled video';
    const title = escapeHtml(rawTitle);
    const thumbnail = video.thumbnail || '';
    const link = video.link || video.url;
    const playerUrl = getPlayerUrl(link);
    const size = escapeHtml(video.size || 'Unknown');
    const hasThumb = thumbnail !== '';

    const isSaved = watchlist.some((v) => (v.id === video.id) || (v.link === link));
    const bClass = isSaved ? 'saved' : '';
    const bIcon = isSaved ? '🔖' : '🤍';

    const imgHtml = hasThumb
        ? `<img id="img-${index}" data-index="${index}" data-source="remote" src="${escapeHtml(thumbnail)}" alt="thumb" loading="lazy">`
        : `<img id="img-${index}" data-index="${index}" data-source="remote" alt="thumb" loading="lazy" style="display:none;">`;

    const svgCopy = `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
    const svgShare = `<svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>`;

    return `
        <div class="card">
            <div class="thumb-wrapper">
                <div class="fallback-thumb" id="fb-${index}" style="${hasThumb ? 'display:none;' : 'display:flex;'}">
                    ${fallbackSpinnerHtml}
                </div>
                ${imgHtml}
                <button class="bookmark-btn ${bClass}" data-index="${index}">${bIcon}</button>
            </div>
            <div class="title-row">
                <div class="title">${title}</div>
                <div class="size-badge">📦 ${size}</div>
            </div>
            <div class="action-row">
                <a href="${escapeHtml(playerUrl)}" target="_blank" class="play-btn" data-index="${index}">▶ PLAY</a>
                <button class="icon-btn copy-btn" data-index="${index}">${svgCopy}</button>
                <button class="icon-btn share-btn" data-index="${index}">${svgShare}</button>
            </div>
        </div>
    `;
}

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

// ─── CARD ACTIONS ───
videoContainer.addEventListener('click', (event) => {
    const btn = event.target.closest('button') || event.target.closest('a.play-btn');
    if (!btn) return;
    const index = btn.getAttribute('data-index');
    const video = currentVideosData[index];
    if (!video) return;
    const link = video.link || video.url;
    const playerUrl = getPlayerUrl(link);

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
        copyToClipboard(playerUrl);
        btn.style.color = '#a3ff12';
        setTimeout(() => { btn.style.color = ''; }, 500);
    } else if (btn.classList.contains('share-btn')) {
        shareLink(video.title, playerUrl);
    } else if (btn.classList.contains('play-btn')) {
        addToHistory(video);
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
    navRefresh.classList.add('spin');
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
fetchPage(1);
