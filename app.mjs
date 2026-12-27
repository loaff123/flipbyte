import {patch} from './gif.mjs'
import {scenes} from './scenes.mjs'
import {slice,parse,serial} from './project.mjs'
import {size} from './size.mjs'

const $=id=>document.getElementById(id)
const put=(id,v)=>$(id).textContent=v
const dialog=document.querySelector('dialog')
const fmt=x=>x.toLocaleString('en-US')
let zh=false,key='bay',custom,p,r,gif,worker,serialNo=0,idx=0,mode='composite',timer=null
const t=(en,cn)=>zh?cn:en
const cache=new Map()
const names={bay:['Signal Bay','星湾灯塔'],radar:['Orbit scan','轨道扫描'],sparks:['Starbursts','星芒'],custom:['My animation','我的动画']}
const recipes={full:['Full','完整帧'],crop:['Crop','裁剪'],mask:['Mask','差分'],span:['Row spans','行区间'],wide:['Full mask','全幅差分']}
function labels(){
  document.documentElement.lang=zh?'zh-Hans':'en'
  document.title=t('FlipByte · Pixel GIF studio','FlipByte · 像素动画工作台')
  $('lang').lang=zh?'en':'zh-Hans'
  const copy={
    privacy:['Local processing','本机处理'],lang:['简体中文','English'],
    title:['Pixel GIF studio','像素动画工作台'],
    sub:['Pack a sprite sheet into a looping GIF. Preserve every decoded pixel and frame.','把精灵图打包成循环 GIF，保留解码后的每帧和每个像素。'],
    open:['↑ Import sheet','↑ 导入精灵图'],preview:['Frame viewer','逐帧预览'],
    composite:['Animation','动画'],delta:['Patch','写入区域'],base:['Before','写入前'],
    out:['GIF export','导出 GIF'],tag:['LOSSLESS','无损'],limit:['Peak restore area','最大还原面积'],
    zero:['No restore','禁用还原'],best:['Smallest file','最小文件'],
    save:['↓ Download GIF','↓ 下载 GIF'],project:['Project JSON','工程 JSON'],audit:['Plan JSON','方案 JSON'],
    time:['Delay (1/100 s)','帧时长（百分之一秒）'],apply:['Set frame','应用到此帧'],all:['Set all','全部应用'],
    why:['Reading the timeline and the export plan','如何读时间轴与导出方案'],
    explanation:['Bar height shows encoded bytes per frame on a square-root scale. Lilac bars restore the previous canvas after display. Lime marks the selected frame. Before shows the canvas used to draw it. Patch shows the pixels written on top. The checkerboard marks untouched pixels. Use arrow keys on the timeline to step through frames.','柱高按每帧编码字节数的平方根绘制。紫色表示显示结束后还原之前的画布，绿色为当前帧。“写入前”显示起始画布，“写入区域”显示覆盖的像素，棋盘格处保留原像素。聚焦时间轴可用方向键逐帧查看。'],
    bound:['The slider steps through file sizes achievable at increasing restore limits. The solver compares five rectangle and transparency choices with a fixed palette. Restore area measures pixels in one saved rectangle. Actual decoder memory and playback speed vary. Project JSON keeps pixels, delays and the restore limit. Plan JSON records the current encoding decisions.','滑块逐档列出提高还原面积上限后能得到的更小文件。求解器使用固定调色板，比较五种矩形和透明处理方式。面积按单个需还原矩形的像素数计算，实际内存和播放速度因解码器而异。工程文件保留像素、时长与还原限制，方案文件记录当前编码决策。'],
    footer:['Silent loops · Opaque inputs only · Save your project before reloading.','无声循环 · 仅限不透明输入 · 刷新前请保存工程。'],
    loadtitle:['Import animation','导入动画'],hint:['Choose a static PNG with equal cells, read left to right, top to bottom. Or reopen a FlipByte project JSON. Import replaces the previous custom clip. Colours are preserved as decoded by the browser.','选择等分网格静态 PNG，按从左到右、从上到下读取。也可打开 FlipByte 工程 JSON。导入会替换上次自定义动画，颜色以浏览器解码结果为准。'],
    colsLabel:['Columns','列数'],rowsLabel:['Rows','行数'],tickLabel:['Delay (1/100 s)','时长（百分之一秒）'],
    rules:['Up to 255 opaque colours, 120 frames, 512 × 512 per cell and 12 MiB per file. Width × height per cell × frames² must fit 24 million. Only use artwork you can share.','最多 255 种不透明颜色，120 帧，每帧不超过 512 × 512，文件不超过 12 MiB。单帧面积乘帧数平方不得超过 2400 万。请使用有权分享的素材。'],
    load:['Open in studio','打开动画']
  }
  for(const [k,v] of Object.entries(copy))put(k,t(...v))
  for(const [id,en,cn] of [['scene','Example','案例'],['frame','Frame number','帧号'],['prev','Previous frame','上一帧'],['next','Next frame','下一帧'],['close','Cancel','取消'],['file','PNG sheet or project JSON','PNG 精灵图或工程 JSON']]){
    $(id).setAttribute('aria-label',t(en,cn))
  }
  $('scene').replaceChildren(...Object.keys(names).filter(k=>k!=='custom'||custom).map(k=>new Option(t(...names[k]),k)))
  $('scene').value=key
  labelPlay()
}
function labelPlay(){$('play').classList.toggle('running',timer!==null);put('play',timer===null?t('Play','播放'):t('Pause','暂停'))}
function stop(){clearTimeout(timer);timer=null;labelPlay()}
function error(code){
  const messages={
    grid:['The grid must divide the PNG exactly.','PNG 必须能按行列完整等分。'],
    palette:['Use 1–255 distinct colours. No automatic colour reduction.','需要 1 至 255 种不同颜色，程序不会自动减色。'],
    alpha:['Flatten transparent pixels against a background first.','请先将透明像素合成到背景上。'],
    size:['Reduce cell size or frame count. Check the limits above.','请缩小每帧尺寸或减少帧数。'],
    delay:['Use a whole number from 2 to 65535.','请输入 2 至 65535 的整数。'],
    png:['Use a static PNG, up to 8 bits per channel and 8192 px per side.','请使用静态 PNG，每通道最多 8 位，每边最多 8192 像素。'],
    file:['Choose a PNG or JSON file up to 12 MiB.','请选择不超过 12 MiB 的 PNG 或 JSON。']
  }
  return t(...(messages[code]||['Invalid animation file. Check the format.','动画文件无效，请检查格式。']))
}
function fail(){
  stop()
  $('studio').hidden=true
  put('status',t('Encoding failed. Choose another example or reload.','编码失败，请切换案例或刷新。'))
}
function request(data){
  for(const id of ['save','audit'])$(id).disabled=true
  worker.postMessage({...data,id:++serialNo})
}
function start(k){
  stop()
  worker?.terminate()
  key=k
  if(k!=='custom'&&!cache.has(k))cache.set(k,scenes[k]())
  p=k==='custom'?custom:cache.get(k)
  r=gif=null;mode='composite';idx=0
  labels()
  $('studio').hidden=true
  put('status',t('Measuring frame encodings…','正在测量各帧的编码大小…'))
  worker=new Worker('./worker.mjs',{type:'module'})
  worker.onerror=fail
  worker.onmessage=({data,target})=>{
    if(worker!==target||data.id!==serialNo)return
    if(data.error){fail();return}
    r=data.r;gif=data.gif
    for(const id of ['save','audit'])$(id).disabled=false
    put('status','')
    $('studio').hidden=false
    render()
  }
  request({p})
}
function render(){
  const n=p.frames.length,plan=r.plan,points=r.frontier
  const pos=points.findIndex(x=>x.area===plan.area)
  put('bytes',fmt(plan.bytes)+' B')
  put('saving',t('Saved ','节省 ')+((1-plan.bytes/r.full)*100).toFixed(1)+'%')
  const bars=[[t('Full frames','完整帧'),r.full],[t('Tight crops','逐帧裁剪'),r.crop],[t('Best without restore','禁用还原时最小'),r.keep],[t('Selected plan','当前方案'),plan.bytes]]
  $('compare').innerHTML=bars.map(([name,v])=>'<div class="measure"><div class="line">'+name+'<b>'+fmt(v)+' B</b></div><i><span style="width:'+100*v/Math.max(r.full,r.crop)+'%"></span></i></div>').join('')
  $('cap').max=points.length-1;$('cap').value=pos
  $('cap').disabled=$('best').disabled=$('zero').disabled=points.length===1
  put('area',fmt(plan.area)+' px')
  $('cap').setAttribute('aria-valuetext',fmt(plan.area)+' px · '+fmt(plan.bytes)+' B')
  put('caption',t('Limit how many pixels a decoder may need to restore after a frame.','限制解码器在一帧显示结束后需还原的像素数。'))
  put('note',points.length===1?t('Restoring earlier frames saves no bytes on this clip.','本动画还原早先画面也无法缩小文件。'):
    t('Option '+(pos+1)+' of '+points.length+' · Saves '+fmt(r.keep-plan.bytes)+' B over disabling restore.',
      '第 '+(pos+1)+' 档，共 '+points.length+' 档 · 比禁用还原少 '+fmt(r.keep-plan.bytes)+' B。'))
  put('geometry',p.w+' × '+p.h+'  ·  '+p.colors.length+t(' colours',' 色')+'  ·  '+(p.delays.reduce((s,x)=>s+x,0)/100).toFixed(2)+' s')
  const max=Math.max(...plan.steps.map(s=>s.bytes))
  $('bars').innerHTML=plan.steps.map(s=>'<span class="'+(s.restore?'restore':'')+'" style="height:'+Math.sqrt(s.bytes/max)*100+'%"></span>').join('')
  $('frame').max=n
  $('prev').disabled=$('next').disabled=$('play').disabled=$('frame').disabled=n===1
  draw()
}
function draw(){
  const s=r.plan.steps[idx],a=$('canvas'),ctx=a.getContext('2d',{willReadFrequently:true})
  a.width=p.w;a.height=p.h
  const frame=ctx.createImageData(p.w,p.h),pal=p.colors.map(c=>parseInt(c.slice(1),16))
  function pixel(i,c){
    if(c===pal.length)return
    frame.data.set([pal[c]>>16,(pal[c]>>8)&255,pal[c]&255,255],4*i)
  }
  if(mode==='delta'){
    const pixels=patch(p,idx,s.base,s)
    for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++)pixel((s.y+y)*p.w+s.x+x,pixels[y*s.w+x])
  }else{
    const pixels=p.frames[mode==='base'?s.base:idx]
    if(pixels)for(let i=0;i<pixels.length;i++)pixel(i,pixels[i])
  }
  ctx.putImageData(frame,0,0)
  for(const id of ['composite','delta','base'])$(id).setAttribute('aria-pressed',String(mode===id))
  put('counter',String(idx+1).padStart(2,'0')+' / '+p.frames.length)
  a.setAttribute('aria-label',t(...names[key])+' · '+$(mode).textContent+' · '+$('counter').textContent)
  $('frame').value=idx+1
  Array.from($('bars').children).forEach((node,i)=>node.classList.toggle('current',i===idx))
  const label=s.restore?t('Restore','还原'):t('Keep','保留')
  put('frameinfo',[s.base<0?t('Start','起始'):t('From #','基于 #')+(s.base+1),t(...recipes[s.mode]),s.w+'×'+s.h,label,s.bytes+' B'].join(' · '))
  $('delay').value=p.delays[idx]
}
function seek(i){
  stop();idx=(i+p.frames.length)%p.frames.length;draw()
}
$('frame').oninput=e=>seek(+e.target.value-1)
$('prev').onclick=()=>seek(idx-1)
$('next').onclick=()=>seek(idx+1)
for(const id of ['composite','delta','base'])$(id).onclick=()=>{mode=id;seek(idx)}
$('play').onclick=()=>{
  if(timer!==null){stop();return}
  function tick(){
    draw()
    timer=setTimeout(()=>{idx=(idx+1)%p.frames.length;tick()},p.delays[idx]*10)
  }
  tick();labelPlay()
}
$('delay').onfocus=stop
function apply(all){
  stop()
  if(!$('delay').reportValidity())return
  const d=$('delay').valueAsNumber
  if(all)p.delays.fill(d)
  else p.delays[idx]=d
  request({delays:p.delays,cap:p.cap})
}
$('clock').onsubmit=e=>{e.preventDefault();apply(false)}
$('all').onclick=()=>apply(true)
function limit(v){
  $('cap').value=v
  p.cap=r.frontier[+v].area
  request({cap:p.cap})
}
$('zero').onclick=()=>limit(0)
$('best').onclick=()=>limit(r.frontier.length-1)
$('cap').oninput=e=>limit(e.target.value)
$('scene').onchange=e=>start(e.target.value)
$('lang').onclick=()=>{zh=!zh;labels();if(r)render()}
function download(ext,blob){
  const a=document.createElement('a')
  a.download='flipbyte-'+key+ext
  a.href=URL.createObjectURL(blob);a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('save').onclick=()=>download('.gif',new Blob([gif],{type:'image/gif'}))
$('project').onclick=()=>download('.json',new Blob([serial(p)],{type:'application/json'}))
$('audit').onclick=()=>download('-plan.json',new Blob([JSON.stringify(r,null,2)+'\n'],{type:'application/json'}))
async function loadSheet(file,cols,rows,tick){
  const data=new DataView(await file.arrayBuffer())
  if(data.byteLength<33||data.getUint32(0)!==0x89504e47||data.getUint32(4)!==0x0d0a1a0a||
     data.getUint32(12)!==0x49484452||data.getUint8(24)>8)throw Error('png')
  const width=data.getUint32(16),height=data.getUint32(20)
  if(width>8192||height>8192)throw Error('png')
  if(width%cols||height%rows)throw Error('grid')
  size(width/cols,height/rows,cols*rows)
  for(let offset=8;offset<data.byteLength;){
    const len=data.getUint32(offset)
    if(data.getUint32(offset+4)===0x6163544c||offset+len+12>data.byteLength)throw Error('png')
    offset+=len+12
  }
  const img=await createImageBitmap(file,{imageOrientation:'none'})
  try{
    if(img.width!==width||img.height!==height)throw Error('png')
    const canvas=document.createElement('canvas')
    canvas.width=width;canvas.height=height
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0)
    return slice(ctx.getImageData(0,0,width,height).data,width,height,cols,rows,tick)
  }finally{img.close()}
}
let token=0
$('open').onclick=()=>{stop();put('problem','');dialog.showModal()}
$('close').onclick=()=>dialog.close()
dialog.onclose=()=>{token++;$('load').disabled=false}
$('file').onchange=()=>{
  token++;$('load').disabled=false;put('problem','')
  const json=/\.json$/i.test($('file').files[0]?.name)
  $('grid').hidden=json
  for(const id of ['cols','rows','tick'])$(id).disabled=json
}
$('reader').onsubmit=async e=>{
  e.preventDefault()
  const file=$('file').files[0],id=++token
  $('load').disabled=true
  try{
    if(!file||file.size>12582912)throw Error('file')
    const next=/\.json$/i.test(file.name)?parse(await file.text()):
      await loadSheet(file,+$('cols').value,+$('rows').value,+$('tick').value)
    if(id!==token||!dialog.open)return
    custom=next;dialog.close();start('custom')
  }catch(e){if(id===token)put('problem',error(e.message))}
  finally{if(id===token)$('load').disabled=false}
}
start('bay')
