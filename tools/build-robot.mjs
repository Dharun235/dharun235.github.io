// Build assets/models/ur5e.glb from the UR5e model in MuJoCo Menagerie.
//
// Source: https://github.com/google-deepmind/mujoco_menagerie/tree/main/universal_robots_ur5e
// (BSD-3-Clause, ROS Industrial Consortium; see assets/models/LICENSE-ur5e.txt).
//
// Usage (needs @gltf-transform/core, functions, extensions and meshoptimizer installed):
//   node build-robot.mjs <path/to/universal_robots_ur5e> <out.glb>
//
// The kinematic tree mirrors ur5e.xml. Each link is a node with the body's fixed
// pose; its child "<link>_joint" node is the one the page rotates.

import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, simplify, quantize, meshopt, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [src, out] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node build-robot.mjs <universal_robots_ur5e dir> <out.glb>');

const srgb = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

// Physically based finishes for the four MuJoCo materials (colours from ur5e.xml).
const FINISH = {
    black: { rgb: [0.033, 0.033, 0.033], metal: 0.0, rough: 0.55 },
    jointgray: { rgb: [0.278, 0.278, 0.278], metal: 0.35, rough: 0.45 },
    linkgray: { rgb: [0.82, 0.82, 0.82], metal: 0.55, rough: 0.32 },
    urblue: { rgb: [0.49, 0.678, 0.8], metal: 0.0, rough: 0.42 }
};

// [name, pos, quat (w x y z) or null, joint axis, [mesh, material]...]
const LINKS = [
    ['base', [0, 0, 0], [0, 0, 0, -1], null, [['base_0', 'black'], ['base_1', 'jointgray']]],
    ['shoulder_link', [0, 0, 0.163], null, [0, 0, 1],
        [['shoulder_0', 'urblue'], ['shoulder_1', 'black'], ['shoulder_2', 'jointgray']]],
    ['upper_arm_link', [0, 0.138, 0], [1, 0, 1, 0], [0, 1, 0],
        [['upperarm_0', 'linkgray'], ['upperarm_1', 'black'], ['upperarm_2', 'jointgray'], ['upperarm_3', 'urblue']]],
    ['forearm_link', [0, -0.131, 0.425], null, [0, 1, 0],
        [['forearm_0', 'urblue'], ['forearm_1', 'linkgray'], ['forearm_2', 'black'], ['forearm_3', 'jointgray']]],
    ['wrist_1_link', [0, 0, 0.392], [1, 0, 1, 0], [0, 1, 0],
        [['wrist1_0', 'black'], ['wrist1_1', 'urblue'], ['wrist1_2', 'jointgray']]],
    ['wrist_2_link', [0, 0.127, 0], null, [0, 0, 1],
        [['wrist2_0', 'black'], ['wrist2_1', 'urblue'], ['wrist2_2', 'jointgray']]],
    ['wrist_3_link', [0, 0, 0.1], null, [0, 1, 0], [['wrist3', 'linkgray']]]
];

function quatXYZW(q) {
    if (!q) return [0, 0, 0, 1];
    const [w, x, y, z] = q;
    const n = Math.hypot(w, x, y, z);
    return [x / n, y / n, z / n, w / n];
}

function readObj(file) {
    const v = [];
    const vn = [];
    const pos = [];
    const nor = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        const p = line.trim().split(/\s+/);
        if (p[0] === 'v') v.push(p.slice(1, 4).map(Number));
        else if (p[0] === 'vn') vn.push(p.slice(1, 4).map(Number));
        else if (p[0] === 'f') {
            const idx = p.slice(1).map(t => t.split('/'));
            for (let i = 1; i + 1 < idx.length; i++) {
                for (const k of [idx[0], idx[i], idx[i + 1]]) {
                    pos.push(...v[Number(k[0]) - 1]);
                    nor.push(...vn[Number(k[2] || k[0]) - 1]);
                }
            }
        }
    }
    return { pos: new Float32Array(pos), nor: new Float32Array(nor) };
}

const doc = new Document();
const buffer = doc.createBuffer();
const materials = Object.fromEntries(Object.entries(FINISH).map(([name, f]) => [name,
    doc.createMaterial(name)
        .setBaseColorFactor([...f.rgb.map(srgb), 1])
        .setMetallicFactor(f.metal)
        .setRoughnessFactor(f.rough)]));

const root = doc.createNode('ur5e');
let parentJoint = root;
for (const [name, pos, quat, axis, meshes] of LINKS) {
    const link = doc.createNode(name).setTranslation(pos).setRotation(quatXYZW(quat));
    const joint = doc.createNode(name + '_joint').setExtras(axis ? { axis } : {});
    link.addChild(joint);
    parentJoint.addChild(link);
    for (const [meshName, mat] of meshes) {
        const { pos: p, nor: n } = readObj(path.join(src, 'assets', meshName + '.obj'));
        const prim = doc.createPrimitive()
            .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(p).setBuffer(buffer))
            .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n).setBuffer(buffer))
            .setMaterial(materials[mat]);
        joint.addChild(doc.createNode(meshName).setMesh(doc.createMesh(meshName).addPrimitive(prim)));
    }
    parentJoint = joint;
}
// Tool flange: where a tool attaches (attachment_site in ur5e.xml).
parentJoint.addChild(doc.createNode('flange').setTranslation([0, 0.1, 0]).setRotation(quatXYZW([-1, 1, 0, 0])));
doc.createScene('scene').addChild(root);

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
doc.createExtension(KHRMeshQuantization).setRequired(true);
await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.45, error: 0.0004 }),
    dedup(),
    prune({ keepLeaves: true }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
);

const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
await io.write(out, doc);
console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KiB');
