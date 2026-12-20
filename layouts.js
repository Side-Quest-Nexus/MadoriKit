(() => {
  "use strict";
  const key='house.planner.v1.'+(window.explorerSession?.id||'demo');
  const clone=value=>JSON.parse(JSON.stringify(value));
  const blank=()=>({items:[],laundry:true});
  const branch=(name,data,parent='')=>({name,parent,data:clone(data),versions:[],undo:[],redo:[]});
  const label=s=>typeof s==='string' && s.trim().length>0 && s.length<=80;
  function valid(data) {
    return typeof data?.laundry==='boolean' && Array.isArray(data.items) && data.items.length<=200 &&
      data.items.every(i=>i && Object.hasOwn(window.plannerFurniture.catalog,i.type) && typeof i.type==='string' &&
        (i.type==='wallShelf' ? Number.isFinite(i.lift)&&i.lift>=0&&i.lift+i.h<=96&&
          Number.isInteger(i.tiers)&&i.tiers>=1&&i.tiers<=8&&['frames','rails','floating'].includes(i.support):i.lift===undefined) &&
        (i.estimates===undefined || (Array.isArray(i.estimates)&&i.estimates.length<=3&&i.estimates.every(k=>['w','d','h'].includes(k)))) &&
        (i.parts===undefined||window.photoModel.validParts(i.parts)) &&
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
        Array.isArray(l.versions)&&l.versions.every(v=>label(v.name)&&valid(v.data)))) throw Error('Choose a House Explorer layout backup.');
    return book;
  }
  function open(report) {
    let book={format:1,active:0,layouts:[branch('Layout 1',blank())]}, last, locked=false;
    try {
      last=localStorage.getItem(key);
      if(last) book=validate(JSON.parse(last));
    } catch { locked=true; report('Storage unavailable · Export to keep edits'); }
    const current=()=>book.layouts[book.active];
    function save() {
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
      switchTo(index){book.active=index;save();},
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
  window.layoutLibrary={open,clone};
})();
