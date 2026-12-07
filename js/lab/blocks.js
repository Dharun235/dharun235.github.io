// Anodised aluminium blocks on the table, one per section, with an HTML label each.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const BLOCK = 0.05;          // 5 cm cubes
const RING = 0.5;                   // distance from the robot base
const SPREAD = THREE.MathUtils.degToRad(150);

// Muted anodising colours, as real machined parts come.
const FINISHES = [0xc9ccd1, 0x3e5a7e, 0x9a7b55, 0x4f6b54, 0x7d3a3a, 0x5d4c72, 0xb39556, 0x4a4d52];

export function createBlocks(scene, sections, labelLayer) {
    const geo = new RoundedBoxGeometry(BLOCK, BLOCK, BLOCK, 4, 0.004);
    return sections.map((section, i) => {
        const t = sections.length === 1 ? 0.5 : i / (sections.length - 1);
        const angle = -SPREAD / 2 + t * SPREAD;
        const material = new THREE.MeshPhysicalMaterial({
            color: FINISHES[i % FINISHES.length],
            metalness: 1,
            roughness: 0.36,
            clearcoat: 0.25,
            clearcoatRoughness: 0.5
        });
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const home = new THREE.Vector3(Math.sin(angle) * RING, BLOCK / 2, Math.cos(angle) * RING);
        mesh.position.copy(home);
        mesh.rotation.y = angle;
        mesh.userData.index = i;
        scene.add(mesh);

        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'lab-label';
        label.textContent = section.title;
        labelLayer.appendChild(label);

        return { section, mesh, material, home, angle, label };
    });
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
        v.y += BLOCK * 0.9;
        v.project(camera);
        const x = (v.x * 0.5 + 0.5) * width;
        const y = (-v.y * 0.5 + 0.5) * height;
        b.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
}
