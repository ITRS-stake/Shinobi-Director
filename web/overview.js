const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const num=n=>String(Number(n)).padStart(2,'0')
const WIDTH=1840,HEIGHT=864
const half=(b,g,k)=>esc(b.names[g[k]]||(g.state==='completed'?'轮空':'待定'))
const trophy='<svg class="ov-cup" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8H48V21C48 33 41 42 32 42S16 33 16 21ZM16 14H6Q6 31 19 31M48 14H58Q58 31 45 31M32 42V53M22 56H42"/><path fill="currentColor" stroke="none" d="M32 14L39 23L32 32L25 23Z"/></svg>'

function game(b,o,g){
  const side=k=>`<div class="ov-side${g.winner&&g.winner===g[k]?' ov-won':''}${!g[k]?' ov-empty':''}"><span>${half(b,g,k)}</span><b>${esc(g[k+'Score']??'–')}</b></div>`
  return `<div class="ov-game${g.id===o.match?' ov-current':''}" data-position="${num(g.position)}">
    <small>${num(g.position)}</small>${side('home')}${side('away')}
  </div>`
}

function elimination(b,o,rounds){
  // Split each round into its two feeder halves, with the final at the center.
  const last=rounds.length-1
  const gap=[0,72,56,36,26,18][last]??12
  const width=Math.floor(Math.min(420,(WIDTH-2*last*gap)/(2*last+1)))
  const step=width+gap
  const font=Math.min(32,Math.floor(width/8))
  const cols=[],lines=[]
  for(const [i,games] of rounds.entries()){
    const final=i===last
    const count=final?1:Math.ceil(games.length/2)
    const cell=HEIGHT/count
    const size=Math.min(final?font+3:font,Math.floor(cell*.34))
    const height=Math.min(Math.floor(cell-6),Math.round(size*(final?4.6:4)))
    const round=Number(games[0].round)
    const title=['决赛','半决赛','八强赛'][last-i]||`第 ${round} 轮`
    for(const sign of final?[0]:[-1,1]){
      const group=final?games:sign===1?games.slice(count):games.slice(0,count)
      const x=WIDTH/2+sign*(last-i)*step-width/2
      const label=`<div class="ov-round">${title}</div>`
      const nodes=group.map((g,j)=>{
        const bronze=final&&g.position===2
        const y=bronze?HEIGHT-105:(j+.5)*cell
        if(!final){
          const from=x+(sign===1?0:width)
          const targetY=i===last-1?HEIGHT/2:(Math.floor(j/2)*2+1)*cell
          lines.push(`<path class="ov-link${g.id===o.match?' ov-active':''}" d="M${from} ${y}h${-sign*gap/2}V${targetY}h${-sign*gap/2}"/>`)
        }
        const winner=final&&!bronze&&g.winner&&b.names[g.winner]
        return `<div class="ov-slot" style="top:${y-height/2}px;height:${height}px">
          ${bronze?'<div class="ov-round ov-bronze">季军赛</div>':final?trophy:''}${game(b,o,g)}
          ${winner?`<div class="ov-champion">冠军<b>${esc(winner)}</b></div>`:''}
        </div>`
      }).join('')
      cols.push(`<div class="ov-column${final?' ov-final':''}" style="left:${x}px;width:${width}px;font-size:${size}px">${label}${nodes}</div>`)
    }
  }
  return `<div class="ov-chart"><svg class="ov-lines" width="${WIDTH}" height="${HEIGHT}" aria-hidden="true">${lines.join('')}</svg>${cols.join('')}</div>`
}

function swiss(b,o,rounds){
  // Each column represents a published Swiss round. Dense rounds use a single line per match.
  const rows=Math.max(...rounds.map(r=>r.length))
  const gap=rounds.length>14?4:12
  const width=Math.min(560,Math.floor((WIDTH+gap)/rounds.length)-gap)
  const compact=rows>16&&width>=156
  const height=Math.min(132,Math.floor(HEIGHT/rows))
  const size=Math.max(10,Math.min(32,Math.floor(width/(compact?12:7)),Math.floor((height-3)*(compact ? 0.78 : 0.45))))
  const cols=rounds.map(games=>{
    const r=Number(games[0].round)
    const title=width<110?num(r):`第 ${r} 轮`
    return `<div class="ov-swiss-col" style="width:${width}px"><div class="ov-round">${title}</div>${games.map(g=>game(b,o,g)).join('')}</div>`
  })
  return `<div class="ov-chart ov-swiss${compact?' ov-flat':''}${width<110?' ov-dense':''}" style="font-size:${size}px;gap:${gap}px;--row:${height}px">${cols.join('')}</div>`
}

function feature(b,g){
  if(!g)return ''
  const score=g.homeScore==null||g.awayScore==null?'VS':esc(g.homeScore)+' : '+esc(g.awayScore)
  return `<div class="ov-feature">
    <div class="ov-badge">当前对局<small>R${num(g.round)} · M${num(g.position)}${g.bestOf?'　BO'+Number(g.bestOf):''}</small></div>
    <strong>${half(b,g,'home')}</strong><b>${score}</b><strong>${half(b,g,'away')}</strong>
  </div>`
}

export function overview(b,o){
  const groups=new Map()
  for(const g of b.games){
    if(!groups.has(g.round))groups.set(g.round,[])
    groups.get(g.round).push(g)
  }
  const rounds=[...groups.keys()].sort((a,c)=>a-c).map(k=>groups.get(k).sort((a,c)=>a.position-c.position))
  const finished=b.games.filter(g=>g.state==='completed').length
  const stage=!rounds.length?'<div class="ov-wait">等待生成对阵表</div>':b.swiss?swiss(b,o,rounds):elimination(b,o,rounds)
  return `<div class="ov-top">
      <img src="/logo.svg" alt=""><div class="ov-title"><b>全局赛程</b><small>${b.swiss?'瑞士轮':'单败淘汰'}　/　${rounds.length} 轮</small></div>
      <div class="ov-event">${esc(b.title)}</div>${feature(b,b.games.find(g=>g.id===o.match))}
    </div>
    ${stage}
    <div class="ov-foot">
      <b>${o.key==='demo'?'模拟演练　/　DEMO':'忍界导播台　/　SHINOBI'}</b>
      <div class="ov-guide"><i></i>当前对局<span>◆</span>胜方</div>
      <div>已完成　<strong>${finished}</strong> / ${b.games.length} 场</div>
    </div>`
}
