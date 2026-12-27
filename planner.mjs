import {validate,options,overhead,reserved} from './gif.mjs'
const area=f=>f.w*f.h
const better=(a,b)=>a.bytes<b.bytes||(a.bytes===b.bytes&&area(a)<area(b))?a:b
function describe(p,steps){
  return {tableBits:p.tableBits,area:Math.max(...steps.map(s=>s.restore?area(s):0)),bytes:steps.reduce((t,s)=>t+s.bytes,overhead(p)),steps}
}
function tablePlan(p){
  const n=p.frames.length
  const full=[options(p,0,-1)[0]]
  const keep=[],compact=[],solid=[]
  for(let i=1;i<n;i++){
    keep[i]=[];compact[i]=[]
    for(let j=0;j<i;j++){
      const list=options(p,i,j,j?full[i]:undefined)
      if(!j)full[i]=list[3]
      if(j===i-1)solid[i]=list[0]
      keep[i][j]=list.reduce(better)
      compact[i][j]=list.slice(0,3).reduce(better)
    }
  }
  const first={...full[0],restore:false,base:-1}
  const simple=f=>describe(p,[first,...full.slice(1).map((_,j)=>({...f(j+1,j),base:j,restore:false}))])
  // After each display the decoder holds either the last retained frame
  // or the new target. At a fixed area bound only one best prefix per
  // retained frame is needed. Backtracking follows links at keep steps.
  function search(limit){
    const bytes=[overhead(p)+first.bytes],peak=[0],parent=[-1]
    const restore=(i,j)=>area(keep[i][j])<=limit?keep[i][j]:compact[i][j]
    for(let i=1;i<n;i++){
      bytes[i]=Infinity;peak[i]=Infinity
      for(let j=0;j<i;j++){
        if(!Number.isFinite(bytes[j]))continue
        const v=bytes[j]+keep[i][j].bytes
        if(v<bytes[i]||(v===bytes[i]&&peak[j]<peak[i])){
          bytes[i]=v;peak[i]=peak[j];parent[i]=j
        }
        const patch=restore(i,j)
        if(area(patch)>limit)bytes[j]=Infinity
        else{
          bytes[j]+=patch.bytes
          peak[j]=Math.max(peak[j],area(patch))
        }
      }
    }
    const steps=[first]
    for(let i=n-1;i>0;){
      const j=parent[i]
      steps[i]={...keep[i][j],base:j,restore:false}
      for(let k=i-1;k>j;k--)steps[k]={...restore(k,j),base:j,restore:true}
      i=j
    }
    const plan=describe(p,steps)
    if(plan.bytes!==bytes[n-1]||plan.area!==peak[n-1])throw Error('trace')
    return plan
  }
  return {full:simple(i=>full[i]),crop:simple(i=>solid[i]),search}
}
export function analyse(p){
  validate(p)
  const normal=tablePlan({...p,tableBits:reserved(p)})
  const bits=Math.max(1,Math.ceil(Math.log2(p.colors.length)))
  const small=bits===reserved(p)?null:tablePlan({...p,tableBits:bits})
  function best(a,b){
    if(!b||a.bytes<b.bytes||a.bytes===b.bytes&&a.area<b.area)return a
    return b
  }
  function choose(cap=p.w*p.h){
    if(!Number.isInteger(cap)||cap<0||cap>p.w*p.h)throw Error('cap')
    return best(normal.search(cap),small?.search(cap))
  }
  const frontier=[]
  let limit=p.w*p.h
  while(limit>=0){
    const {area,bytes}=choose(limit)
    frontier.push({area,bytes})
    limit=area-1
  }
  frontier.reverse()
  return {frontier,full:best(normal.full,small?.full),crop:best(normal.crop,small?.crop),
    keep:choose(0),reserved:normal.search(p.w*p.h),choose}
}
