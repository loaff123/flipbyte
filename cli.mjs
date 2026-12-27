import {readFileSync,writeFileSync,statSync} from 'node:fs'
import {scenes} from './scenes.mjs'
import {analyse} from './planner.mjs'
import {validate,write} from './gif.mjs'
import {parse,serial,report} from './project.mjs'

const usage='node cli.mjs demo | sample bay|radar|sparks | encode input.json output.gif [pixels] | verify input.json output.gif [pixels]'
function source(path){
  if(statSync(path).size>12582912)throw Error('file')
  return parse(readFileSync(path,'utf8'))
}
try{
  const [cmd,path,dest,pixels,...other]=process.argv.slice(2)
  if(other.length||pixels!==undefined&&!/^\d+$/.test(pixels))throw Error('arguments')
  if(cmd==='sample'&&Object.hasOwn(scenes,path)&&!dest){
    process.stdout.write(serial(scenes[path]()))
  }else{
    if(!['demo','encode','verify'].includes(cmd)||cmd==='demo'&&path||cmd!=='demo'&&!dest)throw Error('arguments')
    const p=cmd==='demo'?scenes.bay():source(path)
    validate(p)
    const a=analyse(p),r=report(p,a,pixels===undefined?undefined:Number(pixels))
    const gif=write(p,r.plan)
    if(cmd==='verify'){
      if(statSync(dest).size!==gif.length||!readFileSync(dest).equals(gif))throw Error('byte mismatch')
      console.log('Verified by deterministic replay')
    }else{
      writeFileSync(dest??'bay.gif',gif,{flag:'wx'})
      console.log(JSON.stringify(r,null,2))
    }
  }
}catch(e){
  console.error(e.message);console.error(usage);process.exitCode=1
}
