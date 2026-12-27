import {Vector3} from './vendor/three.js';
import {CONFIG,STATE} from './config.js';
import {camera,renderer,controls} from './scene.js';
import {handleImageUpload, removePhotoAt, albumBusy} from './photos.js';
import {particleSystem} from './particle.js';
import {applyTheme} from './tree.js';
import {CARD} from './card.js';
import {isDemoMode} from './demo.js';
import {fireworks,clearMemory} from './effects.js';
import {initSettings,card,letters} from './settings.js';
import {openGift3D, closeGift3D} from './gift3d.js';

const el=id=>document.getElementById(id);
const photos=()=>particleSystem.filter(p=>p.type==='PHOTO');
let current=-1, gestures, statusTimer, gesturePending=false, gestureEpoch=0, gestureDenied=true;
const closeTimers=new WeakMap();
function showCamera(visible){
    el('webcam-wrapper').hidden=!visible;
}
function openDialog(dialog){
    clearMemory();
    const timer=closeTimers.get(dialog); if(timer){clearTimeout(timer);closeTimers.delete(dialog)}
    dialog.classList.remove('is-closing');
    if(!dialog.open)dialog.showModal();

}
function closeDialog(dialog){
    if(!dialog?.open||closeTimers.has(dialog))return;
    if(dialog.id==='letter'){
        clearTimeout(letterTimer);
        closeGift3D();
    }
    dialog.classList.add('is-closing');
    const timer=setTimeout(()=>{closeTimers.delete(dialog);dialog.classList.remove('is-closing');if(dialog.open)dialog.close();},320);
    closeTimers.set(dialog,timer);
}
export function setStatus(text){
    clearTimeout(statusTimer);
    if(status.textContent!==text)status.textContent=text;
    statusTimer=setTimeout(()=>status.textContent='',3600);
}
const status=el('status-info'), debug=el('debug-info');
export function setDebug(text){if(debug.textContent!==text)debug.textContent=text}
export function hideLoader(){el('loader').remove()}
export function mode(name){
    if(name==='SCATTER')clearMemory();
    STATE.mode=name;
    STATE.focusTarget=null;
    if(el('album').open)closeDialog(el('album'));
}
let letterTimer;
export function openGift(){
    const letter=el('letter');
    if(letter.open&&!closeTimers.has(letter))return;
    clearTimeout(letterTimer);
    const fields=letter.querySelectorAll('h2,p,em');
    const text=[card.recipient,card.message,card.sender];
    const parts=text.map(letters);
    const lines=Array.from(fields,(node,i)=>{
        const span=document.createElement('span');
        node.replaceChildren(span);
        node.dataset.full=text[i];
        return span;
    });
    openGift3D();
    openDialog(letter);
    let line=0,index=0;
    function type(){
        while(line<parts.length&&index===parts[line].length){line++;index=0}
        if(line===parts.length)return;
        lines[line].textContent+=parts[line][index++];
        letterTimer=setTimeout(type,55);
    }
    letterTimer=setTimeout(type,1850);
}
export function returnHome(){
    document.querySelectorAll('dialog[open]').forEach(closeDialog);
    controls.reset();
    STATE.rotation.x=STATE.rotation.y=0;
    mode('TREE');
}
function renderAlbumState(){
    const list=photos();
    const has=list.length>0;
    el('add-photo').disabled=albumBusy()||list.length>=CONFIG.photos.maxCount;
    const c=el('picture');
    c.hidden=!has;
    el('album-empty').hidden=has;
    el('prev').disabled=el('next').disabled=list.length<=1;

    if(!has){
        current=-1;
        el('counter').textContent='0 / 0';
        return;
    }
    current=current<0?0:(current%list.length+list.length)%list.length;
    const img=list[current].mesh.children[1].material.map.image;
    const ratio=Math.min(1,1600/Math.max(img.width,img.height));
    c.width=img.width*ratio;c.height=img.height*ratio;
    c.classList.remove('photo-enter'); void c.offsetWidth; c.classList.add('photo-enter');
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    el('counter').textContent=(current+1)+' / '+list.length;
}
export function showPhoto(i=current+1){
    const list=photos();
    if(list.length)current=(i+list.length)%list.length;
    renderAlbumState();
    if(!el('album').open)openDialog(el('album'));
}
function deleteCurrentPhoto(){
    const list=photos();
    if(!list.length||current<0){
        setStatus('请先打开照片选择要删除的照片');
        return;
    }
    if(removePhotoAt(current)){
        const remain=photos().length;
        if(remain)current=Math.min(current,remain-1);
        else current=-1;
        renderAlbumState();
        setStatus(remain?'已删除照片，剩余 '+remain+' 张':'已删除全部照片，点 ＋ 可上传');
    }
}
function bindTouch(){
    let start;
    const canvas=renderer.domElement;
    canvas.onpointerdown=e=>{start=e.isPrimary?[e.clientX,e.clientY]:null};
    canvas.onpointerup=e=>{
        if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>8)return;
        const list=photos(), pos=new Vector3();
        let nearest=-1,distance=Infinity;
        list.forEach((p,i)=>{
            if(!p.mesh.visible || STATE.mode==='SCATTER')return;
            p.mesh.getWorldPosition(pos);
            const scale = p.mesh.scale.x * innerHeight / (2*Math.tan(camera.fov*Math.PI/360)*pos.distanceTo(camera.position));
            const frame = p.mesh.children[0];
            pos.project(camera);
            if(Math.abs((1+pos.x)*innerWidth/2-e.clientX)>Math.max(23,scale*.76*frame.scale.x) ||
               Math.abs((1-pos.y)*innerHeight/2-e.clientY)>Math.max(23,scale*.76*frame.scale.y))return;
            const d=Math.hypot((1+pos.x)*innerWidth/2-e.clientX,(1-pos.y)*innerHeight/2-e.clientY);
            if(d<distance&&Math.abs(pos.z)<1){nearest=i;distance=d}
        });
        if(nearest>=0)showPhoto(nearest);
        else fireworks(e.clientX,e.clientY);
    };
    const pic=el('picture');
    pic.onpointerdown=e=>{pic.setPointerCapture(e.pointerId);start=e.clientX};
    pic.onpointerup=e=>{
        const dx=e.clientX-start;
        if(Math.abs(dx)>32)showPhoto(current-Math.sign(dx));
    };
}
function stop(){
    gestureEpoch++;
    gestures?.stopGestures();
    showCamera(false);
}
async function startGestures(){
    if(gestureDenied||gesturePending||document.hidden||el('webcam').srcObject)return;
    gesturePending=true;
    const cameraButton=el('camera-btn');
    cameraButton.disabled=true;
    cameraButton.textContent='正在准备手势…';
    const epoch=gestureEpoch;
    const cancelled=()=>epoch!==gestureEpoch||document.hidden;
    try{
        gestures ??= await import('./gestures.js');
        if(cancelled())return;
        const ready=await gestures.initGestures(cancelled);
        if(cancelled())return;
        gestureDenied=!ready;
        showCamera(ready);
    }catch(err){
        if(!cancelled()){
            gestureDenied=true;
            gestures?.stopGestures();
            console.warn('[tree] 手势加载失败',err);
            setStatus('手势加载失败 · 可直接触屏操作');
        }
    }finally{
        gesturePending=false;
        cameraButton.disabled=false;
        cameraButton.textContent=el('webcam').srcObject?'关闭摄像头':'开启手势';
        if(epoch!==gestureEpoch&&!document.hidden)startGestures();
    }
}
export function initUI(){
    el('recipient-copy').textContent=CARD.recipient;
    document.querySelector('h1').textContent='Merry Christmas';
    document.title=CARD.recipient+' · 圣诞快乐';
    applyTheme('gold');
    if(isDemoMode())return;
    bindTouch();
    el('camera-btn').onclick=()=>{
        gestureDenied=!!el('webcam').srcObject;
        if(gestureDenied){
            stop();
            el('camera-btn').textContent='开启手势';
            setStatus('摄像头已关闭');
        }else startGestures();
    };
    el('letter').addEventListener('close',()=>{
        if(!el('letter').open){clearTimeout(letterTimer);closeGift3D()}
    });
    el('guide-btn').onclick=()=>{el('settings').close();openDialog(el('guide'))};
    const actions={gift:openGift,album:()=>showPhoto(Math.max(0,current)),
        scatter:()=>mode('SCATTER'),tree:()=>mode('TREE'),home:returnHome};
    el('guide').onclick=e=>{
        const button=e.target.closest('[data-act]');
        if(!button)return;
        el('guide').close();
        actions[button.dataset.act]();
    };
    initSettings({deletePhoto:i=>{current=i;deleteCurrentPhoto()},openDialog,closeDialog,photos,setStatus,openGift});
    el('album').addEventListener('photos-loaded',()=>{if(el('album').open)renderAlbumState()});
    document.querySelectorAll('.close').forEach(b=>b.onclick=()=>{
        const dialog=b.closest('dialog');
        closeDialog(dialog);
    });
    el('prev').onclick=()=>showPhoto(current-1);
    el('next').onclick=()=>showPhoto();
    el('add-photo').onclick=()=>el('file-input').click();

    el('photos-btn').onclick=()=>{el('settings').close();showPhoto(Math.max(0,current))};
    el('wish').onclick=()=>{closeDialog(el('letter'));setTimeout(()=>fireworks(),340)};
    el('file-input').onchange=async e=>{
        const {added,total}=await handleImageUpload(e);
        el('album-note').textContent='已添加 '+added+' / '+total+' 张 · 含样图最多 10 张，每张 ≤10 MB';
        renderAlbumState();
        el('album').dispatchEvent(new Event('photos-loaded'));
    };
    el('theme-select').onchange=e=>{
        controls.reset();
        mode('TREE');
        applyTheme(e.target.value);
        closeDialog(el('settings'));
    };
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden)stop();
        else startGestures();
    });
    addEventListener('keydown',e=>{
        if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
        const key=e.key.toLowerCase();
        if(el('album').open){
            if(e.key==='ArrowRight'){e.preventDefault();showPhoto();return}
            if(e.key==='ArrowLeft'){e.preventDefault();showPhoto(current-1);return}
            if(key==='x'){e.preventDefault();if(!e.repeat)deleteCurrentPhoto();return}
        }
        if(e.key==='Escape'){
            e.preventDefault();
            document.querySelectorAll('dialog[open]').forEach(d=>{
                closeDialog(d);
            });
            return;
        }
        if(document.querySelector('dialog[open]'))return;
        if(key==='h'){document.body.classList.toggle('ui-hidden-all')}
        if(key==='s')mode('SCATTER');
        if(key==='t')mode('TREE');
        if(key===' '){e.preventDefault();mode(STATE.mode==='TREE'?'SCATTER':'TREE')}
        if(key==='p')showPhoto(current>=0?current:0);

        if(key==='g')openGift();
        if(key==='f')fireworks();
        if(key==='m')el('music').click();
    });

}
