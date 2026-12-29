import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {parseBoard,validKey,page,listEvents} from '../feed.mjs'
import {demo} from '../demo.mjs'
const fetchBefore=global.fetch
global.fetch=async()=>({json:async()=>JSON.parse(readFileSync(new URL('../web/items.json',import.meta.url)))})
const {render,pages,focusPage,choose}=await import('../web/art.js')
global.fetch=fetchBefore
function html(b){
  const bracket={...b,names:'$Qab',title:'<script>test</script>'}
  const s='ab:'+JSON.stringify(Object.entries(b.names))+'\n9:'+JSON.stringify([['$','$L1',null,bracket],{results:b.bans.map(x=>({name:x.name,voteCount:x.votes,rank:x.rank}))}])+'\n'
  return [s.slice(0,42),s.slice(42)].map(chunk=>'<script>self.__next_f.push('+JSON.stringify([1,chunk])+')</script>').join('')
}
const opt={match:demo.featured,key:'demo',number:0,part:0}
test('独立数据分片、昵称和已公布的局次',()=>{
  const b=parseBoard(html(demo))
  assert.deepEqual(b.names,demo.names)
  assert.equal(choose(b),demo.featured)
  assert.equal(b.bans.length,4)
  assert.equal(b.reports[1].away.lineup.length,3)
  assert.equal(b.reports[1].home.summons.length,3)
  const scene=render(b,{...opt,scene:'pick'})
  assert(!scene.includes('<script>'))
  assert(scene.includes('&lt;script&gt;'))
  assert(scene.includes('/catalog/summons/')&&scene.includes('/catalog/scrolls/'))
  assert.throws(()=>parseBoard('<html>broken</html>'))
})
for(const scene of ['pick','hud']){
  test(scene+' 同屏呈现双方忍者、各自秘卷和通灵',()=>{
    const b=structuredClone(demo)
    const full=render(b,{...opt,scene})
    for(const kind of ['ninjas','scrolls','summons']){
      assert.equal(full.split('/catalog/'+kind+'/').length-1,6,kind)
    }
    assert(full.includes(b.names.a)&&full.includes(b.names.d))
    b.reports.at(-1).away={bans:[],lineup:[],summons:[]}
    const partial=render(b,{...opt,scene})
    for(const kind of ['ninjas','scrolls','summons']){
      assert.equal(partial.split('/catalog/'+kind+'/').length-1,3,kind)
    }
  })
}
test('未公布时不引用上一局阵容、显式回看与时装映射',()=>{
  const b=structuredClone(demo)
  const blank={bans:[],lineup:[],summons:[]}
  b.reports.push({number:3,matchId:demo.featured,home:blank,away:blank})
  b.reports[0].home.lineup[0].name='漩涡鸣人 · 漩涡鸣人[暖阳悠憩]'
  for(const scene of ['pick','hud']){
    const current=render(b,{...opt,scene})
    assert.match(current,/等待|待公布|未公布|未公开/)
    assert(!current.includes('/catalog/'))
    assert(render(b,{...opt,scene,number:1}).includes('/catalog/ninjas/90540.webp'))
    assert(!render(b,{...opt,scene,match:'m5'}).includes('/catalog/'))
  }
})
test('64 人赛程每场都能定位，瑞士轮不绘制淘汰连线',()=>{
  const b=structuredClone(demo)
  b.games=[]
  for(let r=1;r<=6;r++)for(let i=1;i<=64/(2**r);i++)b.games.push({id:r+'-'+i,round:r,position:i,home:'a',away:'b'})
  for(const swiss of [true,false]){
    b.swiss=swiss
    for(const g of b.games){
      const o={...opt,match:g.id,scene:'bracket'}
      o.part=focusPage(b,o)
      assert(o.part<pages(b,o))
      const scene=render(b,o)
      assert.equal(scene.match(/pair hot/g)?.length,1)
      assert.equal(scene.includes('tree swiss'),swiss)
    }
  }
})
test('每方五个私 BAN 同屏，第六个从第二页开始',()=>{
  const b=structuredClone(demo)
  const o={...opt,scene:'ban'}
  assert.equal(pages(b,o),1)
  for(const side of ['home','away']){
    const list=b.reports.at(-1)[side].bans
    assert.equal(list.length,5)
    assert(list.every(name=>render(b,o).includes(name)))
    list.push('extra-'+side)
    assert.equal(pages(b,o),2)
    assert(!render(b,o).includes('extra-'+side))
    const next=render(b,{...o,part:1})
    assert(next.includes('extra-'+side))
    assert(!next.includes(list[4]))
  }
})
test('64 个私 BAN、跨页公 BAN 与同名图鉴',()=>{
  const b=structuredClone(demo)
  b.reports.at(-1).home.bans=Array.from({length:64},(_,i)=>'角色'+i)
  b.bans=Array(10).fill({name:'佩恩[畜生道]',key:'90466',rank:1,votes:1})
  const o={...opt,scene:'ban'}
  assert.equal(pages(b,o),13)
  assert(render(b,{...o,part:12}).includes('角色63'))
  assert(render(b,{...o,part:1}).includes('90466.webp'))
})
test('只读固定平台',async()=>{
  assert.equal(validKey('cloud/../admin'),false)
  assert.equal(validKey('local/demo'),true)
  await assert.rejects(page('http://elsewhere.test'))
  assert.deepEqual(listEvents('<a href="/events/abc-2"><strong>A &amp; B</strong></a>'),[{slug:'abc-2',title:'A & B'}])
})
