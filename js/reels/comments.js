// Instagram-style comments bottom sheet.
// Comments live only in memory for this session. Nothing is saved to localStorage.

const GRADIENTS = [
    'linear-gradient(135deg, #f58529, #dd2a7b)',
    'linear-gradient(135deg, #00c6ff, #0072ff)',
    'linear-gradient(135deg, #f7971e, #ffd200)',
    'linear-gradient(135deg, #8e2de2, #4a00e0)',
    'linear-gradient(135deg, #11998e, #38ef7d)',
    'linear-gradient(135deg, #ff416c, #ff4b2b)',
    'linear-gradient(135deg, #fc466b, #3f5efb)'
];

const USERS = [
    'priya.sharma', 'rahul_editz', 'kiran__07', 'its_arjun', 'neha.vibes',
    'rohit_raj', 'sneha_x', 'deepak.yt', 'aisha_khan', 'vikram99',
    'pooja._.official', 'aman_music', 'zoya.creates', 'sumit_shortz'
];

const TEXTS = [
    'Kya baat hai 🔥🔥',
    'Ye toh next level hai bhai ❤️',
    'Kitni baar dekhun isse 😍',
    'First 🔥',
    'Bhai ye kahan se mila? 👀',
    'Full video chahiye 🙏',
    'Superb edit 💯',
    'Haha ye mast tha 😂',
    'Beautiful ❤️',
    'Legend 🙌',
    'Background music konsa hai? 🎵',
    'Sirf 10 second ka tha yaar 😩'
];

const TIMES = ['1m', '4m', '12m', '28m', '1h', '2h', '5h', '1d', '2d'];

// In-memory store: reel key -> comment array. Cleared when the page reloads.
const commentsByReel = new Map();
const seededKeys = new Set();

function hashString(value) {
    let hash = 2166136261;
    const text = String(value ?? 'reel');
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function makeRng(seed) {
    let state = seed >>> 0;
    return () => {
        state += 0x6D2B79F5;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function reelKey(reel) {
    return String(reel?.id ?? reel?.video_url ?? 'reel');
}

function seedComments(key) {
    const rng = makeRng(hashString(key));
    const count = 4 + Math.floor(rng() * 5); // 4 to 8 comments
    const used = new Set();
    const list = [];

    for (let i = 0; i < count; i++) {
        let user = USERS[Math.floor(rng() * USERS.length)];
        if (used.has(user)) user = `${user}${i}`;
        used.add(user);

        list.push({
            user,
            text: TEXTS[Math.floor(rng() * TEXTS.length)],
            time: TIMES[Math.floor(rng() * TIMES.length)],
            likes: Math.floor(rng() * 40),
            liked: false,
            gradient: GRADIENTS[Math.floor(rng() * GRADIENTS.length)],
            verified: rng() > 0.82,
            mine: false
        });
    }
    // Most liked first, like Instagram's top comments.
    list.sort((a, b) => b.likes - a.likes);
    return list;
}

function getComments(reel) {
    const key = reelKey(reel);
    if (!commentsByReel.has(key)) {
        commentsByReel.set(key, seedComments(key));
        seededKeys.add(key);
    }
    return commentsByReel.get(key);
}

export function getCommentCount(reel) {
    return getComments(reel).length;
}

let sheetEls = null;
let currentReel = null;
let onCountChange = null;
let isOpen = false;
let closeTimer = null;

function buildSheet() {
    const backdrop = document.createElement('div');
    backdrop.className = 'comments-backdrop';
    backdrop.innerHTML = `
        <div class="comments-sheet" role="dialog" aria-modal="true" aria-label="Comments">
            <div class="comments-handle"></div>
            <div class="comments-header">
                <div class="comments-title">Comments <span class="comments-count">0</span></div>
                <button class="comments-close" type="button" aria-label="Close comments">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                </button>
            </div>
            <div class="comments-list"></div>
            <div class="comments-footer">
                <div class="comments-avatar comments-me-avatar">😊</div>
                <div class="comments-input-wrap">
                    <input class="comments-input" type="text" placeholder="Add a comment..." maxlength="300" autocomplete="off" enterkeyhint="send">
                </div>
                <button class="comments-post" type="button" disabled>Post</button>
            </div>
        </div>
    `;

    backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop) closeComments();
    });
    backdrop.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true });
    backdrop.addEventListener('touchmove', (event) => {
        if (!event.target.closest('.comments-list')) event.preventDefault();
    }, { passive: false });

    const els = {
        backdrop,
        sheet: backdrop.querySelector('.comments-sheet'),
        count: backdrop.querySelector('.comments-count'),
        list: backdrop.querySelector('.comments-list'),
        closeBtn: backdrop.querySelector('.comments-close'),
        input: backdrop.querySelector('.comments-input'),
        postBtn: backdrop.querySelector('.comments-post')
    };

    els.closeBtn.addEventListener('click', closeComments);
    els.input.addEventListener('input', () => {
        els.postBtn.disabled = !els.input.value.trim();
    });
    els.input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            submitComment();
        }
    });
    els.postBtn.addEventListener('click', submitComment);

    document.body.appendChild(backdrop);
    sheetEls = els;
}

function buildCommentItem(comment) {
    const item = document.createElement('div');
    item.className = 'comment-item' + (comment.mine ? ' mine' : '');

    const avatar = document.createElement('div');
    avatar.className = 'comments-avatar';
    avatar.style.background = comment.gradient;
    avatar.textContent = (comment.user[0] || '?').toUpperCase();

    const body = document.createElement('div');
    body.className = 'comment-body';

    const top = document.createElement('div');
    top.className = 'comment-top';

    const user = document.createElement('span');
    user.className = 'comment-user';
    user.textContent = comment.user;
    top.appendChild(user);

    if (comment.verified) {
        const badge = document.createElement('span');
        badge.className = 'comment-verified';
        badge.textContent = '✓';
        badge.title = 'Verified';
        top.appendChild(badge);
    }

    const time = document.createElement('span');
    time.className = 'comment-time';
    time.textContent = comment.mine ? 'now' : comment.time;
    top.appendChild(time);

    const text = document.createElement('div');
    text.className = 'comment-text';
    text.textContent = comment.text;

    const actions = document.createElement('div');
    actions.className = 'comment-actions';
    const reply = document.createElement('span');
    reply.className = 'comment-reply';
    reply.textContent = 'Reply';
    actions.appendChild(reply);

    body.appendChild(top);
    body.appendChild(text);
    body.appendChild(actions);

    const likeWrap = document.createElement('div');
    likeWrap.className = 'comment-like';

    const heartBtn = document.createElement('button');
    heartBtn.className = 'comment-heart' + (comment.liked ? ' liked' : '');
    heartBtn.type = 'button';
    heartBtn.setAttribute('aria-label', 'Like comment');
    heartBtn.innerHTML = comment.liked
        ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="#ff3040"><path d="M12 21s-7.5-4.6-10-9.3C.3 8.3 2.2 4.5 5.8 4.5c2 0 3.6 1 4.7 2.5 1.1-1.5 2.7-2.5 4.7-2.5 3.6 0 5.5 3.8 3.8 7.2C19.5 16.4 12 21 12 21z"/></svg>'
        : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 20.5s-7-4.3-9.3-8.6C1.1 8.6 2.8 5.2 6 5.2c1.8 0 3.2.9 4.2 2.2 1-1.3 2.4-2.2 4.2-2.2 3.2 0 4.9 3.4 3.3 6.7-2.3 4.3-9.7 8.6-9.7 8.6z"/></svg>';

    const likesEl = document.createElement('span');
    likesEl.className = 'comment-likes';
    likesEl.textContent = comment.likes > 0 ? String(comment.likes) : '';

    heartBtn.addEventListener('click', () => {
        comment.liked = !comment.liked;
        comment.likes = Math.max(0, comment.likes + (comment.liked ? 1 : -1));
        const liked = comment.liked;
        heartBtn.classList.toggle('liked', liked);
        heartBtn.innerHTML = liked
            ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="#ff3040"><path d="M12 21s-7.5-4.6-10-9.3C.3 8.3 2.2 4.5 5.8 4.5c2 0 3.6 1 4.7 2.5 1.1-1.5 2.7-2.5 4.7-2.5 3.6 0 5.5 3.8 3.8 7.2C19.5 16.4 12 21 12 21z"/></svg>'
            : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 20.5s-7-4.3-9.3-8.6C1.1 8.6 2.8 5.2 6 5.2c1.8 0 3.2.9 4.2 2.2 1-1.3 2.4-2.2 4.2-2.2 3.2 0 4.9 3.4 3.3 6.7-2.3 4.3-9.7 8.6-9.7 8.6z"/></svg>';
        likesEl.textContent = comment.likes > 0 ? String(comment.likes) : '';
        heartBtn.classList.remove('bump');
        void heartBtn.offsetWidth;
        heartBtn.classList.add('bump');
    });

    likeWrap.appendChild(heartBtn);
    likeWrap.appendChild(likesEl);

    item.appendChild(avatar);
    item.appendChild(body);
    item.appendChild(likeWrap);
    return item;
}

function renderList(reel) {
    const comments = getComments(reel);
    const { list, count } = sheetEls;
    list.innerHTML = '';
    count.textContent = String(comments.length);

    for (const comment of comments) {
        list.appendChild(buildCommentItem(comment));
    }
    list.scrollTop = 0;
}

function submitComment() {
    if (!currentReel || !sheetEls) return;
    const text = sheetEls.input.value.trim();
    if (!text) return;

    const comments = getComments(currentReel);
    const comment = {
        user: 'you',
        text,
        time: 'now',
        likes: 0,
        liked: false,
        gradient: GRADIENTS[0],
        verified: false,
        mine: true
    };
    comments.unshift(comment);

    sheetEls.list.insertBefore(buildCommentItem(comment), sheetEls.list.firstChild);
    sheetEls.count.textContent = String(comments.length);
    sheetEls.input.value = '';
    sheetEls.postBtn.disabled = true;
    sheetEls.list.scrollTop = 0;

    if (typeof onCountChange === 'function') onCountChange(comments.length);
}

export function openComments(reel, options = {}) {
    if (!sheetEls) buildSheet();
    if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
    }

    currentReel = reel;
    onCountChange = options.onCountChange || null;

    isOpen = true;
    renderList(reel);
    sheetEls.backdrop.classList.add('show');
    document.body.classList.add('comments-open');

    // Focus without jumping the page on mobile.
    setTimeout(() => {
        if (isOpen && sheetEls) sheetEls.input.focus({ preventScroll: true });
    }, 320);
}

export function closeComments() {
    if (!isOpen || !sheetEls) return;
    isOpen = false;
    currentReel = null;
    sheetEls.input.blur();
    sheetEls.backdrop.classList.remove('show');
    document.body.classList.remove('comments-open');
    closeTimer = setTimeout(() => {
        closeTimer = null;
    }, 300);
}

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeComments();
});
