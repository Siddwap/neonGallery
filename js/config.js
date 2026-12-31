// All API endpoints and fixed settings in one place.

export const HOME_CONFIG = Object.freeze({
    API_BASE: "https://teradiskadda.in/api/v1/videos?page=",
    SEARCH_API: "https://app.teradiskadda.in/api/search?q=",
    THUMB_API: "https://app.teradiskadda.in/fvp/api/search/video",
    TERA_API: "https://tera-api1.kahanicoactail.workers.dev/?url=",
    PER_PAGE: 100,
    LOCAL_PER_PAGE: 10,
    BOT_BASE: "https://t.me/neon_player_bot/app?startapp=",
    MAX_PAGE_BUTTONS: 5,
    AD_CONFIG: {
        ENABLED: true,
        SDK_FUNCTION: "show_12609529"   // Monetag Rewarded Interstitial zone 12609529
    }
});

export const REELS_CONFIG = Object.freeze({
    API_BASE: "https://desireels.kahanicoactail.workers.dev/api/feed/archive?mode=explore",
    LIMIT: 30,
    MAX_RANDOM_PAGE: 50,
    SHARE_URL: "https://t.me/desihub699_bot",
    AD_CONFIG: {
        ENABLED: true,
        IN_APP_SETTINGS: {
            frequency: 3,      // max 3 ads per session
            capping: 0.1,      // session duration in hours (0.1 = 6 minutes)
            interval: 115,     // 115 sec between ads, so 3rd ad lands inside 6 min
            timeout: 120,      // first ad after 2 minutes
            everyPage: false   // session continues across pages
        }
    }
});
