import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {analyse} from './planner.mjs'
import {validate,write,patch,overhead,depth} from './gif.mjs'
import {slice,parse,serial,report} from './project.mjs'
import {scenes} from './scenes.mjs'

const raw=readFileSync('examples/blink.json','utf8'),p=parse(raw)
const evidence=k=>JSON.parse(readFileSync('evidence/'+k+'.json','utf8'))
test('indexed source round trip and byte witnesses',()=>{
  assert.deepEqual(parse(serial(p)),p)
  assert.deepEqual(report(p,analyse(p)),evidence('blink'))
  const bay=scenes.bay()
  assert.deepEqual(report(bay,analyse(bay)),evidence('bay'))
})
test('malformed inputs cannot be coerced into pixels',()=>{
  for(const x of [raw.replace('"w":5','"w":1,"w":5'),raw.replace('40,','40.000000000000001,'),
    raw.replace('40,','4e1,'),raw.replace('#35264a','#fc9072'),raw.replace('0,0','256,0'),
    raw.replace('0,0','null,0'),raw.replace('40,','1,'),'{}','null'])assert.throws(()=>parse(x))
})
test('shape, palette and work limits',()=>{
  for(const x of [{w:0},{w:513},{h:-2},{colors:[]},{frames:[]},{frames:Array(121).fill(p.frames[0])},
    {frames:[new Uint8Array(14)]},{h:512,w:512,frames:Array(10).fill(p.frames[0])},
    {colors:['#ff00ff','#FF00FF']},{delays:[65536,2,2]},{delays:[3,4]}])assert.throws(()=>validate({...p,...x}))
})
test('sheet order and validation',()=>{
  const pixels=Uint8Array.from([1,2,3,255,4,5,6,255,4,5,6,255,1,2,3,255])
  const q=slice(pixels,2,2,2,2,3)
  assert.deepEqual(q.colors,['#010203','#040506'])
  assert.deepEqual(q.frames.map(a=>a[0]),[0,1,1,0])
  assert.throws(()=>slice(pixels,2,2,3,1,3),/grid/)
  pixels[3]=254
  assert.throws(()=>slice(pixels,2,2,1,1,10),/alpha/)
  const rgb=Uint8Array.from({length:1024},(_,i)=>i%4===3?255:i>>2)
  assert.throws(()=>slice(rgb,256,1,1,1,10),/palette/)
  assert.equal(parse(serial(slice(rgb.slice(0,-4),255,1,1,1,10))).colors.length,255)
})
test('one frame and repeated frames',()=>{
  const q={colors:['#abcdef'],w:1,h:1,delays:[65535],frames:[[0]]}
  assert.equal(depth(q),2)
  const a=analyse(q)
  assert.equal(a.frontier.length,1)
  const gif=write(q,a.choose())
  assert.equal(gif.at(-1),59)
  assert.equal(gif[overhead({...q,tableBits:a.keep.tableBits})-1+4],255)
  assert.equal(gif[overhead({...q,tableBits:a.keep.tableBits})-1+5],255)
  q.frames.push([0]);q.delays.push(2)
  assert.equal(analyse(q).choose().steps.length,2)
})
test('frontier is complete between breakpoints for all built-in scenes',()=>{
  for(const f of Object.values(scenes)){
    const clip=f(),a=analyse(clip)
    assert(a.keep.bytes<=Math.min(a.full.bytes,a.crop.bytes))
    for(let i=0;i<a.frontier.length;i++){
      const {area,bytes}=a.frontier[i]
      if(i){
        assert(a.frontier[i-1].bytes>bytes)
        assert.equal(a.choose(area-1).bytes,a.frontier[i-1].bytes)
      }else assert.equal(area,0)
      const plan=a.choose(area)
      assert.equal(plan.area,area)
      assert.equal(write(clip,plan).length,bytes)
      let base=-1
      for(const [k,s] of plan.steps.entries()){
        assert.equal(s.base,base)
        const display=base<0?new Uint8Array(clip.w*clip.h):clip.frames[base].slice()
        const pixels=patch(clip,k,base,s)
        for(let j=0;j<pixels.length;j++)if(pixels[j]!==clip.colors.length)
          display[(s.y+Math.floor(j/s.w))*clip.w+s.x+j%s.w]=pixels[j]
        assert.deepEqual(display,clip.frames[k])
        if(s.restore)assert(k>0&&k<clip.frames.length-1&&s.w*s.h<=area)
        else base=k
      }
    }
  }
})
test('cap bounds are explicit',()=>{
  for(const v of [-1,0.5,NaN,16,'3',null])assert.throws(()=>analyse(p).choose(v),/cap/)
})
test('changing timing keeps cost and changes bytes',()=>{
  const a=analyse(p),before=write(p,a.keep)
  const after=write({...p,delays:[3,4,5]},a.keep)
  assert.equal(before.length,after.length);assert.notDeepEqual(before,after)
})
test('CLI replay rejects changed palette and preserves existing outputs',t=>{
  const d=mkdtempSync(join(tmpdir(),'flipbyte-'))
  t.after(()=>rmSync(d,{recursive:true}))
  const run=(cmd,file)=>spawnSync(process.execPath,['cli.mjs',cmd,'examples/blink.json',file],{encoding:'utf8'})
  const file=join(d,'blink.gif')
  assert.equal(run('encode',file).status,0)
  assert.equal(run('verify',file).status,0)
  const original=readFileSync(file)
  const broken=Buffer.from(evidence('rejected').base64,'base64')
  assert.equal(broken.length,original.length)
  assert.equal(original[13]^broken[13],1)
  writeFileSync(file,broken)
  const bad=run('verify',file)
  assert.equal(bad.status,1)
  assert.match(bad.stderr,/byte mismatch/)
  assert.equal(run('encode',file).status,1)
  assert.deepEqual(readFileSync(file),broken)
})
test('reopening a limited project reproduces the exact output',()=>{
  const clip=scenes.sparks()
  clip.cap=0
  const copy=parse(serial(clip))
  assert.deepEqual(copy,clip)
  const a=analyse(copy)
  assert.deepEqual(report(copy,a).plan,a.keep)
  assert.throws(()=>parse(serial(clip).replace('"cap":0','"cap":-1')))
})
test('cropping can enlarge an image',()=>{
  const clip={w:8,h:1,colors:['#000000','#ffffff'],delays:[12,10],
    frames:['10101101','11101100'].map(s=>Array.from(s,Number))}
  const a=analyse(clip)
  assert.equal(a.crop.bytes,88)
  assert.equal(a.full.bytes,87)
  assert(a.keep.bytes<=87)
})
