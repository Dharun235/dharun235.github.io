// Machined aluminium parts on the table, one per item, each with an HTML label.
// Shapes: cube (home), puck (groups), cylinder and hex bar stock (entries).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const BLOCK = 0.05;          // 5 cm cubes
const RING = 0.5;                   // distance from the robot base

// Muted anodising colours, as real machined parts come.
const FINISHES = [0xc9ccd1, 0x3e5a7e, 0x9a7b55, 0x4f6b54, 0x7d3a3a, 0x5d4c72, 0xb39556, 0x4a4d52];

// Each shape: geometry and height (the suction cup grips the flat top).
function bar(radius, height, sides) {
    const g = new THREE.CylinderGeometry(radius, radius, height, sides, 1);
    if (sides <= 8) g.rotateY(Math.PI / sides);
    return g;
}
const SHAPES = {
    cube: { geometry: new RoundedBoxGeometry(BLOCK, BLOCK, BLOCK, 4, 0.004), height: BLOCK },
    puck: { geometry: bar(0.042, 0.03, 64), height: 0.03 },
    cylinder: { geometry: bar(0.024, 0.062, 48), height: 0.062 },
    hex: { geometry: bar(0.03, 0.045, 6), height: 0.045 }
};
const materials = FINISHES.map(color => new THREE.MeshPhysicalMaterial({
    color, metalness: 1, roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.5
}));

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
        scene.add(mesh);

        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'lab-label';
        label.textContent = item.label;
        labelLayer.appendChild(label);

        return { item, mesh, home, angle, label, height: shape.height };
    });
}

export function removeBlocks(blocks) {
    for (const b of blocks) {
        b.mesh.removeFromParent();
        b.label.remove();
    }
}

export function resetBlock(scene, block) {
    if (block.mesh.parent !== scene) scene.attach(block.mesh);
    block.mesh.position.copy(block.home);
    block.mesh.rotation.set(0, block.angle, 0);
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
