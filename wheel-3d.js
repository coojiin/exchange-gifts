import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadWheel3D(stage, onContextLoss) {
    const canvas = stage.querySelector('.wheel-webgl');
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    let model;
    try {
        ({ scene: model } = await new GLTFLoader().loadAsync(new URL('./assets/wheel.glb', import.meta.url).href));
    } catch (error) {
        renderer.dispose();
        throw error;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1.33, 1.33, 1.33, -1.33, .1, 20);
    camera.position.set(0, -1.05, 5);
    camera.lookAt(0, 0, .05);

    scene.add(new THREE.HemisphereLight(0xfff3da, 0x667d71, 2.2));
    const key = new THREE.DirectionalLight(0xffe4b4, 3.1);
    key.position.set(-2, 3, 4);
    const fill = new THREE.DirectionalLight(0xc0e5dc, 1.9);
    fill.position.set(3, -2, 2);
    scene.add(key, fill);

    // Blender's XY wheel face is exported into glTF's XZ plane.
    model.rotation.x = Math.PI / 2;
    scene.add(model);

    const pointer = new THREE.Group();
    pointer.position.y = 1.145;
    scene.add(pointer);
    scene.updateMatrixWorld(true);
    for (const name of ['Pointer', 'Pointer_enamel']) {
        pointer.attach(model.getObjectByName(name));
    }

    const lampMaterials = [];
    model.traverse(object => {
        if (!object.isMesh || !object.name.startsWith('Lamp')) return;
        object.material = object.material.clone();
        lampMaterials.push(object.material);
    });

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = labelCanvas.height = 900;
    const labelContext = labelCanvas.getContext('2d');
    labelContext.scale(3, 3);
    const texture = new THREE.CanvasTexture(labelCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    const face = new THREE.Mesh(
        new THREE.CircleGeometry(.987, 96),
        new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
    );
    face.position.z = .086;
    scene.add(face);

    let angle = 0;
    let landed = false;
    let lastTick = -Infinity;
    let lost = false;
    let renderSize = 0;
    let pixelRatio = 0;
    function render() {
        const size = stage.clientWidth;
        if (!size || lost) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        if (renderSize !== size || pixelRatio !== ratio) {
            renderSize = size;
            pixelRatio = ratio;
            renderer.setPixelRatio(ratio);
            renderer.setSize(size, size, false);
        }
        face.rotation.z = -angle;
        const impulse = Math.max(0, 1 - (performance.now() - lastTick) / 100);
        pointer.rotation.z = -.17 * impulse;
        const running = stage.classList.contains('is-spinning');
        const phase = Math.floor(angle * 3);
        lampMaterials.forEach((material, index) => {
            material.emissiveIntensity = landed ? 1.6 : running && (index + phase) % 5 < 2 ? 1.2 : .38;
        });
        renderer.render(scene, camera);
    }

    const resize = new ResizeObserver(render);
    resize.observe(stage);
    canvas.addEventListener('webglcontextlost', () => {
        lost = true;
        resize.disconnect();
        renderer.dispose();
        onContextLoss();
    }, { once: true });

    return {
        setFace(paint) {
            paint(labelContext);
            texture.needsUpdate = true;
        },
        draw(rotation, stopped = false) {
            angle = rotation;
            landed = stopped;
            render();
        },
        tick() {
            lastTick = performance.now();
        }
    };
}
