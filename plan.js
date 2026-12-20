// Fictional split-level studio. All coordinates are in feet, item sizes in inches.
(() => {
  const rect=(x,z,r,b)=>[[x,z],[r,z],[r,b],[x,b]];
  function level(main){
    const walls=[];
    const wall=(a,b,kind='solid',exterior=true)=>walls.push({a,b,kind,exterior});
    for(const z of [9,39]){
      wall([5,z],[10,z]); wall([10,z],[20,z],'window');
      wall([20,z],[32,z]); wall([32,z],[40,z],'window');wall([40,z],[44,z]);
    }
    for(const x of [5,44]) wall([x,9],[x,39]);
    wall([28,9],[28,21],'solid',false);
    wall([28,21],[28,25],'door',false);
    wall([28,25],[28,39],'solid',false);
    const stairs=[[8,35],[17,38]];
    const furnishings=[{bounds:[[7,15],[10,22]],bottom:0,top:2.4,color:'#546878',radius:.22,collides:true},
      {bounds:[[12,16],[14,21]],bottom:0,top:1.5,color:'#b98b65',collides:true}];
    return {outline:rect(5,9,44,39),walls,stairs,opening:main?stairs:undefined,arrival:[22,29],
      fixtures:[],furnishings,furnishedObstacles:furnishings,rooms:[
        {id:'studio',name:main?'Living room':'Studio',anchor:[17,23],size:[276,360],surface:'wood',polygons:[rect(5,9,28,39)]},
        {id:'office',name:main?'Office':'Workshop',anchor:[36,23],size:[192,360],surface:'wood',polygons:[rect(28,9,44,39)]}
      ]};
  }
  window.housePlan={floors:{main:level(true),lower:level(false)},WALL_HEIGHT:8,formatSize:size=>size.map(n=>n/12+'′').join(' × ')};
})();
