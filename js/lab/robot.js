// UR5e arm (assets/models/ur5e.glb) with a vacuum gripper and a damped-least-squares IK solver.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const LINKS = ['shoulder_link', 'upper_arm_link', 'forearm_link', 'wrist_1_link', 'wrist_2_link', 'wrist_3_link'];
const HOME = [1.5708, -1.9, 1.9, -1.5708, -1.5708, 0];    // radians: facing the table front, elbow up, tool down
const SOLVED = 5;                                          // wrist 3 stays still
const TOOL_LENGTH = 0.118;                                 // flange to suction-cup lip

function vacuumGripper() {
    const tool = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 1, roughness: 0.28 });
    const anodised = new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.8, roughness: 0.4 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x111112, metalness: 0, roughness: 0.9 });

    // Lathe profiles turn around Y; the tool points along the flange's +Z.
    const add = (geo, mat, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.rotation.x = Math.PI / 2;
        m.position.z = z;
        m.castShadow = true;
        m.receiveShadow = true;
        tool.add(m);
    };
    add(new THREE.CylinderGeometry(0.0315, 0.0315, 0.012, 48), anodised, 0.006);
    add(new THREE.CylinderGeometry(0.022, 0.024, 0.058, 48), steel, 0.041);
    add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.03, 24), steel, 0.085);
    const cup = [
        [0.0045, 0], [0.009, 0.002], [0.010, 0.006], [0.015, 0.009],
        [0.016, 0.012], [0.021, 0.0165], [0.0215, 0.018]
    ].map(([r, y]) => new THREE.Vector2(r, y));
    add(new THREE.LatheGeometry(cup, 48), rubber, 0.1);
    return tool;
}

// Solve the 6x6 system A x = b in place (Gaussian elimination with partial pivoting).
function solve6(A, b) {
    const n = 6;
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
        [A[c], A[p]] = [A[p], A[c]];
        [b[c], b[p]] = [b[p], b[c]];
        for (let r = c + 1; r < n; r++) {
            const f = A[r][c] / A[c][c];
            for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
            b[r] -= f * b[c];
        }
    }
    const x = new Array(n).fill(0);
    for (let r = n - 1; r >= 0; r--) {
        let s = b[r];
        for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
        x[r] = s / A[r][r];
    }
    return x;
}

export async function loadRobot(url) {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    const root = new THREE.Group();
    root.rotation.x = -Math.PI / 2;            // the model is Z-up; the scene is Y-up
    root.add(gltf.scene);
    gltf.scene.traverse(o => {
        if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });

    const joints = LINKS.map(name => {
        const node = gltf.scene.getObjectByName(name + '_joint');
        if (!node) throw new Error('robot model is missing ' + name);
        return { node, axis: new THREE.Vector3(...node.userData.axis).normalize() };
    });
    const flange = gltf.scene.getObjectByName('flange');
    const tool = vacuumGripper();
    flange.add(tool);

    const q = HOME.slice();
    function apply() {
        joints.forEach((j, i) => j.node.quaternion.setFromAxisAngle(j.axis, q[i]));
        root.updateMatrixWorld(true);
    }
    apply();

    const tip = new THREE.Vector3();
    const toolAxis = new THREE.Vector3();
    const down = new THREE.Vector3(0, -1, 0);
    const a = new THREE.Vector3();
    const p = new THREE.Vector3();
    const r = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();

    function readTip() {
        tip.set(0, 0, TOOL_LENGTH).applyMatrix4(flange.matrixWorld);
        toolAxis.set(0, 0, 1).applyQuaternion(flange.getWorldQuaternion(tmpQ)).normalize();
    }

    // Move the cup lip toward `goal` with the tool pointing straight down.
    // maxStep limits joint speed per call, which keeps motion smooth and believable.
    function reach(goal, { iterations = 6, maxStep = 0.03 } = {}) {
        const lambda2 = 0.0025;
        for (let it = 0; it < iterations; it++) {
            readTip();
            const e = [goal.x - tip.x, goal.y - tip.y, goal.z - tip.z];
            const eo = new THREE.Vector3().crossVectors(toolAxis, down).multiplyScalar(0.35);
            e.push(eo.x, eo.y, eo.z);
            if (Math.hypot(...e) < 1e-4) break;

            const J = [];  // SOLVED columns of 6 rows
            for (let i = 0; i < SOLVED; i++) {
                const j = joints[i];
                a.copy(j.axis).applyQuaternion(j.node.getWorldQuaternion(tmpQ)).normalize();
                j.node.getWorldPosition(p);
                r.subVectors(tip, p);
                const lin = new THREE.Vector3().crossVectors(a, r);
                J.push([lin.x, lin.y, lin.z, a.x * 0.35, a.y * 0.35, a.z * 0.35]);
            }
            const A = Array.from({ length: 6 }, (_, row) => Array.from({ length: 6 }, (_, col) => {
                let s = row === col ? lambda2 : 0;
                for (let i = 0; i < SOLVED; i++) s += J[i][row] * J[i][col];
                return s;
            }));
            const y = solve6(A, e.slice());
            for (let i = 0; i < SOLVED; i++) {
                let d = 0;
                for (let row = 0; row < 6; row++) d += J[i][row] * y[row];
                q[i] += THREE.MathUtils.clamp(d, -maxStep, maxStep);
            }
            q[1] = THREE.MathUtils.clamp(q[1], -2.9, -0.35);  // upper arm stays above the table
            q[2] = THREE.MathUtils.clamp(q[2], 0.25, 2.9);    // elbow stays bent upward
            apply();
        }
        readTip();
        return tip;
    }

    return { object: root, tool, reach, q, tip: () => { readTip(); return tip.clone(); } };
}
