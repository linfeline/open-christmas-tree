/**
 * 照片：加载、做成金边挂饰、沿树身螺旋排布。
 */
import * as THREE from './vendor/three.js';
import { read, save, decodePhoto } from './storage.js';
import { CONFIG } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';

/**
 * 黄金角。照片沿螺旋排布时只按高度算角度会退化：
 * 当照片数正好是 loops 的倍数（例如 3 张 / 3 圈），每张相差整圈，
 * 结果所有照片叠在同一条竖线上。叠加黄金角可以保证任意数量都均匀散开。
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

// 框体几何/材质共享，每张照片只新建一个平面
const FRAME_GEO = new THREE.TorusGeometry(.59,.045,8,48);
const CAP_GEO = new THREE.CylinderGeometry(.1,.13,.13,12);
const LOOP_GEO = new THREE.TorusGeometry(.09,.018,6,18);
const THREAD_GEO = new THREE.CylinderGeometry(.012,.012,.44,6);
const FRAME_MAT = new THREE.MeshStandardMaterial({
    color: 0xd8ba78,
    metalness: 0.15,
    roughness: 0.72,
});

let layoutQueued = false;
const retained=[];
let restoring=true;
export function albumBusy(){return restoring}
export function toggleSpark(index){
    const photo=photoMeshGroup.children[index];
    if(!photo||restoring)return;
    photo.userData.excluded=!photo.userData.excluded;
    persistAlbum();
}

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
}

export function photoCount() {
    return photoMeshGroup.children.length;
}

export function removePhotoAt(index) {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (restoring || !Number.isInteger(index) || index < 0 || index >= photos.length) return false;
    const target = photos[index];
    const group = target.mesh;
    photoMeshGroup.remove(group);
    const sysIdx = particleSystem.indexOf(target);
    if (sysIdx >= 0) particleSystem.splice(sysIdx, 1);

    // 释放单张照片的几何体与纹理（共享的 FRAME_GEO / FRAME_MAT 不可 dispose）
    const photoMesh = group.children[1];
    if (photoMesh) {
        photoMesh.geometry?.dispose();
        photoMesh.material?.map?.dispose();
        photoMesh.material?.dispose();
    }
    queueLayout();
    if(retained.length){
        restoring=true;
        restorePhoto(retained[0]).then(added=>{
            if(added)retained.shift();
            restoring=false;
            persistAlbum();
            document.getElementById('album').dispatchEvent(new Event('photos-loaded'));
        });
    }else persistAlbum();
    return true;
}

/**
 * 启动时加载照片。
 *
 * 旧版本会盲扫 `./images/(1..200).jpg`，失败再试 `.png` —— 每次打开页面最多
 * 400 个 404，控制台和 Network 面板直接被刷满。现在改成读一个可选的
 * manifest.json：文件不存在就静默回退到示例图。
 */
async function restorePhoto(item){
    const source=item?.source??item;
    const added=typeof source==='string'?await loadPhoto(source):await addFile(source);
    if(added)photoMeshGroup.children.at(-1).userData.excluded=!!item.excluded;
    return added;
}
export async function loadInitialPhotos(){
    try{await restoreAlbum()}
    finally{restoring=false}
}
async function restoreAlbum() {
    const stored=await read('album');
    if(stored){
        // 老版本最多 16 张，保留超额项，删除时依次补入。
        retained.push(...stored.slice(CONFIG.photos.maxCount));
        for(const item of stored.slice(0,CONFIG.photos.maxCount))await restorePhoto(item);
        return;
    }
    const local=await readManifest();
    const sources=local.length?local.map(name=>'./images/'+name):CONFIG.preload.fallbackImages;
    for(const url of sources.slice(0,CONFIG.photos.maxCount))await loadPhoto(url);

    // 一张都没加载成功（离线、或者外链图床挂了）就用本地生成的占位图兜底
    if (photoCount() === 0) {
        console.info('[tree] 未加载到任何照片，已挂上占位图。把照片放进 ./images/ 并列进 manifest.json 即可替换。');
        for (let i = 0; i < CONFIG.photos.placeholderCount; i++) {
            addPhotoToScene(createPlaceholderTexture(i));
        }
    }
}

async function readManifest() {
    try {
        const res = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!res.ok) return [];
        const list = await res.json();
        return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
    } catch {
        // 没有 manifest 是完全正常的情况，不值得打扰用户
        return [];
    }
}

/** 加载一张图；无论成功失败都 resolve，这样调用方可以等「全部尝试完毕」。 */
function loadPhoto(url) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture,url);
                resolve(true);
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture,source) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    // 挂饰只裁切贴图坐标，相册仍使用原始图片。
    const aspect=texture.image.width/texture.image.height;
    texture.repeat.set(Math.min(1,1/aspect), Math.min(1,aspect));
    texture.offset.set((1-texture.repeat.x)/2,(1-texture.repeat.y)/2);
    const frame=new THREE.Mesh(FRAME_GEO,FRAME_MAT);
    const photo=new THREE.Mesh(new THREE.CircleGeometry(.58,48),
        new THREE.MeshBasicMaterial({map:texture}));
    frame.renderOrder=10;
    photo.renderOrder=11;
    const group=new THREE.Group();
    group.add(frame,photo);
    for(const [geo,y] of [[CAP_GEO,.64],[LOOP_GEO,.78],[THREAD_GEO,1.07]]){
        const part=new THREE.Mesh(geo,FRAME_MAT);
        part.position.y=y;
        group.add(part);
    }
    group.scale.setScalar(.7);

    photoMeshGroup.add(group);
    group.userData.source=source;
    particleSystem.push(new Particle(group, 'PHOTO'));

    queueLayout();
    return true;
}

/**
 * 沿树的锥面把照片排成螺旋。
 * 每加一张就重排一次是 O(n²)，所以合并到下一个微任务里只跑一次。
 */
function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;

    const fullH = CONFIG.particles.treeHeight;
    const h = fullH * 0.78;
    const stepY = h / photos.length;

    photos.forEach((p, i) => {
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;

        if(document.body.dataset.theme==='rose'){
            const a=2*Math.PI*(i+.5)/photos.length;
            const v=13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a);
            p.posTree.set(7*Math.sin(a)**3,1+.55*v,2);
            return;
        }
        const r=CONFIG.particles.treeRadius*(1-normalizedH)+.66;
        const angle=1.14+i*GOLDEN_ANGLE;
        p.posTree.set(Math.cos(angle)*r,y,Math.sin(angle)*r);
    });
}

function persistAlbum(){
    const sources=photoMeshGroup.children.map(({userData})=>({
        source:userData.source,excluded:!!userData.excluded
    })).filter(item=>item.source);
    save('album',sources.concat(retained));
}
async function addFile(file){
    try{
        const texture=new THREE.CanvasTexture(await decodePhoto(file,1280));
        texture.colorSpace=THREE.SRGBColorSpace;
        return addPhotoToScene(texture,file);
    }catch{
        return false;
    }
}
export async function handleImageUpload(event) {
    const files=Array.from(event.target.files);
    event.target.value='';
    let added=0;
    for(const file of files){
        if(photoCount()>=CONFIG.photos.maxCount)break;
        if(file.size>CONFIG.limits.imageMB*1024*1024)continue;
        if(await addFile(file))added++;
    }
    if(added)persistAlbum();
    return {added,total:files.length};
}
