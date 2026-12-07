// Control pads in front of the robot, inside the ring of parts: "Back" (one level up) and "Home" (the lab).
// They are machined like the parts, with the word laser-etched on top, and the arm presses
// them like a button. The pad itself is the control: its button twin in the page is hidden
// and only appears for keyboard users while it has focus.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const W = 0.13;
const H = 0.016;
const D = 0.075;
const geometry = new RoundedBoxGeometry(W, H, D, 3, 0.005);
const material = new THREE.MeshPhysicalMaterial({
    color: 0x2b2d31, metalness: 1, roughness: 0.42, clearcoat: 0.2, clearcoatRoughness: 0.5
});

function etch(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.font = "600 78px 'JetBrains Mono', ui-monospace, Menlo, monospace";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 160, 104);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.92, D * 0.92), new THREE.MeshStandardMaterial({
        map, color: 0xf0f2f4, roughness: 0.8, metalness: 0.1, transparent: true, opacity: 1,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = H / 2 + 0.0002;
    return mesh;
}

const SPECS = [
    { id: 'back', etched: '← BACK', label: '← Back', at: new THREE.Vector3(-0.17, H / 2, 0.27), turn: 0.3 },
    { id: 'home', etched: 'HOME', label: 'Home', at: new THREE.Vector3(0.17, H / 2, 0.27), turn: -0.3 }
];

export function createPads(scene, layer, onPress) {
    const pads = SPECS.map(spec => {
        const mesh = new THREE.Mesh(geometry, material.clone());
        mesh.position.copy(spec.at);
        mesh.rotation.y = spec.turn;           // angled toward the viewer, like a desk button
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.add(etch(spec.etched));
        mesh.visible = false;
        mesh.userData.pad = spec.id;
        scene.add(mesh);

        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'lab-pad';
        label.textContent = spec.label;
        label.hidden = true;
        layer.appendChild(label);

        const pad = { id: spec.id, mesh, label, top: H, rest: spec.at.y };
        label.addEventListener('click', () => onPress(pad));
        return pad;
    });
    return Object.fromEntries(pads.map(p => [p.id, p]));
}

export function setPad(pad, visible) {
    pad.mesh.visible = visible;
    pad.label.hidden = !visible;
}

// The pad under the pointer lifts its brightness a touch.
export function lightPad(pad, on) {
    pad.mesh.material.emissive.setHex(on ? 0x2a2d33 : 0x000000);
}

// Pressed pads sink a couple of millimetres.
export function pressPad(pad, down) {
    pad.mesh.position.y = pad.rest - (down ? 0.003 : 0);
}

const v = new THREE.Vector3();
export function placePadLabels(pads, camera, width, height) {
    for (const pad of pads) {
        if (!pad.mesh.visible) continue;
        v.copy(pad.mesh.position);
        v.y += 0.03;
        v.project(camera);
        pad.label.style.transform = `translate(${((v.x * 0.5 + 0.5) * width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * height).toFixed(1)}px) translate(-50%, -100%)`;
    }
}
