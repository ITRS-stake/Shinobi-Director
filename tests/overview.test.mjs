import assert from 'node:assert/strict'
import test from 'node:test'
import {columns,medal,focusPage} from '../web/fixtures.js'
import {overview} from '../web/overview.js'
import {demo} from '../demo.mjs'

function board(size,swiss=false){
  const names={},games=[]
  for(let i=1;i<=size;i++)names[i]='选手'+i
  for(let round=1;round<=Math.log2(size);round++){
    const count=swiss?size/2:size/2**round
    for(let position=1;position<=count;position++){
      games.push({id:round+'-'+position,round,position,home:2*position-1,away:2*position,homeScore:0,awayScore:1,winner:2*position,state:'completed'})
    }
  }
  return {title:'全局赛程测试',games:games.reverse(),names,swiss}
}

for(const size of [8,16,32,64]){
  test(size+' 人淘汰赛完整呈现，双翼均可选中，决赛居中',()=>{
    const b=board(size)
    for(const match of ['1-1','1-'+size/2,Math.log2(size)+'-1']){
      const html=overview(b,{match})
      assert.equal(html.match(/class="ov-game/g)?.length,size-1)
      assert.equal(html.match(/class="ov-game ov-current"/g)?.length,1)
      assert.equal(html.match(/class="ov-link/g)?.length,size-2)
      assert.equal(html.match(/class="ov-column/g)?.length,2*Math.log2(size)-1)
      assert.match(html,/ov-champion">冠军<b>选手2/)
      assert.match(html,/ov-side ov-won"><span>选手2<\/span><b>1<\/b>/)
      assert(!html.includes('DEMO'))
    }
  })
  test(size+' 人季军赛在全局与分区中独立显示',()=>{
    const b=board(size)
    const third={...b.games[0],id:'bronze',position:2,home:3,away:4,winner:4}
    b.games.push(third)
    const opts={scene:'bracket',match:third.id}
    const html=overview(b,opts)
    assert.equal(html.match(/class="ov-game/g)?.length,size)
    assert.match(html,/季军赛/)
    assert.match(html,/ov-champion">冠军<b>选手2/)
    assert.equal(html.match(/ov-champion">/g)?.length,1)
    assert.equal(medal(b,third),'季军赛')
    assert.equal(medal({...b,swiss:true},third),'')
    assert.ok(columns(b)[focusPage(b,opts)].flat().includes(third))
  })
  test(size+' 人瑞士轮无淘汰连线，逐轮显示全部比赛',()=>{
    const b=board(size,true)
    const html=overview(b,{match:'2-3'})
    assert.equal(html.match(/class="ov-game/g)?.length,b.games.length)
    assert.equal(html.match(/class="ov-game ov-current"/g)?.length,1)
    assert.equal(html.match(/class="ov-swiss-col/g)?.length,Math.log2(size))
    assert.doesNotMatch(html,/ov-lines|ov-cup|ov-champion/)
  })
}
test('空赛事与文本转义、演练标记',()=>{
  const b=structuredClone(demo)
  b.title='<svg onload="x">'
  b.names.a='<script>alert()</script>'
  const html=overview(b,{key:'demo',match:b.featured})
  assert(!html.includes('<script>')&&!html.includes('onload="'))
  assert.match(html,/&lt;script&gt;/)
  assert.match(html,/模拟演练　\/　DEMO/)
  assert.match(html,/1 : 0/)
  const empty=overview({...b,games:[]},{})
  assert.match(empty,/等待生成对阵表/)
  assert.doesNotMatch(empty,/class="ov-game|NaN|undefined/)
})
