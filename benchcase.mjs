import {writeFileSync} from 'node:fs'
import {analyse} from './planner.mjs'
import {write} from './gif.mjs'
import {scenes} from './scenes.mjs'
import {serial,report} from './project.mjs'

const seed=91485
function generated(k){
  let state=seed+k
  const rand=n=>Math.floor((state=Math.imul(state,1664525)+1013904223>>>0)*n/4294967296)
  const [w,h,n,c]=k===48?[512,512,9,255]:k===49?[40,40,120,7]:
    k===50?[160,150,31,32]:[48+rand(40),28+rand(34),8+rand(11),[2,4,7,10,16,25][Math.floor(k/8)]]
  const colors=Array.from({length:c},(_,i)=>'#'+((i*2732789+5147)%16777216).toString(16).padStart(6,'0'))
  const frames=[],delays=[]
  let scene=Uint8Array.from({length:w*h},()=>rand(c))
  for(let i=0;i<n;i++){
    const mode=k%4
    const a=mode===1&&i?frames[i-1].slice():scene.slice()
    if(mode===2){
      a.fill(0)
      for(let j=0;j<30;j++)a[(j*147+i*11)%a.length]=1
    }else if(mode===3||k===48){
      for(let j=0;j<a.length;j++)a[j]=rand(c)
    }else if(i&&!(mode===0&&i%4===0)){
      const x=rand(w-15),y=rand(h-12),color=rand(c)
      for(let j=0;j<11;j++)a.fill(color,(y+j)*w+x,(y+j)*w+x+15)
    }
    frames.push(a);delays.push(3+rand(32))
  }
  return {w,h,colors,frames,delays}
}
const arg=process.argv[2],p=Object.hasOwn(scenes,arg)?scenes[arg]():+arg>=100?held(+arg-100):generated(+arg)
const start=performance.now(),a=analyse(p),r=report(p,a),result=write(p,r.plan)
const ms=+(performance.now()-start).toFixed(3)
for(const name of ['full','keep','crop','reserved'])writeFileSync(name+'.gif',write(p,a[name]))
writeFileSync('selected.gif',result)
writeFileSync('input.json',serial(p))
console.log(JSON.stringify({bytes:result.length,full:r.full,crop:r.crop,keep:r.keep,
  reserved:a.reserved.bytes,points:r.frontier.length,area:r.plan.area,ms,rssKiB:process.resourceUsage().maxRSS}))

// Separate validation family, outside the initial development distribution.
function held(k){
  const w=96+(k*13)%53,h=32+(k*17)%37,n=9+k%9,c=[3,6,8,17,39][Math.floor(k/4)]
  const colors=Array.from({length:c},(_,i)=>'#'+((i*709109+1539021)%16777216).toString(16).padStart(6,'0'))
  const frames=[],delays=[]
  for(let i=0;i<n;i++){
    const a=new Uint8Array(w*h)
    for(let j=0;j<a.length;j++){
      const x=j%w,y=Math.floor(j/w)
      const back=(Math.floor(x/5)+Math.floor(y/5)*3)%c
      const cx=9+Math.round(i*(w-19)/(n-1)),cy=h/2+Math.round(Math.sin(i)*6)
      const strike=[(x-cx)**2+(y-cy)**2<=64,x*n<i*w,
        ((x+2*y+3*i)%17)<4,Math.floor(x/(w/n))<i&&Math.abs(y-h/2)<5+(x%7)][k%4]
      a[j]=strike?(k%2?(back+1)%c:c-1):back
    }
    frames.push(a);delays.push(5+i%5)
  }
  return {w,h,colors,frames,delays}
}
