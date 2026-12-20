(() => {
  "use strict";

  const { WALL_HEIGHT } = window.housePlan;


  const palette = {
    wood: '#ccaa87', bed: '#ccaa87', tile: '#c5bdb0', concrete: '#c8ccc3',
    base: '#788983', edge: '#687c73', wall: '#f3eee1', wallTop: '#62786d',
    trim: '#b4c3b8', floor: '#ccaa87', step: '#b29977', active: '#b9d2ac'
  };

  const rgb = hex => hex.match(/[a-f\d]{2}/gi).map(channel => parseInt(channel, 16) / 255);
  const subtract = (a, b) => a.map((value, index) => value - b[index]);
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
  const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
  const normalized = value => {
    const length = Math.hypot(...value);
    return value.map(component => component / length);
  };

  function contains(polygon, [x, z]) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [ax, az] = polygon[i];
      const [bx, bz] = polygon[j];
      if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
    }
    return inside;
  }

  const holePolygon = ([[left, north], [right, south]]) =>
    [[left, north], [right, north], [right, south], [left, south]];

  function buildMesh(floor, walking, selected, furnished) {
    const vertices = [];

    function quad(corners, color, light = 1) {
      const tint = rgb(color).map(value => value * light);
      for (const i of [0, 1, 2, 0, 2, 3]) vertices.push(...corners[i], ...tint);
    }

    function prism(points, bottom, top, side, cap) {
      const upper = points.map(([x,z]) => [x,top,z]);
      const lower = points.map(([x,z]) => [x,bottom,z]);
      const topColor = rgb(cap);
      const underside = bottom>7.93 ? [1,1,.985] : rgb(side).map(value => value*.69);
      for (let i=1; i<points.length-1; i++) {
        for (const j of [0,i,i+1]) {
          vertices.push(...upper[j], ...topColor);
        }
        if (bottom > 0) {
          for (const j of [0,i,i+1]) vertices.push(...lower[j], ...underside);
        }
      }
      points.forEach(([x,z], i) => {
        const next = (i+1)%points.length;
        const dx = points[next][0]-x, dz = points[next][1]-z;
        const length = Math.hypot(dx,dz);
        if (length < .00001) return;
        const light = .87 + (.07*dx-.105*dz)/length;
        quad([lower[i], lower[next], upper[next], upper[i]], side, light);
      });
    }

    function box(x1,z1,x2,z2,bottom,top,side,cap=side,radius=0) {
      const r = Math.min(radius,(x2-x1)/2,(z2-z1)/2);
      let points = [[x1,z1],[x2,z1],[x2,z2],[x1,z2]];
      if (r>0) {
        points = points.flatMap(([x,z],corner) => {
          const cx = x===x1 ? x+r : x-r, cz = z===z1 ? z+r : z-r;
          return Array.from({length:7},(_,i) => {
            const angle = Math.PI + (corner+i/6)*Math.PI/2;
            return [cx+r*Math.cos(angle),cz+r*Math.sin(angle)];
          });
        });
      }
      prism(points,bottom,top,side,cap);
    }

    // Work in a local frame along the wall so trim follows angled openings too.
    function joinery(a,b,kind,exterior,half,sill,head) {
      const [dx,dz] = subtract(b,a);
      const width = Math.hypot(dx,dz);
      const point = (u,v) => [a[0]+(dx*u-dz*v)/width,a[1]+(dz*u+dx*v)/width];
      const trim = '#fffdf8', paint = '#f8f6f1', metal = '#b6b7b5', shadow = '#797878';
      function part(left,right,back,front,low,high,color) {
        prism([point(left,back),point(right,back),point(right,front),point(left,front)],low,high,color,color);
      }
      function knob(u,sign,depth) {
        const [x,z] = point(u,sign*(depth+.115));
        part(u-.072,u+.072,Math.min(0,sign*(depth+.11)),Math.max(0,sign*(depth+.11)),2.89,3.02,shadow);
        box(x-.087,z-.087,x+.087,z+.087,2.86,3.05,metal,'#e0e1df',.087);
      }
      if (kind==='leaf') {
        part(0,width,-.064,.064,.055,head-.075,paint);
        for (const sign of [-1,1]) knob(width-.22,sign,.064);
        for (const y of [.7,3.35,5.99]) part(-.038,.038,-.079,.079,y,y+.27,metal);
        return;
      }
      if (kind==='passage') return;
      const casing = half+.047;
      for (const edge of [0,width]) part(edge-.09,edge+.09,-casing,casing,sill,head+.16,trim);
      part(-.09,width+.09,-casing,casing,head-.04,head+.16,trim);
      if (kind==='window') {
        part(-.14,width+.14,-casing-.06,casing+.06,sill-.055,sill+.07,trim);
      } else if (kind==='wide') {
        const mid = width/2;
        part(0,width,-half,half,0,.13,metal);
        part(mid-.095,mid+.095,-.09,.09,.12,head,trim);
        for (const sign of [-1,1]) {
          const v = sign*.14;
          part(mid-.022,mid+.022,v-.025,v+.025,2.81,3.52,shadow);
        }
      } else if (kind==='garage') {
        part(0,width,-.11,.11,0,head,'#cbc9c3');
        for (let i=0; i<4; i++) {
          const y = i*head/4;
          part(0,width,-.13,.13,y,y+.032,shadow);
          for (const u of [.16,width/2,width-.16]) part(u-.08,u+.08,-.18,.18,y+.03,y+.32,metal);
        }
      } else if (kind==='closet') {
        // White bypass panels with a small overlap at the track.
        const mid = width/2;
        part(0,mid+.045,-.09,.016,0,head,paint);
        part(mid-.045,width,.028,.13,0,head,trim);
        for (const u of [.24,width-.24]) part(u-.04,u+.04,-.104,.142,2.86,3.06,shadow);
        part(0,width,-half,half,head-.13,head,trim);
      } else if (exterior || kind==='cupboard') {
        part(0,width,-.087,.087,0,head,paint);
        if (exterior && floor.opening) {
          for (const u of [.31,width/2+.12]) {
            for (const [low,high] of [[.37,2.45],[2.81,5.12],[5.43,6.36]]) {
              const end = u+width/2-.43;
              part(u,end,-.103,.103,low,high,'#d2cec4');
              part(u+.065,end-.065,-.123,.123,low+.065,high-.065,trim);
              part(u+.13,end-.13,-.13,.13,low+.13,high-.13,paint);
            }
          }
          part(width/2-.04,width/2+.04,-.145,.145,4.84,4.92,shadow);
        }
        for (const sign of [-1,1]) knob(width-.28,sign,.087);
      }
    }

    const allPolygons = [floor.outline, ...floor.rooms.flatMap(room => room.polygons)];
    const opening = floor.opening && holePolygon(floor.opening);
    if (opening) allPolygons.push(opening);
    const coords = axis => [...new Set(allPolygons.flat().map(point => point[axis]))].sort((a, b) => a - b);
    const xs = coords(0);
    const zs = coords(1);
    for (let i = 1; i < xs.length; i++) {
      for (let j = 1; j < zs.length; j++) {
        const left = xs[i - 1], right = xs[i], north = zs[j - 1], south = zs[j];
        const midpoint = [(left + right) / 2, (north + south) / 2];
        if (!contains(floor.outline, midpoint)) continue;
        // The stair void cuts through the floor only.
        if (walking) quad([[left,WALL_HEIGHT,north],[right,WALL_HEIGHT,north],
          [right,WALL_HEIGHT,south],[left,WALL_HEIGHT,south]], '#f4f0e9');
        if (opening && contains(opening, midpoint)) continue;
        const area = floor.rooms.find(room => room.polygons.some(polygon => contains(polygon, midpoint)));
        const color = area?.id === selected ? palette.active : palette[area?.surface] ?? palette.floor;
        const lane = area?.surface === 'tile' ? 1 : .54;
        for (let z = north; z < south - .00001;) {
          const row = Math.floor((z + .000001) / lane);
          const next = Math.min(south, (row + 1) * lane);
          quad([[left, 0, z], [right, 0, z], [right, 0, next], [left, 0, next]], color, [1, .981, .993, .966][((row % 4) + 4) % 4]);
          z = next;
        }
      }
    }
    for (let i = 0; i < floor.outline.length; i++) {
      const [x, z] = floor.outline[i];
      const [nx, nz] = floor.outline[(i + 1) % floor.outline.length];
      quad([[x, -.65, z], [nx, -.65, nz], [nx, 0, nz], [x, 0, z]], palette.base, i % 2 ? .87 : 1);
    }

    for (const { a, b, kind, exterior } of floor.walls) {
      const [dx, dz] = subtract(b, a);
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      const half = exterior ? .25 : .155;
      const ox = -dz / length * half;
      const oz = dx / length * half;
      const points = [[a[0] - ox, a[1] - oz], [b[0] - ox, b[1] - oz], [b[0] + ox, b[1] + oz], [a[0] + ox, a[1] + oz]];
      const height = walking ? WALL_HEIGHT : exterior ? 2.65 : 2.2;
      const side = exterior ? '#f1eae1' : '#f3ede5';
      if (kind==='leaf') {
        if (walking) joinery(a,b,kind,false,half,0,6.75);
        else prism(points.map(([x,z],i) => {
          const offset = i<2 ? .6 : -.6;
          return [x+offset*ox,z+offset*oz];
        }),0,1.72,'#eeeae1','#c5bdb0');
        continue;
      }
      if (walking && (kind==='solid' || kind==='window')) {
        const baseboard = points.map(([x,z],i) => {
          const edge = i<2 ? -.14 : .14;
          return [x+edge*ox,z+edge*oz];
        });
        prism(baseboard,0,.31,'#fffdf5','#faf6ee');
      }
      if (kind === 'solid') {
        prism(points, 0, height, side, palette.wallTop);
      } else if (kind === 'window') {
        const kitchen = floor.opening ? a[1]===0 && a[0]>30 && a[0]<38 : a[0]>48 && a[1]>14 && a[1]<18;
        const living = floor.opening && a[0]<17 && a[1]<21;
        const sidelight = floor.opening && a[1]>20 && a[0]>15 && length<1.5;
        const sill = walking ? (sidelight ? .14 : kitchen ? 3.46 : living ? 1.35 : floor.opening ? 2.7 : 4.1) : .88;
        prism(points, 0, sill, side, palette.trim);
        if (walking) {
          prism(points, 6.7, height, side, palette.wall);
          joinery(a,b,kind,exterior,half,sill,6.7);
          const [x, z] = a.map((value, i) => (value + b[i]) / 2);
          const pictureWindow = living && a[0]===0;
          if (!pictureWindow && (length>4.5 || kitchen)) {
            box(x-.045,z-.045,x+.045,z+.045,sill,6.7,palette.trim);
          }
          if (living && a[1]===0) {
            box(a[0],-.12,b[0],.12,2.34,2.52,'#fffaf0');
            box(x-.045,-.08,x+.045,.08,sill,2.34,'#fffaf0');
          }
        }
      } else {
        if (exterior || !walking) prism(points, .001, .035, palette.trim, palette.trim);
        const lintel = kind === 'garage' ? 7.15 : 6.75;
        if (walking) {
          prism(points,lintel,height,side,palette.wall);
          joinery(a,b,kind,exterior,half,0,lintel);
        } else if (kind==='closet' || kind==='cupboard' || kind==='garage' || (kind==='door' && exterior)) {
          prism(points,0,1.72,'#e1dbd0','#bdb7aa');
        }
      }
    }

    const [[start, north], [end, south]] = floor.stairs;
    if (floor.opening && walking) {
      // Enclose all four reveals down to the lower landing, including the
      // narrow space behind the last riser when looking down from the rail.
      const plaster = '#ded9d1';
      const bottom = -9;
      box(start-.12,north-.12,end+.12,north,bottom,0,plaster);
      box(start-.12,south,end+.12,south+.12,bottom,0,plaster);
      box(start-.12,north,start,south,bottom,0,plaster);
      box(end,north,end+.12,south,bottom,0,plaster);
      box(start,north,end,south,bottom-.15,bottom,plaster,palette.step);
    }
    const count = floor.opening ? 11 : 4;
    const run = (end - start) / count;
    for (let i = 0; i < count; i++) {
      const top = floor.opening ? -(.1 + i * .68) : (count - i) * .54;
      box(start + i * run, north, start + (i + 1) * run, south, floor.opening ? -9 : 0, top, '#9c8568', palette.step);
    }
    for (const { bounds: [[left, near], [right, far]], height } of floor.fixtures) {
      if (height===8) {
        box(left,near,right,far,0,walking ? 8 : 2.1,'#948c80');
        continue;
      }
      const center = (left+right)/2;
      const stone = floor.opening ? '#ded2bc' : '#9b5e47';
      box(left,near-.32,right,far,0,walking ? 8 : 2.9,stone);
      if (walking) {
        // Irregular light stone upstairs, staggered brick in the recreation room.
        const face = near-.325;
        const corners = [[left,0],[right,0],[right,8],[left,8]];
        for (const i of [0,1,2,0,2,3]) {
          const [x,y] = corners[i];
          vertices.push(x,y,face,1,-1,0);
        }
      }
      box(left-.15,near-1.24,right+.15,near,.87,floor.opening ? .51 : 0,stone);
      box(center-1.68,near-.8,center+1.68,near-.33,.87,3.19,'#303438');
      box(center-1.36,near-.84,center+1.36,near-.8,1.16,2.85,'#573d34');
    }
    if (floor.opening) {
      for (let x=start; x<=end; x+=.53) box(x-.055,south,x+.055,south+.11,0,2.85,'#fbf8f1');
      box(start,south-.04,end,south+.17,2.85,3.04,'#fbf8f1');
    }
    if (walking) {
      const cans = floor.rooms.map(room=>room.anchor);
      for (const [x,z] of cans) {
        box(x-.285,z-.285,x+.285,z+.285,7.954,7.994,'#e4ded4','#fffdf9',.285);
        box(x-.234,z-.234,x+.234,z+.234,7.94,7.96,'#ffffff','#ffffff',.234);
      }
    }
    if (furnished) {
      for (const { custom, bounds: [[left, north], [right, south]], top, bottom, color, radius } of floor.furnishings) {
        if (!walking && !custom && (bottom>=3.3 || (bottom>0 && top>4))) continue;
        box(left,north,right,south,bottom,top,color,color,radius);
      }
    }
    return new Float32Array(vertices);
  }

  function floorShadows(floor,furnished) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.scale(20,20);
    ctx.translate(1,1);
    ctx.lineWidth = .42;
    for (const {a,b,kind,exterior} of floor.walls) {
      if (!exterior && (kind==='door' || kind==='passage')) continue;
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.stroke();
    }
    const objects = furnished ? floor.fixtures.concat(floor.furnishings, floor.designBlocks || []) : floor.fixtures;
    for (const {bounds:[[x,z],[right,south]],collides} of objects) {
      if (collides!==false) ctx.fillRect(x,z,right-x,south-z);
    }
    const result = document.createElement('canvas');
    result.width = result.height = canvas.width;
    const blur = result.getContext('2d');
    for (const [spread,opacity] of [[14,.53],[4,.45]]) {
      blur.filter = 'blur('+spread+'px)';
      blur.globalAlpha = opacity;
      blur.drawImage(canvas,0,0);
    }
    return result;
  }

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aColor;
    uniform vec3 uEye;
    uniform vec3 uRight;
    uniform vec3 uUp;
    uniform vec3 uForward;
    uniform vec2 uScale;
    uniform float uPerspective;
    varying vec3 vColor;
    varying vec3 world;
    void main() {
      vec3 relative = aPosition - uEye;
      float depth = dot(relative, uForward);
      float w = mix(1.0, depth, uPerspective);
      float z = mix(depth / 110.0, depth * 1.001 - 0.14, uPerspective);
      gl_Position = vec4(dot(relative, uRight) * uScale.x, dot(relative, uUp) * uScale.y, z, w);
      vColor = aColor;
      world = aPosition;
    }`;

  const fragmentSource = `
    precision highp float;
    varying vec3 vColor;
    varying vec3 world;
    uniform sampler2D shadows;
    uniform sampler2D scenery;
    uniform sampler2D westView;
    uniform sampler2D oakGrain;
    uniform float mainLevel;

    vec3 outdoorView(float turn, float elevation) {
      // Preserve near-horizontal sightlines and soften the limits of each strip.
      float h = atan((elevation-5.45)/52.0);
      float yardV = .51 - h*1.12;
      float streetV = .36 - h*1.08;
      float yardU = 1.0-abs(2.0*turn-1.0);
      float streetU = abs(2.0*turn-1.0);
      vec3 yard = texture2D(scenery,vec2(yardU,clamp(yardV,.01,.99)*.5)).rgb;
      vec3 street = texture2D(scenery,vec2(streetU,.5+clamp(streetV,.01,.99)*.5)).rgb;
      float front = smoothstep(.46,.54,turn)*(1.0-smoothstep(.965,1.0,turn));
      vec3 view = mix(yard,street,front);
      float v = mix(yardV,streetV,front);
      vec3 sky = vec3(.67,.83,.96);
      view = mix(view,sky,1.0-smoothstep(-.09,.08,v));
      view = mix(view,vec3(.43,.56,.25),smoothstep(.92,1.06,v));
      // The ridge is visible over the adjacent roof through the west-facing
      // picture windows. Wrap across the cylinder seam into the leafy corner.
      float westAngle = fract(turn+.25)-.065;
      float westV = .502-h*1.65;
      float weight = smoothstep(.005,.045,westAngle)*(1.0-smoothstep(.205,.236,westAngle));
      vec2 uv = vec2(.02+4.15*westAngle,clamp(westV,.005,.995));
      vec3 mountains = texture2D(westView,uv).rgb;
      mountains = mix(mountains,sky,1.0-smoothstep(-.18,.01,westV));
      mountains = mix(mountains,street,smoothstep(.91,1.03,westV));
      view = mix(view,mountains,weight*mainLevel);
      return mix(view,vec3(.92,.97,1.0),.085);
    }
    float noiseAt(vec2 p) {
      return fract(sin(dot(p,vec2(53.1,87.6)))*14371.17);
    }

    vec3 masonry(vec2 p) {
      if (mainLevel<.5) {
        vec2 cell = p*vec2(1.45,4.4);
        cell.x += .5*mod(floor(cell.y),2.);
        vec2 edge = abs(fract(cell)-.5);
        float joint = smoothstep(.42,.49,max(edge.x,edge.y));
        vec3 brick = vec3(.59,.34,.25)*(.82+.31*noiseAt(floor(cell)));
        return mix(brick,vec3(.69,.59,.5),joint);
      }
      vec2 cell = p*vec2(.88,1.36);
      float nearest = 9., second = 9., shade = 0.;
      for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) {
        vec2 tile = floor(cell)+vec2(float(i),float(j));
        vec2 center = tile+.18+.64*vec2(noiseAt(tile),noiseAt(tile+3.));
        float d = distance(center,cell);
        if (d<nearest) {
          second = nearest;
          nearest = d;
          shade = noiseAt(tile+2.);
        } else second = min(second,d);
      }
      return vec3(.92,.87,.8)*(.94+.07*shade)*(.84+.16*smoothstep(.005,.045,second-nearest));
    }

    void main() {
      if (vColor.g < 0.0 && vColor.r>=0.0) {
        gl_FragColor = vec4(masonry(world.xy),1.);
        return;
      }
      if (vColor.r < 0.0) {
        gl_FragColor = vec4(outdoorView(vColor.g,vColor.b),1.0);
        return;
      }
      vec3 color = vColor;
      if (world.y < .05 && world.y >= 0.0) {
        float contact = texture2D(shadows,(world.xz+1.0)/51.2).a;
        color *= 1.0 - contact*.45;
        if (abs(world.y-.024)<.0001 && world.x<14. && world.z>2. && world.z<17.) {
          vec2 cell = fract(world.xz*1.15)-.5;
          float diamond = abs(cell.x)+abs(cell.y);
          float weave = smoothstep(.39,.43,diamond)-smoothstep(.51,.55,diamond);
          color *= 1.12-.54*weave-.17*noiseAt(floor(world.xz*90.));
        }
        if (world.y < .001 && vColor.r-vColor.b>.095) {
          float row = floor(world.z/.54);
          float offset = fract(row*.383);
          float plank = floor(world.x/5.2+offset);
          vec2 uv = vec2(fract(world.x/5.2+offset),fract(world.z/3.7+plank*.23+row*.411));
          vec3 oak = texture2D(oakGrain,uv).rgb;
          float shade = .99+.08*sin(plank*21.3+row*71.0);
          float seam = smoothstep(.0,.014,fract(world.z/.54))*smoothstep(.0,.003,uv.x);
          vec3 mutedOak = mix(oak,vec3(dot(oak,vec3(.30,.58,.12))),.27);
          color = mix(mutedOak,vec3(.69,.56,.46),.25)*shade*(.81+.19*seam)*(1.0-contact*.48);
        } else if (world.y < .001 && vColor.r-vColor.b>.045 && vColor.r>vColor.g) {
          vec2 tile = fract(world.xz/vec2(2.,1.));
          color *= .88+.12*smoothstep(0.,.018,min(tile.x*2.,tile.y));
        }
      } else {
        color *= .86+.14*smoothstep(0.0,2.6,world.y);
        if (world.y>0.32 && world.y<7.999 && vColor.r>.6) {
          float bounce = smoothstep(.32,3.,world.y)*(1.-smoothstep(6.8,8.,world.y));
          color *= .96+.075*bounce;
        }
      }
      if (world.y>0. && world.y<7.93) {
        float light = exp(-.13*abs(world.x))+exp(-.14*abs(world.z));
        color *= 1.+.105*light;
      }
      gl_FragColor = vec4(color,1.0);
    }`;

  function createScene(canvas,requestDraw) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
    if (!gl) throw new Error('This browser could not start WebGL.');
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    function loadView(name,unit,source) {
      const panorama = gl.createTexture();
      gl.uniform1i(gl.getUniformLocation(program,name),unit);
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,panorama);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([202,222,224,255]));
      gl.activeTexture(gl.TEXTURE0);
      const image = new Image();
      image.onload = () => {
        if (gl.isContextLost() || !gl.isTexture(panorama)) return;
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,panorama);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        if (name==='oakGrain' && !(image.width & (image.width-1)) && !(image.height & (image.height-1))) {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        }
        gl.activeTexture(gl.TEXTURE0);
        requestDraw();
      };
      if(source) image.src = source;
    }
    loadView('scenery',1,window.housePanorama);
    loadView('westView',2,window.westView);
    loadView('oakGrain',3,window.oakGrain);
    const mainLevel = gl.getUniformLocation(program,'mainLevel');
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    let shadowFloor, shadowFurnished;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, offset] of [['aPosition', 0], ['aColor', 12]]) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, offset);
    }
    const uniforms = Object.fromEntries(['Eye', 'Right', 'Up', 'Forward', 'Scale', 'Perspective'].map(name =>
      [name, gl.getUniformLocation(program, 'u' + name)]
    ));
    let size = 0;
    let projection;

    return {
      load(floor, walking, selected, furnished) {
        gl.uniform1f(mainLevel, floor.opening ? 1 : 0);
        if (shadowFloor!==floor || shadowFurnished!==furnished) {
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,floorShadows(floor,furnished));
          shadowFloor = floor;
          shadowFurnished = furnished;
        }
        const mesh = buildMesh(floor, walking, selected, furnished);
        size = mesh.length / 6;
        gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      },
      draw({ eye, toward, perspective, span }) {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (!width || !height) return;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const pixelWidth = Math.round(width * pixelRatio);
        const pixelHeight = Math.round(height * pixelRatio);
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth;
          canvas.height = pixelHeight;
        }
        const forward = normalized(subtract(toward, eye));
        const right = normalized(cross(forward, [0, 1, 0]));
        const up = cross(right, forward);
        const vertical = perspective ? 1.55 : 2 / span;
        const scale = [vertical * height / width, vertical];
        projection = { width, height, eye, right, up, forward, scale, perspective };
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform3fv(uniforms.Eye, eye);
        gl.uniform3fv(uniforms.Right, right);
        gl.uniform3fv(uniforms.Up, up);
        gl.uniform3fv(uniforms.Forward, forward);
        gl.uniform2fv(uniforms.Scale, scale);
        gl.uniform1f(uniforms.Perspective, Number(perspective));
        gl.drawArrays(gl.TRIANGLES, 0, size);
      },
      project(point) {
        const { width, height, eye, right, up, forward, scale, perspective } = projection;
        const relative = subtract(point, eye);
        const w = perspective ? dot(relative, forward) : 1;
        return [(dot(relative, right) * scale[0] / w + 1) * width / 2, (1 - dot(relative, up) * scale[1] / w) * height / 2];
      }
    };
  }

  function canStand(floor, point, furnished = false) {
    const radius = .34;
    const footprint = [[0, 0], [-radius, 0], [radius, 0], [0, -radius], [0, radius]];
    const stairs = holePolygon(floor.opening ?? floor.stairs);
    if (footprint.some(([dx, dz]) => {
      const sample = [point[0] + dx, point[1] + dz];
      return !contains(floor.outline, sample) || contains(stairs, sample);
    })) return false;
    const obstacles = furnished ? floor.furnishedObstacles : floor.fixtures;
    if (obstacles.some(({ bounds: [[left, north], [right, south]] }) =>
      point[0] > left - radius && point[0] < right + radius && point[1] > north - radius && point[1] < south + radius
    )) return false;
    return !floor.walls.some(({ a, b, kind, exterior }) => {
      if (!exterior && (kind==='door' || kind==='passage')) return false;
      const segment = subtract(b, a);
      const along = Math.max(0, Math.min(1, dot(subtract(point, a), segment) / dot(segment, segment)));
      const nearest = a.map((value, i) => value + along * segment[i]);
      return Math.hypot(...subtract(point, nearest)) < radius + (exterior ? .25 : kind==='leaf' ? .064 : .155);
    });
  }

  window.houseScene = { canStand, contains, createScene };
})();
