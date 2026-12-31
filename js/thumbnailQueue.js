// Fetches missing thumbnails one by one so the thumbnail API is not flooded.

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class ThumbnailQueue {
    constructor({ apiUrl, delayMs = 500, onResult }) {
        this.apiUrl = apiUrl;
        this.delayMs = delayMs;
        this.onResult = onResult;
        this.queue = [];
        this.queuedKeys = new Set();
        this.running = false;
        this.generation = 0;
    }

    // Call this when a new page is rendered. Old pending tasks are dropped.
    reset() {
        this.generation++;
        this.queue.length = 0;
        this.queuedKeys.clear();
    }

    enqueue(task) {
        const key = String(task.index);
        if (this.queuedKeys.has(key)) return;
        this.queuedKeys.add(key);
        this.queue.push({ ...task, generation: this.generation });
        this.run();
    }

    async run() {
        if (this.running) return;
        this.running = true;
        while (this.queue.length > 0) {
            const task = this.queue.shift();
            let thumb = null;
            try {
                const res = await fetch(this.apiUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: task.link })
                });
                const data = await res.json();
                if (data && data.status && data.response && data.response.length > 0) {
                    thumb = data.response[0].thumbnail || null;
                }
            } catch (error) {
                thumb = null;
            }
            this.onResult(task, thumb);
            await sleep(this.delayMs);
        }
        this.running = false;
    }
}
