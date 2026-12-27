/**
 * 树身：装饰物（方块 / 球 / 拐杖糖）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到 6 次，
 * 这是中低端设备能跑满帧的关键。
 */
import * as THREE from './vendor/three.js';
import { CONFIG, STATE } from './config.js';
import { mainGroup, renderer, clock, scene, setInnerLightColor } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh, beginParticleTransition } from './particle.js';
import { updatePhotoLayout } from './photos.js';
import { createCaneTexture } from './utils.js';

let star = null, ribbon;
let ribbonFade = 1;
const themeMeshes = [];
const THEME_PALETTES = {
    gold: { bg: 0x02060f, fog: 0x02060f, gold: 0xffd966, green: 0x03180a, red: 0x990000, dust: 0xffeebb, star: 0xffaa00 },
    ice: { bg: 0x030c18, fog: 0x030c18, gold: 0x9eeaff, green: 0x06324a, red: 0x6bd7ff, dust: 0xd8f6ff, star: 0x7de8ff },
    rose: { bg: 0x0e0512, fog: 0x0e0512, gold: 0xffb8dc, green: 0x35102f, red: 0xff5b91, dust: 0xffd6ed, star: 0xff78ba },
    pine: { bg: 0x031112, fog: 0x031112, gold: 0x86e8ca, green: 0x063b35, red: 0x6bd7ff, dust: 0xd8fff1, star: 0xa9ffe7 },
};

const LIGHT_COUNT = () => CONFIG.activeQuality === 'low' ? 10500 : 25000;
let lightCount = 0;
let lightAttributes = null;
let lightTransitionStart = 0;
export let activeTheme = 'gold';
let introStart = 0;
let introDone = false;
let introTrail = null;
let introHead = null;
let starBaseY = 12.72;

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.5, 16, 12),
        box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0, roughness: 0.1,
            envMapIntensity: 2.0,
            emissive: 0x443300, emissiveIntensity: 0.3,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.2, roughness: 0.8,
            emissive: 0x002200, emissiveIntensity: 0.2,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.3, roughness: 0.2, clearcoat: 1.0,
            emissive: 0x330000,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
    };

    // 每种装饰物的出现权重，加起来是 1
    const kinds = [
        { type: 'BOX',          geo: geo.box,    mat: mat.green, weight: 0.10 },
        { type: 'GOLD_BOX',     geo: geo.box,    mat: mat.gold,  weight: 0.10 },
        { type: 'GOLD_SPHERE',  geo: geo.sphere, mat: mat.gold,  weight: 0.60 },
        { type: 'RED',          geo: geo.sphere, mat: mat.red,   weight: 0.17 },
        { type: 'CANE',         geo: geo.cane,   mat: mat.cane,  weight: 0.03 },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total, kind.type);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(Math.random() < .08 ? .43 + Math.random()*.2 : .09 + Math.random()*.18);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    star = createStar();
    mainGroup.add(star);
    createLuminousTree('gold', THEME_PALETTES.gold);
    createGlows();
    ribbon = createRibbon();
    mainGroup.add(ribbon);
    createIntroTrail();
    introStart = clock.elapsedTime * 1000;
    document.body.classList.add('intro-active');
    const skip = () => skipIntro();
    addEventListener('pointerdown', skip, { once: true, passive: true });
    addEventListener('keydown', skip, { once: true, passive: true });
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count, role = 'GOLD') {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    themeMeshes.push({ mesh, role });
    return registerInstancedMesh(mesh);
}

export function applyTheme(themeName) {
    const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.gold;
    if (themeName !== activeTheme) skipIntro();
    shapeTree(themeName,palette);
    scene.fog.color.setHex(palette.fog);
    setInnerLightColor(palette.star);
    for (const fx of [treeBaseGlow,halo,motes]) fx.material.color.setHex(palette.star);
    document.body.dataset.theme = themeName;
    updatePhotoLayout();
    themeMeshes.forEach(({ mesh, role }) => {
        const color = role === 'BOX' ? palette.green
            : role === 'RED' ? palette.red
                : role === 'DUST' ? palette.dust : palette.gold;
        mesh.material.color.setHex(color);
    });
    if (star) {
        star.material.color.setHex(palette.gold);
        ribbon.material.uniforms.tint.value.setHex(palette.gold);
    }
    if (lights && themeName !== activeTheme) {
        setLightTargets(themeName, palette);
        beginParticleTransition();
    }
    activeTheme = themeName;
}

let treeBaseGlow, halo, motes;

function glowTexture(kind) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(128,128,0,128,128,128);
    gradient.addColorStop(0, 'white');
    gradient.addColorStop(.35, 'rgba(255,255,255,.46)');
    if (kind === 'pool') {
        gradient.addColorStop(.58, 'rgba(255,255,255,.18)');
        gradient.addColorStop(.65, 'rgba(255,255,255,.32)');
    }
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0,0,256,256);
    if (kind === 'star') {
        ctx.clearRect(0,0,256,256);
        ctx.translate(128,128);
        ctx.shadowColor = ctx.fillStyle = 'white';
        ctx.shadowBlur = 8;
        for (let i=0; i<4; i++) {
            ctx.beginPath();
            ctx.moveTo(-10,0);
            ctx.lineTo(0,121);
            ctx.lineTo(10,0);
            ctx.fill();
            ctx.rotate(Math.PI/2);
        }
    }
    return new THREE.CanvasTexture(canvas);
}

function createGlows() {
    const blend = {transparent:true, depthWrite:false, blending:THREE.AdditiveBlending};
    treeBaseGlow = new THREE.Mesh(new THREE.PlaneGeometry(23,23),
        new THREE.MeshBasicMaterial({...blend, map:glowTexture('pool'), side:THREE.DoubleSide}));
    treeBaseGlow.rotation.x = -Math.PI/2;
    treeBaseGlow.position.y = -12.1;
    halo = new THREE.Sprite(new THREE.SpriteMaterial({...blend, map:glowTexture('halo')}));
    halo.scale.setScalar(6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(72*3),3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72*3),3));
    motes = new THREE.Points(geo, new THREE.PointsMaterial({
        ...blend, map:glowTexture('spark'), size:.34, vertexColors:true
    }));
    motes.frustumCulled = false;
    mainGroup.add(treeBaseGlow, halo, motes);
}

function updateGlows(time, visibility) {
    treeBaseGlow.visible = halo.visible = motes.visible = lights.visible;
    if (!lights.visible) return;
    halo.position.copy(star.position);
    halo.material.opacity = visibility * (.56 + .12*Math.sin(time*1.4));
    treeBaseGlow.material.opacity = visibility * (.28 + .04*Math.sin(time));
    motes.material.opacity = visibility;
    const {position,color} = motes.geometry.attributes;
    for (let i=0; i<position.count; i++) {
        const h = (i*.618034 + time*(.024+.003*(i%5)))%1;
        const a = i*13.41 + time*.08;
        const r = (activeTheme==='rose' ? 8 : 8*(1-h)) + 1 + 3*Math.sin(i)**2;
        position.setXYZ(i,r*Math.cos(a),26*h-12,r*Math.sin(a));
        const b = Math.min(1,h*9,(1-h)*6);
        color.setXYZ(i,b,b,b);
    }
    position.needsUpdate = color.needsUpdate = true;
}

export function updateStar(dt) {
    if (!star) return;

    const visibilityTarget = STATE.mode === 'TREE' ? 1 : 0;
    const visibility = THREE.MathUtils.damp(lights.material.uniforms.uVisibility.value, visibilityTarget, 5, dt);
    lights.material.uniforms.uVisibility.value = visibility;
    star.material.opacity = visibility;
    lights.visible = star.visible = visibility > 0.01;
    halo.visible = star.visible;
    ribbonFade = THREE.MathUtils.damp(ribbonFade, activeTheme==='rose' ? 0 : 1, 10, dt);
    const opacity = visibility * ribbonFade * (introDone ? 1 : lights.material.uniforms.uProgress.value);
    ribbon.visible = opacity > .01;
    ribbon.material.uniforms.opacity.value = opacity;
    ribbon.material.uniforms.time.value = clock.elapsedTime;
    star.position.y = starBaseY + Math.sin(clock.elapsedTime * 1.2) * 0.045;

    updateGlows(clock.elapsedTime, visibility);
    // 轻微的明暗呼吸，让树顶不至于死板
    star.scale.setScalar(5.4 + .25*Math.sin(clock.elapsedTime*1.4));
}

function createStar() {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map:glowTexture('star'), color:THEME_PALETTES.gold.gold,
        transparent:true, depthWrite:false, blending:THREE.AdditiveBlending
    }));
    sprite.position.y = starBaseY;
    sprite.name = 'star';
    return sprite;
}

function createRibbon() {
    const points = [];
    for (let i=0; i<=160; i++) {
        const t = .035 + .94*i/160, angle = t*Math.PI*8, r = .67 + 8*t;
        points.push(new THREE.Vector3(r*Math.cos(angle),12-24*t,r*Math.sin(angle)));
    }
    const path = new THREE.CatmullRomCurve3(points);
    const material = new THREE.ShaderMaterial({
        transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
        uniforms:{tint:{value:new THREE.Color(THEME_PALETTES.gold.gold)},time:{value:0},opacity:{value:0}},
        vertexShader:`
            varying float along;
            void main(){
                along = uv.x;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
            }`,
        fragmentShader:`
            varying float along;
            uniform vec3 tint;
            uniform float time, opacity;
            void main(){
                float wave = pow(.5 + .5*cos(25.*along - time*1.6), 4.);
                gl_FragColor = vec4(tint * (1. + wave), opacity*(.58 + .38*wave));
            }`
    });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path,384,.05,6,false),material);
    mesh.name = 'ribbon';
    return mesh;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count, 'DUST');

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}

// Shape coordinates shared by the solid ornaments and the luminous needles.
let lights;
const tones = {
    gold:[0x914005,0xffbf54,0xffdf8c,0xfff5d7],
    ice: [0x08447e,0x52ceed,0xbadfff,0xecffff],
    rose:[0x791344,0xff578e,0xffb792,0xffe5f2],
    pine:[0x065139,0x16ad75,0x67e9ce,0xc6ffeb]
};

function point(theme,t,i,ornament=false){
    let angle = Math.random()*Math.PI*2;
    const layer = Math.random();
    const ribbon = i%10 < (theme==='ice' ? 2 : 3);
    let radius, tone;
    if (theme==='rose') {
        angle = t*2*Math.PI;
        const k = ornament ? .95+.18*layer : .73+.44*layer;
        const x = k*7*Math.sin(angle)**3;
        const y = k*.55*(13*Math.cos(angle)-5*Math.cos(2*angle)-2*Math.cos(3*angle)-Math.cos(4*angle));
        return [x,y+1,1.9*Math.sin(i*2.4),layer];
    }
    if (theme==='pine') {
        const tier = t*7%1;
        angle = Math.round(angle*3)*.333+Math.random()*.24;
        radius = (1.1+7*t)*(.54+.46*tier);
        tone = tier*.7+layer*.3;
    } else if (ribbon) {
        angle = (theme==='ice'?26:32)*t+(i%2)*Math.PI+(layer-.5)*.16;
        radius = .28+8*t+Math.random()*.23;
        tone = .93+layer*.07;
    } else {
        const tier = t*7%1;
        const edge = theme==='ice' ? .66+.34*tier+.035*Math.sin(angle*13) : 1;
        const depth = ornament ? .97 : Math.pow(layer,.36);
        radius = (.55+7.7*t)*edge*depth;
        tone = .79*layer + .12*tier;
    }
    return [Math.cos(angle)*radius,12-t*24,Math.sin(angle)*radius,tone];
}

function lightColor(theme,i,layer,c) {
    const palette = tones[theme];
    if (i%67===0) return c.setHex(palette[3]);
    const k = layer < .7 ? 0 : 1;
    return c.setHex(palette[k]).lerp(lerpColor.setHex(palette[k+1]),
        k ? (layer-.7)/.3 : layer/.7);
}
const lerpColor = new THREE.Color();

function shapeTree(theme,palette){
    let i=0;
    for(const p of particleSystem){
        if(p.type==='PHOTO'||p.isDust)continue;
        p.posTree.fromArray(point(theme,theme==="rose"?Math.random():Math.sqrt(Math.random()),i++,true));
    }
    STATE.rotation.y=0;
    STATE.rotation.x=0;
    starBaseY=theme==='rose'?11.72:12.72;
    star.position.y=starBaseY;
}

function createLuminousTree(theme,palette){
    const count=LIGHT_COUNT(), positions=[], colors=[];
    // 保持 R3 初始点径，跨屏时用实际 DPR 缩放。
    const sizes=new Float32Array(count), from=new Float32Array(count*3), to=new Float32Array(count*3);
    const colorFrom=new Float32Array(count*3), colorTo=new Float32Array(count*3);
    const delay=new Float32Array(count), speed=new Float32Array(count);
    const c = new THREE.Color();
    for(let i=0;i<count;i++){
        const t=theme==="rose"?Math.random():Math.sqrt(Math.random()), v=point(theme,t,i), w=theme==='rose'?.68:.32;
        positions.push(v[0]+(Math.random()-.5)*w,v[1]+(Math.random()-.5)*w,v[2]+(Math.random()-.5)*w);
        lightColor(theme,i,v[3],c);
        colors.push(c.r,c.g,c.b);
        sizes[i]=(i%67===0?9.2:1.1+Math.random()*2.15);
        delay[i]=.06+Math.random()*.3;
        speed[i]=.78+Math.random()*.5;
    }
    to.set(positions); from.set(positions); colorTo.set(colors); colorFrom.set(colors);
    const geo=new THREE.BufferGeometry();
    for(const [name,values,n] of [
        ['position',positions,3],['aFrom',from,3],['aTo',to,3],
        ['aColorFrom',colorFrom,3],['aColorTo',colorTo,3],['aDelay',delay,1],['aSpeed',speed,1],['size',sizes,1]
    ]) geo.setAttribute(name,new THREE.Float32BufferAttribute(values,n));
    const material=new THREE.ShaderMaterial({
        uniforms:{uProgress:{value:0},uPhase:{value:1},uVisibility:{value:1},uTime:{value:0},pixel:{value:renderer.getPixelRatio()}},
        transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
        vertexShader:`
            attribute vec3 aFrom,aTo,aColorFrom,aColorTo;
            attribute float aDelay,aSpeed,size;
            uniform float uProgress,uPhase,uTime,pixel;
            varying vec3 col; varying float alpha,flare;
            void main(){
                vec3 positionNow=aTo;
                float eased=1.;
                alpha=1.;
                if(uProgress<.999){
                    float d=aDelay*.28;
                    float norm=clamp((uProgress-d)/max(.01,1.-d),0.,1.);
                    float p=clamp(norm*aSpeed,0.,1.);
                    eased=1.-pow(1.-p,3.);
                    float collapse=smoothstep(0.,.42,eased);
                    float release=smoothstep(.42,1.,eased);
                    vec3 core=vec3(0.,-1.2,0.);
                    vec3 collapsed=mix(aFrom,core,collapse);
                    vec3 released=mix(core,aTo,release);
                    positionNow=mix(collapsed,released,smoothstep(.34,.64,eased));
                    if(uPhase>.5){
                        float wave=clamp((aTo.y+12.)/24.,0.,1.);
                        float wd=wave*.44+aDelay*.16;
                        float lit=clamp((uProgress-wd)/max(.01,1.-wd),0.,1.);
                        float waveEase=1.-pow(1.-lit,3.);
                        positionNow=mix(vec3(0.,-1.2,0.),aTo,waveEase);
                        alpha=waveEase;
                    }
                }
                float h=clamp((positionNow.y+12.)/24.,0.,1.);
                float sway=.13*h*h*sin(uTime*.86+h*2.);
                positionNow.xz*=1.+.009*sin(uTime*1.13+h*3.);
                positionNow.x+=sway;
                float waveLight=pow(.5+.5*cos(6.283185*(h-uTime/4.5)),7.);
                vec4 v=modelViewMatrix*vec4(positionNow,1.);
                float depth=clamp((length(cameraPosition)+v.z)/8.,-1.,1.);
                gl_Position=projectionMatrix*v;
                float pulse=pow(.5+.5*sin(uTime*3.6*aSpeed+aDelay*165.),12.);
                flare=step(6.,size)*pulse;
                gl_PointSize=max(1.5,size*pixel*46./(-v.z))*(1.+.55*flare);
                col=mix(aColorFrom,aColorTo,eased)*(.87+.22*depth)*(.83+.40*waveLight+.32*pulse+.14*sin(uTime*1.35+positionNow.x*3.1+positionNow.y*1.7));
            }`,
        fragmentShader:`
            uniform float uVisibility;
            varying vec3 col; varying float alpha,flare;
            void main(){
                vec2 p=gl_PointCoord*2.-1.;
                float r=length(p);
                float core=1.-smoothstep(.12,.55,r);
                float halo=1.-smoothstep(.0,1.,r);
                float rays=flare*max(0.,1.-min(abs(p.x),abs(p.y))*16.)*halo;
                gl_FragColor=vec4(col+vec3(.14*core+.75*flare),(.57*core+.34*halo+1.2*rays)*alpha*uVisibility);
            }`
    });
    lights=new THREE.Points(geo,material);
    lights.frustumCulled=false;
    mainGroup.add(lights);
    lightCount=count;
    // 必须直接引用 BufferAttribute 内部数组，否则 setLightTargets 改的是游离副本
    lightAttributes={
        from:geo.attributes.aFrom.array,
        to:geo.attributes.aTo.array,
        delay:geo.attributes.aDelay.array,
        speed:geo.attributes.aSpeed.array,
        colorFrom:geo.attributes.aColorFrom.array,
        colorTo:geo.attributes.aColorTo.array,
    };
    lightTransitionStart=clock.elapsedTime * 1000;
    STATE.rotation.y=0;
    STATE.rotation.x=0;
    starBaseY=theme==='rose'?11.72:12.72;
    star.position.y=starBaseY;
}

function setLightTargets(theme,palette){
    if(!lights||!lightAttributes)return;
    const c = new THREE.Color();
    const {from,to,colorFrom,colorTo} = lightAttributes;
    const progress=lights.material.uniforms.uProgress.value;
    for(let i=0;i<lightCount;i++){
        const d=lightAttributes.delay[i]*0.28;
        const norm=Math.min(1,Math.max(0,(progress-d)/Math.max(0.01,1-d)));
        const p=progress>=0.999?1:Math.min(1,norm*lightAttributes.speed[i]);
        const eased=1-Math.pow(1-p,3);
        // 与 vertex shader 的收拢/展开曲线一致，连点从当前形状接续。
        const collapse = THREE.MathUtils.smoothstep(eased,0,.42);
        const release = THREE.MathUtils.smoothstep(eased,.42,1);
        const mix = THREE.MathUtils.smoothstep(eased,.34,.64);
        const t = theme==='rose' ? Math.random() : Math.sqrt(Math.random());
        const v = point(theme,t,i);
        const w = theme==='rose' ? .68 : .32;
        for (let j=0; j<3; j++) {
            const k=i*3+j, core=j===1 ? -1.2 : 0;
            from[k]=THREE.MathUtils.lerp(
                THREE.MathUtils.lerp(from[k],core,collapse),
                THREE.MathUtils.lerp(core,to[k],release),mix);
            colorFrom[k]=THREE.MathUtils.lerp(colorFrom[k],colorTo[k],eased);
            to[k]=v[j]+(Math.random()-.5)*w;
        }
        lightColor(theme,i,v[3],c).toArray(colorTo,i*3);
    }
    lights.geometry.attributes.aFrom.needsUpdate=true;
    lights.geometry.attributes.aTo.needsUpdate=true;
    lights.geometry.attributes.aColorFrom.needsUpdate=true;
    lights.geometry.attributes.aColorTo.needsUpdate=true;
    lights.material.uniforms.uProgress.value=0;
    lights.material.uniforms.uPhase.value=0;
    lightTransitionStart=clock.elapsedTime * 1000;
}

function createIntroTrail(){
    const count=180, positions=new Float32Array(count*3);
    for(let i=0;i<count;i++){
        const t=i/(count-1), angle=t*Math.PI*12, radius=.4+(1-t)*7.5;
        positions[i*3]=Math.cos(angle)*radius;
        positions[i*3+1]=-12+t*24;
        positions[i*3+2]=Math.sin(angle)*radius;
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    introTrail=new THREE.Points(geo,new THREE.PointsMaterial({color:0xffe7a3,size:.18,transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false}));
    introTrail.frustumCulled=false;
    introTrail.renderOrder=5;
    mainGroup.add(introTrail);
    introHead=new THREE.Mesh(new THREE.SphereGeometry(.22,8,8),new THREE.MeshBasicMaterial({color:0xfff0be,transparent:true,opacity:1,blending:THREE.AdditiveBlending,depthWrite:false}));
    introHead.renderOrder=6;
    mainGroup.add(introHead);
}

export function updateTreeEffects(now=clock.elapsedTime * 1000){
    if(!lights)return;
    lights.material.uniforms.pixel.value=renderer.getPixelRatio();
    lights.material.uniforms.uTime.value=clock.elapsedTime;
    if(!introDone){
        const elapsed=now-introStart, p=Math.min(1,elapsed/2200);
        lights.material.uniforms.uProgress.value=p;
        lights.material.uniforms.uPhase.value=1;
        if(introTrail){
            introTrail.geometry.setDrawRange(0,Math.max(2,Math.floor(180*Math.min(1,p*1.28))));
            introTrail.material.opacity=.72*(1-p*.85);
            const t=Math.min(1,p*1.08), angle=t*Math.PI*12, radius=.4+(1-t)*7.5;
            introHead.position.set(Math.cos(angle)*radius,-12+t*24,Math.sin(angle)*radius);
            introHead.material.opacity=1-p*.92;
        }
        if(p>=1)finishIntro();
    }else if(lights.material.uniforms.uProgress.value<1){
        lights.material.uniforms.uProgress.value=Math.min(1,(now-lightTransitionStart)/900);
    }
}

function finishIntro(){
    introDone=true;
    lights.material.uniforms.uPhase.value=0;
    lights.material.uniforms.uProgress.value=1;
    for (const part of [introTrail, introHead]) {
        part.removeFromParent();
        part.geometry.dispose();
        part.material.dispose();
    }
    introTrail = introHead = null;
    document.body.classList.remove('intro-active');
}

export function skipIntro(){
    if(introDone)return;
    finishIntro();
}
