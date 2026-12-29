// Adapter for v0.3.0 public event pages. Parse only JSON records, never execute page code.
import {readFileSync} from 'node:fs'
export function cloudOrigin(value){
  const raw=value?.trim()
  if(!raw||!/^https:\/\/[^\s\\/?#@]+\/?$/i.test(raw))return ''
  try{return new URL(raw).origin}catch{return ''}
}
function readCloud(){
  if(process.env.DIRECTOR_CLOUD_URL!==undefined)return process.env.DIRECTOR_CLOUD_URL
  try{return readFileSync(new URL('./cloud.txt',import.meta.url),'utf8')}catch{return ''}
}
export const hosts={local:'http://127.0.0.1:13222',cloud:cloudOrigin(readCloud())}
export const validSlug=s=>typeof s==='string'&&/^[a-z0-9_-]{1,128}$/i.test(s)
export const validKey=k=> k==='demo'||(typeof k==='string'&&/^(local|cloud)\/[a-z0-9_-]{1,128}$/i.test(k))
const clean=x=>typeof x==='string'?x.trim().slice(0,128):''
const decode=x=>x.replace(/&(amp|quot|lt|gt|#x27|#39);/g,(_,k)=>({amp:'&',quot:'"',lt:'<',gt:'>','#x27':"'",'#39':"'"}[k]))
export function listEvents(html){
  return [...html.matchAll(/<a [^>]*href="\/events\/([\w-]+)"[^>]*>(.*?)<\/a>/gs)].map(([,slug,body])=>({
    slug,title:decode(body.match(/<strong>([^<]+)<\/strong>/)?.[1]||slug)
  })).filter(e=>validSlug(e.slug))
}
function records(html){
  const rows=new Map()
  const data=[...html.matchAll(/<script[^>]*>self\.__next_f\.push\((.*?)\)<\/script>/gs)].map(m=>JSON.parse(m[1])).filter(a=>a[0]===1).map(a=>a[1]).join('')
  for(const line of data.split('\n')){
    const m=line.match(/^([a-f0-9]+):([\[{].*)$/)
    if(m)try{rows.set(m[1],JSON.parse(m[2]))}catch{}
  }
  return rows
}
export function parseBoard(html){
  const rows=records(html)
  let bracket,results,title
  function walk(o){
    if(!o||typeof o!=='object')return
    if(o[1]==='h1'&&typeof o[3]?.children==='string')title=o[3].children
    if(o.games&&o.names&&o.reports&&'swiss' in o)bracket=o
    if(Array.isArray(o.results))results=o.results
    for(const child of Object.values(o))walk(child)
  }
  for(const row of rows.values())walk(row)
  if(!bracket&&!results)throw Error('公开页格式不兼容，请检查平台版本')
  function ref(v){
    const id=typeof v==='string'&&v.match(/^\$Q?([0-9a-f]+)$/)?.[1]
    if(id&&!rows.has(id))throw Error('赛程数据不完整')
    return id?rows.get(id):v
  }
  const label=v=>clean(ref(v)).replace(/^\$\$/,'$')
  const b=bracket||{games:[],names:[],reports:[],title:title||decode(html.match(/<h1>([^<]*)<\/h1>/)?.[1]||'赛事')}
  const arr=v=>{const a=ref(v);if(!Array.isArray(a))throw Error('公开数据格式不兼容');return a.map(ref)}
  const names=Object.fromEntries(arr(b.names).map(([id,n])=>[clean(id),label(n)]))
  const games=arr(b.games).map(g=>({
    id:clean(g.id),round:+g.round,position:+g.position,state:clean(g.state),bestOf:+g.bestOf,
    home:clean(g.home),away:clean(g.away),winner:clean(g.winner),
    homeScore:g.homeScore==null?null:+g.homeScore,awayScore:g.awayScore==null?null:+g.awayScore
  }))
  function side(value){
    const s=ref(value)
    return {bans:arr(s.bans).map(label),lineup:arr(s.lineup).map(p=>({name:label(p.name),scroll:label(p.scroll)})),summons:arr(s.summons).map(label),timedOut:!!s.timedOut}
  }
  const reports=arr(b.reports).map(r=>({matchId:clean(r.matchId),number:+r.number,home:side(r.home),away:side(r.away),winner:clean(r.winner)}))
  const bans=arr(results||[]).map(x=>({name:label(x.name),key:clean(x.sourceKey).match(/^(\d{5})_headshot$/)?.[1],votes:+x.voteCount,runoff:x.runoffVotes==null?null:+x.runoffVotes,drawn:x.drawn===true,rank:+x.rank}))
  return {title:label(b.title),featured:clean(b.featured),swiss:!!b.swiss,games,reports,names,bans}
}
export async function page(source,slug){
  if(!Object.hasOwn(hosts,source)||!hosts[source]||(slug!==undefined&&!validSlug(slug)))throw Error('地址无效')
  const res=await fetch(hosts[source]+(slug?'/events/'+slug:'/'),{redirect:'error',signal:AbortSignal.timeout(5500)})
  if([401,403,404,410].includes(res.status))throw Object.assign(Error('赛事已不可见'),{hidden:true})
  if(!res.ok)throw Error('平台异常 '+res.status)
  const chunks=[]
  let size=0
  for await(const c of res.body){
    size+=c.length
    if(size>8e6)throw Error('赛事数据过大')
    chunks.push(c)
  }
  const html=Buffer.concat(chunks).toString()
  if(/NEXT_HTTP_ERROR_FALLBACK;404|<meta name="robots" content="noindex"/.test(html)&&!html.includes('event-title'))throw Object.assign(Error('赛事已不可见'),{hidden:true})
  return html
}
