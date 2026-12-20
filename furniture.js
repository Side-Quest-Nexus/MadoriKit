(() => {
  "use strict";
  // Dimensions in inches, center coordinates in plan feet. Front points south at turn 0.
  const catalog = {
    sofa: ['Sofa', 86, 36, 34, '#526f86'],
    sectional: ['Sectional', 108, 66, 34, '#728077'],
    chair: ['Armchair', 32, 33, 34, '#b29579'],
    tv: ['TV with stand', 67, 14, 43, '#30363b'],
    console: ['Media console', 72, 17, 24, '#916e50'],
    wallShelf: ['Wall shelf',31.5,10.25,33.5,'#c79b63'],
    shelf: ['Bookshelf', 32, 12, 79, '#ae8962'],
    coffee: ['Coffee table', 44, 24, 17, '#916b4b'],
    table: ['Dining table', 72, 38, 30, '#946d4a'],
    seat: ['Dining chair', 18, 20, 34, '#88705c'],
    desk: ['Desk', 54, 26, 30, '#ad8769'],
    bed: ['Queen bed', 64, 84, 46, '#7a908c'],
    rug: ['Area rug', 96, 120, .5, '#cdab86'],
    washer: ['Washer', 27, 31, 39, '#e4e6e7'],
    dryer: ['Dryer', 27, 31, 39, '#bcc6cb'],
    custom: ['Custom piece', 36, 24, 36, '#9d8975']
  };
  function make(type,level) {
    const [name,w,d,h,color] = catalog[type];
    const mount=type==='wallShelf'?{lift:46,tiers:3,support:'frames'}:{};
    return {...mount,type,level,name,w,d,h,color,turn:0,x:0,z:0,url:''};
  }
  function bounds({x,z,w,d,turn}) {
    const [a,b] = turn%2 ? [d/24,w/24] : [w/24,d/24];
    return [[x-a,z-b],[x+a,z+b]];
  }
  function parts(item) {
    const {type,turn,x,z,color,w,d,h} = item;
    const pieces = [];
    const [a,b] = [[1,0],[0,1],[-1,0],[0,-1]][turn];
    function point(u,v) {
      const dx=(u-.5)*w/12, dz=(v-.5)*d/12;
      return [x+a*dx-b*dz,z+b*dx+a*dz];
    }
    function box(u,v,r,s,low,high,finish=color,round=0) {
      const [l,n]=point(u,v), [right,south]=point(r,s);
      pieces.push({custom:true,bounds:[[Math.min(l,right),Math.min(n,south)],[Math.max(l,right),Math.max(n,south)]],
        bottom:low*h/12+.006,top:high*h/12+.006,color:finish,radius:Math.min(round,(r-u)*w/24,(s-v)*d/24),collides:false});
    }
    const dark='#353938', cream='#f2ebdf';
    function legs(top) {
      for(const u of [.04,.89]) for(const v of [.05,.88]) box(u,v,u+.07,v+.07,0,top,dark);
    }
    if(item.parts) {
      for(const p of item.parts) {
        const radius=Math.min(w*(p.right-p.left),d*(p.front-p.back))*p.round/120000;
        box(p.left/100,p.back/100,p.right/100,p.front/100,p.bottom/100,p.top/100,
          p.finish==='main'?color:p.finish,radius);
      }
      for(const part of pieces) {part.bottom+=(item.lift||0)/12;part.top+=(item.lift||0)/12;}
      return pieces;
    }
    switch(type) {
      case 'sectional': case 'chair': case 'sofa': {
        const depth=type==='sectional'?.55:1, count=type==='chair'?1:3;
        box(0,0,1,depth,.08,.35,color,.09);
        box(0,0,1,depth*.2,.35,1,color,.13);
        for(const u of [0,.91]) box(u,.17*depth,u+.09,depth,.35,.72,color,.09);
        for(let i=0;i<count;i++) {
          const u=.09+i*.82/count, end=u+.82/count-.005;
          box(u,.2*depth,end,depth,.35,.5,color,.1);
          box(u,.2*depth,end,.37*depth,.5,.94,color,.13);
        }
        if(depth<1) box(.63,depth,1,1,.08,.5,color,.1);
        break;
      }
      case 'bed':
        box(0,0,1,1,.05,.32);
        box(0,0,1,.06,.32,1);
        box(.01,.06,.99,1,.32,.52,cream,.13);
        box(0,.33,1,1,.52,.55,color,.08);
        for(const u of [.05,.53]) box(u,.09,u+.42,.29,.52,.64,'#ffffff',.18);
        break;
      case 'tv':
        box(.29,0,.71,1,0,.04,dark);
        box(.45,.38,.55,.62,.04,.18,dark);
        box(0,.4,1,.59,.1,1);
        box(.013,.59,.987,.6,.12,.98,'#152637');
        break;
      case 'washer': case 'dryer':
        box(0,0,1,.95,0,1);
        box(.06,.95,.94,.99,.81,.96,dark);
        box(.12,.95,.88,1,.14,.72,'#596974',.1);
        box(.2,1,.8,1.001,.2,.66,'#25303a');
        break;
      case 'wallShelf': {
        const {tiers,support,lift}=item;
        const gauge=Math.min(.75/h,.45/tiers), rim=Math.min(.76/d,.14);
        const frames=support==='frames';
        const tone=m=>'#'+color.slice(1).match(/../g).map(pair=>Math.min(255,Math.round(parseInt(pair,16)*m)).toString(16).padStart(2,'0')).join('');
        const span=frames?.66:1-gauge;
        for(let j=0;j<tiers;j++) {
          const y=tiers===1?.5-gauge/2:(1-gauge-span)/2+j*span/(tiers-1);
          box(0,support==='floating'?0:rim,1,frames?1-rim:1,y,y+gauge,tone(j%2?1.04:1),.025);
        }
        if(support!=='floating') for(const u of [.25,.75]) {
          const l=u-.038,r=u+.038;
          box(l,0,r,rim,0,1,tone(.87));
          if(frames) {
            box(l,1-rim,r,1,0,1,tone(1.06),.018);
            for(const y of [0,1-gauge]) box(l,rim,r,1-rim,y,y+gauge,tone(.94));
          }
        }
        for(const p of pieces) {p.bottom+=lift/12;p.top+=lift/12;}
        break;
      }
      case 'shelf': case 'console': {
        box(0,0,1,.06,0,1,'#695644');
        for(const u of [0,.95]) box(u,.06,u+.05,1,0,1);
        const cubes=type==='shelf' && /kallax/i.test(item.name);
        if(cubes) box(.475,.06,.525,1,0,1);
        const rows=type==='console'?2:cubes?4:Math.max(1,Math.round(h/14));
        for(let i=0;i<=rows;i++) box(.05,.06,.95,1,i/rows*.97,i/rows*.97+.03);
        break;
      }
      case 'seat':
        legs(.46);box(0,0,1,1,.46,.54);box(0,0,1,.1,.54,1);break;
      case 'desk': case 'coffee': case 'table':
        legs(.9);box(0,0,1,1,.9,1,color,.07);break;
      case 'rug':
        box(0,0,1,1,0,.7,cream);box(.025,.025,.975,.975,.7,1);break;
      default: box(0,0,1,1,0,1);
    }
    return pieces;
  }
  function compose(base, data, level) {
    const items=data.items.filter(i=>i.level===level);
    const fixed=base.furnishings.filter(p=>p.layer==='fixed'||(p.layer==='laundry'&&data.laundry));
    const blocks=items.filter(i=>i.type!=='rug' && (i.lift||0)<72).map(i=>({bounds:bounds(i),collides:true}));
    const obstacles=[...base.fixtures,...fixed.filter(p=>p.collides),...blocks];
    return {...base,furnishings:[...fixed,...items.flatMap(parts)],furnishedObstacles:obstacles,designBlocks:blocks};
  }
  // Wall and object faces used by both clearance guides and placement checks.
  function barriers(floor,items,except) {
    const result = floor.walls.map(({a,b,exterior,kind})=>{
      const pad=exterior?.25:kind==='leaf'?.065:.16;
      const doorway=['door','passage','slider','closet','cupboard','garage'].includes(kind);
      return {label:doorway?'Doorway':'Wall',bounds:[a.map((v,i)=>Math.min(v,b[i])-pad),a.map((v,i)=>Math.max(v,b[i])+pad)]};
    });
    result.push({label:'Stairs',bounds:floor.opening||floor.stairs});
    for(const {bounds:rect,height} of floor.fixtures) {
      const [[l,n],[r,s]]=rect;
      result.push(height===8?{label:'Column',bounds:rect}:{label:'Fireplace',bounds:[[l-.15,n-1.24],[r+.15,s]]});
    }
    const bottom=except.lift||0,top=bottom+except.h;
    for(const p of floor.furnishings) if(!p.custom && (except.type==='wallShelf'?
      p.bottom*12<top&&p.top*12>bottom:p.collides||p.bottom===0)) result.push({label:'Fixture',bounds:p.bounds});
    for(const i of items) if(i!==except && i.level===except.level && (i.type==='rug')===(except.type==='rug')
      && (i.lift||0)<top && (i.lift||0)+i.h>bottom)
      result.push({label:i.name,bounds:bounds(i)});
    return result;
  }
  // Search both faces of solid wall runs. The local back of a shelf touches the wall.
  function mount(item,floor,obstacles,room=null,reach=Infinity) {
    let best,score=reach;
    for(const {a,b,kind,exterior} of floor.walls) {
      if(kind!=='solid'||(a[0]!==b[0]&&a[1]!==b[1])) continue;
      const u=a[0]===b[0]?1:0, v=1-u;
      const lo=Math.min(a[u],b[u])+item.w/24,hi=Math.max(a[u],b[u])-item.w/24;
      if(hi<lo) continue;
      const pos=[item.x,item.z], desired=Math.max(lo,Math.min(hi,pos[u]));
      for(const sign of [-1,1]) {
        const depth=a[v]+sign*((exterior?.25:.16)+item.d/24);
        if(Math.abs(depth-pos[v])>score) continue;
        const turn=u===0?(sign===1?0:2):(sign===1?3:1);
        const candidates=[desired,lo,hi];
        // Include obstacle edges, so small available gaps aren't missed by a coarse grid.
        for(const {bounds:[l,r]} of obstacles) {
          if(l[v]>=depth+item.d/24 || r[v]<=depth-item.d/24) continue;
          candidates.push(l[u]-item.w/24,r[u]+item.w/24);
        }
        if(room) for(const polygon of room.polygons) {
          const coords=polygon.map(p=>p[u]);
          candidates.push(Math.min(...coords)+item.w/24,Math.max(...coords)-item.w/24);
        }
        for(const along of candidates) {
          if(along<lo||along>hi) continue;
          const distance=Math.hypot(depth-pos[v],along-pos[u]);
          if(distance>score) continue;
          const [x,z]=u===0?[along,depth]:[depth,along];
          if(room&&!room.polygons.some(p=>window.houseScene.contains(p,[x,z]))) continue;
          const next={...item,x,z,turn};
          if(!check(next,floor,obstacles)) {best=next;score=distance;}
        }
      }
    }
    return best;
  }
  function check(item, floor, obstacles) {
    if((item.lift||0)+item.h>96) return 'Above ceiling';
    const [[l,n],[r,s]]=bounds(item);
    if(![[l,n],[r,n],[l,s],[r,s]].every(p=>window.houseScene.contains(floor.outline,p))) return 'Outside the house';
    return obstacles.find(({bounds:[[a,b],[c,e]]})=>l<c-.0001 && r>a+.0001 && n<e-.0001 && s>b+.0001)?.label;
  }
  function gaps(item, obstacles) {
    const [lo,hi]=bounds(item);
    return [0,1,2,3].map(k=>{
      const i=k%2,j=1-i;
      let gap=Infinity;
      for(const {bounds:[a,b]} of obstacles) {
        if(lo[j]>=b[j]||hi[j]<=a[j]) continue;
        const delta=k<2?lo[i]-b[i]:a[i]-hi[i];
        if(delta>=-.0001) gap=Math.min(gap,Math.max(0,delta));
      }
      return gap;
    });
  }
  function rotated(item,step,floor,obstacles) {
    const next={...item,turn:(item.turn+step+4)%4};
    if(!check(next,floor,obstacles)) return next;
    // Shift only along the expanding axis, keeping the old center inside the piece.
    const [oldLo]=bounds(item), [lo]=bounds(next);
    const axis=lo[0]<oldLo[0]?0:1;
    const expansion=oldLo[axis]-lo[axis];
    const free=gaps(item,obstacles);
    const offset=Math.max(0,expansion-free[axis])-Math.max(0,expansion-free[axis+2]);
    if(axis===0) next.x+=offset;
    else next.z+=offset;
    return next;
  }
  const api={catalog,make,bounds,parts,compose,barriers,check,gaps,rotated,mount};
  if(typeof window!=='undefined') window.plannerFurniture=api;
  if(typeof module!=='undefined') module.exports=api;
})();
