/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、鼠标轨道控制。
 *
 * 这里导出的 scene / camera / mainGroup 等是 ES Module 的 live binding，
 * 其他模块 import 后拿到的始终是 initScene() 赋值之后的实例。
 */
import * as THREE from './vendor/three.js';
import { OrbitControls } from './vendor/three.js';
import { EffectComposer } from './vendor/three.js';
import { RenderPass } from './vendor/three.js';
import { UnrealBloomPass } from './vendor/three.js';
import { RoomEnvironment } from './vendor/three.js';

import { paintBackdrop } from './backdrop.js';
import { CONFIG, STATE } from './config.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
/** 整棵树（装饰物 + 金尘 + 照片）都挂在这个 group 上，方便整体旋转。 */
export let mainGroup;
let innerLight;
export function setInnerLightColor(hex) { innerLight.color.setHex(hex); }
let backdropStyle='village',backgroundImage,softness=0;
let backdropCanvas;
let backdropTexture;

// 所有场景动画共用前台时间，后台停留不计入过渡。
export const clock = { elapsedTime: 0 };
let previousFrame = performance.now();
document.addEventListener('visibilitychange', () => { previousFrame = performance.now(); });
export function tick() {
    const now = performance.now();
    const delta = document.hidden ? 0 : (now - previousFrame) / 1000;
    previousFrame = now;
    clock.elapsedTime += delta;
    return Math.min(delta, .1);
}

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = null;
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.015);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 0, Math.max(60, 29/camera.aspect));

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    mainGroup.position.y = -1.65;
    scene.add(mainGroup);
    createBackdrop();

    setupEnvironment();
    setupLights();
    setupControls();
    setupPostProcessing();

    window.addEventListener('resize', onResize);
}

function createBackdrop() {
    backdropCanvas = document.createElement('canvas');
    backdropTexture=new THREE.CanvasTexture(backdropCanvas);
    backdropTexture.colorSpace=THREE.SRGBColorSpace;
    scene.background=backdropTexture;
    setBackdrop();
}

export function setBackdrop(kind=backdropStyle,image=backgroundImage,blur=softness){
    backdropStyle=kind;
    backgroundImage=image;
    softness=blur;
    const {width,height}=backdropCanvas;
    paintBackdrop(backdropCanvas,kind,image,blur);
    if(width!==backdropCanvas.width||height!==backdropCanvas.height)backdropTexture.dispose();
    backdropTexture.needsUpdate=true;
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.25));

    innerLight = new THREE.PointLight(0xffaa00, 30, 26);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 1200);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    // 蓝色背光，营造月光感
    const spotBlue = new THREE.SpotLight(0x6688ff, 800);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.35);
    fill.position.set(0, 0, 50);
    scene.add(fill);
}

/**
 * 鼠标 / 触摸控制。
 * 之前的版本 import 了 OrbitControls 却从未实例化，所以没有摄像头时整个项目是不能交互的。
 */
function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.target.set(0, 0, 0);
    controls.saveState();

    // 用户拖拽时暂停树的自转，松手后恢复，避免两种旋转叠加导致晕眩。
    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

function setupPostProcessing() {
    // Bloom 在所有档位都保留：这套「香槟金辉光」是项目的整个视觉基调，
    // 关掉之后画面会立刻发灰发平。它的开销主要跟分辨率走，
    // 所以低配档是靠降 pixelRatio 和粒子数来省，而不是砍掉辉光。
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.5, 0.4, 0.85
    );
    bloomPass.threshold = 0.70;
    bloomPass.strength = 0.49;
    bloomPass.radius = 0.38;

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
}

function onResize() {
    setBackdrop();
    const previousAspect=camera.aspect;
    camera.aspect = window.innerWidth / window.innerHeight;
    // 旋转手机时同步默认取景距离，保留用户的缩放比例和观察角度。
    if(controls && previousAspect!==camera.aspect){
        const distance=Math.min(controls.maxDistance,Math.max(60,29/camera.aspect));
        camera.position.multiplyScalar(distance/controls.position0.length());
        controls.position0.set(0,0,distance);
        controls.update();
    }
    camera.updateProjectionMatrix();
    const ratio = Math.min(devicePixelRatio, CONFIG.render.pixelRatio);
    if (renderer.getPixelRatio() !== ratio) {
        renderer.setPixelRatio(ratio);
        composer.setPixelRatio(ratio);
    }
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}
