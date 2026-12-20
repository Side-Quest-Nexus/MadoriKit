(() => {
  "use strict";
  const {examples,known,read}=window.productReader;
  const {catalog,make}=window.plannerFurniture;
  const $=id=>document.getElementById(id);
  const field=k=>$('import-'+k);
  const dialog=$('product-dialog'), link=$('link-input'), status=$('product-status');
  const hosted=!!window.explorerSession, visionEnabled=!!window.explorerSession?.vision;
  const fields=['name','w','d','h','material','price'];
  function message(s,warning=false) {
    status.textContent=s;
    status.classList.toggle('warning',warning);
  }
  function productUrl() {
    const u=new URL(link.value.trim());
    if(u.protocol!=='https:'||u.username||u.password) throw Error('Use a public HTTPS link.');
    return u.href;
  }
  function preview(info,source) {
    for(const k of fields) field(k).value=String(info[k]??'').slice(0,k==='price'?30:60);
    field('type').value=info.type||'custom';
    field('color').value=info.color||catalog[field('type').value][4];
    const photo=typeof info.photo==='string'&&/^https:\/\/\S+$/i.test(info.photo);
    $('photo').hidden=!photo;
    if(photo) $('photo').href=info.photo;
    else $('photo').removeAttribute('href');
    const complete=info.w&&info.d&&info.h;
    message(source+(complete?' · Check dimensions and finish before adding.':' · Fill in missing dimensions in inches.'),!complete);
  }
  async function fetchText(url,signal,helper=false) {
    const response=await fetch(helper?'/product':url,{
      signal,credentials:helper?'same-origin':'omit',referrerPolicy:helper?'same-origin':'no-referrer',redirect:'error',
      ...(helper?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})}:{})
    });
    if(!response.ok||!response.body) throw Error();
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let html='',size=0;
    while(true) {
      const {value,done}=await reader.read();
      if(done) break;
      if((size+=value.length)>8000000) {await reader.cancel();throw Error();}
      html+=decoder.decode(value,{stream:true});
    }
    return html+decoder.decode();
  }
  function drawPreview(piece) {
    const canvas=$('shape-view'),ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const scale=Math.min(410/(piece.w+.42*piece.d),278/(piece.h+.22*piece.d+.06*piece.w));
    const project=(x,z,y)=>[230+scale*(x-.42*z),160+scale*(piece.h/2-y+.22*z+.06*x)];
    const face=(points,fill,shade)=>{
      ctx.beginPath();
      for(const [x,y] of points) ctx.lineTo(x,y);
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
      ctx.fillStyle=shade;ctx.fill();
      ctx.strokeStyle='#39251338';ctx.stroke();
    };
    const parts=window.plannerFurniture.parts({...piece,x:0,z:0,turn:0,lift:0});
    parts.sort((a,b)=>a.bounds[0][1]-b.bounds[0][1]||a.bottom-b.bottom);
    for(const {bounds:[[l,n],[r,s]],top,bottom,color} of parts) {
      const pt=(x,z,y)=>project(x*12,z*12,y*12);
      const a=pt(l,s,top),b=pt(r,s,top),c=pt(r,n,top),d=pt(l,n,top);
      const e=pt(l,s,bottom),f=pt(r,s,bottom),g=pt(r,n,bottom);
      face([a,b,c,d],color,'#ffffff38');
      face([b,c,g,f],color,'#25180955');
      face([a,b,f,e],color,'#58340a0a');
    }
  }
  function setup({rooms,room,level,add,wallRoom}) {
    let photoParts=null, source='', imageVersion=0;
    const choice=$('use-shape'), photoBox=$('vision'), note=$('vision-note');
    const sizes=['w','d','h'];
    const markEstimate=(key,value)=>{
      field(key).classList.toggle('estimate',value);
      field(key).title=value?'Estimated from photo. Confirm against listing.':'';
    };
    const activeShape=()=>photoParts && choice.checked ? photoParts:null;
    function resetPhoto() {
      imageVersion++;
      source='';photoParts=null;
      $('reference').removeAttribute('src');
      $('photo-source').hidden=true;
      $('shape-choice').hidden=true;
      $('use-listing').hidden=$('photo').hidden;
      note.textContent='';
      for(const k of sizes) markEstimate(k,false);
    }
    const guide=$('vision-guide');
    guide.setAttribute('role','status');
    const accessMessages={
      available:'Photo modeling requires approval. Requesting access shares your sign-in email with the site owner.',
      pending:'AI access requested. Reload after approval. You can still import a link or enter dimensions.',
      denied:'AI access is restricted for this account. You can still import a link or enter dimensions.',
      approved:'Your AI access is approved. Photo analysis is currently offline.',
      disabled:'Photo analysis is disabled. You can still load HTML or paste dimensions.'
    };
    const access=window.explorerSession?.ai||'disabled';
    guide.textContent=visionEnabled?
      'Choose, paste or drop a photo of one item. A clear three-quarter view works best.':accessMessages[access];
    if(access==='available'){
      const request=document.createElement('button');
      request.type='button';
      request.className='button primary';
      request.textContent='Request AI access';
      guide.after(request);
      request.onclick=async()=>{
        request.disabled=true;
        try{
          const result=await fetch('/request-ai',{method:'POST',headers:{'Content-Type':'application/json'},
            body:'{}',redirect:'error',signal:AbortSignal.timeout(10000)});
          if(!result.ok) throw Error();
          const {ai}=await result.json();
          guide.textContent=ai==='approved'?'Access approved. Reload to continue.':accessMessages[ai];
          request.remove();
        }catch{
          guide.textContent='Could not request access. Reload to check your sign-in and try again.';
          request.disabled=false;
        }
      };
    }
    $('choose-photo').disabled=!visionEnabled;
    $('use-listing').disabled=!visionEnabled;
    $('analyze').disabled=!visionEnabled;
    choice.onchange=()=>redraw(true);
    function showSource(value) {
      cancel();
      imageVersion++;
      source=value;
      $('reference').src=value;
      $('photo-source').hidden=false;
      note.textContent='Review the selected image before sending.';
    }
    // Resize in memory to remove file metadata and keep the upload small.
    async function jpeg(file) {
      if(!/^image\/(jpeg|png|webp|avif)$/i.test(file.type)||file.size>20000000) throw Error();
      const img=await createImageBitmap(file);
      try {
        const ratio=Math.min(1,1280/Math.max(img.width,img.height));
        const c=document.createElement('canvas');
        c.width=Math.max(1,Math.round(img.width*ratio));c.height=Math.max(1,Math.round(img.height*ratio));
        const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
        return c.toDataURL('image/jpeg',.9);
      } finally {img.close();}
    }
    async function chooseFile(file) {
      photoBox.open=true;
      if(!file||!visionEnabled) return;
      cancel();
      source='';$('photo-source').hidden=true;$('reference').removeAttribute('src');
      const token=++imageVersion;
      try {
        const src=await jpeg(file);
        if(token===imageVersion) showSource(src);
      } catch {
        if(token===imageVersion) note.textContent='Choose a JPEG, PNG, WebP or AVIF image up to 20 MB.';
      }
    }
    $('choose-photo').onclick=()=>$('photo-file').click();
    $('photo-file').onchange=e=>{chooseFile(e.target.files[0]);e.target.value='';};
    $('use-listing').onclick=()=>{
      if(!$('photo').hidden) showSource($('photo').href);
    };
    dialog.onpaste=e=>{
      const file=e.clipboardData?.files?.[0];
      if(file?.type.startsWith('image/')) {e.preventDefault();chooseFile(file);}
    };
    const errors={
      approval:'AI access is unavailable. Reload to check approval.',
      setup:'Photo analysis is unavailable on this site.',
      image:'This image could not be read. Try a screenshot of the product instead.',
      'no-item':'No clear furniture item found. Try a closer crop of a single piece.',
      model:'The shape could not be built. Try another angle.',
      busy:'Another photo is still being analyzed. Try again shortly.',
      quota:'API usage limit reached. Check your OpenAI account before retrying.',
      service:'Could not reach the analysis service. Your listing details are unchanged.'
    };
    $('analyze').onclick=async()=>{
      if(!visionEnabled||!source) return;
      cancel();
      const token=generation;
      busy(true);
      note.textContent='Analyzing the shape and finishes…';
      try {
        let image=source;
        // Browsers can convert AVIF to JPEG when the image host allows it.
        if(/^https:/i.test(source)) {
          try {
            const res=await fetch(source,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)});
            if(res.ok && +res.headers.get('content-length')<=20000000) image=await jpeg(await res.blob());
          } catch { /* A public URL can also be read by the API. */ }
        }
        if(token!==generation) return;
        const params={image,name:field('name').value};
        for(const k of sizes) params[k]=Number(field(k).value)||null;
        const res=await fetch('/vision',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(params),signal:AbortSignal.timeout(95000),redirect:'error'});
        const result=await res.json();
        if(token!==generation) return;
        if(!res.ok) throw Error(result.error);
        if(!window.photoModel.validParts(result.parts)||!Object.hasOwn(catalog,result.type)) throw Error('model');
        photoParts=result.parts;
        choice.checked=true;$('shape-choice').hidden=false;
        if(!field('name').value) field('name').value=result.name;
        if(!field('material').value) field('material').value=result.material;
        field('type').value=result.type;field('color').value=result.color;
        for(const k of sizes) {
          if(!field(k).value||field(k).classList.contains('estimate')) {
            field(k).value=result[k]||'';
            markEstimate(k,!!result[k]);
          }
        }
        field('tiers').value=result.tiers;field('support').value=result.support;
        if(result.type==='wallShelf') field('lift').value=Math.max(0,Math.min(46,95-Number(field('h').value)));
        if(result.type==='washer'||result.type==='dryer') suggestRoom();
        redraw(true);
        note.textContent='Shape ready. Check the preview and measurements below.';
        message('Photo approximation · Gold fields are estimates. Verify them against the listing.',true);
      } catch(e) {
        if(token===generation) note.textContent=Object.hasOwn(errors,e.message)?errors[e.message]:errors.service;
      } finally {if(token===generation) busy(false);}
    };
    function settings() {
      return {support:field('support').value,tiers:Number(field('tiers').value),lift:Number(field('lift').value)};
    }
    function redraw(suggest=false) {
      const mounted=field('type').value==='wallShelf';
      $('import-mount').hidden=!mounted;
      const geometry=activeShape();
      const visible=mounted||photoParts!==null;
      $('model-preview').hidden=!visible;
      $('shape-title').textContent=geometry?'Photo model · '+geometry.length+' parts':catalog[field('type').value][0];
      $('shape-caption').textContent=geometry?'Proportions are inferred from the photo.':'Approximate catalog geometry.';
      for(const k of ['tiers','lift','support']) field(k).disabled=!mounted;
      if(!visible) return;
      if(geometry) for(const k of ['tiers','support']) field(k).disabled=true;
      const piece={...make(field('type').value,level()),...(mounted?settings():{}),color:field('color').value};
      if(geometry) piece.parts=geometry;
      for(const k of ['w','d','h']) piece[k]=Number(field(k).value);
      const hint=$('mount-hint');
      const valid=piece.w>=1&&piece.d>=1&&piece.h>=.1&&(!mounted||(piece.tiers>=1&&piece.tiers<=8&&Number.isInteger(piece.tiers)));
      $('shape-view').hidden=!valid;
      if(!valid) {hint.textContent='Enter the missing measurements to preview.';return;}
      drawPreview(piece);
      if(!mounted) {hint.textContent='Adjust overall dimensions to scale this shape.';return;}
      if(piece.lift+piece.h>96) {hint.textContent='Lower the shelf to fit the 96″ ceiling.';return;}
      const target=$('destination'),best=wallRoom(piece,target.value);
      if(!best) hint.textContent='No clear wall fits on this floor.';
      else if(best.id!==target.value) {
        if(suggest) {target.value=best.id;showLaundry();}
        hint.textContent=(suggest?'Suggested ':'Try ')+best.name+' for a clear wall.';
      } else hint.textContent='Fits a modeled wall in '+best.name+' at this height.';
    }
    function display(info,source) {
      preview(info,source);resetPhoto();
      if(visionEnabled&&info.photo) photoBox.open=true;
      for(const k of ['tiers','lift','support']) field(k).value=info[k]??({tiers:3,lift:46,support:'frames'})[k];
      suggestRoom();redraw(true);
    }
    for(const k of ['w','d','h','color','lift','support','tiers']) field(k).oninput=()=>{
      if(sizes.includes(k)) markEstimate(k,false);
      redraw();
    };

    function showLaundry() {
      $('replace-row').hidden=$('destination').value!=='laundry'||!$('machines').checked;
    }
    $('destination').onchange=()=>{showLaundry();redraw();};
    function suggestRoom() {
      if(['washer','dryer'].includes(field('type').value) && level()==='main') $('destination').value='laundry';
      else $('destination').value=room()||rooms()[0].id;
      showLaundry();
    }
    let generation=0;
    const busy=val=>{
      $('analyze').disabled=!visionEnabled||val;
      $('lookup').disabled=val;
      $('place').disabled=val;
      $('lookup').textContent=val?'Reading…':'Read link';
    };
    const cancel=()=>{generation++;busy(false);};
    function parse(text,source) {
      const info=read(text,link.value);
      if(source==='Pasted text' && !info.w&&!info.d&&!info.h) {
        message('Use labeled sizes such as Width 32 in, Depth 12 in, Height 79 in. You can also enter the sizes below.',true);
        return;
      }
      if(source==='Pasted text' && field('name').value && info.type==='custom') {
        for(const k of ['w','d','h']) if(info[k]) {field(k).value=info[k];markEstimate(k,false);}
        redraw(true);message('Updated recognized sizes. Check all three measurements before adding.');
        return;
      }
      display(info,source);
      if(!info.w||!info.h||!info.d) $('specs').open=true;
    }
    async function lookup() {
      cancel();
      let url;
      try {url=productUrl();} catch {message('Enter a public HTTPS product link.',true);return;}
      const match=known(url);
      if(match) {display(match,'Offline model match');return;}
      const token=generation;
      busy(true);
      let info;
      try {
        const canRetry=hosted;
        for(const helper of canRetry?[false,true]:[false]) {
          message(helper?'Trying the server HTML reader…':'Reading the retailer’s page…');
          try {
            const text=await fetchText(url,AbortSignal.timeout(helper?15000:5500),helper);
            if(token!==generation) return;
            const result=helper?JSON.parse(text):read(text,url);
            if(!info || [result.w,result.d,result.h].filter(Boolean).length>=[info.w,info.d,info.h].filter(Boolean).length) info=result;
            if(info.w&&info.d&&info.h) {
              display(info,helper?'Downloaded listing':'Retailer page');
              return;
            }
          } catch {if(token!==generation) return;}
        }
        // Retain clues from descriptive URL slugs even when only the title is public.
        const slug=new URL(url).pathname.split('/').sort((a,b)=>b.length-a.length)[0].replace(/[-_]+/g,' ').trim();
        const guess=read(slug,url);
        if(!info||!info.name||/blocked|forbidden|denied|captcha|just a moment|robot/i.test(info.name)) info=guess;
        display(info,'Partial details');
        $('specs').open=true;
        message('Incomplete listing. '+'Drop a saved HTML page here or paste the product specs.',true);
      } finally {if(token===generation) busy(false);}
    }
    $('lookup').onclick=lookup;
    link.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();lookup();}};
    link.oninput=()=>{
      cancel();
      display({},'New link');
      message('Choose Read link or fill in the details below.');
    };
    for(const [name,url] of examples) {
      const b=document.createElement('button');
      b.className='button';b.textContent=name.replace('IKEA ','');
      b.onclick=()=>{link.value=url;$('listing-text').value='';lookup();};
      $('examples').append(b);
    }
    for(const [type,[name]] of Object.entries(catalog)) field('type').add(new Option(name,type));
    field('type').onchange=()=>{suggestRoom();field('color').value=catalog[field('type').value][4];redraw(true);};
    $('parse').onclick=()=>{cancel();parse($('listing-text').value,'Pasted text');};
    $('page-file').onclick=()=>$('page-input').click();
    $('page-input').onchange=e=>{loadFile(e.target.files[0]);e.target.value='';};
    dialog.ondragover=e=>{e.preventDefault();};
    dialog.ondrop=e=>{e.preventDefault();loadFile(e.dataTransfer.files[0]);};
    async function loadFile(file) {
      cancel();
      const token=generation;
      if(!file) return;
      if(file.type.startsWith('image/')) return chooseFile(file);
      if(!/\.(html?|txt)$/i.test(file.name)) return message('Choose an HTML or text file.',true);
      if(file.size>8000000) return message('Use a page smaller than 8 MB, or paste the measurements.',true);
      try {
        const text=await file.text();
        if(token===generation) parse(text,'Saved page');
      } catch {message('Couldn’t read the file. Paste the listing text instead.',true);}
    };
    $('import-product').onclick=()=>{
      const list=rooms();
      $('destination').replaceChildren(...list.map(r=>new Option(r.name,r.id)));
      $('destination').value=room()||list[0].id;
      $('replace-machines').checked=false;showLaundry();
      $('product-intro').textContent=hosted?'Read supported store links or paste the listing details.':'Use a link, drop saved HTML, or try an offline example.';
      link.value='';$('listing-text').value='';$('specs').open=false;
      display({},'Manual entry');
      message('Review the product and enter any missing sizes in inches.');
      dialog.showModal();link.focus();
    };
    $('product-close').onclick=()=>dialog.close();
    dialog.onclose=()=>{cancel();resetPhoto();photoBox.open=false;};
    $('review').onsubmit=e=>{
      e.preventDefault();
      const piece=make(field('type').value,level());
      try {piece.url=link.value.trim()?productUrl():'';}
      catch {message('Use an HTTPS product link or clear the URL.',true);return;}
      for(const k of fields) piece[k]=['w','d','h'].includes(k)?Number(field(k).value):field(k).value.trim();
      if(!piece.name) return message('Enter the product name.',true);
      piece.color=field('color').value;
      if(activeShape()) piece.parts=activeShape();
      if(piece.type==='wallShelf') {
        Object.assign(piece,settings());
        if(piece.lift+piece.h>96) return message('The top must be at or below 96 inches.',true);
      }
      if(activeShape()) piece.estimates=sizes.filter(k=>field(k).classList.contains('estimate'));
      if(!$('photo').hidden) piece.photo=$('photo').href;
      const result=add(piece,$('destination').value,!$('replace-row').hidden&&$('replace-machines').checked);
      if(result) dialog.close();
      else if(piece.type==='wallShelf') message('No solid wall fits at this height. Choose a different room or height.',true);
      else message('No clear space in this room. Try another room or move existing furniture first. Check the appliance replacement option for laundry.',true);
    };
  }
  window.setupImporter=setup;
})();
