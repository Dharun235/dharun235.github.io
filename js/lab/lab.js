// The robot lab: the arm follows the pointer; picking a block lifts it and opens its section.
import * as THREE from 'three';
import { createStage } from './stage.js';
import { loadRobot } from './robot.js';
import { createBlocks, resetBlock, placeLabels, BLOCK } from './blocks.js';

const HOVER_HEIGHT = 0.17;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export async function createLab({ canvas, labels, sections, onPick }) {
    const stage = createStage(canvas);
    const { renderer, scene, camera } = stage;
    const robot = await loadRobot(new URL('../../assets/models/ur5e.glb', import.meta.url).href);
    scene.add(robot.object);
    const blocks = createBlocks(scene, sections, labels);

    // ── target the cup lip moves toward ──
    const goal = new THREE.Vector3(0, HOVER_HEIGHT, 0.32);
    const pointerGoal = goal.clone();
    let pointerInside = false;
    let hot = -1;
    let task = null;

    function setHot(i) {
        if (i === hot) return;
        if (hot >= 0) blocks[hot].label.classList.remove('is-hot');
        hot = i;
        if (hot >= 0) blocks[hot].label.classList.add('is-hot');
        canvas.style.cursor = hot >= 0 ? 'pointer' : '';
    }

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
        if (!task) setHot(blockAt());
        const p = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(hoverPlane, p)) {
            const d = Math.hypot(p.x, p.z) || 1;
            const clamped = THREE.MathUtils.clamp(d, 0.26, 0.62);
            p.x *= clamped / d;
            p.z *= clamped / d;
            p.z = Math.max(p.z, -0.1);
            p.y = HOVER_HEIGHT;
            pointerGoal.copy(p);
        }
    });
    canvas.addEventListener('pointerleave', () => { pointerInside = false; if (!task) setHot(-1); });
    canvas.addEventListener('click', e => { aim(e); const i = blockAt(); if (i >= 0) pick(i); });
    blocks.forEach((b, i) => {
        b.label.addEventListener('click', () => pick(i));
        b.label.addEventListener('pointerenter', () => { if (!task) setHot(i); });
        b.label.addEventListener('pointerleave', () => { if (!task) setHot(-1); });
        b.label.addEventListener('focus', () => { if (!task) setHot(i); });
        b.label.addEventListener('blur', () => { if (!task) setHot(-1); });
    });

    // A pick is a short list of moves; each step eases the goal to a point and may run an action first.
    function pick(i) {
        if (task) return;
        const b = blocks[i];
        if (reducedMotion) { onPick(b.section.id); return; }
        setHot(i);
        const top = b.home.y + BLOCK / 2;
        const at = (y, pull = 1) => new THREE.Vector3(b.home.x * pull, y, b.home.z * pull);
        task = {
            steps: [
                { to: at(top + 0.07), dur: 0.7 },
                { to: at(top + 0.001), dur: 0.45 },
                { to: at(top + 0.001), dur: 0.18, run: () => robot.tool.attach(b.mesh) },
                { to: at(top + 0.2, 0.75), dur: 0.7 },
                { to: at(top + 0.2, 0.75), dur: 0.2 }
            ],
            i: -1,
            done: () => onPick(b.section.id)
        };
        step();
    }
    function step() {
        task.i += 1;
        if (task.i >= task.steps.length) {
            const done = task.done;
            task = null;
            done();
            return;
        }
        const s = task.steps[task.i];
        s.from = goal.clone();
        s.t = 0;
        if (s.run) s.run();
    }

    // ── loop, only while the lab is on screen ──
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
    let running = false;
    let time = 0;
    function frame() {
        if (!running) return;
        requestAnimationFrame(frame);
        const dt = Math.min(clock.getDelta(), 0.1);
        time += dt;
        if (task) {
            const s = task.steps[task.i];
            s.t += dt / s.dur;
            goal.lerpVectors(s.from, s.to, ease(Math.min(s.t, 1)));
            if (s.t >= 1) step();
        } else if (pointerInside) {
            goal.lerp(pointerGoal, 1 - Math.exp(-dt * 6));
        } else if (!reducedMotion) {
            const a = time * 0.28;
            const idle = new THREE.Vector3(Math.sin(a) * 0.36, HOVER_HEIGHT + Math.sin(time * 0.7) * 0.02, 0.28 + Math.cos(a) * 0.06);
            goal.lerp(idle, 1 - Math.exp(-dt * 1.5));
        }
        robot.reach(goal, task ? { iterations: 10, maxStep: 0.05 } : {});
        renderer.render(scene, camera);
        placeLabels(blocks, camera, width, height);
    }

    function reset() {
        task = null;
        blocks.forEach(b => resetBlock(scene, b));
        setHot(-1);
        goal.set(0, HOVER_HEIGHT, 0.32);
    }

    if (new URLSearchParams(location.search).has('debug')) window.__lab = { robot, goal, camera, scene };

    // Settle the arm into its pose before the first frame is shown.
    for (let k = 0; k < 40; k++) robot.reach(goal, { iterations: 4, maxStep: 0.1 });

    return {
        setActive(on) {
            if (on === running) return;
            running = on;
            if (on) {
                reset();
                resize();
                clock.getDelta();
                requestAnimationFrame(frame);
            }
        }
    };
}
