(() => {
  "use strict";
  // Offline matches use the manufacturer's model number, never just the family name.
  const shelfUrl='https://www.costco.com/p/-/acacia-wood-3-tier-wall-mounted-shelf-44-lb-capacity-natural/4201033320';
  const examples=[
    ['Costco Acacia',shelfUrl,31.5,10.25,33.5,'wallShelf'],
    ['IKEA BILLY tall','https://www.ikea.com/us/en/p/billy-bookcase-white-20522046/',31.5,11,79.5,'shelf'],
    ['IKEA BILLY low','https://www.ikea.com/us/en/p/billy-bookcase-white-90522043/',31.5,11,41.75,'shelf'],
    ['IKEA KALLAX','https://www.ikea.com/us/en/p/kallax-shelf-unit-white-20631663/',30.125,15.375,57.625,'shelf'],
    ['LG WM4000HWA','https://www.lg.com/us/washers-dryers/lg-wm4000hwa-front-load-washer',27,30.25,39,'washer']
  ];
  function known(url) {
    const u=new URL(url);
    if(/^(www\.)?costco\.com$/.test(u.hostname) && /(?:^|[./])4201033320(?:\.html|\/)?$/.test(u.pathname)) {
      const [,,w,d,h,type]=examples[0];
      return {name:'Acacia wood 3-tier wall shelf',type,w,d,h,url,color:'#c79b63',material:'Acacia wood',
        tiers:3,support:'frames',lift:46,
        photo:'https://gdx-assets.costco.com/adobe/assets/urn%3Aaaid%3Aaem%3Aff033b1c-b0f8-43fc-8852-2e503a78bf9a/as/4201033320-847__1.avif?fit=contain&height=727&width=727'};
    }
    const row=examples.find(([,source])=>{
      const p=new URL(source);
      return u.hostname.replace(/^www\./,'')===p.hostname.replace(/^www\./,'') &&
        u.pathname.replace(/\/$/,'').toLowerCase()===p.pathname.replace(/\/$/,'').toLowerCase();
    });
    if(row) {
      const [name,,w,d,h,type]=row;
      return {name,w,d,h,type,color:'#f3f2ed',url};
    }
  }
  const shapes=[
    [/sectional|chaise/i,'sectional'],[/bookcase|book[s ]?shel|shelving|shelf unit/i,'shelf'],
    [/washing machine|\bwasher\b/i,'washer'],[/\bdryer\b/i,'dryer'],[/sofa|couch|loveseat/i,'sofa'],
    [/tv (unit|stand|bench)|media (console|cabinet)|entertainment center/i,'console'],
    [/\btv\b|television/i,'tv'],[/coffee table/i,'coffee'],[/chair.+dining|dining chair/i,'seat'],
    [/chair|recliner/i,'chair'],[/desk/i,'desk'],[/table/i,'table'],[/\bbed\b|bed frame/i,'bed'],[/rug/i,'rug']
  ];
  function inferShape(info,description) {
    if(!/\b(?:shelf|shelves|shelving)\b/i.test(description) ||
       !/\b(?:wall(?:[ -]mounted)?|floating)\b/i.test(description)) return;
    info.type='wallShelf';
    const count=description.match(/\b([1-8]|one|two|three|four|five|six|seven|eight)[ -]*(?:tiers?|levels?|shelves|shelf)\b/i)?.[1]?.toLowerCase();
    const floating=/floating/i.test(description);
    info.tiers=Number(count)||['','one','two','three','four','five','six','seven','eight'].indexOf(count);
    if(info.tiers<1) info.tiers=floating?1:3;
    info.support=floating?'floating':/bracket|rail/i.test(description)?'rails':'frames';
    info.lift=Math.max(0,Math.min(46,95-(info.h||34)));
    if(/acacia/i.test(description)) {info.material='Acacia wood';info.color='#c79b63';}
  }
  const colors={white:'#f3f2ed',black:'#2c3031',walnut:'#79533e',oak:'#bb9367',gray:'#949593',grey:'#949593',
    beige:'#d0bfa6',blue:'#48657c',green:'#66806a',brown:'#855f45',silver:'#bcbfc0',navy:'#33465c',cream:'#eae0cb'};
  const fractions={'½':'1/2','¼':'1/4','¾':'3/4','⅛':'1/8','⅜':'3/8','⅝':'5/8','⅞':'7/8','⅓':'1/3','⅔':'2/3'};
  function normalize(s) {
    return String(s).replace(/[½¼¾⅛⅜⅝⅞⅓⅔]/g,x=>' '+fractions[x]).replace(/[″”“]/g,'"')
      .replace(/[×✕]/g,'x').replace(/(\d)-(\d+\/\d+)/g,'$1 $2').replace(/\s+/g,' ').trim();
  }
  const num=String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)`;
  const unit=String.raw`(?:"|inches|inch|in\.?|mm|cm|meters?|metres?|m|feet|ft|′|')`;
  function inches(value,units) {
    if(!units) return;
    const factor={cm:1/2.54,cmt:1/2.54,mm:1/25.4,mmt:1/25.4,m:100/2.54,mtr:100/2.54,
      ft:12,fot:12,feet:12,"'":12,'′':12,'"':1,in:1,inch:1,inches:1,inh:1}[units.toLowerCase().replace(/\.$/,'').replace(/^met(re|er)s?$/,'m')];
    const n=value.trim().split(/\s+/).reduce((sum,t)=>{
      const [a,b=1]=t.split('/');return sum+Number(a)/Number(b);
    },0)*factor;
    if(Number.isFinite(n)&&n>0) return Math.round(n*1000)/1000;
  }
  function dimensions(raw) {
    const s=normalize(raw).split(/\b(?:packaging|package dimensions|shipping dimensions|carton size)\b/i)[0];
    const result={};
    // Prefer explicit axis labels to an assumed order, e.g. appliance W x H x D.
    const order=s.match(/\b(width|height|depth|[whd])\s*x\s*(width|height|depth|[whd])\s*x\s*(width|height|depth|[whd])\b/i);
    const triple=Array(3).fill('('+num+')\\s*('+unit+')?\\s*([wdh])?').join('\\s*x\\s*');
    const group=s.match(new RegExp(triple,'i'));
    if(group) {
      const axes=[0,1,2].map(k=>(group[3+k*3]||order?.[k+1]||'')[0]?.toLowerCase());
      const shared=group[8]||group[5]||group[2]||s.match(/\(\s*(in|cm|mm)\.?\s*\)/i)?.[1];
      if(axes.every(Boolean)&&new Set(axes).size===3) {
        axes.forEach((axis,k)=>result[axis]=inches(group[1+k*3],group[2+k*3]||shared));
      }
    }
    for(const [axis,label] of [['w','width'],['h','height'],['d','depth']]) {
      if(result[axis]) continue;
      const before=new RegExp('\\b'+label+'\\b\\s*(?:\\(('+unit+')\\))?\\s*[:=-]?\\s*('+num+')\\s*('+unit+')?','i').exec(s);
      const after=new RegExp('('+num+')\\s*('+unit+')\\s*(?:'+axis+'|'+label+')(?![a-z])','i').exec(s);
      const v=before?inches(before[2],before[3]||before[1]):after&&inches(after[1],after[2]);
      if(v) result[axis]=v;
    }
    return result;
  }
  function decode(s) {
    return String(s||'').replace(/&(quot|amp|lt|gt|nbsp|times|frac12|frac14|frac34|#34|#39);/gi,(_,k)=>
      ({quot:'"',amp:'&',lt:'<',gt:'>',nbsp:' ',times:'x',frac12:'½',frac14:'¼',frac34:'¾','#34':'"','#39':"'"}[k.toLowerCase()]));
  }
  // Treat pasted and downloaded pages strictly as text. Never mount third-party markup.
  function read(raw,url='') {
    const scripts=raw.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>/gi);
    const queue=[];
    for(const [,body] of scripts) {
      try {queue.push(JSON.parse(body));} catch { /* Some pages include incomplete schema blocks. */ }
    }
    let p={};
    for(const obj of queue) {
      if(!obj||typeof obj!=='object') continue;
      if([obj['@type']].flat().includes('Product')) {p=obj;break;}
      for(const child of Array.isArray(obj)?obj:[obj['@graph'],obj.mainEntity,obj.item]) if(child) queue.push(child);
    }
    const text=decode(raw.replace(/<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<[^>]*>/g,' ')).slice(0,90000);
    const name=normalize(decode(p.name||raw.match(/<title[^>]*>([^<]+)/i)?.[1]||text.trim().split('\n')[0])).slice(0,60);
    const spec=text.split(/\bmeasurements\b/i).at(-1);
    const info={name,...dimensions(spec)};
    for(const key of ['width','depth','height']) {
      const v=p[key]??[p.additionalProperty].flat().find(a=>a?.name?.toLowerCase?.()===key);
      if(v==null) continue;
      const val=normalize(v.value??v).match(new RegExp('^('+num+')\\s*('+unit+')?$','i'));
      const n=val&&inches(val[1],val[2]||String(v.unitCode||v.unitText||''));
      if(n) info[key[0]]=n;
    }
    const description=name+' '+(p.category||'')+' '+url.replaceAll('-',' ');
    info.type=shapes.find(([pattern])=>pattern.test(description))?.[1]||'custom';
    const tone=String(p.color||name).toLowerCase().split(/\W+/).find(c=>Object.hasOwn(colors,c));
    info.color=colors[tone];
    const offer=[p.offers].flat()[0];
    info.price=offer?.price!=null?[offer.priceCurrency,offer.price].filter(Boolean).join(' '):text.match(/\$[\d,]+(?:\.\d{2})?/)?.[0];
    info.material=String(p.material||text.match(/\bmaterial\s*:\s*([^\n;]{1,50})/i)?.[1]||'').slice(0,60);
    // Prefer product schema photos. Some stores expose only a social preview.
    const first=[p.image].flat()[0];
    let image=typeof first==='string'?first:first?.url||first?.contentUrl;
    if(!image) for(const [tag] of raw.matchAll(/<meta\b[^>]*>/gi)) {
      if(!/\b(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(tag)) continue;
      image=decode(tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1]);
      if(image) break;
    }
    try {
      const photo=new URL(image||'',url||undefined);
      if(image && photo.protocol==='https:' && !photo.username&&!photo.password) info.photo=photo.href;
    } catch {}
    inferShape(info,description+' '+String(p.description||'').slice(0,250));
    return info;
  }
  const reader={examples,known,dimensions,read};
  if(typeof module!=='undefined' && module.exports) module.exports=reader;
  if(typeof window!=='undefined') window.productReader=reader;
})();
