import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
const root='http://127.0.0.1:'+(process.env.DIRECTOR_TEST_PORT||13230)
const health=()=>fetch(root+'/health',{signal:AbortSignal.timeout(700)}).then(r=>r.text()).catch(()=>null)
assert.equal(await health(),null,'测试需要空闲端口')
const run=()=>spawn('./忍界导播台.exe',['--self-test'],{windowsHide:true})
const tray=run()
const exit=once(tray,'exit')
for(let i=0;i<32&&!await health();i++)await wait(300)
assert.equal(await health(),'shinobi-director-v1')
assert.equal(await (await fetch(root+'/version')).text(),'0.3.3')
assert.equal((await once(run(),'exit'))[0],0)
assert.equal(tray.exitCode,null)
assert.equal((await exit)[0],0)
assert.equal(await health(),null)
console.log('PASS startup, health, duplicate, exit')
