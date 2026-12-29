import http from 'node:http'
import {scenes,choose,focusPage} from './web/fixtures.js'
import {readFile} from 'node:fs/promises'
import {demo} from './demo.mjs'
import {validKey,page,listEvents,parseBoard,hosts} from './feed.mjs'


const port=Number(process.env.DIRECTOR_TEST_PORT||13230), addr='127.0.0.1:'+port, origin='http://'+addr
if(process.argv.includes('--tray')){
  const parent=process.ppid
  setInterval(()=>{try{process.kill(parent,0)}catch{process.exit(0)}},3000).unref()
}
const boards=new Map([['demo',{data:demo,when:Date.now(),issue:''}]])
let preview='demo',live=null,revision=0,loading=0
const streams=new Map()
const tray=process.argv.includes('--tray')
let cue=null,token=0,panelSeen=0
function setCue(value){
  if(JSON.stringify(value)!==JSON.stringify(cue)){cue=value;token++}
}
function followBoard(key){
  const data=boards.get(key)?.data
  if(!data||key!==preview)return
  if(!cue||cue.key!==key){
    const next={key,match:choose(data),scene:'bracket',number:0,part:0,duration:450,layout:'frame',follow:true}
    next.part=focusPage(data,next)
    setCue(next)
  }else if(cue.follow){
    const match=choose(data)
    if(match!==cue.match){
      const next={...cue,match,number:0}
      next.part=focusPage(data,next)
      setCue(next)
    }
  }
}
followBoard('demo')
function panel(){
  const ctx=boards.get(preview),b=ctx?.data
  const g=b?.games.find(x=>x.id===cue?.match)
  const ready=!!(cue&&cue.key===preview&&b&&!ctx.issue&&(!b.games.length||g)&&
    (!cue.number||b.reports.some(r=>r.matchId===cue.match&&r.number===cue.number)))
  const title=preview==='demo'?'模拟演练':b?.title||'等待赛事'
  const label=!ready?(ctx?.issue||'请在控制台选择赛事'):title+' · '+(g?(b.names[g.home]||'待定')+' vs '+(b.names[g.away]||'待定'):'等待对局')
  return {scene:cue?.scene||'',live:live?.scene||'',label,ready,token,revision}
}
function state(out){
  const keys=[...new Set([out?null:preview,live?.key].filter(Boolean))]
  const selected=Object.fromEntries(keys.map(k=>[k,boards.get(k)]))
  return {preview:out?null:preview,live,revision,...(out?{}:{cue,token,tray}),boards:selected,outputs:out?0:[...streams.values()].filter(Boolean).length}
}
function broadcast(){
  for(const [res,out] of streams)res.write('data: '+JSON.stringify(state(out))+'\n\n')
}
const inflight=new Map()
async function refresh(key){
  if(key==='demo')return
  if(inflight.has(key))return inflight.get(key)
  const task=(async()=>{
    try{
      const data=parseBoard(await page(...key.split('/')))
      boards.set(key,{data,when:Date.now(),issue:''})
      followBoard(key)
    }catch(e){
      const last=boards.get(key)
      const issue=e.name==='TimeoutError'||e.message==='fetch failed'?'平台连接中断':e.message
      const expired=e.hidden||!last?.data||Date.now()-last.when>60000
      if(expired&&live?.key===key){live=null;revision++}
      boards.set(key,expired?{issue}:{...last,issue})
    }finally{inflight.delete(key)}
  })()
  inflight.set(key,task)
  return task
}
// Do not continue airing an expired frame during a slow request.
setInterval(()=>{
  const key=live?.key
  if(key&&key!=='demo'&&Date.now()-boards.get(key).when>=60000){
    live=null;revision++
    boards.set(key,{issue:'同步超时，已清屏'})
    broadcast()
  }
},1000).unref()
setInterval(async()=>{
  if(!streams.size&&!live&&Date.now()-panelSeen>5000)return
  const keys=new Set([preview,live?.key].filter(Boolean))
  await Promise.all([...keys].map(refresh))
  for(const k of boards.keys())if(k!=='demo'&&k!==preview&&k!==live?.key)boards.delete(k)
  broadcast()
},3000).unref()
async function command(a){
  if(a.action==='float'){
    if(!tray)throw Error('请通过桌面启动器打开悬浮小窗')
    process.stdout.write('SHOW_PANEL\n')
    return
  }
  if(a.action==='panelScene'||a.action==='panelTake'){
    if(a.token!==token||!panel().ready)throw Error('预览已变更或数据离线')
    if(a.action==='panelTake')return command({...cue,action:'take',revision:a.revision})
    if(!Object.hasOwn(scenes,a.scene))throw Error('场景无效')
    const next={...cue,scene:a.scene}
    next.part=focusPage(boards.get(preview).data,next)
    setCue(next)
  }else if(a.action==='clear'){
    live=null;revision++
  }else if(a.action==='source'&&validKey(a.key)){
    const n=++loading
    const last=cue
    if(a.key!==preview)setCue(null)
    preview=a.key
    broadcast()
    await refresh(preview)
    if(n!==loading)return
    followBoard(preview)
    if(cue&&last&&last.key!==preview){
      const next={...cue,scene:last.scene,duration:last.duration,layout:last.layout}
      next.part=focusPage(boards.get(preview).data,next)
      setCue(next)
    }
  }else if(a.action==='take'||a.action==='cue'){
    const {key,match,scene,number,part,duration,layout='frame'}=a
    const b=boards.get(key)
    if((a.action==='take'&&a.revision!==revision)||key!==preview||!b?.data||b.issue||(key!=='demo'&&Date.now()-b.when>=60000))throw Error('预览已变更或数据离线，请重新确认')
    if(!Object.hasOwn(scenes,scene)||!['frame','strip'].includes(layout)||![250,450,800].includes(duration)||!Number.isInteger(part)||part<0||part>256)throw Error('场景无效')
    if(match?!b.data.games.some(g=>g.id===match):match!==''||b.data.games.length)throw Error('请重新选择对局')
    if(number!==0&&!b.data.reports.some(r=>r.matchId===match&&r.number===number))throw Error('局次无效')
    const next={key,match,scene,number,part,duration,layout}
    if(a.action==='cue')setCue({...next,follow:a.follow===true})
    else{live=next;revision++}
  }else throw Error('指令无效')
  broadcast()
}
async function eventList(source){
  try{return listEvents(await page(source))}
  catch(e){
    if(e.hidden||source!=='cloud'||!(e.name==='TimeoutError'||e.message==='fetch failed'||/^平台异常 5/.test(e.message)))throw e
    return listEvents(await page(source))
  }
}
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json',webp:'image/webp',svg:'image/svg+xml'}
export const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'")
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  const send=(code,body,type='text/plain; charset=utf-8')=>{res.writeHead(code,{'Content-Type':type});res.end(body)}
  const path=req.url
  if(req.headers.host!==addr||(req.headers.origin&&req.headers.origin!==origin))return send(403,'Forbidden')
  try{
    if(req.method==='POST'&&path==='/action'){
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,'Forbidden')
      let body=''
      for await(const c of req){body+=c;if(body.length>2048)throw Error('请求过长')}
      await command(JSON.parse(body))
      return send(200,'ok')
    }
    if(req.method!=='GET')return send(405,'Method')
    if(path==='/health')return send(200,'shinobi-director-v1')
    if(path==='/version')return send(200,'0.3.3')
    if(path==='/panel'){panelSeen=Date.now();return send(200,JSON.stringify(panel()),types.json)}
    if(path==='/events/cloud'&&!hosts.cloud)return send(409,'请配置 cloud.txt 并重启托盘程序')
    if(/^\/events\/(local|cloud)$/.test(path))return send(200,JSON.stringify(await eventList(path.slice(8))),types.json)
    if(path==='/stream'||path==='/program'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
      streams.set(res,path==='/program')
      res.once('close',()=>{streams.delete(res);broadcast()})
      broadcast()
      return
    }
    const file=path==='/'||path==='/out'?'index.html':path.slice(1)
    if(!/^(index\.html|app\.js|art\.js|fixtures\.js|overview\.js|overview\.css|style\.css|logo\.svg|items\.json|grades\/[SABC]\.webp|catalog\/(ninjas|scrolls|summons)\/\d+\.webp)$/.test(file))return send(404,'Not found')
    const data=await readFile(new URL('web/'+file,import.meta.url))
    if(file.endsWith('.webp'))res.setHeader('Cache-Control','private, max-age=86400')
    return send(200,data,types[file.split('.').at(-1)])
  }catch(e){
    send(e.code==='ENOENT'?404:400,req.method==='POST'?e.message:'无法连接赛事平台')
  }
})
server.listen(port,'127.0.0.1',()=>console.log(origin))
