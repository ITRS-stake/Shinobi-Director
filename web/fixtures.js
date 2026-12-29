export const privateBansPerPage=5
export const scenes={bracket:'分区赛程',ban:'禁用忍者',pick:'出战阵容',hud:'直播底栏',overview:'全局赛程'}
export function medal(b,g){
  if(!g||b.swiss||g.round!==Math.max(...b.games.map(m=>m.round)))return ''
  return g.position===2?'季军赛':'决赛'
}
export function choose(b){
  return (b.games.find(g=>g.id===b.featured)||b.games.find(g=>['banning','picking','playing'].includes(g.state))||b.games.find(g=>g.home&&g.away&&g.state==='ready')||b.games.find(g=>g.home&&g.away&&medal(b,g)==='决赛')||b.games.filter(g=>g.home&&g.away).at(-1)||b.games[0])?.id||''
}
export function report(b,o){
  const list=b.reports.filter(r=>r.matchId===o.match)
  return o.number?list.find(r=>r.number===o.number):list.at(-1)
}
export function columns(b){
  const rounds=Array.from(new Set(b.games.map(g=>g.round))).sort((a,c)=>a-c)
  const groups=[]
  if(b.swiss){
    for(const r of rounds){
      const matches=b.games.filter(g=>g.round===r)
      for(let i=0;i<matches.length;i+=12)groups.push([0,4,8].map(j=>matches.slice(i+j,i+j+4)).filter(a=>a.length))
    }
  }else{
    for(let i=0;i<rounds.length;i++){
      const first=b.games.filter(g=>g.round===rounds[i])
      for(let j=0;j<first.length;j+=4){
        groups.push(rounds.slice(i,i+3).map((r,d)=>b.games.filter(g=>g.round===r).slice(j/(2**d),r===rounds.at(-1)?undefined:(j+4)/(2**d))).filter(a=>a.length))
      }
      if(rounds.length-i<=3)break
    }
  }
  return groups
}
export function pages(b,o){
  if(o.scene==='bracket')return Math.max(1,columns(b).length)
  const r=report(b,o)
  if(o.scene==='ban')return Math.max(1,Math.ceil(b.bans.length/8),Math.ceil((r?.home.bans.length||0)/privateBansPerPage),Math.ceil((r?.away.bans.length||0)/privateBansPerPage))
  return 1
}
export function focusPage(b,o){
  if(o.scene!=='bracket')return 0
  const all=columns(b)
  const last=all.findLastIndex(group=>group.flat().some(g=>g.id===o.match))
  return Math.max(last,0)
}
