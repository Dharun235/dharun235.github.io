// The robot lab.
//
// Home: one block per section; the arm follows the pointer, and picking a block lifts it
// and then opens that section.
// Section: the table is refilled with one block per entry. The arm holds the block of the
// entry being read and puts it back before fetching the next one.
import * as THREE from 'three';
import { createStage } from './stage.js';
import { loadRobot } from './robot.js';
import { createBlocks, removeBlocks, resetBlock, placeLabels, BLOCK } from './blocks.js';
import { createModelSlot } from './models.js';

const HOVER_HEIGHT = 0.17;
const PRESENT = new THREE.Vector3(0, 0.46, 0.46);      // where a held block is shown
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export async function createLab({ canvas, labels }) {
    const stage = createStage(canvas);
    const { renderer, scene, camera } = stage;
    const robot = await loadRobot(new URL('../../assets/models/ur5e.glb', import.meta.url).href);
    scene.add(robot.object);
    const models = createModelSlot(scene);

    let mode = null;            // 'home' | 'section'
    let setKey = null;          // which set of blocks is on the table
    let blocks = [];
    let onChoose = () => {};    // called with a block index
    let held = -1;              // block on the gripper
    let wanted = -1;            // block the section view wants held
    let steps = [];             // queued moves
    let move = null;            // current move
    let hot = -1;

    // ── the goal the suction cup moves toward ──
    const goal = new THREE.Vector3(0, HOVER_HEIGHT, 0.32);
    const pointerGoal = goal.clone();
    let pointerInside = false;

    function setHot(i) {
        if (i === hot) return;
        if (hot >= 0 && blocks[hot]) blocks[hot].label.classList.remove('is-hot');
        hot = i;
        if (hot >= 0) blocks[hot].label.classList.add('is-hot');
        canvas.style.cursor = hot >= 0 ? 'pointer' : '';
    }

    function fill(key, items) {
        steps = [];
        move = null;
        held = -1;
        wanted = -1;
        hot = -1;
        removeBlocks(blocks);
        blocks = createBlocks(scene, items, labels);
        setKey = key;
        blocks.forEach((b, i) => {
            b.label.addEventListener('click', () => choose(i));
            b.label.addEventListener('pointerenter', () => setHot(i));
            b.label.addEventListener('pointerleave', () => setHot(-1));
            b.label.addEventListener('focus', () => setHot(i));
            b.label.addEventListener('blur', () => setHot(-1));
        });
    }

    // ── moves ──
    const at = (b, y, pull = 1) => new THREE.Vector3(b.home.x * pull, y, b.home.z * pull);
    const top = b => b.home.y + BLOCK / 2;

    function pickMoves(i) {
        const b = blocks[i];
        return [
            { to: at(b, top(b) + 0.07), dur: 0.7 },
            { to: at(b, top(b) + 0.001), dur: 0.45 },
            { to: at(b, top(b) + 0.001), dur: 0.18, run: () => { robot.tool.attach(b.mesh); held = i; } },
            { to: at(b, top(b) + 0.2, 0.75), dur: 0.6 }
        ];
    }
    function putBackMoves(i) {
        const b = blocks[i];
        return [
            { to: at(b, top(b) + 0.07), dur: 0.7 },
            { to: at(b, top(b) + 0.001), dur: 0.45 },
            { to: at(b, top(b) + 0.001), dur: 0.15, run: () => { resetBlock(scene, b); held = -1; } },
            { to: at(b, top(b) + 0.08), dur: 0.35 }
        ];
    }

    function choose(i) {
        if (mode === 'home') {
            if (steps.length || move) return;
            if (reducedMotion) { onChoose(i); return; }
            setHot(i);
            steps = [...pickMoves(i), { to: at(blocks[i], top(blocks[i]) + 0.2, 0.75), dur: 0.2, run: () => onChoose(i) }];
        } else {
            onChoose(i);        // the router decides; showSection() then moves the arm
        }
    }

    // In a section, bring the wanted block to the presenting spot, returning any other first.
    function plan() {
        if (mode !== 'section' || steps.length || move || held === wanted) return;
        if (reducedMotion) {
            if (held >= 0) resetBlock(scene, blocks[held]);
            held = -1;
            return;
        }
        if (held >= 0) steps.push(...putBackMoves(held));
        else if (wanted >= 0) steps.push(...pickMoves(wanted), { to: PRESENT.clone(), dur: 0.6 });
    }

    function nextMove() {
        move = steps.shift() || null;
        if (!move) return;
        move.from = goal.clone();
        move.t = 0;
        if (move.run) move.run();
    }

    function markCurrent() {
        blocks.forEach((b, i) => b.label.classList.toggle('is-current', mode === 'section' && i === wanted));
    }

    // ── pointer ──
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hoverPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HOVER_HEIGHT);
    function aim(e) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
    }
    function blockAt() {
        const hit = raycaster.intersectObjects(blocks.map(b => b.mesh), false)[0];
        return hit ? hit.object.userData.index : -1;
    }
    canvas.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        aim(e);
        pointerInside = true;
        setHot(blockAt());
        const p = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(hoverPlane, p)) {
            const d = Math.hypot(p.x, p.z) || 1;
            const r = THREE.MathUtils.clamp(d, 0.26, 0.62);
            pointerGoal.set(p.x * r / d, HOVER_HEIGHT, Math.max(p.z * r / d, -0.1));
        }
    });
    canvas.addEventListener('pointerleave', () => { pointerInside = false; setHot(-1); });
    canvas.addEventListener('click', e => { aim(e); const i = blockAt(); if (i >= 0) choose(i); });

    // ── loop ──
    let width = 1;
    let height = 1;
    function resize() {
        width = canvas.clientWidth || 1;
        height = canvas.clientHeight || 1;
        stage.resize(width, height);
    }
    new ResizeObserver(resize).observe(canvas);
    resize();

    const clock = new THREE.Clock();
    let time = 0;
    let running = false;
    function frame() {
        if (!running) return;
        requestAnimationFrame(frame);
        step(Math.min(clock.getDelta(), 0.1));
    }
    function step(dt) {
        time += dt;

        if (!move) nextMove();
        if (!move) {
            plan();
            nextMove();
        }
        if (move) {
            move.t += dt / move.dur;
            goal.lerpVectors(move.from, move.to, ease(Math.min(move.t, 1)));
            if (move.t >= 1) move = null;
        } else if (mode === 'section' && held >= 0) {
            goal.lerp(PRESENT, 1 - Math.exp(-dt * 4));
        } else if (pointerInside && mode === 'home') {
            goal.lerp(pointerGoal, 1 - Math.exp(-dt * 6));
        } else if (!reducedMotion) {
            const a = time * 0.28;
            const idle = new THREE.Vector3(Math.sin(a) * 0.36, HOVER_HEIGHT + Math.sin(time * 0.7) * 0.02, 0.28 + Math.cos(a) * 0.06);
            goal.lerp(idle, 1 - Math.exp(-dt * 1.5));
        }
        robot.reach(goal, move ? { iterations: 10, maxStep: 0.05 } : {});
        models.update(time);
        stage.update(dt);
        renderer.render(scene, camera);
        placeLabels(blocks, camera, width, height);
    }
    function start() {
        if (running) return;
        running = true;
        clock.getDelta();
        requestAnimationFrame(frame);
    }
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) running = false;
        else start();
    });

    if (new URLSearchParams(location.search).has('debug')) window.__lab = { robot, goal, camera, scene, step, state: () => ({ mode, held, wanted, steps: steps.length, move: !!move, blocks: blocks.length }) };
    for (let k = 0; k < 40; k++) robot.reach(goal, { iterations: 4, maxStep: 0.1 });

    async function showModel(config) {
        const box = await models.show(config);
        stage.setFocus(box);
    }

    return {
        showHome(items, choose) {
            onChoose = choose;
            if (mode !== 'home' || setKey !== 'home') fill('home', items);
            else blocks.forEach(b => resetBlock(scene, b));
            mode = 'home';
            steps = [];
            move = null;
            held = -1;
            markCurrent();
            showModel(null);
            start();
        },
        showSection(id, entries, index, choose) {
            onChoose = choose;
            if (mode !== 'section' || setKey !== id) fill(id, entries);
            mode = 'section';
            wanted = index;
            markCurrent();
            showModel(entries[index] && entries[index].model);
            start();
        }
    };
}
