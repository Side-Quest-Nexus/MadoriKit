const {analyze}=require('./vision.cjs');
let analyzing=false;
const {read}=require('./products.js');
const shops=['ikea.com','lg.com','homedepot.com','lowes.com','bestbuy.com','wayfair.com','target.com',
  'costco.com','westelm.com','crateandbarrel.com','article.com','samsung.com','whirlpool.com','cb2.com','potterybarn.com'];
function approved(input) {
  const url=new URL(input);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!shops.includes(url.hostname.replace(/^www\./,'')))
    throw Error('Unsupported retailer');
  return url;
}
async function readPage(input,request=fetch) {
  const signal=AbortSignal.timeout(12000);
  let url=approved(input);
  for(let i=0;i<4;i++) {
    const res=await request(url,{signal,redirect:'manual',headers:{Accept:'text/html','Accept-Language':'en-US'}});
    if(res.status>=300 && res.status<400 && res.headers.has('location')) {
      await res.body?.cancel();
      url=approved(new URL(res.headers.get('location'),url));continue;
    }
    if(!res.ok||!res.headers.get('content-type')?.includes('text/html')) {
      await res.body?.cancel();throw Error('Unavailable');
    }
    const parts=[];let total=0;
    for await(const chunk of res.body) {
      if((total+=chunk.length)>8000000) throw Error('Too large');
      parts.push(chunk);
    }
    return Buffer.concat(parts).toString();
  }
  throw Error('Too many redirects');
}
async function api(req,res,vision) {
  if(req.url==='/vision') {
    res.setHeader('Content-Type','application/json');
    if(!vision)
      return res.writeHead(403).end();
    if(analyzing) return res.writeHead(409).end('{"error":"busy"}');
    analyzing=true;
    try {
      req.setEncoding('utf8');
      let body='';
      for await(const chunk of req) {
        body+=chunk;
        if(body.length>3550000) throw Error('image');
      }
      const result=await analyze(JSON.parse(body),process.env.OPENAI_API_KEY);
      res.end(JSON.stringify(result));
    } catch(e) {
      const error=['image','setup','quota','no-item','model'].includes(e.message)?e.message:'service';
      res.writeHead(422).end(JSON.stringify({error}));
    } finally {analyzing=false;}
    return;
  }
  if(req.url!=='/product') return res.writeHead(403).end();
  try {
    let raw='';
    req.setEncoding('utf8');
    for await(const chunk of req) {
      raw+=chunk;
      if(raw.length>4096) throw Error('Invalid input');
    }
    const {url}=JSON.parse(raw);
    const html=await readPage(url);
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.end(JSON.stringify(read(html,url)));
  } catch { res.writeHead(422).end(); }
}
module.exports={api,approved,readPage};
