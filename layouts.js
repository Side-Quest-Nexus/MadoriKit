(() => {
  "use strict";
  const server=typeof window==='undefined';
  const catalog=server?require('./furniture.js').catalog:window.plannerFurniture.catalog;
  const family=server?null:window.explorerSession?.family;
  const key=server?null:'house.planner.v1.'+(window.explorerSession?.id||'demo');
  const clone=value=>JSON.parse(JSON.stringify(value));
  const blank=()=>({items:[],laundry:true});
  const branch=(name,data,parent='')=>({name,parent,data:clone(data),versions:[],undo:[],redo:[]});
  const label=s=>typeof s==='string' && s.trim().length>0 && s.length<=80;
  function valid(data) {
    return typeof data?.laundry==='boolean' && Array.isArray(data.items) && data.items.length<=200 &&
      data.items.every(i=>i && Object.hasOwn(catalog,i.type) && typeof i.type==='string' &&
        (i.type==='wallShelf' ? Number.isFinite(i.lift)&&i.lift>=0&&i.lift+i.h<=96&&
          Number.isInteger(i.tiers)&&i.tiers>=1&&i.tiers<=8&&['frames','rails','floating'].includes(i.support):i.lift===undefined) &&
        (i.estimates===undefined || (Array.isArray(i.estimates)&&i.estimates.length<=3&&i.estimates.every(k=>['w','d','h'].includes(k)))) &&
        (i.parts===undefined||(server?require('./photo-model.js'):window.photoModel).validParts(i.parts)) &&
        ['main','lower'].includes(i.level) && [0,1,2,3].includes(i.turn) && label(i.name) &&
        (i.photo===undefined || (typeof i.photo==='string' && /^https:\/\/\S+$/i.test(i.photo))) &&
        [i.price,i.material].every(v=>v===undefined || (typeof v==='string' && v.length<=60)) &&
        typeof i.url==='string' && (!i.url || /^https?:\/\/\S+$/i.test(i.url)) &&
        typeof i.color==='string' && /^#[\da-f]{6}$/i.test(i.color) &&
        [i.w,i.d,i.h,i.x,i.z].every(Number.isFinite) && i.x>=0 && i.x<=50 && i.z>=0 && i.z<=50 &&
        i.w>=1 && i.d>=1 && i.h>=.1 && i.w<=300 && i.d<=300 && i.h<=96);
  }
  function validate(book) {
    if(book?.format!==1 || !Array.isArray(book.layouts) || !Number.isInteger(book.active) || !book.layouts[book.active] ||
       !book.layouts.every(l=>label(l.name) && typeof l.parent==='string' && valid(l.data) &&
        [l.undo,l.redo].every(a=>Array.isArray(a)&&a.every(valid)) &&
        Array.isArray(l.versions)&&l.versions.every(v=>label(v.name)&&typeof v.time==='string'&&valid(v.data)))) throw Error('Choose a MadoriKit layout backup.');
    return book;
  }
  // Layouts are append-only. Unrelated edits merge by slot. Concurrent edits
  // of the same slot are preserved as a separate named fork.
  function merge(base,local,remote){
    const result=clone(remote);
    result.active=local.active;
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    let forked=false;
    local.layouts.forEach((layout,i)=>{
      const before=base.layouts[i],theirs=remote.layouts[i];
      if(same(layout,before)||same(layout,theirs)) return;
      if(before && same(before,theirs)){result.layouts[i]=layout;return;}
      const copy=clone(layout);
      if(before){copy.parent=before.name;copy.name=copy.name.slice(0,66)+' · copy';forked=true;}
      const name=copy.name;
      for(let n=2;result.layouts.some(l=>l.name===copy.name);n++) copy.name=name.slice(0,68)+' ('+n+')';
      const slot=result.layouts.push(copy)-1;
      if(local.active===i) result.active=slot;
    });
    return {book:result,forked};
  }

  function share(report,get,replace){
    const endpoint='/family?house='+encodeURIComponent(family.house);
    const selection=key+'.'+family.house;
    let base=clone(family.book),revision=family.revision,busy=false,pending=false,failed=false,forked=false;
    const initial=validate(clone(base));
    try{
      const active=Number(localStorage.getItem(selection));
      if(initial.layouts[active]) initial.active=active;
    }catch{}
    const button=document.createElement('button');
    button.className='button';
    button.hidden=true;
    document.getElementById('saved').after(button);
    function remember(){
      try{localStorage.setItem(selection,String(get().active));}catch{}
    }
    function status(){
      report(forked?'Saved a separate copy · Family edited this layout':'Saved to family');
    }
    function save(){
      remember();
      pending=true;
      if(!busy) void flush();
    }
    async function flush(){
      busy=true;failed=false;button.hidden=true;
      report('Saving to family…');
      try{
        let attempts=0;
        while(pending){
          pending=false;
          const sent=clone(get());
          if(JSON.stringify(sent.layouts)===JSON.stringify(base.layouts)) break;
          const response=await fetch(endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({revision,book:sent}),signal:AbortSignal.timeout(15000)});
          if(!response.ok && response.status!==409) throw Error(response.status===413?'size':'save');
          const data=await response.json();
          if(response.status===409){
            if(++attempts>4) throw Error('busy');
            const remote=validate(data.book);
            const merged=merge(base,get(),remote);
            base=remote;revision=data.revision;pending=true;
            forked ||= merged.forked;
            replace(merged.book);remember();
          }else{
            base=sent;revision=data.revision;
          }
        }
        status();
      }catch(e){
        failed=pending=true;
        report(e.message==='size'?'Too large · Export to keep edits':'Unsaved · Retry or export before leaving');
        button.textContent='Retry save';button.hidden=false;
      }finally{busy=false;}
    }
    button.onclick=()=>{if(failed) save();else location.reload();};
    window.addEventListener('beforeunload',event=>{
      if(busy||pending){event.preventDefault();event.returnValue=true;}
    });
    async function check(){
      if(document.hidden||busy||pending) return;
      try{
        const r=await fetch(endpoint,{redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!r.ok) return;
        const remote=await r.json();
        if(!busy&&!pending&&remote.revision>revision){
          report('Family updates available');
          button.textContent='Load updates';button.hidden=false;
        }
      }catch{}
    }
    setInterval(check,15000);
    window.addEventListener('focus',check);
    status();
    return {initial,save,remember};
  }

  function open(report,changed=()=>{}) {
    let book={format:1,active:0,layouts:[branch('Layout 1',blank())]}, last, locked=false;
    const shared=family&&share(report,()=>book,next=>{book=next;changed();});
    if(shared) book=shared.initial;
    else try {
      last=localStorage.getItem(key);
      if(last) book=validate(JSON.parse(last));
    } catch { locked=true; report('Storage unavailable · Export to keep edits'); }
    const current=()=>book.layouts[book.active];
    function save() {
      if(shared) return shared.save();
      if(locked) return;
      try {
        if(localStorage.getItem(key)!==last) {
          locked=true; report('Changed in another tab · Export before reloading'); return;
        }
        const json=JSON.stringify(book);
        localStorage.setItem(key,json);
        last=json;
        report('Saved on this device');
      } catch { report('Not saved · Export to keep edits'); }
    }
    function commit(next) {
      const l=current();
      if(!valid(next)) throw Error('Check the name, dimensions and product link.');
      if(JSON.stringify(l.data)===JSON.stringify(next)) return;
      l.undo.push(l.data);
      if(l.undo.length>30) l.undo.shift();
      l.redo=[];
      l.data=clone(next);
      save();
    }
    function unique(name) {
      let n=1, candidate=name;
      while(book.layouts.some(l=>l.name===candidate)) candidate=name.slice(0,72)+' ('+(++n)+')';
      return candidate;
    }
    return {
      get book(){return book;}, current, commit, save,
      switchTo(index){book.active=index;if(shared)shared.remember();else save();},
      add(name,source,parent) {
        book.active=book.layouts.push(branch(unique(name),source||blank(),parent))-1;
        save();
      },
      rename(name){current().name=unique(name);save();},
      step(dir) {
        const l=current();
        if(!l[dir].length) return;
        l[dir==='undo'?'redo':'undo'].push(l.data);
        l.data=l[dir].pop();
        save();
      },
      snapshot(name) {
        const l=current();
        l.versions.unshift({name,data:clone(l.data),time:new Date().toLocaleString()});
        save();
      },
      exportCurrent() {
        const l=current();
        return {format:1,active:0,layouts:[branch(l.name,l.data)]};
      },
      importAll(raw) {
        const incoming=validate(JSON.parse(raw));
        const offset=book.layouts.length;
        for(const l of incoming.layouts) {
          l.name=unique(l.name);
          book.layouts.push(l);
        }
        book.active=offset+incoming.active;
        save();
      }
    };
  }
  if(!server) window.layoutLibrary={open,clone};
  if(typeof module!=='undefined') module.exports={validate,merge};
})();
