const test=require('node:test');
const assert=require('node:assert/strict');
const build=require('./build.cjs');
const handler=require('./server.cjs');
const {Readable}=require('node:stream');
const {Script}=require('node:vm');
const env={SITE_ORIGIN:'https://home.example',ACCESS_TEAM:'test',ACCESS_AUD:'home',VISION_EMAILS:'owner@example.org',OPENAI_API_KEY:'dummy-secret'};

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
test('signed requests and session isolation',async()=>{
  const {generateKeyPair,SignJWT}=await import('jose');
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const serve=await handler(env,build(),publicKey);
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
  for(const url of ['/','/vision','/product']) assert.equal((await request(undefined,url)).status,403);
  for(const extra of [{exp:1},{aud:'another'},{iss:'https://other.example'},{type:'org'},{email:''}]){
    assert.equal((await request(await token(extra))).status,403);
  }
  const guest=await token(),owner=await token({sub:'owner',email:'owner@example.org'});
  const a=await request(guest),b=await request(owner);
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
});
