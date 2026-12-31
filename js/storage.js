// Local storage helpers for My List (watchlist) and History.

const WATCHLIST_KEY = 'neonWatchlist';
const HISTORY_KEY = 'neonHistory';
const REELS_MUTED_KEY = 'neonReelsMuted';
const MAX_HISTORY = 50;

function readList(key) {
    try {
        const parsed = JSON.parse(localStorage.getItem(key));
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function writeList(key, list) {
    try {
        localStorage.setItem(key, JSON.stringify(list));
    } catch (error) {
        // Storage can be full or blocked. The app still works for this session.
    }
}

export function getWatchlist() {
    return readList(WATCHLIST_KEY);
}

export function getHistory() {
    return readList(HISTORY_KEY);
}

export function isInWatchlist(video) {
    const link = video.link || video.url;
    return getWatchlist().some((v) => (v.id === video.id) || (v.link === link));
}

// Adds the video to My List, or removes it if it is already there.
// Returns true when the video was added.
export function toggleWatchlist(video) {
    const list = getWatchlist();
    const index = list.findIndex((v) => (v.id === video.id) || (v.link === video.link));
    if (index > -1) {
        list.splice(index, 1);
        writeList(WATCHLIST_KEY, list);
        return false;
    }
    list.unshift(video);
    writeList(WATCHLIST_KEY, list);
    return true;
}

export function addToHistory(video) {
    let history = getHistory();
    const link = video.link || video.url;
    history = history.filter((v) => (v.id !== video.id) && (v.link !== link));
    history.unshift({
        id: video.id,
        title: video.title,
        thumbnail: video.thumbnail,
        size: video.size,
        link: link
    });
    if (history.length > MAX_HISTORY) history = history.slice(0, MAX_HISTORY);
    writeList(HISTORY_KEY, history);
}

// Remembers the reels player mute choice across page reloads.
// Returns true when the player was muted last time. Default is unmuted.
export function getReelsMuted() {
    try {
        return localStorage.getItem(REELS_MUTED_KEY) === '1';
    } catch (error) {
        return false;
    }
}

export function setReelsMuted(muted) {
    try {
        localStorage.setItem(REELS_MUTED_KEY, muted ? '1' : '0');
    } catch (error) {
        // Storage can be full or blocked. The app still works for this session.
    }
}

// Saves a thumbnail that was fetched later into saved My List / History items.
export function updateLibraryThumbnail(link, newThumb) {
    const save = (key) => {
        const list = readList(key);
        let changed = false;
        list.forEach((item) => {
            if ((item.link === link) || (item.url === link)) {
                item.thumbnail = newThumb;
                changed = true;
            }
        });
        if (changed) writeList(key, list);
    };
    save(WATCHLIST_KEY);
    save(HISTORY_KEY);
}
