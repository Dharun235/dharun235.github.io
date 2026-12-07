// Real 3D models shown beside the robot for some entries (see MODELS in js/sections.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

// Loads a Z-up model once and returns an upright group whose lowest point sits at y = 0.
function load(url) {
    if (!cache.has(url)) {
        cache.set(url, loader.loadAsync(url).then(gltf => {
            const upright = new THREE.Group();
            upright.rotation.x = -Math.PI / 2;
            upright.add(gltf.scene);
            gltf.scene.traverse(o => {
                if (o.isMesh) {
                    o.castShadow = true;
                    o.receiveShadow = true;
                }
            });
            const holder = new THREE.Group();
            holder.add(upright);
            holder.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(holder);
            const center = box.getCenter(new THREE.Vector3());
            upright.position.set(-center.x, -box.min.y, -center.z);
            return holder;
        }).catch(err => {
            cache.delete(url);
            throw err;
        }));
    }
    return cache.get(url);
}

export function createModelSlot(scene) {
    let current = null;     // { config, object }
    let wanted = null;

    return {
        // Show the model for this config, or nothing for null. Resolves to its bounding box or null.
        async show(config) {
            wanted = config;
            if (current && current.config === config) return new THREE.Box3().setFromObject(current.object);
            if (current) {
                current.object.removeFromParent();
                current = null;
            }
            if (!config) return null;
            const object = await load(config.url);
            if (wanted !== config) return null;
            const p = config.place;
            object.position.set(p.x, p.lift || 0, p.z);
            object.rotation.y = p.turn || 0;
            scene.add(object);
            current = { config, object, baseY: p.lift || 0 };
            object.updateMatrixWorld(true);
            return new THREE.Box3().setFromObject(object);
        },

        // Gentle hover for flying models.
        update(time) {
            if (!current || !current.config.place.hover) return;
            current.object.position.y = current.baseY + Math.sin(time * 1.6) * 0.006;
            current.object.rotation.y = time * 0.35;
        }
    };
}
