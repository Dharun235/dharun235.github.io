// Machined aluminium parts on the table, one per item, each with an HTML label.
// Shapes: cube (home), puck (groups), cylinder and hex bar stock (entries). Every part has
// chamfered edges and its number laser-etched on the top face, where the suction cup grips.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const BLOCK = 0.05;          // 5 cm cubes
const RING = 0.5;                   // distance from the robot base
const RISE = 0.45;                  // seconds for a part to rise out of / sink into the table
const STAGGER = 0.05;               // delay between neighbouring parts

// Muted anodising colours, as real machined parts come.
const FINISHES = [0xc9ccd1, 0x3e5a7e, 0x9a7b55, 0x4f6b54, 0x7d3a3a, 0x5d4c72, 0xb39556, 0x4a4d52];

// A turned part: profile (radius, height) revolved around the vertical axis, centred on y = 0.
// `groove` cuts a shallow ring round the middle, as left by a parting tool.
function turned(radius, height, sides, { chamfer = 0.0025, groove = false } = {}) {
    const c = chamfer;
    const pts = [[0, 0], [radius - c, 0], [radius, c]];
    if (groove) {
        const g = 0.0012;
        const m = height / 2;
        pts.push([radius, m - 0.003], [radius - g, m - 0.0018], [radius - g, m + 0.0018], [radius, m + 0.003]);
    }
    pts.push([radius, height - c], [radius - c, height], [0, height]);
    let geo = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y - height / 2)), sides);
    if (sides <= 8) {
        // Flat faces: split the shared vertices so each facet gets its own normal.
        geo.rotateY(Math.PI / sides);
        geo = geo.toNonIndexed();
        geo.computeVertexNormals();
    }
    return geo;
}

const SHAPES = {
    cube: { geometry: new RoundedBoxGeometry(BLOCK, BLOCK, BLOCK, 4, 0.0035), height: BLOCK, top: 0.034 },
    puck: { geometry: turned(0.042, 0.03, 72, { chamfer: 0.003, groove: true }), height: 0.03, top: 0.046 },
    cylinder: { geometry: turned(0.024, 0.062, 56, { groove: true }), height: 0.062, top: 0.028 },
    hex: { geometry: turned(0.03, 0.045, 6, { chamfer: 0.003 }), height: 0.045, top: 0.03 }
};
const materials = FINISHES.map(color => new THREE.MeshPhysicalMaterial({
    color, metalness: 1, roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.45
}));

// Laser etching: a light, matte number on the top face.
const etchGeometry = new THREE.PlaneGeometry(1, 1);
const etchCache = new Map();
function etchMaterial(text) {
    if (!etchCache.has(text)) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.font = "500 54px 'JetBrains Mono', ui-monospace, Menlo, monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 64, 68);
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        etchCache.set(text, new THREE.MeshStandardMaterial({
            map, color: 0xe4e6e8, roughness: 0.85, metalness: 0.2, transparent: true, opacity: 0.8,
            depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
        }));
    }
    return etchCache.get(text);
}

const pad = n => String(n).padStart(2, '0');

export function createBlocks(scene, items, labelLayer, shapeName = 'cube') {
    const shape = SHAPES[shapeName] || SHAPES.cube;
    const spread = THREE.MathUtils.degToRad(Math.min(160, Math.max(50, items.length * 18)));
    return items.map((item, i) => {
        const t = items.length === 1 ? 0.5 : i / (items.length - 1);
        const angle = -spread / 2 + t * spread;
        const mesh = new THREE.Mesh(shape.geometry, materials[i % materials.length]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const home = new THREE.Vector3(Math.sin(angle) * RING, shape.height / 2, Math.cos(angle) * RING);
        mesh.position.copy(home);
        mesh.rotation.y = angle;
        mesh.userData.index = i;

        const etch = new THREE.Mesh(etchGeometry, etchMaterial(pad(i + 1)));
        etch.scale.setScalar(shape.top);
        etch.position.y = shape.height / 2 + 0.0002;
        etch.rotation.set(-Math.PI / 2, 0, -angle);     // reads upright from the front
        mesh.add(etch);
        scene.add(mesh);

        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'lab-label';
        const num = document.createElement('span');
        num.className = 'lab-label-n';
        num.textContent = pad(i + 1);
        const name = document.createElement('span');
        name.className = 'lab-label-t';
        name.textContent = item.label;
        label.append(num, name);
        labelLayer.appendChild(label);

        const block = { item, mesh, home, angle, label, height: shape.height, rise: -i * STAGGER };
        grow(block);
        return block;
    });
}

// Parts leaving the table sink and shrink before they are removed.
const leaving = [];
export function removeBlocks(blocks) {
    blocks.forEach((b, i) => {
        b.label.remove();
        b.sink = -i * STAGGER * 0.5;
        leaving.push(b);
    });
}

const easeOut = t => 1 - Math.pow(1 - t, 3);
function grow(b) {
    const k = easeOut(THREE.MathUtils.clamp(b.rise / RISE, 0, 1));
    b.mesh.scale.setScalar(0.001 + 0.999 * k);
    b.label.style.opacity = k < 1 ? String(k) : '';
}

// Advance rise and sink animations.
export function animateBlocks(blocks, dt) {
    for (const b of blocks) {
        if (b.rise < RISE) {
            b.rise += dt;
            grow(b);
        }
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
        const b = leaving[i];
        b.sink += dt;
        const k = easeOut(THREE.MathUtils.clamp(b.sink / (RISE * 0.7), 0, 1));
        b.mesh.scale.setScalar(Math.max(0.001, 1 - k));
        if (k >= 1) {
            b.mesh.removeFromParent();
            leaving.splice(i, 1);
        }
    }
}

export function resetBlock(scene, block) {
    if (block.mesh.parent !== scene) scene.attach(block.mesh);
    block.mesh.position.copy(block.home);
    block.mesh.rotation.set(0, block.angle, 0);
}

// Labels that would overlap on screen show just the number until a part is pointed at
// (class is-dense). Where labels form a list (phones), long names get one line each instead.
export function fitLabels(blocks, layer) {
    layer.classList.remove('is-dense');
    if (!blocks.length) return;
    if (getComputedStyle(blocks[0].label).position === 'static') {
        const letters = blocks.reduce((n, b) => n + b.item.label.length, 0);
        layer.classList.toggle('is-dense', letters > 90);
        return;
    }
    const r = blocks.map(b => b.label.getBoundingClientRect());
    for (let i = 0; i < r.length; i++) {
        for (let j = i + 1; j < r.length; j++) {
            if (r[i].left < r[j].right + 6 && r[j].left < r[i].right + 6 &&
                r[i].top < r[j].bottom && r[j].top < r[i].bottom) {
                layer.classList.add('is-dense');
                return;
            }
        }
    }
}

const v = new THREE.Vector3();
export function placeLabels(blocks, camera, width, height) {
    for (const b of blocks) {
        b.mesh.getWorldPosition(v);
        v.y += b.height * 0.9;
        v.project(camera);
        const x = (v.x * 0.5 + 0.5) * width;
        const y = (-v.y * 0.5 + 0.5) * height;
        b.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
}
