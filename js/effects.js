// Each shell follows a rising arc, then releases sparks with drag and gravity.
const sky = document.querySelector('#sky');
const ctx = sky.getContext('2d');
let sparks = [], last = 0, frame = 0, timers = [], flashes = [];
function resize(){
    const d = Math.min(devicePixelRatio, 2);
    sky.width = innerWidth*d; sky.height = innerHeight*d;
    sky.style.width = innerWidth+'px'; sky.style.height = innerHeight+'px';
    ctx.setTransform(d,0,0,d,0,0);
}
resize();
addEventListener('resize',resize);
function compact(items){
    let count=0;
    for(const item of items) if(item.life>0) items[count++]=item;
    items.length=count;
}
function draw(now){
    const elapsed=now-last;
    const dt = Math.min(elapsed/1000,.05);
    last = now;
    ctx.globalCompositeOperation='destination-out';
    ctx.fillStyle='rgba(0,0,0,.10)';
    ctx.fillRect(0,0,innerWidth,innerHeight);
    ctx.globalCompositeOperation='lighter';
    for(const f of flashes){
        f.life-=dt;
        const ratio=Math.max(0,f.life/f.maxLife);
        const radius=f.radius*(1-ratio*.25);
        const gradient=ctx.createRadialGradient(f.x,f.y,0,f.x,f.y,radius);
        gradient.addColorStop(0,`rgba(255,248,211,${ratio*.8})`);
        gradient.addColorStop(.28,`rgba(255,205,111,${ratio*.35})`);
        gradient.addColorStop(1,'rgba(255,184,66,0)');
        ctx.fillStyle=gradient;ctx.globalAlpha=1;ctx.beginPath();ctx.arc(f.x,f.y,radius,0,Math.PI*2);ctx.fill();
    }
    compact(flashes);
    const drag = Math.exp(-dt*1.2);
    for(const p of sparks){
        const {x,y}=p;
        p.life-=dt;
        p.x+=dt*p.vx; p.y+=dt*p.vy;
        p.vy+=dt*(p.gravity??106);
        p.vx*=drag; p.vy*=drag;
        ctx.strokeStyle=p.color;
        const lifeRatio=Math.max(0,p.life/(p.maxLife||1));
        ctx.globalAlpha=lifeRatio*lifeRatio;
        ctx.lineWidth=p.size*(.55+.45*lifeRatio);
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(p.x+.3,p.y+.3);ctx.stroke();
    }
    ctx.globalAlpha=1;
    compact(sparks);
    if(sparks.length || flashes.length) frame=requestAnimationFrame(draw);
    else {frame=0;ctx.clearRect(0,0,innerWidth,innerHeight)}
}
function shell(x,y,shape,color,onBurst){
    const radius=Math.min(innerWidth*.32,innerHeight*.22);
    const start=performance.now();
    function rise(t){
        const f=Math.min(1,(t-start)/630);
        const headX=x+24*(1-f), headY=y+(innerHeight-y)*(1-f)**1.8;
        sparks.push({x:headX,y:headY,vx:0,vy:36,size:3.6,life:.34,maxLife:.34,color:'#ffe4a3'});
        for(let tail=1;tail<4;tail++){
            sparks.push({x:headX+tail*2.4,y:headY-tail*8,vx:0,vy:30+tail*5,size:1.1-tail*.16,life:.2,maxLife:.2,color:'#fff0bd'});
        }
        if(!frame){last=t;frame=requestAnimationFrame(draw)}
        if(f<1){requestAnimationFrame(rise);return}
        onBurst?.();
        flashes.push({x,y,radius:radius*.7,life:.28,maxLife:.28});
        const count=230;
        for(let i=0;i<count;i++){
            const a=i*Math.PI*2/count, s=Math.sin(a), c=Math.cos(a);
            const layer=(i%3)/2;
            let vx=c,vy=s,speed=radius*(.78+layer*1.15);
            if(shape==='heart'){
                vx=s**3;
                vy=-(13*c-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))/16;
                speed=radius*1.55;
            }else if(shape==='snow'){
                const branch=i%6*Math.PI/3, r=.22+(i%37)/37*1.63;
                const fork=i%5===0?.18:0;
                vx=Math.cos(branch+fork);vy=Math.sin(branch+fork);speed=radius*r;
            }else if(shape==='willow'){
                vy=-Math.abs(s)*1.15;
                speed=radius*(.7+Math.random()*.94);
            }else if(shape==='ring'){
                speed=radius*(i%2?1.64:1.06);
                vy*=.71;
            }else if(shape==='spiral'){
                vx=Math.cos(3*a+i%2*Math.PI);
                vy=Math.sin(3*a+i%2*Math.PI);
                speed=radius*(.2+1.65*i/230);
            }
            speed*=.97+Math.random()*.06;
            const life=shape==='willow'?2.9:1+Math.random()*1.35;
            sparks.push({x,y,vx:vx*speed,vy:vy*speed,gravity:shape==='willow'?172:95,size:.6+Math.random()*1.55,
                life,maxLife:life,color:i%5?color:'#fff5c9'});
            if(i%9===0) sparks.push({x,y,vx:vx*speed*.32,vy:vy*speed*.32+16,size:.85,life:1.7,maxLife:1.7,color:'#ffd76e',goldRain:true});
        }
    }
    requestAnimationFrame(rise);
}
const colors=['#ffcc75','#92dfff','#ff9abb','#abffe2'];
const shapes=['peony','heart','snow','willow','ring','spiral'];
let nextShape=0;
export function fireworks(x,y,onBurst){
    if(sparks.length>1200)return;
    if(x!=null){shell(x,y,shapes[nextShape++%shapes.length],colors[Math.floor(Math.random()*colors.length)],onBurst);return}
    timers.forEach(clearTimeout);
    timers=[[.21,.32,'#fca95b'],[.78,.36,'#92dfff'],[.36,.52,'#ff9abb'],[.68,.24,'#ffd284'],[.5,.37,'#ff7ea5']]
        .map(([u,v,color],i)=>setTimeout(()=>shell(u*innerWidth,v*innerHeight,i===4?'heart':'peony',color),i*560));
}

// Separate canvas keeps the photo crisp without accumulating spark trails.
const memory=document.querySelector('#memory');
let memoryFrame=0,memoryRevision=0;
export function clearMemory(){
    memoryRevision++;
    cancelAnimationFrame(memoryFrame);
    memory.hidden=true;
}
export function photoFirework(image,left){
    const revision=memoryRevision;
    const side=Math.min(innerWidth*.43,innerHeight*.32,290);
    const x=innerWidth*(left ? .26 : .74),y=innerHeight*.36;
    fireworks(x,y,()=>{
        if(revision!==memoryRevision||document.hidden||document.querySelector('dialog[open]'))return;
        clearMemory();
        const sample=document.createElement('canvas');
        const n=30;
        sample.width=sample.height=n;
        const c=sample.getContext('2d');
        const scale=n/Math.max(image.width,image.height);
        const w=scale*image.width,h=scale*image.height;
        c.drawImage(image,(n-w)/2,(n-h)/2,w,h);
        const data=c.getImageData(0,0,n,n).data,points=[];
        for(let i=0;i<n*n;i++){
            if(data[i*4+3]<90)continue;
            const a=Math.random()*Math.PI*2,r=side*(.3+Math.random()*.38);
            points.push({x:((i%n+.5)/n-.5)*side,y:((Math.floor(i/n)+.5)/n-.5)*side,
                dx:r*Math.cos(a),dy:r*Math.sin(a),color:'rgb('+data[i*4]+','+data[i*4+1]+','+data[i*4+2]+')'});
        }
        const d=Math.min(devicePixelRatio,1.5);
        memory.width=innerWidth*d;memory.height=innerHeight*d;memory.hidden=false;
        const m=memory.getContext('2d'),start=performance.now();
        m.scale(d,d);m.translate(x,y);
        const width=w*side/n,height=h*side/n;
        const clamp=t=>Math.min(1,Math.max(0,t));
        function animate(now){
            const t=(now-start)/1000;
            if(t>4.6||document.hidden||document.querySelector('dialog[open]')){clearMemory();return}
            m.clearRect(-x,-y,innerWidth,innerHeight);
            const gather=clamp((t-.32)/1.05);
            const fly=Math.sin(clamp(t/.65)*Math.PI/2)*(1-gather)**2;
            const fall=clamp((t-3)/1.6);
            const opacity=clamp((t-1.05)/.6)*clamp((3.58-t)/.58);
            m.globalAlpha=opacity;
            m.save();
            m.shadowColor='#ffc478';m.shadowBlur=18;
            m.fillStyle='#ffe1ac';m.beginPath();m.roundRect(-width/2-1,-height/2-1,width+2,height+2,13);m.fill();
            m.shadowBlur=0;m.beginPath();m.roundRect(-width/2,-height/2,width,height,12);m.clip();
            m.drawImage(image,-width/2,-height/2,width,height);
            m.restore();
            m.globalAlpha=(1-opacity)*(1-fall);
            const dot=2+gather*side/n*.68;
            if(m.globalAlpha>0)for(const p of points){
                m.fillStyle=p.color;
                m.fillRect(p.x*gather+p.dx*(fly+fall*.65)-dot/2,
                    p.y*gather+p.dy*(fly+fall*.45)+fall*fall*side-dot/2,dot,dot);
            }
            memoryFrame=requestAnimationFrame(animate);
        }
        memoryFrame=requestAnimationFrame(animate);
    });
}
addEventListener('resize',clearMemory);

let sound,master,timer,step=0,track,volume=.45;
export function setVolume(value){
    volume=value;
    if(track)track.volume=value;
    if(master)master.gain.value=value;
}
export function stopMusic(){
    clearInterval(timer);timer=null;
    sound?.suspend();
    track?.pause();
}
export async function selectMusic(file){
    let next;
    if(file){
        next=new Audio();
        next.loop=true;next.volume=volume;
        next.src=URL.createObjectURL(file);
        try{
            await new Promise((resolve,reject)=>{
                const timeout=setTimeout(reject,12000);
                next.onloadeddata=()=>{clearTimeout(timeout);resolve()};
                next.onerror=()=>{clearTimeout(timeout);reject()};
                next.load();
            });
        }catch(err){URL.revokeObjectURL(next.src);throw err}
    }
    stopMusic();
    if(track)URL.revokeObjectURL(track.src);
    track=next;
}
export async function toggleMusic(){
    if(timer||(track&&!track.paused)){stopMusic();return false}
    if(track){await track.play();return true}
    if(!sound){
        sound=new AudioContext();
        master=sound.createGain();master.connect(sound.destination);master.gain.value=volume;
    }
    await sound.resume();
    const melody=[0,7,11,14,12,7,4,7,-3,4,9,11,7,4,2,4,-5,2,7,9,11,9,7,2,-7,0,4,7,2,4,0,7];
    function ring(){
        const t=sound.currentTime,f=392*2**(melody[step++%melody.length]/12);
        for(const [harmonic,level,duration] of [[1,.11,2.4],[2.01,.027,1.1],[3.98,.009,.42]]){
            const gain=sound.createGain(),note=sound.createOscillator();
            note.frequency.value=f*harmonic;
            gain.gain.setValueAtTime(0,t);
            gain.gain.linearRampToValueAtTime(level,t+.022);
            gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
            note.connect(gain).connect(master);note.start(t);note.stop(t+duration);
        }
    }
    ring();timer=setInterval(ring,490);return true;
}
