// Read only the named files of a trusted house pack. Never serve a directory.
const fs=require('node:fs'),path=require('node:path');
const content=new Set(['plan.js','scene.js','surroundings.js','furnishings.js','index.html','floor-plan.png']);
function build(pack=__dirname){
  function read(name,encoding='utf8'){
    if(path.basename(name)!==name) throw Error('Invalid asset');
    return fs.readFileSync(path.join(content.has(name)?pack:__dirname,name),encoding);
  }
  let html=read('index.html');
  if(html.includes('src="floor-plan.png"'))
    html=html.replace('src="floor-plan.png"',()=>'src="data:image/png;base64,'+read('floor-plan.png','base64')+'"');
  return html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
    .replace(/<script src="([^"]+)" defer><\/script>/g,(_,file)=>{
      const js=read(file);
      if(/<\/script/i.test(js)) throw Error('Invalid inline script');
      return '<script>\n'+js+'\n</script>';
    });
}
module.exports=build;
