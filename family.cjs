'use strict';
const {DatabaseSync}=require('node:sqlite');
const {validate}=require('./layouts.js');

// One private deployment per family. Membership comes from the server allowlist.
module.exports=function family(env,html,build){
  if(!env.HOUSE_DIR || !env.FAMILY_ID || !env.HOUSE_ID) throw Error('Family sync needs a private house, FAMILY_ID and HOUSE_ID');
  const homes=[{id:env.HOUSE_ID,name:env.HOUSE_NAME||'Home',html}];
  for(const home of JSON.parse(env.EXTRA_HOUSES||'[]')){
    if(!home.dir||!home.name) throw Error('Incomplete house');
    homes.push({id:home.id,name:home.name,html:build(home.dir)});
  }
  const list=homes.map(({id,name})=>({id,name}));
  if(new Set(list.map(h=>h.id)).size!==homes.length || list.some(h=>!h.id||!/^[a-z0-9-]+$/.test(h.id))) throw Error('Invalid house IDs');
  const db=new DatabaseSync(env.FAMILY_DB);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS books(family TEXT, house TEXT, revision INTEGER, book TEXT,
    PRIMARY KEY(family,house))`);
  const get=db.prepare('SELECT revision,book FROM books WHERE family=? AND house=?');
  const put=db.prepare('UPDATE books SET revision=revision+1,book=? WHERE family=? AND house=? AND revision=?');
  const initial=JSON.stringify({format:1,active:0,layouts:[{name:'Layout 1',parent:'',data:{items:[],laundry:true},undo:[],redo:[],versions:[]}]});
  const init=db.prepare('INSERT OR IGNORE INTO books VALUES(?,?,0,?)');
  for(const h of homes) init.run(env.FAMILY_ID,h.id,initial);
  return function select(url){
    const id=new URL(url,'https://local.invalid').searchParams.get('house')??env.HOUSE_ID;
    const home=homes.find(h=>h.id===id);
    if(!home) return null;
    const params=[env.FAMILY_ID,id];
    function read(){
      const {revision,book}=get.get(...params);
      return {revision,book:JSON.parse(book)};
    }
    return {
      html:home.html,
      session:()=>({name:env.FAMILY_NAME||'Our family',homes:list,house:id,...read()}),
      async sync(req,res){
        res.setHeader('Content-Type','application/json');
        const send=(code,data)=>res.writeHead(code).end(JSON.stringify(data));
        if(req.method==='GET'){
          const revision=db.prepare('SELECT revision FROM books WHERE family=? AND house=?').get(...params).revision;
          return send(200,{revision});
        }
        let raw='';
        req.setEncoding('utf8');
        for await(const chunk of req){
          raw+=chunk;
          if(raw.length>6000000) return send(413,{error:'size'});
        }
        let next;
        try{
          next=JSON.parse(raw);
          validate(next.book);
          if(!Number.isSafeInteger(next.revision)) throw Error();
        }catch{return send(400,{error:'invalid'});}
        const current=read();
        if(current.revision!==next.revision) return send(409,current);
        if(next.book.layouts.length<current.book.layouts.length) return send(400,{error:'missing layouts'});
        next.book.active=0;
        if(!put.run(JSON.stringify(next.book),...params,next.revision).changes) return send(409,read());
        return send(200,{revision:next.revision+1});
      }
    };
  };
};
