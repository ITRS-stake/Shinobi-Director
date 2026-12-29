import test from 'node:test'
import assert from 'node:assert/strict'
import {cloudOrigin} from '../feed.mjs'

test('cloud source is opt-in and limited to HTTPS origins',()=>{
  for(const url of [undefined, '', 'http://example.org','https://a:b@example.org','https://example.org?token=abc','https://example.org/events/x','https://example.org#fragment','https://bad\\name','https://bad host']){
    assert.equal(cloudOrigin(url),'')
  }
  assert.equal(cloudOrigin(' https://example.org:8443/\n'),'https://example.org:8443')
})
