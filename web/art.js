import {overview} from './overview.js'
import {medal,scenes,report,pages,columns,privateBansPerPage} from './fixtures.js'
export {scenes,choose,report,pages,focusPage} from './fixtures.js'
const library=await (await fetch('/items.json')).json()
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const num=n=>String(n).padStart(2,'0')
const seat=(b,g,k)=>b.names[g?.[k]]||(g?.state==='completed'?'轮空':'待定')
export const label=(b,g)=>g?`${medal(b,g)||`R${g.round} · ${num(g.position)}`}　${seat(b,g,'home')} vs ${seat(b,g,'away')}`:'等待赛程'
function art(name,kind='ninjas',key){
  const item=name?.split(' · ').at(-1)||''
  const [id,rank]=Object.hasOwn(library[kind],item)?library[kind][item]:[]
  const pic=key||id
  return `<div class="portrait">${pic?`<img src="/catalog/${kind}/${pic}.webp" alt="">`:`<span>${esc(Array.from(item)[0]||'—')}</span>`}${rank?`<img class="grade" src="/grades/${rank}.webp" alt="">`:''}</div>`
}
function mountain(seed,y,height){
  let path='M0 1080'
  for(let x=0;x<=1920;x+=8){
    const n=x/180+seed
    const amp=.45*Math.sin(n*1.7)+.18*Math.cos(n*3.6)+.13*Math.sin(n*7)+.08*Math.sin(n*12.1)+.045*Math.sin(n*45)+.02*Math.cos(n*62)
    path+='L'+x+' '+Math.round(y+height*amp)
  }
  return path+'V1080Z'
}
const backdrop=`<svg class="land" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
<circle cx="1510" cy="315" r="260" fill="#f26538" opacity=".36"/><circle cx="1510" cy="315" r="276" fill="none" stroke="#ff9962" opacity=".4" stroke-width="2"/>
<path d="${mountain(3,515,375)}" fill="#292635" opacity=".84"/>
<path d="${mountain(4,650,315)}" fill="#1e202b"/><path d="${mountain(9,819,292)}" fill="#121722"/>
<path d="${mountain(7,987,159)}" fill="#0c1019"/></svg>`
function bracket(b,o,part){
  const group=columns(b)[part]
  if(!group)return '<div class="waiting">等待生成对阵表</div>'
  const max=Math.max(...b.games.map(g=>g.round))
  return `<div class="tree ${b.swiss?'swiss':''}">${group.map((col,i)=>{
    const round=col[0].round
    const title=b.swiss?'瑞士轮':max===round?(col.length>1?'决赛 / 季军赛':'决赛'):max===round+1?'半决赛':max===round+2?'四分之一决赛':'淘汰赛'
    return `<section><h3>R${num(round)}　${title}</h3><div class="nodes">${col.map(g=>`<div class="node${medal(b,g)==='季军赛'?' bronze':''}"><div class="pair ${g.id===o.match?'hot':''}"><em>${medal(b,g)||(g.id===o.match?'当前':'#'+num(g.position))}</em>${['home','away'].map(k=>`<div class="${g.winner&&g.winner===g[k]?'won':''}"><span>${esc(seat(b,g,k))}</span><b>${g[k+'Score']??'–'}</b></div>`).join('')}</div></div>`).join('')}</div></section>`
  }).join('')}</div>`
}
function card(name,detail,key){
  return `<div class="fighter">${art(name,'ninjas',key)}<strong>${esc(name?.split(' · ').at(-1)||'待公布')}</strong>${detail?`<small>${detail}</small>`:''}</div>`
}
function bans(b,r,part){
  const pub=b.bans.slice(part*8,part*8+8)
  const pool=pub.length?pub.map(x=>card(x.name,'#'+x.rank+'　'+(x.drawn?'抽签':x.runoff!=null?'复投 '+x.runoff+' 票':x.votes+' 票'),x.key)).join(''):(part?'本页无更多公 BAN':'暂无已公布的公 BAN')
  return `<div class="pool"><h3>公共禁用　/　GLOBAL BAN</h3><div class="row">${pool}</div></div><div class="duo private">${['home','away'].map(k=>{
    const slice=r?.[k].bans.slice(part*privateBansPerPage,(part+1)*privateBansPerPage)
    return `<section><h3>${k==='home'?'红方':'蓝方'}私 BAN　·　双方禁用</h3><div class="row">${slice?.length?slice.map(n=>card(n)).join(''):part?'本页无更多私 BAN':'暂无已公布的私 BAN'}</div></section>`
  }).join('')}</div>`
}
const slots=[0,1,2]
const visible=s=>s&&(s.lineup.length||s.summons.some(Boolean)||s.timedOut)
function displayName(name){
  return esc(name?.split(' · ').at(-1)||'—')
}
function unitLabel(name){
  const text=name?.split(' · ').at(-1)||'—'
  const parts=text.match(/^(.+?)(\[[^\]]+\])$/)
  if(!parts)return `<strong>${esc(text)}</strong>`
  return `<strong class="variant${parts[1].length>9?' wide':''}"><span>${esc(parts[1])}</span><small>${esc(parts[2])}</small></strong>`
}
function playerCards(side){
  if(!visible(side))return '<div class="waiting">等待阵容公布</div>'
  const picks=slots.map(i=>{
    const p=side.lineup[i]
    return `<article>
      <div class="face">${art(p?.name)}<i>${num(i+1)}</i></div>
      <div class="unit-name">${unitLabel(p?.name)}</div>
      <div class="seal">${art(p?.scroll,'scrolls')}<div><small>秘卷</small><b>${esc(p?.scroll||'—')}</b></div></div>
    </article>`
  }).join('')
  const summons=slots.map(i=>`<div>${art(side.summons[i],'summons')}${unitLabel(side.summons[i])}</div>`).join('')
  return `<div class="units">${picks}</div><div class="pacts"><span>通灵</span>${summons}</div>${side.timedOut?'<aside>选人超时</aside>':''}`
}
function lineup(r){
  return `<div class="duo lineup"><section class="home">${playerCards(r?.home)}</section><section class="away">${playerCards(r?.away)}</section></div>`
}
function score(g){
  if(g?.homeScore!=null&&g?.awayScore!=null)return [g.homeScore,g.awayScore]
  return g?.home&&g.away&&['playing','picking','banning'].includes(g.state)?[0,0]:null
}
function hudTeam(b,g,r,k){
  const s=r?.[k]
  const title=esc(seat(b,g,k))
  if(!visible(s))return `<section class="team ${k}"><div class="pending"><b>${title}</b><span>等待阵容公布</span></div></section>`
  const units=slots.map(i=>{
    const p=s.lineup[i]
    return `<div class="duelist" aria-label="${displayName(p?.name)} · ${esc(p?.scroll||'—')}">${art(p?.name)}${art(p?.scroll,'scrolls')}</div>`
  }).join('')
  const summons=slots.map(i=>art(s.summons[i],'summons')).join('')
  return `<section class="team ${k}">
    <div class="hud-pacts"><div>通灵</div><div>${summons}</div></div>
    <div class="hud-units"><div><b>${title}</b>${s.timedOut?'<span>选人超时</span>':''}</div><div>${units}</div></div>
  </section>`
}
function hud(b,g,r,o){
  const frame=o.layout!=='strip'
  const points=score(g)
  const sides=frame?['home','away'].map(k=>`<div class="wing ${k}"><div class="crest"><img src="/logo.svg"></div></div>`).join(''):''
  const format=g?.bestOf?'BO'+g.bestOf:''
  const round=medal(b,g)||(g?'R'+num(g.round)+'　M'+num(g.position):'')
  return `<div class="canvas hud ${frame?'frame':'strip'}">
    ${sides}
    <div class="ribbon">
      ${hudTeam(b,g,r,'home')}
      <div class="match-score">
        <small>${o.key==='demo'?'DEMO':round}</small>
        <div>${points?`<strong>${points[0]}</strong><span>:</span><strong>${points[1]}</strong>`:'VS'}</div>
        <b>${format}${r?`　第 ${r.number} 局`:g?'':'等待对局'}</b>
      </div>
      ${hudTeam(b,g,r,'away')}
    </div></div>`
}
export function render(b,o){
  if(!b||!o)return ''
  const g=b.games.find(g=>g.id===o.match),r=report(b,o)
  if(o.scene==='hud')return hud(b,g,r,o)
  if(o.scene==='overview')return `<div class="canvas bracket overview">${backdrop}${overview(b,o)}</div>`
  const total=pages(b,o),part=Math.min(o.part,total-1)
  const en={bracket:b.swiss?'SWISS STAGE':'TOURNAMENT BRACKET',ban:'BAN PHASE',pick:'TEAM LINEUP'}
  const stage=o.scene==='bracket'?bracket(b,o,part):o.scene==='ban'?bans(b,r,part):lineup(r)
  return `<div class="canvas ${o.scene}">${backdrop}
    <header><img src="/logo.svg"><div><small>${en[o.scene]}</small><b>${scenes[o.scene]}</b></div><span>${esc(b.title)}</span></header>
    <div class="score"><strong>${esc(seat(b,g,'home'))}</strong><b>${score(g)?.join(' : ')||'VS'}</b><strong>${esc(seat(b,g,'away'))}</strong></div>
    <div class="stage">${stage}</div>
    <footer><b>${o.key==='demo'?'模拟演练　/　DEMO':'忍界导播台　/　SHINOBI'}</b><span>${g?`${medal(b,g)||`第 ${g.round} 轮　·　第 ${g.position} 场`}　${g.bestOf?'BO'+g.bestOf:''}${r&&o.scene!=='bracket'?'　/　第 '+r.number+' 局':''}`:'等待对局'}</span><b>${total>1?num(part+1)+' / '+num(total):'◆　◆　◆'}</b></footer></div>`
}
