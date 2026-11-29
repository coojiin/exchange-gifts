import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadWheel3D(stage, onContextLoss) {
    const canvas = stage.querySelector('.wheel-webgl');
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    let model;
    try {
        ({ scene: model } = await new GLTFLoader().loadAsync(new URL('./assets/wheel-stage.glb', import.meta.url).href));
    } catch (error) {
        renderer.dispose();
        throw error;
    }

    const scene = new THREE.Scene();
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    // Studio reflections make the gold rims read as metal on a small screen.
    const studio = new THREE.Scene();
    studio.background = new THREE.Color(0x4b4844);
    const panelGeometry = new THREE.PlaneGeometry(1, 1);
    const softbox = new THREE.MeshBasicMaterial({ color: 0xffefda, side: THREE.DoubleSide });
    for (const [x, y, z, width, height] of [[-3, 2, 2, 2, 5], [2, -1, 3, 1.2, 4], [0, 4, 1, 4, 1]]) {
        const panel = new THREE.Mesh(panelGeometry, softbox);
        panel.position.set(x, y, z);
        panel.scale.set(width, height, 1);
        panel.lookAt(0, 0, 0);
        studio.add(panel);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const reflection = pmrem.fromScene(studio, .06, .1, 100, { size: 128 });
    panelGeometry.dispose();
    softbox.dispose();
    pmrem.dispose();
    scene.environment = reflection.texture;
    scene.environmentIntensity = .7;
    const camera = new THREE.PerspectiveCamera(35, 1, .1, 20);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    scene.add(new THREE.HemisphereLight(0xfff3da, 0x363a41, 1.35));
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
        if (object.isMesh && object.material.name === 'Pine enamel') {
            object.material.color.set(0x18191e);
            object.material.roughness = .27;
            object.material.metalness = .55;
        }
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
    const rotor = new THREE.Group();
    const tileEdge = new THREE.MeshStandardMaterial({ color: 0xa86a28, metalness: .38, roughness: .34 });
    scene.add(rotor);
    const radius = .969;

    function buildTiles(count) {
        for (const tile of [...rotor.children]) {
            rotor.remove(tile);
            tile.geometry.dispose();
            tile.material[0].dispose();
        }
        const arc = 2 * Math.PI / count;
        for (let index = 0; index < count; index++) {
            const gap = Math.min(.024, arc * .09);
            const start = -(index + 1) * arc + gap;
            const end = -index * arc - gap;
            const shape = new THREE.Shape();
            shape.moveTo(.136 * Math.cos(start), .136 * Math.sin(start));
            shape.lineTo(radius * Math.cos(start), radius * Math.sin(start));
            shape.absarc(0, 0, radius, start, end, false);
            shape.lineTo(.136 * Math.cos(end), .136 * Math.sin(end));
            shape.absarc(0, 0, .136, end, start, true);
            shape.closePath();

            const bevel = Math.min(.008, gap * .22);
            const geometry = new THREE.ExtrudeGeometry(shape, {
                depth: .06, bevelThickness: .012, bevelSize: bevel,
                bevelSegments: 2, curveSegments: Math.max(5, Math.ceil(36 / count))
            });
            // Preserve the Canvas candidate ordering and keep letters on the raised tile.
            const position = geometry.attributes.position;
            const uv = geometry.attributes.uv;
            for (let vertex = 0; vertex < position.count; vertex++) {
                uv.setXY(vertex, .5 + position.getX(vertex) / (2 * radius),
                    .5 + position.getY(vertex) / (2 * radius));
            }
            const face = new THREE.MeshStandardMaterial({
                map: texture, roughness: .43, metalness: .12, emissive: 0xffcb82, emissiveIntensity: 0
            });
            const tile = new THREE.Mesh(geometry, [face, tileEdge]);
            tile.position.z = .08;
            rotor.add(tile);
        }
    }

    let angle = 0;
    let landed = false;
    let lastTick = -Infinity;
    let lost = false;
    let renderSize = 0;
    let pixelRatio = 0;
    let introStart = null;
    let introFrame = 0;
    let showIntro = false;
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
        if (!rotor.children.length) return;
        const running = stage.classList.contains('is-spinning');
        if (showIntro && introStart === null && !running) introStart = performance.now();
        const introProgress = introStart === null ? 1 : Math.min(1, (performance.now() - introStart) / 1050);
        const sweep = !reducedMotion.matches && !running && !landed ? (1 - introProgress) ** 2 : 0;
        const spinTilt = !reducedMotion.matches && running ? Math.sin(Math.min(1, angle / 48) * Math.PI) : 0;
        camera.position.set(1.17 * sweep, -1.87 - 1.04 * sweep - .26 * spinTilt, 4.35 + .12 * sweep);
        camera.lookAt(0, 0, -.025);
        rotor.rotation.z = -angle;
        const arc = 2 * Math.PI / rotor.children.length;
        const pointerAngle = ((1.5 * Math.PI - angle) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
        const winner = Math.floor(pointerAngle / arc);
        rotor.children.forEach((tile, index) => {
            tile.material[0].emissiveIntensity = landed && index === winner ? .32 : 0;
        });
        const impulse = Math.max(0, 1 - (performance.now() - lastTick) / 100);
        pointer.rotation.z = landed ? 0 : -.17 * impulse;
        const phase = Math.floor(angle * 3);
        lampMaterials.forEach((material, index) => {
            material.emissiveIntensity = landed ? 1.6 : running && (index + phase) % 5 < 2 ? 1.2 : .38;
        });
        renderer.render(scene, camera);
        if (sweep > 0 && !introFrame) {
            introFrame = requestAnimationFrame(() => {
                introFrame = 0;
                render();
            });
        }
    }

    const resize = new ResizeObserver(render);
    resize.observe(stage);
    canvas.addEventListener('webglcontextlost', () => {
        lost = true;
        resize.disconnect();
        cancelAnimationFrame(introFrame);
        reflection.dispose();
        renderer.dispose();
        onContextLoss();
    }, { once: true });

    return {
        setFace(count, paint) {
            buildTiles(count);
            showIntro = true;
            introStart = null;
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
