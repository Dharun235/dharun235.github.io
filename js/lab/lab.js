// The robot lab.
//
// Every level of the site is a table of parts (see js/router.js).
// choose: the arm follows the pointer; picking a part lifts it, then opens what it stands for.
// entry:  the arm holds the part of the entry being read and puts it back before fetching
//         the next one.
// Two pads in front of the robot, Back and Home, are pressed by the arm to go up a level or home.
import * as THREE from 'three';
import { createStage } from './stage.js';
import { loadRobot } from './robot.js';
import { createBlocks, removeBlocks, resetBlock, placeLabels, animateBlocks, fitLabels } from './blocks.js';
import { createPads, setPad, pressPad, lightPad, placePadLabels } from './pads.js';

const HOVER_HEIGHT = 0.17;
const PRESENT = new THREE.Vector3(0, 0.46, 0.46);      // where a held block is shown
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export async function createLab({ canvas, labels }) {
    const stage = createStage(canvas);
    const { renderer, scene, camera } = stage;
    const robot = await loadRobot(new URL('../../assets/models/ur5e.glb', import.meta.url).href);
    scene.add(robot.object);
    await document.fonts.load("500 64px 'JetBrains Mono'").catch(() => {});

    const padLayer = document.createElement('div');
    padLayer.className = 'lab-pads';
    labels.after(padLayer);
    const pads = createPads(scene, padLayer, press);
    const padList = Object.values(pads);
    let onPad = () => {};       // called with 'back' or 'home'
    let hotPad = null;

    let mode = null;            // 'choose' | 'entry' | 'leaving' (a pick is opening the next level)
    let setKey = null;          // which set of blocks is on the table
    let blocks = [];
    let onChoose = () => {};    // called with a block index
    let onBack = () => {};      // called when the held part is clicked (put it back, go up)
    let held = -1;              // block on the gripper
    let wanted = -1;            // block the entry view wants held
    let steps = [];             // queued moves
    let move = null;            // current move
    let hot = -1;
    let fitPending = false;     // re-check label overlap after the table or the screen changes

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

    function fill(key, items, shape) {
        steps = [];
        move = null;
        held = -1;
        wanted = -1;
        hot = -1;
        removeBlocks(blocks);
        blocks = createBlocks(scene, items, labels, shape);
        fitPending = true;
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
    const top = b => b.home.y + b.height / 2;

    function pickMoves(i) {
        const b = blocks[i];
        return [
            { to: at(b, top(b) + 0.07), dur: 0.7 },
            { to: at(b, top(b) + 0.001), dur: 0.45 },
            { to: at(b, top(b) + 0.001), dur: 0.18, run: () => { robot.tool.attach(b.mesh); b.etch.visible = false; held = i; } },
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
        if (mode === 'choose') {
            if (steps.length || move || held >= 0) return;
            if (reducedMotion) { onChoose(i); return; }
            setHot(i);
            steps = [...pickMoves(i), { to: at(blocks[i], top(blocks[i]) + 0.2, 0.75), dur: 0.2, run: () => { mode = 'leaving'; onChoose(i); } }];
        } else if (i === wanted && held === wanted) {
            onBack();           // clicking the part in the gripper puts it back
        } else {
            onChoose(i);        // the router decides; show() then moves the arm
        }
    }

    // Press a pad like a button, then go where it leads. Works while holding a part too:
    // the part is put back on the next level.
    function press(pad) {
        if (!pad.mesh.visible || steps.length || move) return;
        if (reducedMotion) { onPad(pad.id); return; }
        const p = pad.mesh.position;
        const above = new THREE.Vector3(p.x, pad.rest + pad.top / 2 + 0.07, p.z);
        const contact = new THREE.Vector3(p.x, pad.rest + pad.top / 2 + 0.001, p.z);
        const pressed = contact.clone().setY(contact.y - 0.003);
        steps = [
            { to: above, dur: 0.6 },
            { to: contact, dur: 0.25 },
            { to: pressed, dur: 0.12, run: () => pressPad(pad, true) },
            { to: above, dur: 0.35, run: () => { pressPad(pad, false); mode = 'leaving'; onPad(pad.id); } }
        ];
    }
    function setHotPad(pad) {
        if (pad === hotPad) return;
        if (hotPad) lightPad(hotPad, false);
        hotPad = pad;
        if (hotPad) lightPad(hotPad, true);
    }
    for (const pad of padList) {
        pad.label.addEventListener('pointerenter', () => setHotPad(pad));
        pad.label.addEventListener('pointerleave', () => setHotPad(null));
    }

    // Bring the wanted block to the presenting spot (none when choosing), returning any other first.
    function plan() {
        if (mode === 'leaving' || steps.length || move || held === wanted) return;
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
        blocks.forEach((b, i) => b.label.classList.toggle('is-current', mode === 'entry' && i === wanted));
    }

    // ── pointer ──
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hoverPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HOVER_HEIGHT);
    const pointerPx = { x: 0, y: 0 };
    function aim(e) {
        const r = canvas.getBoundingClientRect();
        pointerPx.x = e.clientX - r.left;
        pointerPx.y = e.clientY - r.top;
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
    }
    function blockAt() {
        const hit = raycaster.intersectObjects(blocks.map(b => b.mesh), false)[0];
        return hit ? hit.object.userData.index : -1;
    }
    function padAt() {
        const visible = padList.filter(p => p.mesh.visible);
        const hit = raycaster.intersectObjects(visible.map(p => p.mesh), false)[0];
        if (hit) return pads[hit.object.userData.pad];
        // Pads are small on phones: a tap close to one counts as pressing it.
        const v = new THREE.Vector3();
        for (const pad of visible) {
            v.copy(pad.mesh.position).project(camera);
            const dx = (v.x * 0.5 + 0.5) * width - pointerPx.x;
            const dy = (-v.y * 0.5 + 0.5) * height - pointerPx.y;
            if (Math.hypot(dx, dy) < 30) return pad;
        }
        return null;
    }
    canvas.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse') return;
        aim(e);
        pointerInside = true;
        setHot(blockAt());
        setHotPad(hot < 0 ? padAt() : null);
        if (hotPad) canvas.style.cursor = 'pointer';
        const p = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(hoverPlane, p)) {
            const d = Math.hypot(p.x, p.z) || 1;
            const r = THREE.MathUtils.clamp(d, 0.26, 0.62);
            pointerGoal.set(p.x * r / d, HOVER_HEIGHT, Math.max(p.z * r / d, -0.1));
        }
    });
    canvas.addEventListener('pointerleave', () => { pointerInside = false; setHot(-1); setHotPad(null); });
    canvas.addEventListener('click', e => {
        aim(e);
        const i = blockAt();
        if (i >= 0) return choose(i);
        const pad = padAt();
        if (pad) press(pad);
    });

    // ── loop ──
    let fitClock = 0;
    let width = 1;
    let height = 1;
    function resize() {
        width = canvas.clientWidth || 1;
        height = canvas.clientHeight || 1;
        stage.resize(width, height);
        fitPending = true;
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
        } else if (mode === 'leaving') {
            // hold still while the next level loads
        } else if (mode === 'entry' && held >= 0) {
            goal.lerp(PRESENT, 1 - Math.exp(-dt * 4));
        } else if (mode === 'choose' && hot >= 0 && !steps.length) {
            goal.lerp(at(blocks[hot], top(blocks[hot]) + 0.06), 1 - Math.exp(-dt * 5));   // point at it
        } else if (mode === 'choose' && hotPad && !steps.length) {
            const p = hotPad.mesh.position;
            goal.lerp(new THREE.Vector3(p.x, p.y + 0.07, p.z), 1 - Math.exp(-dt * 5));
        } else if (pointerInside && mode === 'choose') {
            goal.lerp(pointerGoal, 1 - Math.exp(-dt * 6));
        } else if (!reducedMotion) {
            const a = time * 0.28;
            const idle = new THREE.Vector3(Math.sin(a) * 0.36, HOVER_HEIGHT + Math.sin(time * 0.7) * 0.02, 0.28 + Math.cos(a) * 0.06);
            goal.lerp(idle, 1 - Math.exp(-dt * 1.5));
        }
        animateBlocks(blocks, dt);
        robot.reach(goal, move ? { iterations: 10, maxStep: 0.05 } : {});
        stage.update(dt);
        renderer.render(scene, camera);
        placeLabels(blocks, camera, width, height);
        fitClock += dt;
        if (fitPending || fitClock > 0.5) {      // the camera eases in, so labels are refitted now and then
            fitLabels(blocks, labels, camera, width, height);
            fitPending = false;
            fitClock = 0;
        }
        placePadLabels(padList, camera, width, height);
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

    return {
        // route: { level: 'choose' | 'entry', key, shape, items: [{ label }], index }
        // pad(id) is called when the Back or Home pad is pressed.
        show(route, choose, back, pad) {
            onChoose = choose;
            onBack = back;
            onPad = pad;
            setPad(pads.back, !!route.up);
            setPad(pads.home, !!route.up);                  // everywhere except the lab itself
            if (setKey !== route.key) fill(route.key, route.items, route.shape);
            mode = route.level;
            wanted = mode === 'entry' ? route.index : -1;
            if (mode === 'entry') {
                if (labels.contains(document.activeElement)) document.activeElement.blur();
                setHot(-1);
            }
            markCurrent();
            start();
        },
        // Arrow keys / swipes while choosing: move the selection, and the arm with it.
        browse(dir) {
            if (mode !== 'choose' || !blocks.length) return;
            const i = hot < 0 ? (dir > 0 ? 0 : blocks.length - 1) : (hot + dir + blocks.length) % blocks.length;
            blocks[i].label.focus({ preventScroll: true });
            setHot(i);
        }
    };
}
