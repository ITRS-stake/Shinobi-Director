import assert from 'node:assert/strict'
import {demo} from '../demo.mjs'
const root='http://127.0.0.1:'+(process.env.DIRECTOR_TEST_PORT||13230)
const get=global.fetch
let status=200
global.fetch=async(input,options)=>{
  if(input.startsWith(root))return get(input,options)
  assert.equal(input,'http://127.0.0.1:13222/events/fixture')
  const s='1:'+JSON.stringify({...demo,names:Object.entries(demo.names)})
  return new Response('<script>self.__next_f.push('+JSON.stringify([1,s])+')</script>',{status})
}
const {server}=await import('../server.mjs')
const cmd=async action=>fetch(root+'/action',{method:'POST',headers:{origin:root,'content-type':'application/json'},body:JSON.stringify(action)})
const key='local/fixture'
try{
  assert.equal((await cmd({action:'source',key})).status,200)
  const opts={action:'take',key,match:'m4',duration:250,part:0,number:0,revision:0,scene:'pick'}
  assert.equal((await cmd({...opts,scene:'hud',layout:'bad'})).status,400)
  assert.equal((await cmd({...opts,scene:'hud',layout:'strip'})).status,200)
  const frame=async()=>{
    const r=await fetch(root+'/program')
    const reader=r.body.getReader()
    const {value}=await reader.read()
    await reader.cancel()
    return JSON.parse(new TextDecoder().decode(value).split('\n')[0].slice(6))
  }
  assert.equal((await frame()).live.layout,'strip')
  status=503
  await cmd({action:'source',key})
  const held=await frame()
  assert.equal(held.live.match,'m4')
  assert(held.boards[key].issue)
  assert.equal((await cmd({...opts,revision:1})).status,400)
  status=404
  await cmd({action:'source',key})
  const cleared=await frame()
  assert.equal(cleared.live,null)
  assert.deepEqual(cleared.boards,{})
  console.log('PASS lost connection, refusal to take stale data, visibility revoked')
}finally{
  server.close()
  server.closeAllConnections()
}
