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
  const owners=(env.VISION_EMAILS||'').toLowerCase().split(',').map(s=>s.trim());
  const host=new URL(origin).host;
  const page=html.replace('</div>\n  </header>',()=>'<a class="button quiet" href="/cdn-cgi/access/logout">Sign out</a></div>\n  </header>');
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
      if(typeof payload.email!=='string'||!payload.email||!payload.sub||payload.type!=='app') return deny();
      user=payload;
    }catch{return deny();}
    const vision=!!env.OPENAI_API_KEY && owners.includes(user.email.toLowerCase());
    if(req.method==='GET' && req.url==='/'){
      const id=createHash('sha256').update(issuer+'|'+user.sub).digest('hex');
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end(page.replace('</head>',()=>'<script>window.explorerSession='+JSON.stringify({id,vision})+'</script></head>'));
    }
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json') return deny();
    return api(req,res,vision);
  };
}
if(require.main===module){
  handler(process.env,build(process.env.HOUSE_DIR)).then(serve=>{
    createServer((req,res)=>serve(req,res).catch(()=>{res.statusCode=500;res.end();}))
      .listen(47832,'127.0.0.1',()=>console.log('House Explorer ready on loopback port 47832'));
  });
}
module.exports=handler;
