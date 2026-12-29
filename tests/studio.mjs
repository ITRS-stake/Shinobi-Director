import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
const imagePath=name=>fileURLToPath(new URL(name+'.png',import.meta.url))
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {setTimeout as sleep} from 'node:timers/promises'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright')
const port=Number(process.env.DIRECTOR_TEST_PORT||13230)
assert(Number.isInteger(port)&&port>0&&port<=65535,'Invalid DIRECTOR_TEST_PORT')
const url='http://127.0.0.1:'+port
const server=spawn('./runtime/node.exe',['--use-system-ca','server.mjs'],{
  env:{...process.env,DIRECTOR_TEST_PORT:String(port)},windowsHide:true,stdio:['ignore','pipe','inherit']
})
async function checkLineup(out){
  for(const kind of ['ninjas','scrolls','summons']){
    const images=out.locator('img[src^="/catalog/'+kind+'/"]')
    assert.equal(await images.count(),6,kind)
    assert(await images.evaluateAll(imgs=>imgs.every(img=>img.naturalWidth&&img.getBoundingClientRect().width>0)),kind)
  }
}
async function checkTransparency(out,layout,filename){
  const png=await out.screenshot({omitBackground:true,...(filename&&{path:imagePath(filename)})})
  const stats=await out.evaluate(async b64=>{
    const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0))
    const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
    const canvas=document.createElement('canvas')
    canvas.width=bitmap.width
    canvas.height=bitmap.height
    const ctx=canvas.getContext('2d')
    ctx.drawImage(bitmap,0,0)
    bitmap.close()
    const {data}=ctx.getImageData(0,0,canvas.width,canvas.height)
    let windowPixels=0,left=0,right=0,bar=0
    for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
      const alpha=data[4*(y*canvas.width+x)+3]
      if(!alpha)continue
      if(y>=900)bar++
      else if(x<160)left++
      else if(x>=1760)right++
      else windowPixels++
    }
    return {width:canvas.width,height:canvas.height,windowPixels,left,right,bar}
  },png.toString('base64'))
  assert.deepEqual([stats.width,stats.height],[1920,1080])
  assert.equal(stats.windowPixels,0,'game capture must be transparent')
  if(layout==='frame')assert(stats.left>0&&stats.right>0,'frame sides missing')
  else assert.equal(stats.left+stats.right,0,'strip must not obscure either side')
  assert(stats.bar>0,'missing lower third')
  console.log(layout,stats)
}
async function checkCatalog(out){
  const clipped=await out.evaluate(async()=>{
    const {render}=await import('/art.js')
    const items=await (await fetch('/items.json')).json()
    const [heroes,scrolls,summons]=['ninjas','scrolls','summons'].map(k=>Object.keys(items[k]))
    const box=document.createElement('div')
    box.style.visibility='hidden'
    document.body.append(box)
    const game={id:'m',home:'a',away:'b',round:1,position:1}
    const side=start=>({
      lineup:[0,1,2].map(i=>({name:heroes[(start+i)%heroes.length],scroll:scrolls[(start+i)%scrolls.length]})),
      summons:[0,1,2].map(i=>summons[(start+i)%summons.length])
    })
    const bad=new Set()
    for(let i=0;i<heroes.length;i+=6){
      const b={games:[game],names:{},reports:[{matchId:'m',number:1,home:side(i),away:side(i+3)}]}
      box.innerHTML=render(b,{scene:'pick',match:'m',key:'demo',part:0}).replaceAll(' src=', ' data-src=')
      for(const label of box.querySelectorAll('.unit-name strong,.variant span,.variant small,.pacts strong,.seal b')){
        if(label.scrollWidth>label.clientWidth+1||label.scrollHeight>label.clientHeight+1)bad.add(label.textContent)
      }
    }
    box.remove()
    return [...bad]
  })
  assert.deepEqual(clipped,[],'catalog names must fit')
  console.log('PASS catalog labels')
}
async function alignmentPreview(out){
  // A test plate underneath the actual output, never part of the delivered browser source.
  await out.evaluate(()=>{
    const plate=document.createElement('div')
    plate.id='capture-test'
    plate.style.cssText='position:fixed;left:160px;top:0;width:1600px;height:900px;display:grid;place-items:center;text-align:center;background:linear-gradient(90deg,#8299b611 1px,transparent 1px) 0 0/100px 100px,linear-gradient(#8299b611 1px,transparent 1px) 0 0/100px 100px,radial-gradient(#273c53,#111827);color:#c4d2e4;outline:2px dashed #839db366;outline-offset:-18px'
    plate.innerHTML='<div><div style="font:24px Arial;letter-spacing:8px;color:#95b1cc">OBS　 /　 16 ∶ 9</div><div style="font-size:68px;font-weight:bold;letter-spacing:9px;margin:20px">游戏采集区域</div><div style="font-size:30px">1600 × 900　 ·　 X 160　 Y 0</div></div>'
    document.body.prepend(plate)
  })
  await out.screenshot({path:imagePath('obs-layout')})
  await out.evaluate(()=>document.querySelector('#capture-test').remove())
}
let browser
try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('startup failed')})])
  browser=await chromium.launch()
  const studio=await browser.newPage({viewport:{width:1440,height:900}}),out=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  for(const p of [studio,out]){
    p.setDefaultTimeout(6500)
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
    p.on('response',r=>{if(r.status()>=400){console.error(r.status(),r.url());errors.push(r.url())}})
  }
  await out.goto(url+'/out')
  await studio.goto(url)
  await studio.waitForSelector('#pv .hot')
  await sleep(350)
  assert.equal(await out.locator('.canvas').count(),0)
  await studio.screenshot({path:imagePath('standby')})
  for(const key of ['bracket','ban','pick','hud']){
    await studio.click('[data-scene="'+key+'"]')
    await studio.keyboard.press('Space')
    await out.waitForSelector('.canvas.'+key)
    await sleep(600)
    if(key==='hud'){
      await checkTransparency(out,'frame','hud')
      await alignmentPreview(out)
    }
    else await out.screenshot({path:imagePath(key)})
    assert.equal(await out.locator('img').evaluateAll(a=>a.filter(x=>!x.naturalWidth).length),0)
    console.log(key,await out.locator('.portrait').count())
    if(key==='ban'){
      const rows=out.locator('.private .row')
      assert.equal(await rows.count(),2)
      for(const row of await rows.all()){
        const cards=row.locator('.fighter')
        assert.equal(await cards.count(),5)
        assert(await cards.evaluateAll(items=>items.every(el=>{
          const panel=el.closest('section').getBoundingClientRect(), rect=el.getBoundingClientRect()
          return rect.left>=panel.left && rect.right<=panel.right && rect.bottom<=panel.bottom && el.querySelector('.portrait img')?.naturalWidth>0
        })))
      }
    }
    if(key==='pick'||key==='hud')await checkLineup(out)
    if(key==='pick'){
      await checkCatalog(out)
      await studio.click('[data-scene="hud"]')
      await studio.waitForSelector('#pv .hud')
      await sleep(350)
      await studio.screenshot({path:imagePath('studio')})
      assert.equal(await out.locator('.canvas.pick').count(),1)
    }
  }
  assert.equal(await studio.inputValue('#layout'),'frame')
  await studio.selectOption('#layout','strip')
  await sleep(600)
  await checkTransparency(out,'frame')
  await studio.click('#take')
  await sleep(600)
  await checkTransparency(out,'strip','hud-strip')
  await checkLineup(out)
  const heroX=()=>out.locator('img[src="/catalog/ninjas/90557.webp"]').evaluate(img=>img.getBoundingClientRect().x)
  assert(await heroX()<960,'latest game should show this ninja on the left')
  await studio.selectOption('#game','1')
  await studio.click('#take')
  await out.getByText(/第 1 局/).first().waitFor()
  await out.reload()
  await out.waitForSelector('.canvas.hud')
  await sleep(600)
  await checkTransparency(out,'strip')
  assert(await heroX()>=960,'historical game should show this ninja on the right')
  await studio.selectOption('#match','m5')
  await sleep(350)
  assert.equal(await studio.locator('#pv img[src^="/catalog/"]').count(),0)
  await checkLineup(out)
  await studio.click('#take')
  await sleep(600)
  assert.equal(await out.locator('img[src^="/catalog/"]').count(),0)
  if(process.env.DIRECTOR_OFFLINE==='0'){
    if(process.env.DIRECTOR_NO_LOCAL!=='1'){
    await studio.selectOption('#source','local')
    await studio.waitForSelector('#feed:not(.error)')
    await studio.waitForFunction(()=>document.querySelector('#feed').textContent.includes('已同步'))
    await studio.selectOption('#event',process.env.DIRECTOR_TEST_EVENT||'test1')
    await studio.click('[data-scene="bracket"]')
    await studio.waitForSelector('#pv .hot')
    await studio.click('#take')
    await out.waitForSelector('.canvas.bracket')
    await sleep(600)
    console.log('本机赛程',await out.locator('.pair').count())
    }else{
      await studio.click('[data-scene="bracket"]')
      await studio.click('#take')
      await out.waitForSelector('.canvas.bracket')
    }
    await studio.selectOption('#source','cloud')
    await studio.click('[data-scene="ban"]')
    await studio.waitForSelector('#pv .pool .fighter',{timeout:20000})
    assert.equal(await out.locator('.canvas.bracket').count(),1)
    await studio.click('#take')
    await out.waitForSelector('.canvas.ban')
    await sleep(650)
    console.log('公网公BAN',await out.locator('.pool .fighter').count())
  }
  await studio.click('#clear')
  await sleep(600)
  assert.equal(await out.locator('.canvas').count(),0)
  assert.equal((await fetch(url+'/action',{method:'POST',body:'{}'})).status,403)
  assert.deepEqual(errors,[])
  console.log('PASS')
}finally{await browser?.close();server.kill()}
