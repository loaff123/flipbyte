import {size} from './size.mjs'
import {validate} from './gif.mjs'

// RGBA pixels, equal grid cells in row-major order. No alpha flattening.
export function slice(data,width,height,cols,rows,delay){
  if(!Number.isInteger(cols)||!Number.isInteger(rows)||cols<1||rows<1||
    width%cols||height%rows||data.length!==width*height*4)throw Error('grid')
  const w=width/cols,h=height/rows,n=cols*rows
  size(w,h,n)
  const colors=[],lookup=new Map(),frames=[]
  for(let i=0;i<n;i++){
    const a=new Uint8Array(w*h)
    const start=Math.floor(i/cols)*h*width+(i%cols)*w
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=(start+y*width+x)*4
      if(data[k+3]!==255)throw Error('alpha')
      const rgb=(data[k]<<16)|(data[k+1]<<8)|data[k+2]
      if(!lookup.has(rgb)){
        if(colors.length===255)throw Error('palette')
        lookup.set(rgb,colors.length)
        colors.push('#'+rgb.toString(16).padStart(6,'0'))
      }
      a[y*w+x]=lookup.get(rgb)
    }
    frames.push(a)
  }
  const p={w,h,colors,frames,delays:frames.map(()=>delay)}
  validate(p)
  return p
}
export function serial(p){
  validate(p)
  return JSON.stringify({w:p.w,h:p.h,colors:p.colors,frames:p.frames.map(a=>Array.from(a)),delays:p.delays,cap:p.cap})+'\n'
}
export function parse(text){
  if(typeof text!=='string'||text.length>12582912)throw Error('file')
  if(text.split('"').length>523||text.includes('\\')||text.split(':').length>7||
    /[.eE]/.test(text.replace(/"[^"]*"/g,'')))throw Error('format')
  const p=JSON.parse(text)
  if(!p||text.split(':').length!==Object.keys(p).length+1||
    !['colors,delays,frames,h,w','cap,colors,delays,frames,h,w'].includes(Object.keys(p).sort().join()))throw Error('format')
  validate(p)
  p.frames=p.frames.map(a=>Uint8Array.from(a))
  return p
}
export function report(p,a,cap=p.cap??p.w*p.h){
  return {width:p.w,height:p.h,delays:p.delays,colors:p.colors.length,cap,
    full:a.full.bytes,crop:a.crop.bytes,keep:a.keep.bytes,frontier:a.frontier,plan:a.choose(cap)}
}
