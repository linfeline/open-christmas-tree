import {toggleSpark,albumBusy} from './photos.js';
import {CARD} from './card.js';
import {CONFIG,STATE} from './config.js';
import {setBackdrop} from './scene.js';
import {paintBackdrop} from './backdrop.js';
import {read,save,decodePhoto} from './storage.js';
import {fireworks,photoFirework,clearMemory,selectMusic,setVolume,toggleMusic} from './effects.js';

const el=id=>document.getElementById(id);
const prefs={scene:'village',blur:5,volume:45,showPhotos:true};
const defaults={recipient:CARD.recipient,message:CARD.message,sender:CARD.sender.includes('{{')?'Merry Christmas':CARD.sender};
export const card={...defaults};
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh'):null;
export const letters=text=>segmenter?Array.from(segmenter.segment(text),s=>s.segment):Array.from(text);

function editCard(openGift,note){
    const form=el('edit-card');
    function refresh(){
        for(const key of Object.keys(defaults)){
            const field=form.elements[key];
            field.value=card[key];
            const max=CONFIG.limits[key];
            field.oninput=e=>{
                if(e?.isComposing)return;
                const chars=letters(field.value);
                if(chars.length>max)field.value=chars.slice(0,max).join('');
                field.parentNode.querySelector('small').textContent=Math.min(chars.length,max)+' / '+max;
            };
            field.oninput();
        }
        el('recipient-copy').textContent=card.recipient;
        document.title=card.recipient+' · 圣诞快乐';
    }
    refresh();
    el('default-card').onclick=()=>{
        Object.assign(card,defaults);refresh();save('card',null);note('已恢复默认贺卡');
    };
    form.onsubmit=e=>{
        e.preventDefault();
        const values={};
        for(const key of Object.keys(defaults)){
            const value=form.elements[key].value.trim().replace(/\s+/g,' ');
            if(!value||letters(value).length>CONFIG.limits[key]){note('请检查贺卡字数及空白内容');return}
            values[key]=value;
        }
        Object.assign(card,values);refresh();save('card',values);
        el('settings').close();
        openGift();
    };
}
function thumbnail(image){
    const canvas=document.createElement('canvas');
    canvas.width=180;canvas.height=116;
    const c=canvas.getContext('2d'),s=Math.max(canvas.width/image.width,canvas.height/image.height);
    c.drawImage(image,(180-s*image.width)/2,(116-s*image.height)/2,image.width*s,image.height*s);
    return canvas;
}

export async function initSettings({deletePhoto,openDialog,closeDialog,photos,setStatus,openGift}){
    const panel=el('settings'),tools=el('settings-btn'),music=el('music');
    tools.disabled=music.disabled=true;
    let background=null,left=false,cursor=0,lastPhoto=performance.now(),photoLeft=false;

    const note=text=>{el('settings-note').textContent=text};
    document.addEventListener('storage-failed',()=>{
        note('无法保存到本机，请检查浏览器存储空间');
        setStatus('浏览器存储不可用，更改可能无法保留');
    });
    const persist=()=>save('preferences',prefs);
    function updateScene(){
        setBackdrop(prefs.scene,background,prefs.blur);
        for(const b of el('scenes').children)b.setAttribute('aria-pressed',b.dataset.scene===prefs.scene);
        el('bg-use').hidden=!background||prefs.scene==='photo';
        el('bg-clear').hidden=!background;
        el('blur-row').hidden=prefs.scene!=='photo';
        el('bg-sample').hidden=prefs.scene!=='photo';
        if(background&&prefs.scene==='photo')paintBackdrop(el('bg-sample'),'photo',background,prefs.blur,150,92);
        el('bg-pick').textContent=background?'更换照片':'＋ 选背景照片';
    }
    function pictures(){
        return photos().filter(p=>!p.mesh.userData.excluded).map(p=>p.mesh.children[1].material.map.image);
    }
    function showSlots(){
        const slots=el('slots');
        slots.replaceChildren();
        const grid=el('photos-grid');
        grid.replaceChildren();
        el('add-photo').disabled=albumBusy()||photos().length>=CONFIG.photos.maxCount;
        el('photos-btn').disabled=!photos().length;
        photos().forEach(({mesh},i)=>{
            const button=document.createElement('button');
            button.disabled=albumBusy();
            button.setAttribute('aria-label','烟花照片 '+(i+1));
            button.setAttribute('aria-pressed',!mesh.userData.excluded);
            button.append(thumbnail(mesh.children[1].material.map.image));
            button.onclick=()=>{toggleSpark(i);cursor=0;showSlots()};
            slots.append(button);
            const remove=document.createElement('button');
            remove.disabled=albumBusy();
            remove.setAttribute('aria-label','删除照片 '+(i+1));
            remove.append(thumbnail(mesh.children[1].material.map.image));
            remove.onclick=()=>{
                if(confirm('删除这张照片？')){deletePhoto(i);cursor=0;showSlots()}
            };
            grid.append(remove);
        });
        el('preview-sparks').disabled=!pictures().length;
        if(!slots.children.length)slots.textContent='请先添加照片';
    }
    function bindFile(name,callback){
        const input=el(name+'-input');
        input.onchange=async()=>{
            const file=input.files[0];
            input.value='';
            if(!file)return;
            const limit=name==='song'?CONFIG.limits.musicMB:CONFIG.limits.imageMB;
            if(file.size>limit*1024*1024){note('文件不能超过 '+limit+' MB');return}
            note('');
            try{await callback(file)}
            catch{note('无法读取文件，请更换图片或音频格式')}
        };
    }
    function playback(on){
        music.setAttribute('aria-pressed',on);
        music.textContent=on?'暂停':'播放';
    }
    async function song(file){
        await selectMusic(file);
        playback(false);
        el('song-name').textContent=file?.name||'冬夜八音盒';
        el('song-clear').hidden=!file;
    }
    function launchPhoto(){
        const images=pictures().filter(Boolean);
        if(!images.length)return false;
        if(!el('memory').hidden)return false;
        photoLeft=!photoLeft;
        photoFirework(images[cursor++%images.length],photoLeft);
        lastPhoto=performance.now();
        return true;
    }

    Object.assign(prefs,await read('preferences'));
    el('softness').value=prefs.blur;
    el('volume').value=prefs.volume;
    setVolume(prefs.volume/100);
    Object.assign(card,await read('card'));
    editCard(openGift,note);
    el('photo-sparks').checked=prefs.showPhotos;
    el('photo-sparks').onchange=e=>{
        prefs.showPhotos=e.target.checked;
        if(!prefs.showPhotos)clearMemory();
        persist();
    };
    for(const b of el('scenes').children){
        const sample=document.createElement('canvas');
        paintBackdrop(sample,b.dataset.scene,null,0,150,108);
        b.prepend(sample);
        b.onclick=()=>{prefs.scene=b.dataset.scene;updateScene();persist()};
    }
    tools.onclick=()=>{
        showSlots();
        openDialog(panel);
        panel.querySelector('.settings-scroll').scrollTop=0;
    };
    el('album').addEventListener('photos-loaded',()=>{if(panel.open)showSlots()});
    el('bg-pick').onclick=()=>el('bg-input').click();
    el('bg-use').onclick=()=>{prefs.scene='photo';updateScene();persist()};
    el('bg-clear').onclick=()=>{
        background=null;
        if(prefs.scene==='photo')prefs.scene='village';
        updateScene();save('background',null);persist();
    };
    let redraw;
    el('softness').oninput=e=>{
        prefs.blur=Number(e.target.value);
        cancelAnimationFrame(redraw);
        redraw=requestAnimationFrame(updateScene);
    };
    el('softness').onchange=persist;
    bindFile('bg',async file=>{
        background=await decodePhoto(file);
        prefs.scene='photo';updateScene();
        await save('background',file);persist();
    });
    el('preview-sparks').onclick=()=>{
        closeDialog(panel);
        setTimeout(()=>{if(!document.querySelector('dialog[open]'))launchPhoto()},360);
    };
    el('song-pick').onclick=()=>el('song-input').click();
    bindFile('song',async file=>{await song(file);save('song',file)});
    el('song-clear').onclick=async()=>{await song(null);save('song',null)};
    el('volume').oninput=e=>{prefs.volume=Number(e.target.value);setVolume(prefs.volume/100)};
    el('volume').onchange=persist;
    music.onclick=async()=>{
        music.disabled=true;
        try{
            const on=await toggleMusic();
            playback(on);setStatus(on?'音乐已开启':'音乐已暂停');
        }catch{note('播放失败，请更换音乐');setStatus('音乐播放失败')}
        finally{music.disabled=false}
    };

    const bg=await read('background');
    if(bg)try{background=await decodePhoto(bg)}catch{note('背景照片读取失败')}
    if(!background&&prefs.scene==='photo')prefs.scene='village';
    updateScene();
    try{await song(await read('song'))}catch{await song(null);note('音乐读取失败，已切回八音盒')}
    tools.disabled=music.disabled=false;
    const paused=()=>document.hidden||document.querySelector('dialog[open]');
    setInterval(()=>{
        if(paused())return;
        left=!left;
        fireworks(innerWidth*((left ? .12 : .74)+Math.random()*.14),innerHeight*(.18+Math.random()*.29));
    },CONFIG.fireworkIntervalMs);
    setInterval(()=>{
        if(!paused()&&prefs.showPhotos&&STATE.mode==='TREE'&&performance.now()-lastPhoto>=CONFIG.photoIntervalMs)launchPhoto();
    },250);
}
