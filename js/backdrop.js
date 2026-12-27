// Render at the viewport aspect once per change, independent of the orbit camera.
const palettes={
    village:['#08172f','#345477','#d59278','#566b91'],
    aurora:['#071735','#13465c','#68acbc','#264566'],
    dusk:['#291e48','#844775','#f49b86','#685583'],
    gold:['#080e23','#242039','#76533c','#382b42']
};
export function paintBackdrop(canvas,kind,photo,blur,width=innerWidth,height=innerHeight){
    const ratio=Math.min(2,1500/Math.max(width,height));
    const w=canvas.width=Math.round(width*ratio),h=canvas.height=Math.round(height*ratio);
    const c=canvas.getContext('2d');
    let seed=6721;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    function glow(x,y,r,color){
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
        c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
    }
    function polygon(color,...coords){
        c.fillStyle=color;c.beginPath();
        for(let i=0;i<coords.length;i+=2)c.lineTo(coords[i],coords[i+1]);
        c.closePath();c.fill();
    }
    const sky=c.createLinearGradient(0,0,0,h);
    const colors=palettes[kind]||palettes.village;
    [0,.55,.81,1].forEach((t,i)=>sky.addColorStop(t,colors[i]));
    c.fillStyle=sky;c.fillRect(0,0,w,h);
    if(kind==='photo'&&photo){
        const over=blur*ratio*3;
        const scale=Math.max((w+over*2)/photo.width,(h+over*2)/photo.height);
        const sw=photo.width*scale,sh=photo.height*scale;
        c.filter='blur('+blur*ratio+'px)';
        c.drawImage(photo,(w-sw)/2,(h-sh)/2,sw,sh);
        c.filter='none';
        c.fillStyle='#08132b85';c.fillRect(0,0,w,h);
        glow(w*.17,h*.28,w*.55,'#ffbc8633');
    }else if(kind==='gold'){
        for(let i=0;i<110;i++){
            const x=rand()*w,y=rand()*h,r=(.003+rand()**3*.06)*h;
            glow(x,y,r*1.7,'#ffb44a42');
            c.fillStyle='#ffd99820';c.beginPath();c.arc(x,y,r*.6,0,Math.PI*2);c.fill();
        }
    }else{
        if(kind==='aurora'){
            for(let i=0;i<w;i+=2){
                const u=i/w,y=h*(.36+.09*Math.sin(6*u)+.04*Math.sin(11*u));
                const g=c.createLinearGradient(0,y-h*(.2+.18*rand()),0,y+.08*h);
                g.addColorStop(0,'#6659dc00');g.addColorStop(.72,'#68ffdb49');
                g.addColorStop(.82,'#b8ffdf80');g.addColorStop(1,'#4cffff00');
                c.fillStyle=g;c.fillRect(i,0,2,h);
            }
        }
        const moonX=w*.81,moonY=h*.24;
        glow(moonX,moonY,h*.105,'#fff1bc66');
        c.fillStyle='#fff3d7dc';c.beginPath();c.arc(moonX,moonY,h*.017,0,Math.PI*2);c.fill();
        for(let layer=0;layer<3;layer++){
            c.beginPath();c.moveTo(0,h);
            for(let x=0;x<=w+5;x+=5){
                const u=x/w;
                const ridge=.67+.065*layer+.055*Math.cos(9*u+layer)+.025*Math.sin(21*u+layer)+rand()*.008;
                c.lineTo(x,h*ridge);
            }
            c.lineTo(w,h);c.fillStyle=['#302e534d','#1a274778','#10213ace'][layer];c.fill();
        }
        for(let i=0;i<160;i++){
            const x=rand()*w,y=h*(.78+.08*rand()),r=h*(.018+.076*rand());
            for(let j=0;j<3;j++){
                const a=r*(.15+j*.06),b=y-r+j*.22*r;
                polygon('#0b2136da',x-a,b+r*.55,x,b,x+a,b+r*.55);
            }
        }
        polygon('#597495',0,h*.85,w*.45,h*.82,w,h*.866,w,h,0,h);
        polygon('#364b70',0,h*.885,w*.64,h*.845,w,h*.88,w,h,0,h);
        polygon('#213452',0,h*.91,w*.38,h*.87,w,h*.93,w,h,0,h);
    }
    for(let i=0;i<190;i++){
        c.fillStyle=i%3?'#f9f4de63':'#fff7c9bd';
        c.fillRect(rand()*w,rand()*.7*h,ratio,ratio);
    }
    glow(w*.5,h*.5,Math.max(h*.46,w*.32),'#06112595');
}
