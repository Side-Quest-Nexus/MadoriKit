(() => {
  "use strict";
  const {catalog,make,compose,barriers,check,bounds,gaps,mount}=window.plannerFurniture;
  const {clone,open}=window.layoutLibrary;
  const $=id=>document.getElementById(id);
  const click=(id,fn)=>$(id).onclick=fn;
  const options=(id,entries,value)=>{
    $(id).replaceChildren(...entries.map(([key,text])=>new Option(text,key)));
    $(id).value=value;
  };
  const count=n=>n+(n===1?' piece':' pieces');
  const inches=n=>Number.isFinite(n)?Math.round(n*12)+'″':'—';
  function create(api) {
    const board=$('board'), ctx=board.getContext('2d');
    const family=window.explorerSession?.family;
    if(family){
      const nav=document.createElement('nav');
      nav.className='family-bar';
      nav.setAttribute('aria-label','Family workspace');
      nav.append(element('strong',family.name));
      const homes=document.createElement('select');
      homes.setAttribute('aria-label','Family houses');
      for(const h of family.homes) homes.add(new Option(h.name,h.id));
      homes.value=family.house;
      homes.onchange=()=>{location.href='/?house='+encodeURIComponent(homes.value);};
      nav.append(homes,element('span','Layouts shared with your family'));
      const show=action('Family layouts',()=>{$('design').click();$('history').click();});
      nav.append(show);
      document.querySelector('.topbar').after(nav);
      $('library').querySelector('h2').textContent='Family layouts & history';
    }
    const store=open(message=>{
      $('saved').textContent=message;
      $('saved').classList.toggle('warn',!message.startsWith('Saved')&&!message.startsWith('Saving'));
    },()=>{
      if($('library').open) $('library').close();
      refresh();
    });
    const data=()=>store.current().data;
    const items=()=>data().items;
    const level=()=>api.level();
    const base=()=>window.housePlan.floors[level()];
    const rooms=()=>base().rooms;
    const floor=()=>compose(base(),data(),level());
    let index=-1, drag=null, timer, scale, center, pending;
    const current=()=>items()[index];
    const obstacles=()=>barriers(floor(),items(),current());
    function note(text) {
      clearTimeout(timer);
      $('notice').textContent=text;
      $('notice').hidden=!text;
      timer=setTimeout(()=>$('notice').hidden=true,3500);
    }
    function update() {
      const library=store.book;
      options('layouts',library.layouts.map((l,i)=>[i,l.name]),library.active);
      for(const key of ['undo','redo']) $(key).disabled=!store.current()[key].length;
      $('machines').checked=data().laundry;
      options('target',[['','Whole floor'],...rooms().map(r=>[r.id,r.name])],api.room()||'');
      const choices=items().map((i,n)=>[n,i]).filter(([,i])=>i.level===level());
      options('pieces',[[-1,count(choices.length)+' on this floor'],...choices.map(([n,i],k)=>[n,(k+1)+' · '+i.name])],index);
      const i=current();
      $('inspector').hidden=!i;
      $('empty-help').hidden=!!i;
      if(i) {
        const mounted=i.type==='wallShelf';
        $('mount').hidden=!mounted;
        for(const id of ['tiers','support']) $(id).disabled=!!i.parts;
        $('rotate').disabled=mounted;
        for(const key of ['tiers','support','lift']) if(mounted) $(key).value=i[key];
        $('piece-name').value=i.name;
        $('finish').value=i.color;
        for(const key of ['w','d','h']) {
          $(key).value=i[key];
          $(key).classList.toggle('estimate',!!i.estimates?.includes(key));
        }
        $('product').value=i.url;
        $('item-info').textContent=[i.price,i.material,i.parts&&('Photo model · '+i.parts.length+' parts'),i.estimates?.length&&'Gold sizes are estimates'].filter(Boolean).join(' · ');
        $('item-photo').hidden=!i.photo;
        if(i.photo) $('item-photo').href=i.photo;
        else $('item-photo').removeAttribute('href');
        $('visit').hidden=!i.url;
        $('visit').href=i.url;
        const distances=gaps(i,obstacles()).map(inches);
        $('gaps').textContent='Gaps · '+['Left','Above','Right','Below'].map((s,k)=>s+' '+distances[k]).join('  ·  ');
      }
    }
    function reset() { index=-1;drag=null;note(''); }
    function refresh(clear=true) {
      if(clear) reset();
      api.changed();
    }
    function commit(next,selected=index) {
      try { store.commit(next);index=selected;refresh(false); }
      catch(e) {note(e.message);update();}
    }
    function change(next) {
      const model=floor();
      const blockers=barriers(model,items().filter(i=>i!==current()),next);
      if(next.type==='wallShelf') {
        const fitted=mount(next,model,blockers,null,1.5);
        if(!fitted) {note(next.h+next.lift>96?'Above ceiling':'No clear wall here');update();api.draw();return;}
        next=fitted;
      }
      const reason=check(next,model,blockers);
      if(reason) {note('Blocked · '+reason);update();api.draw();return;}
      const copy=clone(data());
      copy.items[index]=next;
      commit(copy);
    }
    function insert(piece,replace=false) {
      if(items().length>=200) return note('This layout has reached 200 pieces.');
      const next={...data(),laundry:data().laundry&&!replace};
      const model=compose(base(),next,level()), blockers=barriers(model,items(),piece);
      const room=rooms().find(r=>r.id===api.room());
      let [x,z]=room?.anchor||(api.focused()&&center)||rooms()[0].anchor;
      if(piece.type==='wallShelf') {
        const fitted=mount({...piece,x,z},model,blockers,room);
        if(!fitted) return note('No solid wall fits here. Try a different room.');
        commit({...next,items:[...items(),fitted]},items().length);
        api.center([fitted.x,fitted.z]);
        return true;
      }
      if(room?.id==='laundry' && ['washer','dryer'].includes(piece.type)) {
        const [left,,right]=room.polygons[0];
        x=piece.type==='washer'?left[0]+1.95:right[0]-1.75;
        z=right[1]-.33-piece.d/24;
        piece.turn=2;
      }
      // Search outward in six-inch increments, keeping additions in the requested room.
      for(let radius=0;radius<105;radius++){
        for(let k=-radius;k<=radius;k++) for(const [u,v] of [[k,radius],[k,-radius],[radius,k],[-radius,k]]) {
          piece.x=Math.round(x*12+u*6)/12; piece.z=Math.round(z*12+v*6)/12;
          if(room&&!room.polygons.some(p=>window.houseScene.contains(p,[piece.x,piece.z]))) continue;
          if(check(piece,model,blockers)) continue;
          commit({...next,items:[...items(),piece]},items().length);
          api.center([piece.x,piece.z]);
          return true;
        }
      }
      note('No clear space here. Try another room or a smaller piece.');
    }
    window.setupImporter({rooms,room:api.room,level,wallRoom(piece,id){
      const model=floor(),blocks=barriers(model,items(),piece);
      const available=r=>mount({...piece,x:r.anchor[0],z:r.anchor[1]},model,blocks,r);
      const wanted=rooms().find(r=>r.id===id);
      return wanted&&available(wanted)?wanted:rooms().find(available);
    },add(piece,id,replace){
      reset();api.focus(id);
      return insert(piece,replace);
    }});
    options('catalog',Object.entries(catalog).map(([key,[name]])=>[key,name]),'sofa');
    click('add',()=>{
      if(!api.room() && !api.focused()) api.focus(rooms()[0].id);
      insert(make($('catalog').value,level()));
    });
    click('duplicate',()=>insert({...current()}));
    click('remove',()=>commit({...data(),items:items().filter((_,n)=>n!==index)},-1));
    const rotate=step=>current().type==='wallShelf'?note('Drag to a different wall to change facing.'):
      change(window.plannerFurniture.rotated(current(),step,floor(),obstacles()));
    click('rotate',()=>rotate(1));
    $('target').onchange=()=>{reset();api.focus($('target').value);};
    $('pieces').onchange=()=>{
      index=Number($('pieces').value);
      if(current()) api.center([current().x,current().z]);
      update();api.draw();
    };
    $('machines').onchange=()=>{
      const next={...data(),laundry:$('machines').checked};

      const main=compose(window.housePlan.floors.main,next,'main');
      if(next.laundry && items().some(i=>i.level==='main' && check(i,main,barriers(main,[],i)))) {
        note('Clear the laundry area first.');update();return;
      }
      commit(next);
    };
    for(const key of ['tiers','support','lift']) $(key).onchange=()=>{
      if(!$(key).value||!$(key).checkValidity()) {update();return;}
      change({...current(),[key]:key==='support'?$(key).value:Number($(key).value)});
    };
    for(const [key,id] of Object.entries({w:'w',d:'d',h:'h',color:'finish',name:'piece-name',url:'product'})) {
      $(id).onchange=()=>{
        const value=$(id).value.trim();
        if(key==='url' && value && !/^https?:\/\/\S+$/i.test(value)) {note('Use an http or https product link.');update();return;}
        if(!$(id).checkValidity() || (!value && key!=='url')) {note('Check the name or size in inches.');update();return;}
        const next={...current(),[key]:['w','h','d'].includes(key)?Number(value):value};
        if(next.estimates) next.estimates=next.estimates.filter(axis=>axis!==key);
        change(next);
      };
    }
    for(const dir of ['undo','redo']) click(dir,()=>{store.step(dir);refresh();});
    $('layouts').onchange=()=>{store.switchTo(Number($('layouts').value));refresh();};
    function nameAction(title,value,fn) {
      $('action').textContent=title;
      $('title-input').value=value.slice(0,70);
      pending=fn;
      $('naming').showModal();$('title-input').select();
    }
    click('cancel',()=>$('naming').close());
    $('name-form').onsubmit=e=>{
      e.preventDefault();
      const name=$('title-input').value.trim();
      if(!name) return;
      $('naming').close();$('library').close();
      pending(name);refresh();
    };
    function fork(l,version) {
      const source=l.name+(version?' · '+version.name:'');
      nameAction('Fork layout',source+' copy',name=>store.add(name,version?.data||l.data,source));
    }
    click('fork',()=>fork(store.current()));
    click('save-version',()=>nameAction('Save version','Version '+(store.current().versions.length+1),name=>store.snapshot(name)));
    click('new-layout',()=>nameAction('New layout','Layout '+(store.book.layouts.length+1),name=>{
      store.add(name);
      reset();
      api.startRoom(rooms()[0].id);
    }));
    click('rename',()=>nameAction('Rename layout',store.current().name,name=>{
      if(name!==store.current().name) store.rename(name);
    }));
    function element(tag,text,cls='') {
      const node=document.createElement(tag);
      node.className=cls;node.textContent=text;return node;
    }
    function action(text,fn) {
      const b=element('button',text,'button');
      b.onclick=fn;return b;
    }
    click('history',()=>{
      const list=$('branches');list.replaceChildren();
      store.book.layouts.forEach((l,n)=>{
        const active=l===store.current();
        const branch=element('div','','branch'+(active?' current':''));
        const row=element('div','','row'), title=element('div','');
        title.append(element('strong',l.name),element('small',(active?'Current · ':'')+count(l.data.items.length)+(l.parent?' · Fork of '+l.parent:'')));
        row.append(title);
        if(!active) row.append(action('Switch',()=>{store.switchTo(n);$('library').close();refresh();}));
        row.append(action('Fork',()=>fork(l)));
        branch.append(row);
        for(const v of l.versions) {
          const line=element('div','','row version'), info=element('div','');
          info.append(element('strong',v.name),element('small',v.time+' · '+count(v.data.items.length)));
          line.append(info,action('Restore',()=>{
            store.switchTo(n);store.commit(v.data);$('library').close();refresh();note('Version restored · Undo to go back');
          }),action('Fork',()=>fork(l,v)));
          branch.append(line);
        }
        list.append(branch);
      });
      $('library').showModal();
    });
    function download(book,filename) {
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(book)],{type:'application/json'}));
      link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    click('backup',()=>download(store.book,'MadoriKit-layouts.json'));
    click('export-one',()=>download(store.exportCurrent(),store.current().name+'.json'));
    click('import',()=>$('file').click());
    $('file').onchange=async()=>{
      const file=$('file').files[0];
      if(!file) return;
      try {
        store.importAll(await file.text());$('library').close();refresh();note('Layouts added as copies');
      } catch {alert('Could not open this backup. Choose an exported MadoriKit JSON file.');}
      $('file').value='';
    };

    // The plan uses the same orthographic span as the WebGL scene.
    function screen(x,z) {
      return [board.clientWidth/2+(x-center[0])*scale,board.clientHeight/2+(z-center[1])*scale];
    }
    function paint(target,span) {
      center=[target[0],target[2]];scale=board.clientHeight/span;
      const ratio=Math.min(devicePixelRatio,2);
      board.width=Math.round(board.clientWidth*ratio);board.height=Math.round(board.clientHeight*ratio);
      ctx.scale(ratio,ratio);
      const piece=drag?.piece||current();
      if(!piece) return;
      const [a,b]=bounds(piece),[l,t]=screen(...a),[r,s]=screen(...b);
      const x=(l+r)/2,y=(t+s)/2;
      const color=drag?.blocked?'#ba3819':'#155f47';
      ctx.strokeStyle=color;ctx.lineWidth=2;
      ctx.fillStyle=drag?.blocked?'#dd361c66':'#29d7a333';
      ctx.fillRect(l,t,r-l,s-t);ctx.strokeRect(l,t,r-l,s-t);
      ctx.fillStyle=color;
      const front=[[x,s],[l,y],[x,t],[r,y]][piece.turn];
      ctx.beginPath();ctx.arc(...front,5,0,Math.PI*2);ctx.fill();
      if(drag?.blocked) return;
      ctx.font='600 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      gaps(piece,drag?.obstacles||obstacles()).forEach((gap,k)=>{
        if(!Number.isFinite(gap)||gap*scale<30) return;
        const [u,v]=[[l,y],[x,t],[r,y],[x,s]][k];
        const dx=[-1,0,1,0][k]*gap*scale,dz=[0,-1,0,1][k]*gap*scale;
        ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(u+dx,v+dz);ctx.stroke();
        const mx=u+dx/2,my=v+dz/2;
        ctx.fillStyle='#fffdf5';ctx.fillRect(mx-18,my-9,36,18);
        ctx.fillStyle=color;ctx.fillText(inches(gap),mx,my);
      });
    }
    function hit(e) {
      if(!scale) return -1;
      const rect=board.getBoundingClientRect();
      const x=e.clientX-rect.left,z=e.clientY-rect.top;
      const hits=items().map((i,n)=>({i,n})).filter(({i})=>{
        if(i.level!==level()) return false;
        const [a,b]=bounds(i),[l,t]=screen(...a),[r,s]=screen(...b);
        return x>=l-3&&x<=r+3&&z>=t-3&&z<=s+3;
      }).sort((a,b)=>Number(a.i.type==='rug')-Number(b.i.type==='rug')||(b.i.lift||0)-(a.i.lift||0));
      return hits[0]?.n??-1;
    }

    const menu=$('piece-menu');
    const commands=[...menu.querySelectorAll('button')];
    function dismiss(focus=false) {
      if(menu.hidden) return;
      menu.hidden=true;
      if(focus) board.focus({preventScroll:true});
    }
    function showMenu(n,x,y) {
      if(!items()[n]) return;
      drag=null;
      index=n;
      note(''); update(); api.draw();
      $('menu-name').textContent=current().name;
      for(const b of commands.slice(0,2)) b.disabled=current().type==='wallShelf';
      menu.hidden=false;
      menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
      menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-8))+'px';
      commands.find(b=>!b.disabled).focus({preventScroll:true});
    }
    function run(action) {
      dismiss(true);
      if(!current()) return;
      if(action==='left') rotate(-1);
      else if(action==='edit') {
        $('w').focus();$('w').select();
      } else $(action).click();
    }
    for(const b of commands) b.onclick=()=>run(b.dataset.action);
    menu.onkeydown=e=>{
      const enabled=commands.filter(b=>!b.disabled);
      const n=enabled.indexOf(document.activeElement);
      if(e.key==='Escape'||e.key==='Tab') dismiss(true);
      else if(e.key==='ArrowDown'||e.key==='ArrowUp')
        enabled[(n+(e.key==='ArrowDown'?1:-1)+enabled.length)%enabled.length].focus();
      else if(e.key==='Home') enabled[0].focus();
      else if(e.key==='End') enabled.at(-1).focus();
      else return;
      e.preventDefault();
    };
    document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)) dismiss();},true);
    window.addEventListener('resize',()=>dismiss());
    window.addEventListener('blur',()=>dismiss());
    window.addEventListener('scroll',()=>dismiss());
    board.addEventListener('wheel',()=>dismiss());
    board.oncontextmenu=e=>{
      const n=hit(e);
      if(n<0) return;
      e.preventDefault();
      showMenu(n,e.clientX,e.clientY);
    };
    board.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||!scale) return;
      board.setPointerCapture(e.pointerId);board.focus({preventScroll:true});
      index=hit(e);
      drag={x:e.clientX,z:e.clientY,center,scale,id:e.pointerId};
      if(current() && e.pointerType==='touch') {
        const start=drag;
        start.hold=setTimeout(()=>{
          if(drag===start) showMenu(index,start.x,start.z);
        },520);
      }
      if(current()) Object.assign(drag,{piece:{...current()},obstacles:obstacles(),floor:floor()});
      update();api.draw();
    };
    board.onpointermove=e=>{
      if(!drag||e.pointerId!==drag.id) return;
      if(drag.hold) {
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.z)<7) return;
        clearTimeout(drag.hold);drag.hold=null;
      }
      const dx=(e.clientX-drag.x)/drag.scale,dz=(e.clientY-drag.z)/drag.scale;
      if(!drag.piece) {api.pan([drag.center[0]-dx,drag.center[1]-dz]);return;}
      const i=drag.piece;
      i.x=Math.round((current().x+dx)*12)/12;i.z=Math.round((current().z+dz)*12)/12;
      if(i.type==='wallShelf') {
        const fitted=mount(i,drag.floor,drag.obstacles,null,2);
        if(fitted) Object.assign(i,fitted);
        drag.blocked=fitted?null:'Drag closer to a clear wall';
        note(drag.blocked||'');api.draw();return;
      }
      if($('snap').checked&&!e.altKey) {
        const [l,n,r,s]=gaps(i,drag.obstacles);
        if(Math.min(l,r)<.26) i.x+=l<r?-l:r;
        if(Math.min(n,s)<.26) i.z+=n<s?-n:s;
      }
      drag.blocked=check(i,drag.floor,drag.obstacles);
      note(drag.blocked?'Blocked · '+drag.blocked:'');
      api.draw();
    };
    function finishDrag(e) {
      if(!drag||e.pointerId!==drag.id) return;
      const {piece,blocked}=drag;drag=null;
      if(piece&&!blocked) change(piece);
      api.draw();
    };
    board.addEventListener('pointerup',finishDrag);
    board.addEventListener('lostpointercapture',finishDrag);
    board.onpointercancel=()=>{drag=null;api.draw();};
    function shortcuts(e) {
      if(!current()||drag||e.metaKey||e.ctrlKey||e.altKey) return;
      const key=e.key.toLowerCase();
      if(key==='r') run(e.shiftKey?'left':'rotate');
      else if(key==='d') run('duplicate');
      else if(key==='delete'||key==='backspace') run('remove');
      else return;
      e.preventDefault();
    }
    menu.addEventListener('keydown',shortcuts);
    board.onkeydown=e=>{
      if(!current()||drag||e.metaKey||e.ctrlKey||e.altKey) return;
      if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')) {
        e.preventDefault();
        const rect=board.getBoundingClientRect();
        const [x,y]=screen(current().x,current().z);
        showMenu(index,x+rect.left,y+rect.top);
        return;
      }
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(delta){
        e.preventDefault();const step=e.shiftKey?1:1/12;
        change({...current(),x:current().x+delta[0]*step,z:current().z+delta[1]*step});
      } else shortcuts(e);
    };
    return {floor,paint,update,reset,note,current,save:store.save};
  }
  window.createDesigner=create;
})();
