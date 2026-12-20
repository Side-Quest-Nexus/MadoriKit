'use strict';
const {createServer}=require('node:http');
const {createHash}=require('node:crypto');
const {api}=require('./api.cjs');
const build=require('./build.cjs');

async function handler(env,html,testKeys){
  const {createRemoteJWKSet,jwtVerify}=await import('jose');
  const {SITE_ORIGIN:origin,ACCESS_TEAM:team,ACCESS_AUD:audience}=env;
  if(!origin || new URL(origin).origin!==origin || !origin.startsWith('https://') ||
     !team || !/^[a-z0-9-]+$/.test(team) || !audience) throw Error('Configure SITE_ORIGIN, ACCESS_TEAM and ACCESS_AUD');
  const issuer='https://'+team+'.cloudflareaccess.com';
  const keys=testKeys||createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'));
  const guests=new Set((env.HOUSE_EMAILS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean));
  if(env.HOUSE_DIR && !guests.size) throw Error('Private packs require HOUSE_EMAILS');
  const approvals=env.AI_DB ? require('./approvals.cjs')(env.AI_DB) : null;
  const host=new URL(origin).host;
  const family=env.FAMILY_DB?require('./family.cjs')(env,html,build):null;
  const page=source=>source.replace('</div>\n  </header>',()=>'<a class="button quiet" href="/cdn-cgi/access/logout">Sign out</a></div>\n  </header>');
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','same-origin');
    const deny=()=>res.writeHead(403).end('Sign-in required');
    if(req.headers.host!==host) return deny();
    let user;
    try{
      const {payload}=await jwtVerify(req.headers['cf-access-jwt-assertion'],keys,{
        issuer,audience,algorithms:['RS256'],requiredClaims:['exp','sub','email']
      });
      if(typeof payload.email!=='string'||!/^[^\s@]+@[^\s@]+$/.test(payload.email)||payload.email_verified===false||!payload.sub||payload.type!=='app') return deny();
      user=payload;
    }catch{return deny();}
    const email=user.email.toLowerCase();
    if(env.HOUSE_DIR && !guests.has(email)) return deny();
    const ai=approvals ? approvals.status(email) : 'disabled';
    const vision=ai==='approved' && !!env.OPENAI_API_KEY;
    const route=req.url.split('?')[0];
    const home=family?.(req.url);
    if(family&&!home) return res.writeHead(404).end();
    if(req.method==='GET' && route==='/'){
      const id=createHash('sha256').update(issuer+'|'+user.sub).digest('hex');
      res.setHeader('Content-Type','text/html; charset=utf-8');
      const session=JSON.stringify({id,vision,ai,family:home?.session()}).replaceAll('<','\\u003c');
      return res.end(page(home?.html||html).replace('</head>',()=>'<script>window.explorerSession='+session+'</script></head>'));
    }
    if(home&&route==='/family'&&req.method==='GET') return home.sync(req,res);
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json') return deny();
    if(home&&route==='/family') return home.sync(req,res);
    if(req.url==='/request-ai' && approvals){
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify({ai:approvals.request(email)}));
    }
    // Only the free reader is exempt from approval. New paid routes fail closed.
    if(req.url!=='/product' && !vision){
      res.setHeader('Content-Type','application/json');
      return res.writeHead(403).end(JSON.stringify({error:'approval'}));
    }
    return api(req,res,vision ? env.OPENAI_API_KEY : undefined);
  };
}
if(require.main===module){
  const port=Number(process.env.PORT||47832);
  if(!Number.isInteger(port)||port<1||port>65535) throw Error('Invalid PORT');
  handler(process.env,build(process.env.HOUSE_DIR||undefined)).then(serve=>{
    createServer((req,res)=>serve(req,res).catch(()=>{res.statusCode=500;res.end();}))
      .listen(port,'127.0.0.1',()=>console.log('MadoriKit ready on loopback port',port));
  });
}
module.exports=handler;
