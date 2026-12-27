import { CONFIG } from './config.js';

const g=CONFIG.gestures;
const valid=points=>points?.length===21 && points.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p.y));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0));

// 两个指节朝向的余弦。接近 1 表示伸直，反向折叠时为负。
function alignment(a,b,c,d){
    const length=distance(a,b)*distance(c,d);
    if(!length)return NaN;
    return ((b.x-a.x)*(d.x-c.x)+(b.y-a.y)*(d.y-c.y)
        +((b.z??0)-(a.z??0))*((d.z??0)-(c.z??0)))/length;
}

// 两手各自的世界坐标原点不同，在校正宽高比后的画面上检查食指线段相交。
export function crossedIndex(result,width=1,height=1){
    const [a,b]=result?.landmarks??[];
    if(!valid(a)||!valid(b))return false;
    const ratio=width && height ? width/height : 1;
    const dx=(p,q)=>(q.x-p.x)*ratio, dy=(p,q)=>q.y-p.y;
    const len=(p,q)=>Math.hypot(dx(p,q),dy(p,q));
    for(const hand of [a,b]){
        const size=len(hand[0],hand[9]);
        if(size<g.minHandSize*Math.min(1,ratio) || len(hand[5],hand[8])<.52*size)return false;
        if(len(hand[8],hand[0])<1.15*len(hand[6],hand[0]))return false;
        if([12,16,20].filter(i=>len(hand[i],hand[0])<1.18*len(hand[i-2],hand[0])).length<2)return false;
    }
    const ax=dx(a[5],a[8]),ay=dy(a[5],a[8]),bx=dx(b[5],b[8]),by=dy(b[5],b[8]);
    const det=ax*by-ay*bx;
    if(Math.abs(det)<.45*Math.hypot(ax,ay)*Math.hypot(bx,by))return false;
    const x=dx(a[5],b[5]),y=dy(a[5],b[5]);
    const u=(x*by-y*bx)/det,v=(x*ay-y*ax)/det;
    // 指尖互相遮挡时会被估短，允许交点略超出估计的指尖。
    return u>.1 && u<1.11 && v>.1 && v<1.11;
}

export function classifyHand(result,width=1,height=1){
    const lm=result?.landmarks?.[0];
    if(!valid(lm))return null;
    const ratio=width && height ? width/height : 1;
    const size=Math.hypot((lm[9].x-lm[0].x)*ratio,lm[9].y-lm[0].y);
    if(size<g.minHandSize*Math.min(1,ratio))return null;

    // 关节形状用米制世界坐标，朝上方向以手机画面为准。
    const world=result.worldLandmarks?.[0];
    const p=valid(world)&&world.every(v=>Number.isFinite(v.z)) ? world :
        lm.map(v=>({x:v.x*ratio,y:v.y,z:Number.isFinite(v.z)?v.z*ratio:0}));
    const scale=distance(p[0],p[9]);
    if(!(scale>0))return null;
    const d=(i,j)=>distance(p[i],p[j])/scale;
    const straight=i=>alignment(p[i-3],p[i-2],p[i-2],p[i]);
    const extended=i=>straight(i)>.54 && d(i,0)>1.3;
    // 正面点赞时指节可能被遮挡，指尖明显收回掌内也可判定为弯曲。
    const curled=i=>(straight(i)<.30 && d(i,0)<1.4) ||
        (d(i,0)<1.12 && d(i,0)<.93*d(i-2,0));
    const tucked=curled(16)&&curled(20);
    const tips=d(4,8);
    const gap=Math.hypot((lm[4].x-lm[8].x)*ratio,lm[4].y-lm[8].y)/size;
    // OK 需要三指伸展，避免把普通捏合、握拳当成打开相册。
    const threeUp=extended(12)&&extended(16)&&straight(20)>.45&&d(20,0)>1.17;
    if(threeUp && gap<g.okRatio && tips<.48)return {pose:'ok'};
    const compact=d(8,0)<1.05 && d(12,0)<1.05 && d(16,0)<1.05 && d(20,0)<1.05;
    if(compact || (tucked && curled(8) && curled(12))){
        // 伸出拇指时保持当前状态，不触发握拳。
        const thumb=straight(4)>.48 && d(4,5)>g.thumbReach && d(4,0)>1.16;
        return {pose:thumb?null:'fist'};
    }
    if(tucked && extended(8) && extended(12) && tips>g.okRatio+.1
        && d(8,12)>g.victorySpread && alignment(p[5],p[8],p[9],p[12])<.995){
        return {pose:'victory'};
    }
    if(threeUp && gap>.4 && d(8,0)>1.42 && tips>g.okRatio+.08){
        return {pose:'palm'};
    }
    return {pose:null};
}

// 候选动作持续足够时间才确认。短时丢手保留锁定，避免重复拆礼物或放烟花。
export class GestureFilter {
    constructor(){this.reset()}
    reset(){
        this.held=this.candidate=null;
        this.last=this.seen=-Infinity;
        this.count=0;
    }
    update(pose,now){
        if(now-this.last>g.maxGapMs)this.candidate=null;
        this.last=now;
        if(this.held && pose!==this.held && now-this.seen>=g.releaseMs[this.held])this.held=null;
        if(!pose || pose===this.held){
            if(pose)this.seen=now;
            this.candidate=null;
            return;
        }
        if(pose!==this.candidate){
            this.candidate=pose;
            this.since=now;
            this.count=0;
        }
        if(++this.count<g.minFrames || now-this.since<g.confirmMs[pose])return;
        this.held=pose;
        this.seen=now;
        this.candidate=null;
        return pose;
    }
}
