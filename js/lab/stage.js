// Renderer, camera, studio lighting and the table surface. Units are metres.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BACKGROUND = 0x0c0d0f;

function grainTexture() {
    // Fine, even grain so the table reads as a real matte surface rather than flat colour.
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
        const v = 118 + Math.random() * 20;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(24, 24);
    return tex;
}

export function createStage(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BACKGROUND);
    scene.fog = new THREE.Fog(BACKGROUND, 2.4, 5.0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xfff3e6, 2.6);
    key.position.set(1.1, 2.3, 1.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 5 });
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.015;
    key.shadow.radius = 4;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xa9c1ff, 0.9);
    rim.position.set(-1.6, 1.3, -1.4);
    scene.add(rim);

    const grain = grainTexture();
    const table = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 14),
        new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.82, metalness: 0, roughnessMap: grain, bumpMap: grain, bumpScale: 0.15 })
    );
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    scene.add(table);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
    const base = { position: new THREE.Vector3(), target: new THREE.Vector3() };
    const want = { position: new THREE.Vector3(), target: new THREE.Vector3() };
    const target = new THREE.Vector3();
    const probe = new THREE.PerspectiveCamera();
    const SCENE_BOX = new THREE.Box3(new THREE.Vector3(-0.56, 0, -0.2), new THREE.Vector3(0.56, 0.85, 0.56));
    let focus = null;      // extra box to keep in frame (a display model), or null

    // Start from the framing for this screen shape, then step back until `focus` fits.
    function plan() {
        want.position.copy(base.position);
        want.target.copy(base.target);
        if (!focus) return;
        // Keep the robot and the ring of blocks in frame as well as the model.
        const all = focus.clone().union(SCENE_BOX);
        const center = focus.getCenter(new THREE.Vector3());
        want.target.x += (center.x - want.target.x) * 0.5;
        want.target.y = Math.max(want.target.y, Math.min(center.y, 0.55));
        const dir = new THREE.Vector3().subVectors(base.position, base.target);
        probe.fov = camera.fov;
        probe.aspect = camera.aspect;
        probe.updateProjectionMatrix();
        const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(k => new THREE.Vector3(
            k & 1 ? all.max.x : all.min.x, k & 2 ? all.max.y : all.min.y, k & 4 ? all.max.z : all.min.z));
        for (let f = 1; f < 3; f += 0.05) {
            probe.position.copy(want.target).addScaledVector(dir, f);
            probe.lookAt(want.target);
            probe.updateMatrixWorld(true);
            if (corners.every(c => {
                const p = c.clone().project(probe);
                return Math.abs(p.x) < 0.88 && Math.abs(p.y) < 0.72;
            })) break;
        }
        want.position.copy(probe.position);
    }

    function applyFog() {
        const distance = camera.position.distanceTo(target);
        scene.fog.near = distance + 0.4;     // the floor fades out behind the scene, never in front
        scene.fog.far = distance + 3.2;
    }

    function resize(width, height) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        // Portrait screens are narrow, so the camera steps back to keep every block in frame.
        if (camera.aspect < 0.8) {
            camera.fov = 40;
            base.position.set(0, 1.85, 2.85);
            base.target.set(0, 0.02, 0.1);
        } else if (camera.aspect < 1.3) {
            camera.fov = 32;
            base.position.set(0, 1.4, 2.4);
            base.target.set(0, 0.3, 0.1);
        } else {
            camera.fov = 30;
            base.position.set(0, 1.2, 2.05);
            base.target.set(0, 0.3, 0.12);
        }
        camera.updateProjectionMatrix();
        plan();
        camera.position.copy(want.position);
        target.copy(want.target);
        camera.lookAt(target);
        applyFog();
    }

    // Glide the camera toward its planned framing.
    function update(dt) {
        const k = 1 - Math.exp(-dt * 2.5);
        camera.position.lerp(want.position, k);
        target.lerp(want.target, k);
        camera.lookAt(target);
        applyFog();
    }

    function setFocus(box) {
        focus = box;
        plan();
    }

    return { renderer, scene, camera, resize, update, setFocus };
}
