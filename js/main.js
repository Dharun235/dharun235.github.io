// Entry point: the router decides what is shown; the lab scene mirrors it on the table.
import { startRouter, startIndex } from './router.js';

const labels = document.getElementById('labLabels');
const hint = document.getElementById('labHint');

// Without WebGL each level is a plain list of links.
function listFallback(route) {
    labels.classList.add('is-list');
    if (route.level !== 'choose') return;
    labels.innerHTML = '';
    for (const item of route.items) {
        const a = document.createElement('a');
        a.className = 'lab-label';
        a.href = item.href;
        a.textContent = item.label;
        labels.append(a);
    }
    hint.textContent = 'Choose one.';
}

const canHover = matchMedia('(hover: hover)').matches;
const viewKeys = document.getElementById('viewKeys');

// One short line saying how to move around, for the level being shown.
function hints(route) {
    if (route.level === 'choose') {
        hint.textContent = canHover
            ? `Click a part to open it${route.up ? ' · press Back to go up' : ''} · ← → browse${route.up ? ' · Esc back' : ''}`
            : `Tap a part or a name to open it${route.up ? '. Tap Back to go up.' : '.'}`;
    }
    viewKeys.textContent = canHover
        ? `${route.siblings && route.siblings.length > 1 ? '← → next and previous · ' : ''}Back pad, Esc or the part in the gripper to go back`
        : `${route.siblings && route.siblings.length > 1 ? 'Swipe the robot for next and previous. ' : ''}Tap Back on the table to go back.`;
}

async function startLab() {
    try {
        const { createLab } = await import('./lab/lab.js');
        return await createLab({ canvas: document.getElementById('labCanvas'), labels });
    } catch (err) {
        console.warn('Robot lab unavailable:', err);
        return null;
    }
}

let current = null;     // the route on screen
let lab = null;
const goTo = item => { if (item) location.hash = item.href; };

// Keyboard: ← → browse parts or step through entries; Esc / Backspace go up a level.
document.addEventListener('keydown', e => {
    if (!current || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.body.classList.contains('index-open')) return;        // the index handles its own keys
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'Escape' || e.key === 'Backspace') {
        if (!current.up) return;
        e.preventDefault();
        goTo(current.up);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        e.preventDefault();
        if (current.level === 'entry') goTo(dir > 0 ? current.next : current.prev);
        else if (lab) lab.browse(dir);
    }
}, true);

// Touch: swipe across the robot for the same moves.
const canvas = document.getElementById('labCanvas');
let touch = null;
canvas.addEventListener('touchstart', e => {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
canvas.addEventListener('touchend', e => {
    if (!touch || !current) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
    const dir = dx < 0 ? 1 : -1;          // swipe left = next
    if (current.level === 'entry') goTo(dir > 0 ? current.next : current.prev);
    else if (lab) lab.browse(dir);
}, { passive: true });

startIndex();
const ready = startLab().then(l => (lab = l));
startRouter({
    onChange: async route => {
        current = route;
        await ready;
        if (current !== route) return;
        hints(route);
        if (lab) {
            lab.show(route, i => goTo(route.items[i]), () => goTo(route.up),
                id => goTo(id === 'home' ? { href: '#/' } : route.up));
        }
        else listFallback(route);
    }
});
