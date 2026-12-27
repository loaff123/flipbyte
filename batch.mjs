import {readFileSync} from 'node:fs'
import {analyse} from './planner.mjs'
import {write} from './gif.mjs'
console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(p=>{
  const a=analyse(p)
  return {frontier:a.frontier,gif:Buffer.from(write(p,a.choose(p.cap))).toString('base64')}
})))
