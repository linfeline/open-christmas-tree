/**
 * MediaPipe 手势识别。
 *
 * 设计前提：这一整块都是「锦上添花」。没有摄像头、用户拒绝授权、模型加载失败，
 * 都只会让手势失效，绝不能影响 3D 场景的渲染 —— 旧版本把 `await initMediaPipe()`
 * 放在 init() 里且没有兜底，模型下载一失败就永远停在 loading 界面。
 */
import { CONFIG, STATE } from './config.js';
import { setStatus, setDebug, showPhoto, mode, returnHome, openGift } from './ui.js';
import { classifyHand, crossedIndex, GestureFilter } from './handPose.js';

const WASM_PATH = './js/vendor/wasm';

const filter = new GestureFilter();
let frame;
export function stopGestures(){
    cancelAnimationFrame(frame);
    video?.srcObject?.getTracks().forEach(t=>t.stop());
    if(video){
        video.removeEventListener('loadeddata',predictWebcam);
        video.srcObject=null;
    }
    try { handLandmarker?.close(); } catch(err) { console.warn('[tree] 手势资源释放失败',err); }
    filter.reset();
    consecutiveErrors=0;
    handLandmarker=null;
    lastVideoTime=-1;
    STATE.hand.detected=false;
    setDebug('请伸手');
}
// 连续出错多少帧才提示用户（偶发单帧失败不值得打扰）
const ERROR_LIMIT = 30;

let handLandmarker = null;
let video = null;
let lastVideoTime = -1;
let consecutiveErrors = 0;

/** @returns {Promise<boolean>} 手势是否成功启用 */
export async function initGestures(cancelled = () => false) {
    video = document.getElementById('webcam');

    if(!navigator.mediaDevices?.getUserMedia){
        disableWebcamUI('此浏览器不支持摄像头');
        return false;
    }
    let failed=false;
    const camera=navigator.mediaDevices.getUserMedia({
        video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}}
    }).then(stream=>{
        if(failed||cancelled())stream.getTracks().forEach(t=>t.stop());
        else video.srcObject=stream;
    }).catch(err=>err);
    const preload=document.createElement('link');
    try {
        const [runtime,buffer]=await Promise.all([
            import(new URL("js/vendor/vision.js",location.href).href).then(async ({FilesetResolver,HandLandmarker})=>{
                const vision=await FilesetResolver.forVisionTasks(WASM_PATH);
                if(!cancelled()&&!failed){
                    // 只预取当前浏览器需要的 SIMD 或兼容版，与手部模型并行下载。
                    Object.assign(preload,{rel:'preload',as:'fetch',crossOrigin:'anonymous',href:vision.wasmBinaryPath});
                    document.head.append(preload);
                }
                return {vision,HandLandmarker};
            }),
            window.loadHandModel()
        ]);
        const {vision,HandLandmarker}=runtime;
        if(cancelled())return false;
        const create = delegate => HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetBuffer: new Uint8Array(buffer.slice(0)), delegate },
            runningMode: 'VIDEO',
            numHands: 2,
        });
        let model;
        try{model=await create('GPU')}
        catch(err){
            if(cancelled())return false;
            console.warn('[tree] GPU 不可用，切换 CPU 识别',err);
            model=await create('CPU');
        }
        if(cancelled()){model.close();return false}
        handLandmarker=model;
    } catch (err) {
        if(cancelled())return false;
        failed=true;
        console.warn('[tree] 手势模型加载失败，仅鼠标模式可用', err);
        disableWebcamUI('手势模型加载失败 · 请点看照片');
        return false;
    } finally {preload.remove()}

    try {
        const error=await camera;
        if(cancelled())return false;
        if(error)throw error;
        if(video.readyState>=2)predictWebcam();
        else video.addEventListener('loadeddata',predictWebcam,{once:true});
        return true;
    } catch (err) {
        if(cancelled())return false;
        console.warn('[tree] 摄像头不可用', err);
        disableWebcamUI(err.name==='NotAllowedError'?'请允许相机权限，再从设置开启手势':'摄像头不可用 · 可直接触屏操作');
        return false;
    }
}

function disableWebcamUI(message) {
    stopGestures();
    const wrapper = document.getElementById('webcam-wrapper');
    if (wrapper) wrapper.hidden=true;
    document.getElementById('camera-btn').textContent='开启手势';
    setStatus(message);
}

function predictWebcam() {
    // rAF 必须排在最前：一旦 detectForVideo 抛错（video 尚未就绪、GPU 上下文
    // 丢失、ROI 异常），循环就再也排不上队，手势会在余下的整个会话里静默失效。
    frame = requestAnimationFrame(predictWebcam);

    if (!handLandmarker || video.readyState < 2 || (video.currentTime >= lastVideoTime && video.currentTime-lastVideoTime < 1/CONFIG.gestures.maxFps)) return;
    lastVideoTime = video.currentTime;

    try {
        processGestures(handLandmarker.detectForVideo(video, performance.now()));
    } catch (err) {
        filter.reset();
        STATE.hand.detected=false;
        // 偶发一帧失败无所谓，下一帧再来；连续失败才值得提醒
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn(`[tree] 手势识别连续 ${ERROR_LIMIT} 帧出错，已降级为鼠标操作`, err);
            disableWebcamUI('手势识别异常 · 请点看照片');
        }
        return;
    }

    consecutiveErrors = 0;
}

const album=document.getElementById('album'), letter=document.getElementById('letter');
const labels={victory:'剪刀手',fist:'握拳',palm:'张掌',ok:'OK',cross:'返回'};

export function processGestures(result) {
    const now=performance.now();
    const blocked=document.getElementById('guide').open || document.getElementById('settings').open;
    if(result?.landmarks?.length===2){
        const cross=crossedIndex(result,video?.videoWidth,video?.videoHeight);
        STATE.hand.detected=false;
        setDebug(cross?'返回 …':'食指交叉');
        if(filter.update(cross?'cross':null,now)==='cross')returnHome();
        return;
    }
    const hand=classifyHand(result,video?.videoWidth,video?.videoHeight);
    const pose=hand?.pose;
    if(album.open){
        STATE.hand.detected=false;
        const next=filter.update(pose==='ok'?'ok':null,now);
        if(next==='ok')showPhoto();
        setDebug(pose==='ok'?'松开手':'× 返回');
        return;
    }
    if(blocked || letter.open){
        // 弹窗内不触发新动作。仍在比 OK 或剪刀手时保持锁定，关闭后不反复弹窗。
        filter.update(filter.held===pose ? pose : null,now);
        STATE.hand.detected=false;
        setDebug(pose?labels[pose]:'请伸手');
        return;
    }
    const action=filter.update(pose,now);
    if(!hand){
        STATE.hand.detected=false;
        setDebug(result?.landmarks?.length?'靠近一点':'请伸手');
        return;
    }

    const {x,y}=result.landmarks[0][9];
    const blend=STATE.hand.detected ? .35 : 1;
    STATE.hand.x+=(1-2*x-STATE.hand.x)*blend;
    STATE.hand.y+=(2*y-1-STATE.hand.y)*blend;
    STATE.hand.detected=true;
    setDebug(pose ? labels[pose]+(filter.held===pose?' ✓':' …') : '已见手');

    if(action==='victory')openGift();
    if(action==='palm')mode('SCATTER');
    if(action==='fist')mode('TREE');
    if(action==='ok')showPhoto();
}
