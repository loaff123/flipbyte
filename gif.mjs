import {size} from './size.mjs'
// GIF89a, one global palette, one image per source frame.
export function validate(p){
  const {w,h,colors,frames,delays}=p
  const inside=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi
  if(!Array.isArray(frames))throw Error('size')
  size(w,h,frames.length)
  if(p.cap!==undefined&&!inside(p.cap,0,w*h))throw Error('cap')
  if(!Array.isArray(colors)||!inside(colors.length,1,255)||
    new Set(Array.from(colors,c=>String(c).toLowerCase())).size!==colors.length)throw Error('palette')
  for(const c of colors)if(typeof c!=='string'||!/^#[a-f0-9]{6}$/i.test(c))throw Error('palette')
  if(!Array.isArray(delays)||delays.length!==frames.length)throw Error('delay')
  for(const t of delays)if(!inside(t,2,65535))throw Error('delay')
  for(const a of frames){
    if(!(Array.isArray(a)||a instanceof Uint8Array)||a.length!==w*h)throw Error('pixels')
    for(const v of a)if(!inside(v,0,colors.length-1))throw Error('pixels')
  }
}
export const reserved=p=>Math.max(2,Math.ceil(Math.log2(p.colors.length+1)))
export const depth=p=>Math.max(2,p.tableBits??reserved(p))
export const overhead=p=>33+3*(1<<(p.tableBits??reserved(p)))

// Decoder adds a dictionary entry one emitted code later than the writer.
// Change width after writing the code that makes the decoder catch up.
function pack(pixels,min,emit){
  const clear=1<<min,end=clear+1,dict=new Map(),out=[]
  let size=min+1,next=end+1,buf=0,bits=0,count=0
  function put(code){
    if(emit)buf|=code<<bits
    bits+=size
    while(bits>=8){
      if(emit){out.push(buf&255);buf>>>=8}
      bits-=8;count++
    }
    if(next===1<<size&&size<12)size++
  }
  put(clear)
  let prefix=pixels[0]
  for(let i=1;i<pixels.length;i++){
    const v=pixels[i],key=prefix*256+v,entry=dict.get(key)
    if(entry!==undefined){prefix=entry;continue}
    put(prefix)
    if(next===4096){
      put(clear);dict.clear();size=min+1;next=end+1
    }else dict.set(key,next++)
    prefix=v
  }
  put(prefix);put(end)
  if(bits){if(emit)out.push(buf&255);count++}
  return emit?out:count
}
function rect(p,i,j){
  const {frames,w,h}=p,a=frames[i],b=frames[j]
  let x=w,y=h,r=-1,d=-1
  for(let k=0;k<a.length;k++){
    if(a[k]===b[k])continue
    const u=k%w,v=Math.floor(k/w)
    x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);d=v
  }
  return r<0?{x:0,y:0,w:1,h:1}:{x,y,w:r-x+1,h:d-y+1}
}
export function patch(p,i,j,{x,y,w,h,mode}){
  const a=p.frames[i],b=p.frames[j],skip=p.colors.length
  if(mode==='full')return a
  const pixels=new Uint8Array(w*h)
  for(let row=0;row<h;row++){
    const start=(row+y)*p.w+x
    let l=0,r=w-1
    if(mode==='span'){
      while(l<=r&&a[start+l]===b[start+l])l++
      while(r>=l&&a[start+r]===b[start+r])r--
    }
    for(let col=0;col<w;col++){
      const k=start+col
      pixels[row*w+col]=(col<l||col>r||((mode==='mask'||mode==='wide')&&a[k]===b[k]))?skip:a[k]
    }
  }
  return pixels
}
const modeUsesMask=mode=>['mask','wide','span'].includes(mode)
function cost(p,i,j,frame){
  const pixels=patch(p,i,j,frame),skip=p.colors.length
  // The virtual skip index never collides with an input colour. A smaller
  // table may need to borrow a slot unused by this particular patch.
  if(modeUsesMask(frame.mode)&&pixels.includes(skip)){
    let slot=skip
    if(skip===1<<p.tableBits){
      const used=new Uint8Array(skip)
      for(const c of pixels)if(c!==skip)used[c]=1
      slot=used.indexOf(0)
      if(slot<0)return {...frame,bytes:Infinity}
    }
    frame.slot=slot
  }
  // Renaming one symbol injectively preserves all LZW phrase lengths.
  const n=pack(pixels,depth(p),false)
  return {...frame,bytes:20+n+Math.ceil(n/255)}
}
export function options(p,i,j,full){
  const size={x:0,y:0,w:p.w,h:p.h}
  full??=cost(p,i,j,{...size,mode:'full'})
  if(!i)return [full]
  const crop=rect(p,i,j)
  const list=['crop','mask','span'].map(mode=>cost(p,i,j,{...crop,mode}))
  list.push(full)
  if(crop.w*crop.h!==p.w*p.h)list.push(cost(p,i,j,{...size,mode:'wide'}))
  return list
}
export function write(p,plan){
  const table=plan.tableBits,min=Math.max(2,table),out=new Uint8Array(plan.bytes)
  let pos=0
  function push(...values){
    out.set(values,pos)
    pos+=values.length
  }
  const word=x=>push(x&255,x>>8)
  const ascii=s=>push(...Array.from(s,x=>x.charCodeAt(0)))
  ascii('GIF89a');word(p.w);word(p.h);push(0xf0|(table-1),0,0)
  for(let i=0;i<(1<<table);i++){
    const c=parseInt(p.colors[i]?.slice(1)??'0',16)
    push(c>>16,(c>>8)&255,c&255)
  }
  push(33,255,11);ascii('NETSCAPE2.0');push(3,1,0,0,0)
  plan.steps.forEach((s,i)=>{
    const start=pos
    const transparent=s.slot!==undefined
    push(33,249,4,(s.restore?12:4)+Number(transparent))
    word(p.delays[i]);push(s.slot??0,0,44)
    word(s.x);word(s.y);word(s.w);word(s.h);push(0,min)
    const pixels=patch(p,i,s.base,s)
    if(transparent&&s.slot<p.colors.length){
      for(let k=0;k<pixels.length;k++)if(pixels[k]===p.colors.length)pixels[k]=s.slot
    }
    const bytes=pack(pixels,min,true)
    for(let k=0;k<bytes.length;k+=255)push(Math.min(255,bytes.length-k),...bytes.slice(k,k+255))
    push(0)
    if(pos-start!==s.bytes)throw Error('frame cost')
  })
  push(59)
  if(pos!==plan.bytes)throw Error('total')
  return out
}
