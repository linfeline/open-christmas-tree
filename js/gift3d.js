import * as THREE from './vendor/three.js';
import { camera, scene, clock } from './scene.js';

let root, lid, stars, glowMat, innerGlow, envelope, openingAt = 0;
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();

// Sweep a folded satin strip around a tapered loop, with a crowned cross-section.
function bowLoop(sign,material){
    const vertices=[],indices=[];
    for(let i=0;i<=40;i++){
        const a=i*Math.PI/20, spread=(1-Math.cos(a))*.5;
        for(let j=0;j<=6;j++){
            const v=j/3-1;
            vertices.push(sign*(.06+1.18*spread),
                .76+.53*spread+.33*Math.sin(a)+.048*(1-v*v),
                1.9+v*(.12+.18*spread)+.12*Math.sin(a));
            if(i&&j){
                const k=i*7+j;
                indices.push(k-8,k-7,k,k-8,k,k-1);
            }
        }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry,material);
}

function wrappingPaper(){
    const tile=document.createElement('canvas');
    tile.width=512;tile.height=320;
    const c=tile.getContext('2d');
    const red=c.createLinearGradient(0,0,512,320);
    red.addColorStop(0,'#db2545');red.addColorStop(.5,'#99112d');red.addColorStop(1,'#640d24');
    c.fillStyle=red;c.fillRect(0,0,512,320);
    c.strokeStyle='#f6bd72';c.lineWidth=2;
    c.strokeRect(9,9,494,302);c.strokeRect(15,15,482,290);
    c.fillStyle='#ffc981';
    for(let y=40;y<320;y+=40)for(let x=y%80?32:64;x<490;x+=64){
        c.beginPath();
        for(let n=0;n<8;n++){
            const a=n*Math.PI/4,r=n%2?2:8;
            c.lineTo(x+r*Math.cos(a),y+r*Math.sin(a));
        }
        c.fill();
    }
    const tex=new THREE.CanvasTexture(tile);
    tex.colorSpace=THREE.SRGBColorSpace;
    return tex;
}

function createSparkTexture() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,252,230,1)');
    g.addColorStop(0.22, 'rgba(255,228,150,.92)');
    g.addColorStop(0.55, 'rgba(255,190,90,.28)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export function initGift3D() {
    if (root) return;
    root = new THREE.Group();
    root.renderOrder = 20;
    root.visible = false;
    const matOpts = { depthTest: true, depthWrite: true };
    const wrap=wrappingPaper();
    const paper=new THREE.MeshStandardMaterial({map:wrap,emissiveMap:wrap,emissive:0xffffff,emissiveIntensity:.23,roughness:.39,metalness:.08});
    const lining=new THREE.MeshStandardMaterial({color:0x732037,roughness:.72});
    function slab(parent,mat,w,h,d,x,y,z){
        const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
        part.position.set(x,y,z);
        parent.add(part);
        return part;
    }
    // Four independent walls leave room for the card and the lit interior.
    slab(root,lining,4.2,.14,3.6,0,-2.63,0);
    for(const sign of [-1,1]){
        slab(root,paper,4.2,2.6,.13,0,-1.3,sign*1.735);
        slab(root,paper,.13,2.6,3.34,sign*2.035,-1.3,0);
    }
    innerGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.85, 3.25),
        new THREE.MeshBasicMaterial({ color: 0xffe4a0, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true })
    );
    innerGlow.rotation.x = -Math.PI / 2;
    innerGlow.position.y = -1.15;
    innerGlow.renderOrder = 22;
    root.add(innerGlow);
    lid = new THREE.Group();
    lid.position.set(0, 0, -1.9);
    const lidMesh = new THREE.Mesh(
        new THREE.BoxGeometry(4.58, .56, 3.96),
        new THREE.MeshStandardMaterial({ color: 0xc83556, roughness: .32, metalness: .2, emissive: 0x9d1132, emissiveIntensity: .66, ...matOpts })
    );
    lidMesh.position.set(0, .28, 1.9); lidMesh.renderOrder = 22;
    lid.add(lidMesh);
    const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xffce72, metalness: .56, roughness: .29, envMapIntensity: 1.18, emissive: 0xb57425, emissiveIntensity: .72, ...matOpts });
    const lidRibA = new THREE.Mesh(new THREE.BoxGeometry(.48, .62, 4.02), ribbonMat);
    const lidRibB = new THREE.Mesh(new THREE.BoxGeometry(4.64, .62, .48), ribbonMat);
    lidRibA.position.set(0, .28, 1.9); lidRibB.position.set(0, .28, 1.9);
    lidRibA.renderOrder = lidRibB.renderOrder = 23;
    lid.add(lidRibA,lidRibB);
    const satin=ribbonMat.clone();
    satin.envMapIntensity=1.4;
    satin.side=THREE.DoubleSide;
    slab(lid,ribbonMat,4.61,.044,3.99,0,.065,1.9);
    slab(lid,lining,4.27,.04,3.66,0,-.03,1.9);
    for(const sign of [-1,1]){
        lid.add(bowLoop(sign,satin));
        slab(root,ribbonMat,.44,2.69,.035,0,-1.35,sign*1.81);
        slab(root,ribbonMat,.035,2.69,.44,sign*2.11,-1.35,0);
        slab(root,ribbonMat,4.23,.055,.16,0,-.03,sign*1.735);
        slab(root,ribbonMat,.16,.055,3.36,sign*2.035,-.03,0);
    }
    slab(lid,ribbonMat,.4,.34,.5,0,.78,1.9);
    root.add(lid);
    const ivory=new THREE.MeshBasicMaterial({color:0xd6b589});
    envelope=slab(root,ivory,2.95,1.69,.06,0,-1.2,.25);
    const seal=new THREE.Mesh(new THREE.CylinderGeometry(.21,.21,.065,24),new THREE.MeshBasicMaterial({color:0x941029}));
    seal.rotation.x=Math.PI/2;seal.position.z=.07;envelope.add(seal);
    for(const sign of [-1,1]){
        const fold=slab(envelope,ribbonMat,1.66,.032,.015,sign*.73,.38,.04);
        fold.rotation.z=sign*.49;
    }
    glowMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xffe19c) } },
        vertexShader: `
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewPos;
            void main() {
                vUv = uv;
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                vViewPos = -mv.xyz;
                vNormalV = normalize(normalMatrix * normal);
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: `
            uniform float uOpacity;
            uniform vec3 uColor;
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewPos;
            void main() {
                float vert = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.65) * smoothstep(0.0, 0.14, vUv.y);
                float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.5);
                float a = vert * edge * uOpacity;
                gl_FragColor = vec4(uColor * (0.9 + 0.6 * (1.0 - vUv.y)), a);
            }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
    });
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 1.55, 5.8, 24, 1, true), glowMat);
    glow.name = 'giftGlow'; glow.position.y = 2.7; glow.renderOrder = 23; root.add(glow);
    const sparkTex = createSparkTexture();
    stars = new THREE.Points(
        new THREE.BufferGeometry(),
        new THREE.PointsMaterial({ map: sparkTex, color: 0xfff0be, size: .36, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, sizeAttenuation: true })
    );
    const pos = new Float32Array(54 * 3);
    stars.frustumCulled=false;
    stars.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    stars.renderOrder = 25;
    root.add(stars);
    // 挂在 scene 空间并每帧贴合相机前方，避免随主树自转偏移或被遮挡
    scene.add(root);
}

export function openGift3D() {
    initGift3D(); root.visible = true; openingAt = clock.elapsedTime;
    lid.rotation.set(0, 0, 0); lid.position.set(0, 0, -1.9); stars.material.opacity = 0;
    root.userData.active = true;
}

export function closeGift3D() { if (root) { root.visible = false; root.userData.active = false; } }

export function updateGift3D(dt) {
    if (!root || !root.userData.active) return;
    // Place gift cleanly in upper-center camera view (works on 390x844 and 1440x900)
    const dist = 20;
    camera.getWorldDirection(_dir);
    _pos.copy(camera.position).addScaledVector(_dir, dist);
    root.position.copy(_pos);
    root.quaternion.copy(camera.quaternion);
    const t=clock.elapsedTime-openingAt;
    const smooth=(a,b)=>THREE.MathUtils.smoothstep(t,a,b);
    const settle=smooth(0,.52);
    const opening=smooth(.56,1.38);
    const recoil=Math.max(0,t-1.38);
    const lift=smooth(1.08,1.86);
    const portrait=camera.aspect<.8;
    root.translateY((portrait?2.15:1.6)-1.6*(1-settle)+.13*Math.sin(settle*Math.PI));
    if(camera.aspect>1.3)root.translateX(-camera.aspect*2.8);
    root.scale.setScalar((portrait ? .72 : .9)*(.58+.42*settle+.045*Math.sin(settle*Math.PI)));
    root.rotateX(.33+.08*(1-settle));
    root.rotateY(.29-.48*(1-settle)+.025*Math.sin(2*t));
    // Fixed rear hinge, followed by a damped overshoot at the stop.
    lid.rotation.x=-1.83*opening-.14*Math.sin(14*recoil)*Math.exp(-5*recoil);
    envelope.position.y=-1.34+3.12*lift+.22*Math.sin(lift*Math.PI);
    envelope.position.z=.25+1.38*lift*lift;
    envelope.rotation.x=-.32*lift;
    envelope.rotation.z=.1*lift;
    const reveal=smooth(1.82,2.24);
    envelope.position.y-=2.6*reveal;
    envelope.position.z+=2.1*reveal;
    envelope.scale.setScalar((1+.25*lift)*(1-reveal));
    innerGlow.material.opacity=opening*.8;
    glowMat.uniforms.uOpacity.value=opening*(.42-.36*lift);
    // Staggered launches with outward drag and gravity, independent of frame rate.
    stars.material.opacity=smooth(.7,1.03)*(.94-.52*lift);
    const pos=stars.geometry.attributes.position.array;
    for(let i=0;i<pos.length/3;i++){
        const age=Math.max(0,t-.72-(i%13)*.045);
        const u=age<1.5?age:(age-1.5)%2;
        const angle=i*2.39996;
        const radius=(1-Math.exp(-2.5*u))*(1.4+i%8*.24);
        pos[i*3]=Math.cos(angle)*radius;
        pos[i*3+1]=-.35+(age<1.5?6.6+i%7*.54:3+i%4)*u-4.2*u*u;
        pos[i*3+2]=Math.sin(angle)*radius*.55;
        if(pos[i*3+1]<0){pos[i*3+1]=-1;pos[i*3]=pos[i*3+2]=0;}
    }
    stars.geometry.attributes.position.needsUpdate = true;
}
