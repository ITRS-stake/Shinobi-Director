import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright')
const port=Number(process.env.DIRECTOR_TEST_PORT||13247)
assert(Number.isInteger(port)&&port>=1024&&port<=65535&&![13222,13230,3000].includes(port),'请选择独立的导播测试端口')
const url='http://127.0.0.1:'+port
const imagePath=name=>fileURLToPath(new URL(name+'.png',import.meta.url))
const server=spawn('./runtime/node.exe',['server.mjs','--tray'],{
  env:{...process.env,DIRECTOR_TEST_PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','inherit']
})
let browser,stdout=''
server.stdout.on('data',chunk=>{stdout+=chunk})
async function panel(){
  const res=await fetch(url+'/panel')
  assert.equal(res.status,200)
  return res.json()
}
async function until(check,reason){
  const end=Date.now()+6000
  do{
    const result=await check()
    if(result)return result
    await sleep(40)
  }while(Date.now()<end)
  assert.fail(reason)
}
function selected(scene,live){
  return until(async()=>{
    const p=await panel()
    return p.ready&&p.scene===scene&&p.live===live&&p
  },'小窗状态未同步 '+scene+' / '+live)
}
async function send(action,state,scene,status=200){
  const res=await fetch(url+'/action',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},
    body:JSON.stringify({action,token:state.token,revision:state.revision,scene})})
  assert.equal(res.status,status,action+' '+await res.text())
}
function sixtyFour(){
  const names={},games=[]
  let seeds=Array.from({length:64},(_,i)=>{
    names[i+1]='风火雷水土雪月星'[i>>3]+'岚影行羽夜尘光鸣'[i%8]
    return i+1
  })
  for(let round=1;seeds.length>1;round++){
    const next=[]
    for(let j=0;j<seeds.length;j+=2){
      const [home,away]=seeds.slice(j,j+2),position=j/2+1,id=round+'-'+position
      const done=round<3,playing=id==='3-3'
      const firstWins=(position+round)%3!==0
      const winner=done?(firstWins?home:away):null
      games.push({id,round,position,home,away,winner,bestOf:3,state:done?'completed':playing?'playing':'pending',
        homeScore:done?(firstWins?2:0):playing?1:null,awayScore:done?(firstWins?1:2):playing?0:null})
      next.push(winner)
    }
    seeds=next
  }
  games.push({...games.at(-1),id:'6-2',position:2})
  return {title:'木叶杯 · 64 人邀请赛',featured:'3-3',swiss:false,names,games,reports:[],bans:[]}
}
async function verifyChart(page,size,name){
  await page.waitForSelector('.canvas.overview .ov-current')
  await page.waitForSelector('.outgoing',{state:'detached'})
  await page.evaluate(async()=>{
    await document.fonts.ready
    await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))
    await Promise.all([...document.images].map(i=>i.decode()))
  })
  const cards=page.locator('.ov-game')
  assert.equal(await cards.count(),size===64?size:size-1)
  if(size===64)assert.equal(await page.locator('.ov-bronze').innerText(),'季军赛')
  assert.equal(await page.locator('.ov-current').count(),1)
  assert.equal(await page.locator('.ov-link').count(),size-2)
  const rects=await cards.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()))
  for(const [i,a] of rects.entries()){
    assert(a.width>0&&a.height>0&&a.left>=0&&a.top>=0&&a.right<=1920&&a.bottom<=1080,'场次超出画布')
    for(const b of rects.slice(i+1))assert(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,'对局卡片重叠')
  }
  await page.screenshot({path:imagePath(name)})
}

try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('独立测试服务启动失败')})])
  assert(stdout.includes(url))
  browser=await chromium.launch()
  const context=await browser.newContext({viewport:{width:1920,height:1080}})
  const errors=[]
  context.setDefaultTimeout(6500)
  await context.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(u.origin===url&&!u.pathname.startsWith('/events/'))return route.continue()
    errors.push('非演练请求 '+u.pathname)
    return route.abort()
  })
  const desk=await context.newPage(),out=await context.newPage()
  for(const p of [desk,out])p.on('pageerror',e=>errors.push(e.message))
  await out.goto(url+'/out')
  await desk.goto(url)
  await desk.waitForSelector('#pv .hot')
  const start=await selected('bracket','')
  assert.match(start.label,/模拟演练/)
  await desk.click('#float')
  await until(()=>stdout.includes('SHOW_PANEL'),'主控制台未发出托盘小窗指令')
  await desk.keyboard.press('5')
  await desk.waitForSelector('#pv .overview .ov-current')
  const preview=await selected('overview','')
  assert(preview.token>start.token)
  assert.equal(await out.locator('.canvas').count(),0)
  await send('panelScene',start,'ban',400)
  await send('panelTake',start,undefined,400)
  await selected('overview','')
  await send('panelTake',preview)
  const onAir=await selected('overview','overview')
  await verifyChart(out,8,'overview')
  await send('panelTake',preview,undefined,400)
  await send('panelScene',onAir,'pick')
  const pick=await selected('pick','overview')
  await desk.waitForSelector('#pv .canvas.pick')
  await desk.waitForSelector('[data-scene="pick"].current')
  assert.equal(await out.locator('.overview .ov-game').count(),7)
  await send('panelTake',pick)
  await selected('pick','pick')
  await out.waitForSelector('.canvas.pick')
  await desk.click('[data-scene="hud"]')
  const hud=await selected('hud','pick')
  assert(hud.token>pick.token)
  await desk.click('#take')
  await selected('hud','hud')
  await out.waitForSelector('.canvas.hud')
  await desk.click('#clear')
  await selected('hud','')
  await out.waitForSelector('.layer',{state:'detached'})
  // Keep the large, synthetic bracket local to this screenshot without changing server data.
  await out.evaluate(async board=>{
    const {render}=await import('/art.js')
    const sample=document.createElement('div')
    sample.className='layer'
    sample.style.setProperty('--scale','1')
    sample.innerHTML=render(board,{key:'demo',scene:'overview',match:board.featured,part:0,number:0})
    document.body.append(sample)
  },sixtyFour())
  await verifyChart(out,64,'overview64')
  await out.evaluate(async board=>{
    const {render,focusPage}=await import('/art.js')
    const o={key:'demo',scene:'bracket',match:'6-2',number:0}
    document.querySelector('.layer').innerHTML=render(board,{...o,part:focusPage(board,o)})
  },sixtyFour())
  await out.waitForSelector('.bronze .pair.hot')
  const medals=await out.locator('.tree section:last-child .pair').evaluateAll(cards=>cards.map(c=>c.getBoundingClientRect().toJSON()))
  assert.equal(medals.length,2)
  assert(medals[1].top>medals[0].bottom&&medals[1].bottom<1080)
  assert.deepEqual(errors,[])
  console.log('PASS 小窗入口、5 键、双向同步、预览隔离、过期操作保护、8/64 人全局赛程')
}finally{
  try{await browser?.close()}finally{server.kill()}
}
