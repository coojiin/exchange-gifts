import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TAU = Math.PI * 2;
const POCKET_RADIUS = .76;
const LABEL_RADIUS = .566;

function annularSector(inner, outer, start, end) {
    const shape = new THREE.Shape();
    shape.moveTo(outer * Math.cos(start), outer * Math.sin(start));
    shape.absarc(0, 0, outer, start, end, false);
    shape.lineTo(inner * Math.cos(end), inner * Math.sin(end));
    shape.absarc(0, 0, inner, end, start, true);
    shape.closePath();
    return new THREE.ShapeGeometry(shape, 30);
}

function labelFor(name, arc) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    context.fillStyle = '#171411';
    context.fillRect(0, 0, 512, 160);
    context.lineWidth = 6;
    context.strokeStyle = '#c59c62';
    context.strokeRect(4, 4, 504, 152);
    context.font = '700 107px system-ui, "PingFang TC", sans-serif';
    context.fillStyle = '#fff6dc';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const characters = Array.from(name);
    const label = characters.length > 8 ? characters.slice(0, 7).join('') + '…' : name;
    context.fillText(label, 256, 80, 476);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    // Sprites follow the rotor's position but face the camera at every angle.
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false }));
    const width = Math.min(.62, 1.65 * LABEL_RADIUS * Math.sin(arc / 2));
    sprite.scale.set(width, width * 160 / 512, 1);
    return sprite;
}

function studioReflection(renderer) {
    const studio = new THREE.Scene();
    studio.background = new THREE.Color(0x302520);
    const geometry = new THREE.PlaneGeometry(1, 1);
    const light = new THREE.MeshBasicMaterial({ color: 0xffedcd, side: THREE.DoubleSide });
    for (const [x, y, z, width, height] of [[-3, 2, 2, 2, 5], [2, -1, 3, 1.2, 4], [0, 4, 1, 4, 1]]) {
        const panel = new THREE.Mesh(geometry, light);
        panel.position.set(x, y, z);
        panel.scale.set(width, height, 1);
        panel.lookAt(0, 0, 0);
        studio.add(panel);
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    const reflection = pmrem.fromScene(studio, .04, .1, 100, { size: 128 });
    geometry.dispose();
    light.dispose();
    pmrem.dispose();
    return reflection;
}

export async function loadWheel3D(stage, onContextLoss) {
    const canvas = stage.querySelector('.wheel-webgl');
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    let model, reflection;
    try {
        const modelUrl = new URL('./assets/roulette-bowl.glb', import.meta.url).href;
        ({ scene: model } = await new GLTFLoader().loadAsync(modelUrl));
        reflection = studioReflection(renderer);
    } catch (error) {
        renderer.dispose();
        throw error;
    }

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    const scene = new THREE.Scene();
    scene.environment = reflection.texture;
    scene.environmentIntensity = 1.15;

    // Fixed perspective from the near side of the table. The result pocket is at the far center.
    const camera = new THREE.PerspectiveCamera(34, 1, .1, 20);
    camera.position.set(0, -2.7, 3.65);
    camera.lookAt(0, 0, -.01);
    scene.add(new THREE.HemisphereLight(0xffe9d0, 0x513b32, 1.45));
    const key = new THREE.DirectionalLight(0xffdbc0, 3.1);
    key.position.set(-3, -2, 4);
    const rim = new THREE.DirectionalLight(0xffd18c, 2.6);
    rim.position.set(2, 4, 3);
    scene.add(key, rim);

    model.rotation.x = Math.PI / 2;
    const spindle = model.getObjectByName('Crown_spindle');
    const rotor = new THREE.Group();
    const pockets = new THREE.Group();
    rotor.add(pockets);
    scene.add(model, rotor);
    scene.updateMatrixWorld(true);
    if (spindle) rotor.attach(spindle);

    const brass = new THREE.MeshStandardMaterial({ color: 0xb98546, metalness: .80, roughness: .28 });
    const ivory = new THREE.MeshStandardMaterial({ color: 0xfff2d2, roughness: .25 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(.037, 24, 14), ivory);
    scene.add(ball);

    let labels = [];
    let angle = 0;
    let progress = 0;
    let landed = false;
    let drawSize = 0;
    let drawRatio = 0;
    let lost = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function render() {
        const size = stage.clientWidth;
        if (!size || lost || !labels.length) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
        if (size !== drawSize || ratio !== drawRatio) {
            drawSize = size;
            drawRatio = ratio;
            renderer.setPixelRatio(ratio);
            renderer.setSize(size, size, false);
        }
        rotor.rotation.z = -angle;
        // This is a presentation path. The selected name still comes from the game logic.
        const t = reducedMotion.matches ? Number(landed) : progress;
        const settle = THREE.MathUtils.smoothstep(t, .73, .98);
        const orbit = Math.PI / 2 + 4 * TAU * (1 - (1 - t) ** 2);
        const radius = THREE.MathUtils.lerp(1.111, POCKET_RADIUS, settle);
        const hop = .045 * Math.sin(Math.PI * settle);
        const height = THREE.MathUtils.lerp(.153, .021, settle) + hop;
        ball.position.set(radius * Math.cos(orbit), radius * Math.sin(orbit), height);
        const index = Math.floor(THREE.MathUtils.euclideanModulo(1.5 * Math.PI - angle, TAU) / (TAU / labels.length));
        labels.forEach((label, i) => {
            label.emissiveIntensity = landed && i === index ? .45 : 0;
        });
        renderer.render(scene, camera);
    }

    const resize = new ResizeObserver(render);
    resize.observe(stage);
    canvas.addEventListener('webglcontextlost', () => {
        lost = true;
        resize.disconnect();
        reflection.dispose();
        renderer.dispose();
        onContextLoss();
    }, { once: true });

    return {
        setNames(names) {
            pockets.traverse(object => {
                if (!object.isMesh && !object.isSprite) return;
                if (object.isMesh) object.geometry.dispose();
                if (object.material === brass) return;
                object.material.map?.dispose();
                object.material.dispose();
            });
            pockets.clear();
            labels = [];
            const arc = TAU / names.length;
            const gap = Math.min(.009, arc * .10);
            names.forEach((name, index) => {
                const end = -index * arc;
                const start = end - arc;
                const center = (start + end) / 2;
                const enamel = new THREE.MeshStandardMaterial({
                    color: index % 2 ? 0x1d2024 : 0x6f1720,
                    roughness: .35,
                    metalness: .18,
                    emissive: 0xffb656,
                    emissiveIntensity: 0
                });
                labels.push(enamel);
                const pocket = new THREE.Mesh(annularSector(.649, .901, start + gap, end - gap), enamel);
                pocket.position.z = -.018;
                const band = new THREE.Mesh(annularSector(.452, .647, start + gap, end - gap), enamel.clone());
                band.position.z = .006;
                const divider = new THREE.Mesh(new THREE.BoxGeometry(.249, .014, .043), brass);
                divider.position.set(.776 * Math.cos(end), .776 * Math.sin(end), .002);
                divider.rotation.z = end;
                const label = labelFor(name, arc);
                label.position.set(LABEL_RADIUS * Math.cos(center), LABEL_RADIUS * Math.sin(center), .10);
                pockets.add(pocket, band, divider, label);
            });
        },
        draw(rotation, stopped, elapsed) {
            angle = rotation;
            landed = stopped;
            progress = elapsed;
            render();
        }
    };
}
