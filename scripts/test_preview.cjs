// Run with NODE_PATH pointing to the locked preview node_modules.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { front, validHost, diagnostics } = require('../skills/hmi-development/assets/gravure-integration/rt-loop/preview/preview.cjs');

function originalDemo() {
  class Peer extends EventEmitter {
    sent = [];
    send(data) { this.sent.push(JSON.parse(data)); }
    terminate() { this.closed = true; }
  }
  const browser = new Peer(), rt = new Peer();
  const nr = {oid:1000,sid:1}, flag = {oid:1000,sid:628};
  const expected = {name:'rt-app', target:'sim'};
  diagnostics(browser, {'rt_error.error_nr':nr,'rt_error.error_flag':flag},
    expected, class { constructor() { return rt; } });
  const receive = (msg_type,msg) => rt.emit('message',JSON.stringify({msg_type,msg}));
  const sample = results => receive('ReadObjectsResponse',{results});
  const version = (data=expected) => receive('VersionInfoResponse',{success:true,data});
  return {browser, rt, sample, version, results:[{id:nr,value:999},{id:flag,value:1}]};
}

test('original Demo empty startup frames wait for version and both points', () => {
  const {browser,rt,sample,version,results} = originalDemo();
  sample(results);
  assert.equal(browser.sent.length,0);
  version(); sample([]); sample([]);
  assert.equal(browser.sent.length,1);
  assert.ok(!rt.closed);
  sample(results);
  assert.deepEqual(browser.sent.at(-1).msg.results,results);
  sample([]);
  assert.ok(browser.closed && rt.closed);
  assert.equal(browser.sent.length,2);
});

test('empty polls cannot keep a session alive or bypass version and OD checks', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const a = originalDemo();
  a.version(); t.mock.timers.tick(3900); a.sample([]); t.mock.timers.tick(100);
  assert.ok(a.browser.closed && a.rt.closed);
  const b = originalDemo();
  b.version({name:'wrong'});
  assert.ok(b.browser.closed && b.rt.closed);
  const c = originalDemo();
  c.version(); c.sample(c.results.slice(0,1));
  assert.ok(c.browser.closed && c.rt.closed);
});

test('accept only a bare forwarding hostname', () => {
  assert.equal(validHost('8080--main.example.test'), true);
  for (const host of ['localhost','127.0.0.1','https://ide.test','ide.test:80','ide.test/','ide.test?x','*.test'])
    assert.equal(validHost(host), false);
});

test('preview pairing scopes static, API, writes and upgrades to one browser', async t => {
  const host = '8080--main.example.test', origin = 'https://' + host;
  const input = new EventEmitter();
  const dist = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ia-web-'));
  const root = fs.realpathSync(dist);
  fs.writeFileSync(path.join(root,'index.html'),'<head></head>');
  fs.mkdirSync(path.join(root,'assets'));
  fs.writeFileSync(path.join(root,'assets/app.js'),'app');
  fs.symlinkSync(path.join(root,'index.html'),path.join(root,'assets/out.js'));
  let writes = 0, time = 0;
  const loop = { frame: () => ({revision:1}), request: () => { writes++; return 202; } };
  const server = front({host, dist:root, input, loop, now:()=>time});
  t.after(() => {server.close();fs.rmSync(dist,{recursive:true,force:true});});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  function request(url, headers={}, body) {
    return new Promise((resolve,reject)=>{
      const req = http.request({host:'127.0.0.1',port:server.address().port,path:url,
        method:body?'POST':'GET',headers:{host,...headers},agent:false}, res=>{
        let text='';res.on('data',x=>text+=x);
        res.on('end',()=>resolve({code:res.statusCode,text,headers:res.headers}));
      });
      req.on('error',reject);req.end(body);
    });
  }
  const api = '/api/gravure';
  const pending = await request('/');
  const set = pending.headers['set-cookie'][0];
  const cookie = set.split(';')[0];
  assert.match(set,/Secure; HttpOnly; SameSite=Strict/);
  assert.ok(!pending.text.includes(cookie));
  const id = pending.text.match(/[A-F0-9]{12}/)[0];
  assert.equal((await request(api,{cookie})).code,403);
  input.emit('line',id);
  assert.equal((await request(api,{cookie})).code,200);
  assert.equal((await request('/assets/app.js')).code,403);
  assert.equal((await request('/assets/app.js',{cookie})).code,200);
  assert.equal((await request('/assets/out.js',{cookie})).code,404);
  assert.equal((await request('/assets/../index.html',{cookie})).code,404);
  assert.match((await request('/gravure?page=x',{cookie})).text,/ia-preview/);
  const headers={origin,cookie,'content-type':'application/json'};
  for (const args of [{origin:undefined},{origin:'https://other.test'},{cookie:''},{host:'other.test'}]) {
    const h={...headers,...args};if(!h.origin)delete h.origin;
    assert.equal((await request(api,h,'{}')).code,403);
  }
  assert.equal((await request(api,headers,'x'.repeat(1025))).code,400);
  assert.equal(writes,0);
  assert.equal((await request(api,headers,'{}')).code,202);
  assert.equal(writes,1);
  assert.equal((await request('/ws/',{origin,connection:'Upgrade',upgrade:'websocket'})).code,403);
  time=601000;
  assert.equal((await request(api,headers,'{}')).code,403);
  input.emit('line','revoke'); input.emit('line',id);
  assert.equal((await request(api,{cookie})).code,403);
  const second=await request('/');
  time+=121000;
  input.emit('line',second.text.match(/[A-F0-9]{12}/)[0]);
  assert.equal((await request(api,{cookie:second.headers['set-cookie'][0].split(';')[0]})).code,403);
});
