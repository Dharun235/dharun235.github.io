// Build a static, compressed GLB from a MuJoCo (MJCF) model, for display models on the site.
//
// Usage (needs @gltf-transform/core, functions, extensions and meshoptimizer installed):
//   node build-mjcf.mjs <model.xml> <out.glb> [simplify ratio, default 0.35]
//
// Reads the body tree (pos and quat) and the visual geoms (group 2) with their meshes
// (OBJ or binary STL) and materials, in the model's zero pose. The output stays Z-up
// like the source; the page turns it upright.

import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, simplify, quantize, meshopt, prune, dedup, normals } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [xmlPath, out, ratioArg] = process.argv.slice(2);
if (!xmlPath || !out) throw new Error('usage: node build-mjcf.mjs <model.xml> <out.glb> [ratio]');
const ratio = Number(ratioArg || 0.35);
const xml = fs.readFileSync(xmlPath, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
const baseDir = path.dirname(xmlPath);

// ── minimal tag reader ──
function attrs(s) {
    const a = {};
    for (const m of s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) a[m[1]] = m[2];
    return a;
}
const tags = [...xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>/g)].map(m => ({
    close: m[1] === '/', name: m[2], attrs: attrs(m[3]), selfClose: m[4] === '/'
}));

// ── defaults: class name -> geom attributes, inherited from parent classes ──
const geomDefaults = { main: {} };
let meshDir = '';
{
    const stack = [];
    for (const t of tags) {
        if (t.name === 'compiler' && t.attrs.meshdir) meshDir = t.attrs.meshdir;
        if (t.name !== 'default' && t.name !== 'geom') continue;
        if (t.name === 'default') {
            if (t.close) { stack.pop(); continue; }
            const parent = stack.length ? stack[stack.length - 1] : 'main';
            const cls = t.attrs.class || 'main';
            geomDefaults[cls] = { ...(geomDefaults[parent] || {}) };
            if (!t.selfClose) stack.push(cls);
        } else if (stack.length && !t.close) {
            Object.assign(geomDefaults[stack[stack.length - 1]], t.attrs);
        }
    }
}

// ── assets ──
const meshes = {};
const materialRgba = {};
for (const t of tags) {
    if (t.name === 'mesh' && t.attrs.file) {
        const name = t.attrs.name || path.basename(t.attrs.file).replace(/\.[^.]+$/, '');
        meshes[name] = { file: path.join(baseDir, meshDir, t.attrs.file), scale: (t.attrs.scale || '1 1 1').split(/\s+/).map(Number) };
    }
    if (t.name === 'material' && t.attrs.name) materialRgba[t.attrs.name] = (t.attrs.rgba || '0.7 0.7 0.7 1').split(/\s+/).map(Number);
}

// ── geometry readers (triangle soup with normals) ──
function readObj(file) {
    const v = [], vn = [], pos = [], nor = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        const p = line.trim().split(/\s+/);
        if (p[0] === 'v') v.push(p.slice(1, 4).map(Number));
        else if (p[0] === 'vn') vn.push(p.slice(1, 4).map(Number));
        else if (p[0] === 'f') {
            const idx = p.slice(1).map(s => s.split('/'));
            for (let i = 1; i + 1 < idx.length; i++) {
                const tri = [idx[0], idx[i], idx[i + 1]];
                const pts = tri.map(k => v[Number(k[0]) - 1]);
                const face = faceNormal(pts);
                tri.forEach((k, j) => {
                    pos.push(...pts[j]);
                    nor.push(...(k[2] ? vn[Number(k[2]) - 1] : face));
                });
            }
        }
    }
    return { pos, nor };
}
function faceNormal([a, b, c]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n) || 1;
    return n.map(x => x / l);
}
function readStl(file) {
    const buf = fs.readFileSync(file);
    const count = buf.readUInt32LE(80);
    if (84 + count * 50 !== buf.length) throw new Error(file + ': only binary STL is supported');
    const pos = [], nor = [];
    for (let i = 0; i < count; i++) {
        const o = 84 + i * 50;
        const pts = [0, 1, 2].map(k => [0, 1, 2].map(j => buf.readFloatLE(o + 12 + k * 12 + j * 4)));
        const n = faceNormal(pts);
        pts.forEach(p => { pos.push(...p); nor.push(...n); });
    }
    return { pos, nor };
}

// ── document ──
const srgb = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const doc = new Document();
const buffer = doc.createBuffer();
const materials = {};
function material(name) {
    if (!materials[name]) {
        const rgba = materialRgba[name] || [0.7, 0.7, 0.7, 1];
        const metal = /metal|chrome|gold|steel|alu/i.test(name);
        materials[name] = doc.createMaterial(name)
            .setBaseColorFactor([...rgba.slice(0, 3).map(srgb), rgba[3]])
            .setMetallicFactor(metal ? 0.85 : 0)
            .setRoughnessFactor(metal ? 0.32 : /gloss|polish/i.test(name) ? 0.3 : 0.5);
    }
    return materials[name];
}
const quat = q => {
    if (!q) return [0, 0, 0, 1];
    const [w, x, y, z] = q.split(/\s+/).map(Number);
    const n = Math.hypot(w, x, y, z);
    return [x / n, y / n, z / n, w / n];
};
const vec = s => (s ? s.split(/\s+/).map(Number) : [0, 0, 0]);

const root = doc.createNode(path.basename(xmlPath, '.xml'));
const bodyStack = [{ node: root, childclass: 'main' }];
let inWorld = false;
for (const t of tags) {
    if (t.name === 'worldbody') { inWorld = !t.close; continue; }
    if (!inWorld) continue;
    const top = bodyStack[bodyStack.length - 1];
    if (t.name === 'body') {
        if (t.close) { bodyStack.pop(); continue; }
        const node = doc.createNode(t.attrs.name || 'body').setTranslation(vec(t.attrs.pos)).setRotation(quat(t.attrs.quat));
        top.node.addChild(node);
        if (!t.selfClose) bodyStack.push({ node, childclass: t.attrs.childclass || top.childclass });
    } else if (t.name === 'geom' && !t.close) {
        const g = { ...(geomDefaults[t.attrs.class || top.childclass] || {}), ...t.attrs };
        if (g.group !== '2' || !g.mesh || !meshes[g.mesh]) continue;
        const m = meshes[g.mesh];
        const data = /\.stl$/i.test(m.file) ? readStl(m.file) : readObj(m.file);
        const p = new Float32Array(data.pos.map((x, i) => x * m.scale[i % 3]));
        // STL normals are per facet, which stops vertices from merging; they are recomputed after welding.
        const prim = doc.createPrimitive()
            .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(p).setBuffer(buffer))
            .setMaterial(material(g.material || 'default'));
        if (!/\.stl$/i.test(m.file)) {
            prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(data.nor)).setBuffer(buffer));
        }
        top.node.addChild(doc.createNode(g.mesh).setTranslation(vec(g.pos)).setRotation(quat(g.quat))
            .setMesh(doc.createMesh(g.mesh).addPrimitive(prim)));
    }
}
doc.createScene('scene').addChild(root);

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
doc.createExtension(KHRMeshQuantization).setRequired(true);
await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.0005 }),
    normals({ overwrite: false }),
    dedup(),
    prune({ keepLeaves: true }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
);
await new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KiB');
