import {render,esc,choose,focusPage,scenes,label,pages} from './art.js'
const $=id=>document.getElementById(id)
const output=location.pathname==='/out'
let snap,online=false,sourceReady=true,match='',number=0,scene='bracket',part=0,active,previous,toastTimer,request=0,busy=false
const observer=new ResizeObserver(entries=>{
  for(const e of entries)e.target.style.setProperty('--scale',Math.min(e.contentRect.width/1920,e.contentRect.height/1080))
})
function message(s){
  $('toast').textContent=s;$('toast').classList.add('show')
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3100)
}
function paint(el,b,o,duration=250){
  const html=render(b,o)
  if(el.lastScene===html)return
  el.lastScene=html
  const old=el.querySelector('.layer:not(.outgoing)')
  if(old){
    old.classList.add('outgoing')
    const reveal=o?.scene==='hud'&&!old.querySelector('.hud.'+o.layout)
    if(!html||reveal)old.animate([{opacity:parseFloat(getComputedStyle(old).opacity)},{opacity:0}],{duration,easing:'ease-in-out',fill:'forwards'})
    setTimeout(()=>old.remove(),duration+30)
  }
  if(!html)return
  const layer=document.createElement('div')
  layer.className='layer'
  layer.innerHTML=html
  el.append(layer)
  layer.animate([{opacity:0},{opacity:1}],{duration,easing:'ease-in-out',fill:'forwards'})
}
function select(el,entries,val){
  const html=entries.map(([k,v])=>`<option value="${esc(k)}">${esc(v)}</option>`).join('')
  if(el.list!==html){el.innerHTML=html;el.list=html}
  el.value=val
}
let writes=Promise.resolve(),pending=0,queuedScene=null
function publish(reset=false){
  update(reset)
  if(!active||!sourceReady||$('take').disabled)return
  const args={...active,duration:+$('speed').value,follow:!match}
  pending++
  writes=writes.then(()=>post('cue',args)).catch(e=>message(e.message)).finally(()=>{pending--})
}
function receive(c){
  if(!c||pending)return
  scene=queuedScene||c.scene;part=c.part;match=c.follow?'':c.match;number=c.number
  $('layout').value=c.layout;$('speed').value=c.duration
}
function update(reset=false){
  if(!snap)return
  const {live,boards,preview:key}=snap,pg=boards[live?.key]
  paint($('pg'),pg?.data,live,live?.duration||450)
  if(output)return
  const ctx=boards[key],b=ctx?.data
  const selected=$('source').value==='demo'?'demo':$('source').value+'/'+$('event').value
  const valid=sourceReady&&selected===key
  if(previous!==key){previous=key;match='';number=0;reset=true;receive(snap.cue)}
  const on=!!live
  $('connection').textContent=online?`输出连接　${snap.outputs}`:'服务已断开'
  $('connection').classList.toggle('error',!online)
  $('lamp').textContent=on?'●　播出　PGM':'○　待机　PGM'
  $('pg').parentElement.classList.toggle('live',on)
  $('pgTitle').textContent=on?scenes[live.scene]+'　/　'+pg.data.title:'透明输出'
  $('onair').textContent=on?(pg.issue?'数据中断 · 暂时保留上一帧':label(pg.data,pg.data.games.find(g=>g.id===live.match))):'暂无播出'
  $('onair').classList.toggle('error',!!pg?.issue)
  $('clear').disabled=!online||!on
  $('take').disabled=!online||!valid||!b||!!ctx?.issue||busy
  $('feed').classList.toggle('error',!!ctx?.issue||!valid)
  $('feed').textContent=!valid?'等待连接所选赛事':ctx?.issue||(key==='demo'?'模拟演练 · 使用内置数据':ctx?'已同步　'+new Date(ctx.when).toLocaleTimeString('zh-CN',{hour12:false}):'正在同步…')
  $('layoutField').hidden=scene!=='hud'
  $('onDeck').textContent=scene!=='hud'?'选择仅影响预览，播出后锁定对局并同步公开数据':$('layout').value==='frame'?'OBS 游戏源设为 1600 × 900，左上角坐标 (160, 0)':'游戏源可铺满画布，底栏会覆盖下方 180 像素'
  $('pvTitle').textContent=scenes[scene]+'　/　'+(valid&&b?b.title:'未连接')
  for(const el of $('scenes').children){
    el.classList.toggle('current',el.dataset.scene===scene)
    el.classList.toggle('air',el.dataset.scene===live?.scene)
  }
  if(!b||!valid){paint($('pv'));$('pages').hidden=true;select($('match'),[],'');select($('game'),[],'');return}
  if(!b.games.some(g=>g.id===match))match=''
  const id=match||choose(b)
  const list=b.reports.filter(g=>g.matchId===id)
  if(!list.some(g=>g.number===number))number=0
  select($('match'),[['',(b.featured?'跟随平台':'自动选择')+' · '+label(b,b.games.find(g=>g.id===choose(b)))],...b.games.map(g=>[g.id,label(b,g)])],match)
  select($('game'),[[0,'最新一局'],...list.map(g=>[g.number,'第 '+g.number+' 局'])],number)
  $('game').disabled=['bracket','overview'].includes(scene)||!list.length
  active={match:id,key,scene,number,part,layout:$('layout').value}
  if(reset||active.match!==update.lastMatch)part=focusPage(b,active)
  update.lastMatch=id
  const total=pages(b,active)
  active.part=part=Math.min(part,total-1)
  $('pages').hidden=total<=1
  $('page').textContent=(part+1)+' / '+total
  $('prev').disabled=!part;$('next').disabled=part+1>=total
  paint($('pv'),b,active)
}
async function post(action,args={}){
  const res=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...args,action})})
  if(!res.ok)throw Error(await res.text())
}
async function source(prefer){
  const src=$('source').value,seq=++request
  sourceReady=false;update()
  $('event').disabled=true;select($('event'),[['','读取中…']],'')
  try{
    let key='demo'
    if(src==='demo')select($('event'),[['','木叶杯 · 巅峰邀请赛']],'')
    else{
      const res=await fetch('/events/'+src)
      if(res.status===409)throw Error('请在程序目录创建 cloud.txt，写入平台 HTTPS 地址并重启导播台')
      if(!res.ok)throw Error('平台连接失败，请检查网络后刷新')
      const list=await res.json()
      if(seq!==request)return
      if(!list.length)throw Error('该平台暂无公开赛事')
      const slug=list.find(x=>x.slug===prefer)?.slug||list[0].slug
      select($('event'),list.map(e=>[e.slug,e.title]),slug)
      $('event').disabled=false
      key=src+'/'+slug
    }
    if(seq!==request)return
    if(key!==snap?.preview||prefer!==undefined)await post('source',{key})
    if(seq===request)sourceReady=true
  }catch(e){
    if(seq===request){select($('event'),[['','无法获取赛事']],'');message(e.message)}
  }
  if(sourceReady)receive(snap.cue)
  if(queuedScene&&sourceReady){
    scene=queuedScene;queuedScene=null
    publish(true)
  }else update(false)
}
async function take(){
  if($('take').disabled)return
  busy=true;update()
  const shot={...active,duration:+$('speed').value,revision:snap.revision}
  try{await writes;await post('take',shot)}
  catch(e){message(e.message)}
  finally{busy=false;update()}
}
function init(){
  document.body.append($('desk').content.cloneNode(true))
  const paths=['M3 3h6v5H3z M3 16h6v5H3z M15 9h6v6h-6z M9 5h3v14H9 M12 12h3','M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M6 6l12 12','M12 2 21 6v6q-1 7-9 10-8-3-9-10V6Z M8 11l3 3 5-5','M2 4h20v16H2z M2 15h20 M10 15v5 M14 15v5','M2 4h5v5H2zM17 4h5v5h-5zM9 15h6v5H9zM4 9v3h16V9M12 12v3']
  $('scenes').innerHTML=Object.entries(scenes).map(([k,v],i)=>`<button data-scene="${k}"><i>0${i+1}</i><svg viewBox="0 0 24 24"><path d="${paths[i]}"/></svg><b>${v}</b><small>${['BRACKET','BAN','LINEUP','IN GAME','OVERVIEW'][i]}</small></button>`).join('')
  for(const el of $('scenes').children)el.onclick=()=>{scene=el.dataset.scene;if(!sourceReady)queuedScene=scene;publish(true);el.blur()}
  $('layout').onchange=$('speed').onchange=()=>publish()
  $('float').onclick=()=>post('float').catch(e=>message(e.message))
  $('source').onchange=()=>source()
  $('event').onchange=$('reload').onclick=()=>source($('event').value)
  $('match').onchange=()=>{match=$('match').value;number=0;publish(true)}
  $('game').onchange=()=>{number=+$('game').value;publish(true)}
  $('prev').onclick=()=>{part--;publish()}
  $('next').onclick=()=>{part++;publish()}
  $('take').onclick=take
  $('clear').onclick=()=>post('clear').catch(e=>message(e.message))
  $('copy').onclick=()=>navigator.clipboard.writeText(location.origin+'/out').then(()=>message('已复制 OBS 浏览器源地址')).catch(()=>message('请复制底部的浏览器源地址'))
  for(const el of document.querySelectorAll('select'))el.addEventListener('change',()=>el.blur())
  document.addEventListener('click',e=>e.target.closest('button')?.blur())
  window.onkeydown=e=>{
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('select,input'))return
    if(e.code==='Space'){e.preventDefault();if(!e.target.matches('button,a'))take()}
    else if(/^[1-5]$/.test(e.key))$('scenes').children[+e.key-1].click()
  }
  const tick=()=>document.querySelector('time').textContent=new Date().toLocaleTimeString('zh-CN',{hour12:false})
  tick();setInterval(tick,1000)
  observer.observe($('pv'))
  $('take').disabled=$('clear').disabled=true
}
if(output)document.body.innerHTML='<div id="pg"></div>'
else init()
observer.observe($('pg'))
const stream=new EventSource(output?'/program':'/stream')
let disconnected
stream.onmessage=e=>{
  const first=!snap,prior=snap?.token
  online=true;clearTimeout(disconnected);disconnected=null
  snap=JSON.parse(e.data)
  if(!output&&prior!==snap.token)receive(snap.cue)
  if(first&&!output){
    const [src,slug]=snap.preview.split('/')
    $('source').value=src;source(slug)
  }
  update()
}
stream.onerror=()=>{
  online=false
  if(output){disconnected??=setTimeout(()=>paint($('pg')),5000)}
  else update()
}
