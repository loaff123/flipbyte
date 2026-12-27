import {analyse} from './planner.mjs'
import {write} from './gif.mjs'
import {report} from './project.mjs'
let a,p
self.onmessage=({data})=>{
  try{
    if(data.p){
      p=data.p
      a=analyse(p)
    }
    if(data.delays)p.delays=data.delays
    const r=report(p,a,data.cap)
    const gif=write(p,r.plan)
    self.postMessage({r,gif,id:data.id},[gif.buffer])
  }catch(e){self.postMessage({error:e.message,id:data.id})}
}
