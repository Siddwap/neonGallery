// All API endpoints and fixed settings in one place.

export const HOME_CONFIG = Object.freeze({
    API_BASE: "https://teradiskadda.in/api/v1/videos?page=",
    SEARCH_API: "https://app.teradiskadda.in/api/search?q=",
    THUMB_API: "https://app.teradiskadda.in/fvp/api/search/video",
    PER_PAGE: 100,
    LOCAL_PER_PAGE: 10,
    BOT_BASE: "https://t.me/neon_player_bot/app?startapp=",
    MAX_PAGE_BUTTONS: 5
});

export const REELS_CONFIG = Object.freeze({
    API_BASE: "https://desireels.kahanicoactail.workers.dev/api/feed/archive?mode=explore",
    LIMIT: 30,
    MAX_RANDOM_PAGE: 50,
    SHARE_URL: "https://t.me/desihub699_bot",
    AD_CONFIG: {
        ENABLED: true,
        IN_APP_SETTINGS: {
            frequency: 3,      // max 3 ads in 6 minutes
            capping: 0.1,      // 6 minutes window
            interval: 30,      // 30 sec between ads
            timeout: 10,       // 10 sec delay before first ad
            everyPage: false   // session continue
        }
    }
});
