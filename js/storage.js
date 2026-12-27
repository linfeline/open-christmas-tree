let database;
function connect(){
    return database??=new Promise((resolve,reject)=>{
        const req=indexedDB.open('open-christmas-tree',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('media');
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
    });
}
export async function read(key){
    try{
        const db=await connect();
        return await new Promise((resolve,reject)=>{
            const request=db.transaction('media').objectStore('media').get(key);
            request.onsuccess=()=>resolve(request.result);
            request.onerror=()=>reject(request.error);
        });
    }catch{
        document.dispatchEvent(new Event('storage-failed'));
    }
}
export async function save(key,value){
    try{
        const db=await connect();
        await new Promise((resolve,reject)=>{
            const tx=db.transaction('media','readwrite');
            const store=tx.objectStore('media');
            if(value==null)store.delete(key);
            else store.put(value,key);
            tx.oncomplete=resolve;
            tx.onabort=()=>reject(tx.error);
        });
    }catch{
        document.dispatchEvent(new Event('storage-failed'));
    }
}
export async function decodePhoto(file,maxSize=1440){
    const url=URL.createObjectURL(file);
    try{
        const img=new Image();
        img.src=url;
        await img.decode();
        const scale=Math.min(1,maxSize/Math.max(img.width,img.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(img.width*scale));
        canvas.height=Math.max(1,Math.round(img.height*scale));
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        return canvas;
    }finally{URL.revokeObjectURL(url)}
}
