const still = matchMedia('(prefers-reduced-motion: reduce)');
const canHover = matchMedia('(hover: hover)').matches;

// ---- Project clips play on hover. Touch screens have no hover, so there they play on screen. ----
const start = video => {
    if (!still.matches && !video.dataset.paused) video.play().catch(() => {});
};
const inView = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) target.pause();
    else if (!canHover) start(target);
}), { threshold: 0.5 });

for (const video of document.querySelectorAll('.media video')) {
    const button = document.createElement('button');
    const label = () => { button.textContent = video.paused ? 'Play' : 'Pause'; };
    button.addEventListener('click', () => {
        video.dataset.paused = video.paused ? '' : '1';     // remember a pause made by the visitor
        if (video.paused) video.play(); else video.pause();
    });
    video.addEventListener('play', label);
    video.addEventListener('pause', label);
    label();
    video.after(button);
    inView.observe(video);

    const tile = video.closest('li');
    if (canHover) {
        tile.addEventListener('pointerenter', () => start(video));
        tile.addEventListener('pointerleave', () => video.pause());
    }
}

// ---- The arm: two links that reach for a block, or follow the cursor ----
const table = document.querySelector('.table');
const part = id => document.getElementById(id);
const BASE = { x: 515, y: 292 };
const LINK = 270;               // length of each link
const HAND = 46;                // wrist to fingertips
const BLOCK_TOP = 290;
const LIFT = 34;

const blocks = [...table.querySelectorAll('a')].map(a => ({
    a, body: a.querySelector('g'), x: +a.dataset.x, y: 0, view: a.getAttribute('href').slice(1)
}));
let held = null;                // the block being reached for or carried
let gripped = false;
const REST = { x: 340, y: 210 };
let cursor = REST;

// Joint angles that put the wrist at (x, y), elbow up.
function solve(x, y) {
    const dx = x - BASE.x;
    const dy = y - BASE.y;
    const reach = Math.min(Math.hypot(dx, dy), LINK * 2 - 1);
    const bend = Math.acos(reach / (2 * LINK));
    const aim = Math.atan2(dy, dx);
    const side = dx < 0 ? 1 : -1;
    // Keep both angles continuous, so that changing side folds the arm instead of swinging it over the top.
    const lean = aim > Math.PI / 2 ? aim - 2 * Math.PI : aim;
    return [lean + side * bend, lean - side * bend + (dx < 0 ? 2 * Math.PI : 0)];
}

let joints = solve(REST.x, REST.y - HAND);

function draw() {
    const [a, b] = joints;
    const elbow = { x: BASE.x + LINK * Math.cos(a), y: BASE.y + LINK * Math.sin(a) };
    const wrist = { x: elbow.x + LINK * Math.cos(b), y: elbow.y + LINK * Math.sin(b) };
    const line = (id, p, q) => part(id).setAttribute('d', `M${p.x} ${p.y}L${q.x} ${q.y}`);
    line('upper', BASE, elbow);
    line('fore', elbow, wrist);
    part('elbow').setAttribute('transform', `translate(${elbow.x} ${elbow.y})`);
    part('hand').setAttribute('transform', `translate(${wrist.x} ${wrist.y})`);
    const open = gripped ? 28 : 36;
    part('fingers').setAttribute('d', `M${-open} 24V${HAND + 8}M${open} 24V${HAND + 8}M${-open} 24H${open}M0 0V24`);
    for (const block of blocks) block.body.setAttribute('transform', `translate(${block.x} ${block.y})`);
    return { x: wrist.x, y: wrist.y + HAND };
}

let frame = 0;
function step() {
    let goal = cursor;
    if (held) goal = { x: held.x, y: BLOCK_TOP - (gripped ? LIFT : 0) };
    const target = solve(goal.x, goal.y - HAND);
    const ease = still.matches ? 1 : 0.14;
    let moving = 0;
    joints = joints.map((j, i) => {
        moving = Math.max(moving, Math.abs(target[i] - j));
        return j + (target[i] - j) * ease;
    });
    const tip = draw();
    if (held && !gripped && Math.hypot(tip.x - goal.x, tip.y - goal.y) < 3) {
        gripped = true;
        moving = 1;
    }
    for (const block of blocks) {
        if (block === held && gripped) block.y = Math.min(0, tip.y - BLOCK_TOP);
        else if (block.y) {
            block.y = Math.abs(block.y) < 0.5 ? 0 : block.y * (still.matches ? 0 : 0.7);
            moving = 1;
        }
    }
    frame = moving > 0.0005 ? requestAnimationFrame(step) : 0;
}
const wake = () => { frame ||= requestAnimationFrame(step); };

function reachFor(block) {
    if (block === held) return;
    held = block;
    gripped = false;
    wake();
}

for (const block of blocks) {
    block.a.addEventListener('pointerenter', () => reachFor(block));
    block.a.addEventListener('focus', () => reachFor(block));
}

// Go back to the block of the open section, or to rest on the start page.
function settle() {
    const open = blocks.find(block => block.view === root.dataset.view);
    if (open) return reachFor(open);
    held = null;
    gripped = false;
    cursor = REST;
    wake();
}

const header = document.querySelector('.top');
header.addEventListener('pointerleave', settle);
header.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || still.matches || e.target.closest('.table a')) return;
    const box = table.getBoundingClientRect();
    const scale = 1100 / box.width;
    cursor = {
        x: Math.max(60, Math.min(1040, (e.clientX - box.left) * scale)),
        y: Math.max(140, Math.min(250, 8 + (e.clientY - box.top) * scale))
    };
    held = null;
    gripped = false;
    wake();
});

// ---- One section at a time. The address (#projects) says which. ----
const root = document.documentElement;
const sections = [...document.querySelectorAll('main > section')];
const viewOf = section => section.dataset.view || section.id;

function open() {
    const section = sections.find(s => `#${s.id}` === location.hash) || sections[0];
    root.dataset.view = viewOf(section);
    for (const { a, view } of blocks) {
        if (view === root.dataset.view) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
    }
    for (const s of sections) s.classList.toggle('on', viewOf(s) === root.dataset.view);
    scrollTo(0, 0);
    if (section.id !== root.dataset.view) section.scrollIntoView();     // e.g. #volunteering
    settle();
}

addEventListener('hashchange', open);

draw();
open();
