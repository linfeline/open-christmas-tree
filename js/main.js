/**
 * 入口：按顺序搭好场景，先跑起渲染循环，再去后台加载手势模型。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import { initScene, composer, controls, mainGroup, clock, tick } from './scene.js';
import { activeTheme, createTree, createDust, updateStar, updateTreeEffects } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos } from './photos.js';
import { updateParticles } from './particle.js';
import { initUI, hideLoader, setStatus } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';
import { particleSystem } from './particle.js';
import { initGift3D, updateGift3D } from './gift3d.js';

function boot() {
    const tier = applyQuality();
    console.info(
        `[tree] 画质档位：${tier}（装饰物 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）` +
        ' · 可用 ?quality=high|medium|low 强制指定'
    );

    // 要在 initUI 之前确定，否则首次引导会盖在演示画面上
    initDemo(pickRandomPhoto);

    initScene();
    initGift3D();
    createTree();
    createDust();
    createSnow();
    initPhotos();
    initUI();

    // 关键：先让画面动起来再做别的。
    // 旧版本要 await 完 MediaPipe 才调 animate()，模型下载失败就是一片永久黑屏。
    animate();
    hideLoader();

    loadInitialPhotos().then(()=>document.getElementById('album').dispatchEvent(new Event('photos-loaded')));

}

/** 随机挑一张照片作为 FOCUS 目标。 */
function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

const panels=document.querySelectorAll('#album,#guide,#settings');
let lastPanelFrame=0;
function animate(now=performance.now()) {
    requestAnimationFrame(animate);
    if(document.hidden)return;
    if(now-lastPanelFrame<95 && (panels[0].open||panels[1].open||panels[2].open))return;
    lastPanelFrame=now;

    const dt = tick(); // 切回标签页时 dt 会很大，钳一下防止粒子瞬移

    updateDemo(dt, pickRandomPhoto);
    updateTreeEffects();
    updateGift3D(dt);
    updateRotation(dt);

    // 必须在 updateParticles 之前刷新：FOCUS 模式要把世界坐标换算回 mainGroup
    // 的局部坐标，而 matrixWorld 默认要等到 render() 才更新 —— 那样用的就是上一帧
    // 的朝向，被选中的照片在树旋转时会跟着飘而不是钉在镜头前。
    mainGroup.updateMatrixWorld(true);

    updateParticles(dt, STATE.mode, STATE.focusTarget);
    updateSnow(dt);
    updateStar(dt);

    controls.update();
    composer.render();
}

/** 手势散开时由手的位置驱动旋转，否则缓慢自转。 */
function updateRotation(dt) {
    if (STATE.mode === 'SCATTER' && STATE.hand.detected) {
        const targetY = STATE.hand.x * Math.PI * 0.9;
        const targetX = STATE.hand.y * Math.PI * 0.25;
        STATE.rotation.y += (targetY - STATE.rotation.y) * 3.0 * dt;
        STATE.rotation.x += (targetX - STATE.rotation.x) * 3.0 * dt;
    } else if (!STATE.userControllingCamera) {
        if (activeTheme === "rose") {
            if (STATE.mode === "TREE") STATE.rotation.y = 0.14 * Math.sin(clock.elapsedTime * 0.29);
        } else STATE.rotation.y += (STATE.mode === "TREE" ? 0.082 : 0.065) * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
