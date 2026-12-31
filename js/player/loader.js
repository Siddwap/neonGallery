// Loads third-party player libraries from CDN only when they are needed.

const scriptCache = new Map();
const LOAD_TIMEOUT_MS = 15000;

export function loadScript(url) {
    if (scriptCache.has(url)) return scriptCache.get(url);
    const promise = new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[data-player-lib="${url}"]`);
        if (existing && existing.dataset.loaded === '1') {
            resolve();
            return;
        }
        const script = document.createElement('script');
        let finished = false;
        const timer = setTimeout(() => fail(), LOAD_TIMEOUT_MS);

        function fail() {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            script.onload = null;
            script.onerror = null;
            script.remove();
            scriptCache.delete(url);
            reject(new Error('Could not load player library.'));
        }

        script.src = url;
        script.async = true;
        script.dataset.playerLib = url;
        script.onload = () => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            script.dataset.loaded = '1';
            resolve();
        };
        script.onerror = fail;
        document.head.appendChild(script);
    });
    scriptCache.set(url, promise);
    return promise;
}
