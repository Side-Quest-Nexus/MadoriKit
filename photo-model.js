// Shared contract for the server, renderer and saved layouts. All positions are
// percentages of the product envelope, independent of the user's measurements.
(() => {
  'use strict';
  const hex=value=>typeof value==='string' && /^#[a-f0-9]{6}$/i.test(value);
  const axes=[['left','right'],['back','front'],['bottom','top']];
  function validParts(parts) {
    return Array.isArray(parts)&&parts.length>0&&parts.length<=32&&parts.every(p=>
      p && (p.finish==='main'||hex(p.finish)) && Number.isFinite(p.round)&&p.round>=0&&p.round<=50 &&
      axes.every(([a,b])=>Number.isFinite(p[a])&&Number.isFinite(p[b])&&0<=p[a]&&p[a]<p[b]&&p[b]<=100));
  }
  function fit(parts) {
    if(!validParts(parts)) throw Error('Invalid geometry');
    const result=parts.map(({left,right,back,front,bottom,top,round,finish})=>
      ({left,right,back,front,bottom,top,round,finish}));
    for(const [a,b] of axes) {
      const low=Math.min(...parts.map(p=>p[a])),high=Math.max(...parts.map(p=>p[b]));
      for(const p of result) for(const k of [a,b]) p[k]=Math.round((p[k]-low)*10000/(high-low))/100;
    }
    if(!validParts(result)) throw Error('Invalid geometry');
    return result;
  }
  const api={validParts,fit,hex};
  if(typeof window!=='undefined') window.photoModel=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})();
