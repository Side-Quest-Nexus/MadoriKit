const test=require('node:test');
const assert=require('node:assert/strict');
const build=require('./build.cjs');
const handler=require('./server.cjs');
const {Readable}=require('node:stream');
const {Script}=require('node:vm');
const env={SITE_ORIGIN:'https://home.example',ACCESS_TEAM:'test',ACCESS_AUD:'home',OPENAI_API_KEY:'dummy-secret'};

test('bundled scripts and demo floor geometry',()=>{
  const html=build();
  assert.ok(!html.includes('<script src='));
  for(const [,code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Script(code);
  global.window={};
  for(const name of ['plan','scene','furniture','layouts']) require('./'+name+'.js');
  for(const floor of Object.values(window.housePlan.floors)){
    assert.ok(window.houseScene.canStand(floor,floor.arrival,true));
    assert.ok(!window.houseScene.canStand(floor,[10,36],false));
  }
});
test('signed requests and session isolation',async t=>{
  const fs=require('node:fs'),path=require('node:path');
  const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'approval-'));
  const envWithDB={...env,AI_DB:path.join(tmp,'test.sqlite')};
  const queue=require('./approvals.cjs')(envWithDB.AI_DB);
  t.after(()=>{queue.close();fs.rmSync(tmp,{recursive:true,force:true})});
  const {generateKeyPair,SignJWT}=await import('jose');
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  let serve=await handler(envWithDB,build(),publicKey);
  await assert.rejects(handler({},build(),publicKey));
  const token=(changes={})=>new SignJWT({type:'app',sub:'visitor',email:'guest@example.org',aud:'home',
    iss:'https://test.cloudflareaccess.com',exp:Math.floor(Date.now()/1000)+300,...changes})
    .setProtectedHeader({alg:'RS256'}).sign(privateKey);
  async function request(jwt,url='/',origin=env.SITE_ORIGIN){
    const req=Readable.from(['{}']);
    req.method=url==='/'?'GET':'POST';req.url=url;
    req.headers={host:'home.example','cf-access-jwt-assertion':jwt,origin,'content-type':'application/json'};
    const res={status:200,setHeader(){},writeHead(n){this.status=n;return this},end(body){this.body=body}};
    await serve(req,res);
    return res;
  }
  for(const url of ['/','/vision','/product','/request-ai']) assert.equal((await request(undefined,url)).status,403);
  for(const extra of [{exp:1},{aud:'another'},{iss:'https://other.example'},{type:'org'},{email:''},{email_verified:false},{email:'invalid'}]){
    assert.equal((await request(await token(extra))).status,403);
  }
  const guest=await token(),owner=await token({sub:'owner',email:'owner@example.org'});
  const a=await request(guest);
  assert.match(a.body,/"ai":"available"/);
  assert.equal((await request(owner,'/request-ai','https://other.example')).status,403);
  assert.equal(queue.list().length,0);
  for(let n=0;n<2;n++) assert.equal(JSON.parse((await request(owner,'/request-ai')).body).ai,'pending');
  assert.equal(queue.list().length,1);
  assert.equal(queue.list()[0].email,'owner@example.org');
  assert.equal((await request(owner,'/vision')).status,403);
  queue.decide('owner@example.org',true);
  const b=await request(owner);
  assert.equal((await request(owner,'/vision')).status,422); // invalid image, authorization passed
  assert.equal(a.status,200);
  assert.match(a.body,/Sign out/);
  assert.match(a.body,/"vision":false/);
  assert.match(b.body,/"vision":true/);
  assert.ok(!b.body.includes(env.OPENAI_API_KEY));
  const id=s=>s.body.match(/"id":"([a-f0-9]{64})"/)[1];
  assert.notEqual(id(a),id(b));
  assert.equal((await request(guest,'/vision')).status,403);
  assert.equal((await request(owner,'/vision','https://other.example')).status,403);
  assert.equal((await request(guest,'/product','null')).status,403);
  assert.equal((await request(guest,'/product')).status,422);
  queue.decide('owner@example.org',false);
  assert.equal((await request(owner,'/vision')).status,403);
  assert.equal(JSON.parse((await request(owner,'/request-ai')).body).ai,'denied');
  queue.decide('owner@example.org',true);
  serve=await handler({...envWithDB,OPENAI_API_KEY:''},build(),publicKey);
  assert.equal((await request(owner,'/vision')).status,403);
  await assert.rejects(handler({...env,HOUSE_DIR:'/private'},'secret',publicKey),/HOUSE_EMAILS/);
  serve=await handler({...envWithDB,HOUSE_DIR:'/private',HOUSE_EMAILS:'Guest@Example.org'},'secret',publicKey);
  assert.equal((await request(owner)).status,403);
  assert.equal((await request(owner,'/product')).status,403);
  assert.equal((await request(guest)).body,'secret');
});

test('family shares houses and revisions, protects other households and preserves concurrent edits',async t=>{
  const {generateKeyPair,SignJWT}=await import('jose');
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const {merge}=require('./layouts.js');
  const config={...env,HOUSE_DIR:__dirname,HOUSE_EMAILS:'a@example.org,b@example.org',
    FAMILY_ID:'family-test',FAMILY_DB:':memory:',HOUSE_ID:'one',EXTRA_HOUSES:JSON.stringify([{dir:__dirname,name:'Second',id:'two'}])};
  const serve=await handler(config,build(),publicKey);
  async function send(name,url='/',body){
    const jwt=await new SignJWT({sub:name,email:name+'@example.org',type:'app',iss:'https://test.cloudflareaccess.com',aud:'home'})
      .setProtectedHeader({alg:'RS256'}).setExpirationTime('1m').sign(privateKey);
    const req=Readable.from(body?[JSON.stringify(body)]:[]);
    Object.assign(req,{method:body?'POST':'GET',url,headers:{host:'home.example',origin:env.SITE_ORIGIN,
      'cf-access-jwt-assertion':jwt,'content-type':'application/json'}});
    const res={status:200,setHeader(){},writeHead(n){this.status=n;return this},end(data){this.data=data}};
    await serve(req,res);
    return res;
  }
  const session=r=>JSON.parse(r.data.match(/window.explorerSession=(.*?)<\/script>/)[1]).family;
  const start=session(await send('a'));
  assert.equal(start.homes.length,2);
  const first=structuredClone(start.book),second=structuredClone(start.book);
  first.layouts[0].name='Sofa </script><script>alert(1)';
  second.layouts[0].name='Reading chair';
  assert.equal((await send('c','/family',{book:first,revision:0})).status,403);
  assert.equal((await send('c','/family')).status,403);
  assert.equal((await send('a','/family',{book:first,revision:0})).status,200);
  const shared=session(await send('b'));
  assert.deepEqual(shared.book,first);
  const stale=await send('b','/family',{book:second,revision:0});
  assert.equal(stale.status,409);
  const merged=merge(start.book,second,JSON.parse(stale.data).book);
  assert.equal(merged.forked,true);
  assert.equal(merged.book.layouts.length,2);
  assert.equal(merged.book.active,1);
  assert.equal((await send('b','/family',{book:merged.book,revision:1})).status,200);
  assert.equal(session(await send('a')).book.layouts.length,2);
  assert.equal(session(await send('b','/?house=two')).revision,0);
  assert.equal((await send('a','/family?house=three')).status,404);
  assert.equal((await send('b','/family',{book:{},revision:2})).status,400);
  assert.equal((await send('a','/vision',{})).status,403);
});
