(() => {
  "use strict";

  const { floors: original, formatSize } = window.housePlan;
  const floors={...original};
  const { canStand, contains, createScene } = window.houseScene;


  const icons = {
    furniture: 'M5 13V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5 M5 11a2 2 0 0 0-3 2v5h20v-5a2 2 0 0 0-3-2v3H5v-3 M5 18v2 M19 18v2',
    house: 'M3 10.5 12 3l9 7.5V21H3z M9 21v-7h6v7',
    plan: 'M3 3h18v18H3z M3 10h8v11 M11 14h10 M15 3v6',
    external: 'M13 5h6v6 M19 5l-9 9 M10 6H5v13h13v-5',
    cube: 'm12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10',
    walk: 'M13 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z M6 21l3-5 1-6 3-2 2 4 4 1 M10 15l5 2 2 5 M10 10l-4 3',
    plus: 'M12 5v14 M5 12h14', minus: 'M5 12h14',
    reset: 'M4 11a8 8 0 1 1 2 6 M4 5v6h6',
    stairs: 'M3 20h5v-5h5v-5h5V5h3',
    arrow: 'M4 12h15 M13 6l6 6-6 6', close: 'm6 6 12 12 M18 6 6 18'
  };
  for (const element of document.querySelectorAll('[data-icon]')) {
    element.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[element.dataset.icon]}"/></svg>`;
  }

  const get = id => document.getElementById(id);
  const canvas = get('scene');
  const viewer = canvas.parentElement;
  const labels = get('labels');
  const roomList = get('room-list');
  const movementKeys = new Set(['w', 'a', 's', 'd', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
  const steps = { w: 0, a: 1, s: 2, d: 3, ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3 };
  const held = new Map();
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  let floorId = 'main';
  let walking = false;
  let furnished = true;
  let focus = null;
  let selected = null;
  let orbit = -.57;
  let elevation = .87;
  let zoom = 1;
  let position = floors.main.arrival;
  let yaw = 0;
  let pitch = -.12;
  let drag;
  let frame = 0;
  let lastTime = 0;
  let scene;
  let planning=false, designing=false;
  const designer=window.createDesigner({
    level:()=>floorId, room:()=>selected, focused:()=>!!focus, draw:schedule,
    startRoom(id) {
      walking=false;designing=true;held.clear();
      selected=id;focus=floors[floorId].rooms.find(r=>r.id===id).anchor;zoom=2.05;
    },
    center(point) {
      if(!focus || !selected) {focus=point;zoom=Math.max(zoom,1);}
      else {
        const room=floors[floorId].rooms.find(r=>r.id===selected);
        const visible=53/zoom*.4;
        if(Math.abs(point[0]-focus[0])>visible || Math.abs(point[1]-focus[1])>visible) focus=point;
        if(!room.polygons.some(p=>contains(p,point))) {
          selected=null;focus=point;sync();
        }
      }
      schedule();
    },
    pan([x,z]) { focus=[clamp(x,0,49),clamp(z,0,48)];schedule(); },
    focus(id) {
      if(id) selectRoom(id);
      else get('reset').click();
    },
    changed() {
      floors[floorId]=designer.floor();
      if(walking && !canStand(floors[floorId],position,true)) {
        const next=nearbyWalkable(position,null);
        if(next) position=next;
        else {walking=false;designing=true;designer.note('The layout blocks this viewpoint.');}
      }
      sync();
    }
  });

  function refreshMesh() {
    scene?.load(floors[floorId], walking, walking ? null : selected, furnished);
    schedule();
  }

  function camera() {
    if(designing) {
      const [x,z]=focus||[24.5,23.7];
      const aspect=canvas.clientHeight/canvas.clientWidth;
      return {eye:[x,58,z+.0001],toward:[x,0,z],span:Math.max(53,54*aspect)/zoom,perspective:false};
    }
    if (walking) {
      const [x, z] = position;
      const eye = [x, 5.45, z];
      const toward = [x + Math.sin(yaw) * Math.cos(pitch), eye[1] + Math.sin(pitch), z - Math.cos(yaw) * Math.cos(pitch)];
      return { eye, toward, perspective: true };
    }
    const target = focus ? [focus[0],1.3,focus[1]] : [24.5, .15, 23.7];
    const horizontal = 58 * Math.cos(elevation);
    const eye = [target[0] + horizontal * Math.sin(orbit), target[1] + 58 * Math.sin(elevation), target[2] + horizontal * Math.cos(orbit)];
    const aspect = canvas.clientHeight / canvas.clientWidth;
    const span = (focus ? Math.max(23,30*aspect) : Math.max(72*Math.sin(elevation)+6,73*aspect)) / zoom;
    return { eye, toward: target, span, perspective: false };
  }

  function draw(time) {
    frame = 0;
    if (!scene || !canvas.clientWidth || !canvas.clientHeight) return;
    if (walking && held.size) {
      const dt = lastTime ? Math.min((time - lastTime) / 1000, .033) : .016;
      const directions = new Set(held.values());
      const front = Number(directions.has(0)) - Number(directions.has(2));
      const side = Number(directions.has(3)) - Number(directions.has(1));
      const speed = 7 * dt / (Math.hypot(front, side) || 1);
      const dx = speed * (Math.sin(yaw) * front + Math.cos(yaw) * side);
      const dz = speed * (-Math.cos(yaw) * front + Math.sin(yaw) * side);
      if (canStand(floors[floorId], [position[0] + dx, position[1]], furnished)) position = [position[0] + dx, position[1]];
      if (canStand(floors[floorId], [position[0], position[1] + dz], furnished)) position = [position[0], position[1] + dz];
      schedule();
    }
    lastTime = time;
    const view=camera();
    scene.draw(view);
    if(designing) {designer.paint(view.toward,view.span);return;}
    if (!walking) {
      const rooms = floors[floorId].rooms;
      const placed = [];
      const items = [...labels.children].sort((a, b) => Number(b.dataset.room === selected) - Number(a.dataset.room === selected));
      for (const label of items) {
        const { anchor } = rooms.find(room => room.id === label.dataset.room);
        const [x, y] = scene.project([anchor[0], .95, anchor[1]]);
        label.style.left = x + 'px';
        label.style.top = y + 'px';
        const w = label.offsetWidth || label.textContent.length * 6 + 12;
        const h = label.offsetHeight || 21;
        const bounds = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        const overlaps = placed.some(([l, t, r, b]) => bounds[0] < r + 2 && bounds[1] < b + 2 && bounds[2] > l - 2 && bounds[3] > t - 2);
        label.hidden = !!focus || overlaps || x < 5 || y < 5 || x > canvas.clientWidth - 5 || y > canvas.clientHeight - 5;
        if (!label.hidden) placed.push(bounds);
      }
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function roomButton(room, label = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.room = room.id;
    if (label) {
      button.className = 'label';
      button.textContent = room.name;
    } else {
      const swatch = document.createElement('span');
      swatch.className = 'swatch ' + room.surface;
      swatch.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.textContent = room.name;
      const size = document.createElement('small');
      size.textContent = formatSize(room.size);
      button.append(swatch, name, size);
    }
    button.addEventListener('click', () => {
      if (walking) enter(room.id);
      else selectRoom(room.id);
    });
    return button;
  }

  function rebuildRooms() {
    const rooms = floors[floorId].rooms;
    roomList.replaceChildren(...rooms.map(room => roomButton(room)));
    labels.replaceChildren(...rooms.map(room => roomButton(room, true)));
    roomList.scrollTop = 0;
  }

  function sync() {
    const room = floors[floorId].rooms.find(entry => entry.id === selected);
    document.body.classList.toggle('planning',planning);
    get('layout-bar').hidden=!planning;
    get('editor').hidden=!designing;
    get('board').hidden=!designing;
    get('room-list').hidden=designing;
    document.querySelector('.room-heading').hidden=designing;
    document.querySelector('.aside-head h2').textContent=designing?'Arrange furniture':'Floor plan';
    document.querySelector('.page-title h1').textContent=designing?'Design a layout':'Explore the house';
    document.querySelector('.page-title p').textContent=designing?'Drag to move · Right-click or hold a piece for options':'Select a room for a closer look or enter at eye level.';
    get('design').setAttribute('aria-pressed',designing);
    if(planning) designer.update();
    get('as-listed').setAttribute('aria-pressed', !planning && furnished);
    get('listing-note').hidden = !furnished || planning;
    get('overview').setAttribute('aria-pressed', !walking && !designing);
    get('walk').setAttribute('aria-pressed', walking);
    get('main-level').setAttribute('aria-pressed', floorId === 'main');
    get('lower-level').setAttribute('aria-pressed', floorId === 'lower');
    get('level-tag').textContent = floorId === 'main' ? 'Main level' : 'Lower level';
    get('stairs-text').textContent = floorId === 'main' ? 'Go to lower level' : 'Go to main level';
    labels.hidden = walking || designing;
    viewer.classList.toggle('walking', walking);
    for (const id of ['movement', 'stairs', 'crosshair']) get(id).hidden = !walking;
    for (const id of ['zoom-in', 'zoom-out']) get(id).hidden = walking;
    get('selection').hidden = walking || designing || !room;
    if (room) {
      get('selected-name').textContent = room.name;
      get('selected-size').textContent = formatSize(room.size);
    }
    for (const button of [...roomList.children, ...labels.children]) {
      const active = button.dataset.room === selected;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active);
    }
    get('controls-hint').textContent = designing ? 'Dot marks the front · R / Shift+R rotate · D duplicates · Arrows move 1″' : walking
      ? 'Drag to look · WASD, arrow keys or on-screen controls to walk'
      : focus ? 'Drag to orbit · Scroll to zoom · Reset camera for the whole floor'
      : 'Drag to orbit · Scroll to zoom · Select a room to explore';
    refreshMesh();
  }

  function selectRoom(id) {
    selected = id;
    focus = floors[floorId].rooms.find(room => room.id===id).anchor;
    zoom = designing ? 2.05 : 1;
    elevation = 1.06;
    orbit = -.22;
    sync();
  }

  function enter(id = selected) {
    if (!scene) return;
    const floor = floors[floorId];
    const room = floor.rooms.find(entry => entry.id === id);
    selected = room?.id ?? null;
    const shelf=designing&&designer.current()?.type==='wallShelf'?designer.current():null;
    let anchor = room?.view ?? room?.anchor ?? floor.arrival;
    if(shelf) {
      const [dx,dz]=[[0,1],[-1,0],[0,-1],[1,0]][shelf.turn];
      for(const distance of [5.5,5,4,3]) {
        const point=[shelf.x+dx*distance,shelf.z+dz*distance];
        if((!room||room.polygons.some(p=>contains(p,point))) && canStand(floor,point,true)) {
          anchor=point;break;
        }
      }
    }
    const next=nearbyWalkable(anchor,room) ?? nearbyWalkable(anchor,null) ?? nearbyWalkable(floor.arrival,null);
    if(!next) {designer.note('No room to stand here. Move a piece first.');return;}
    position=next;
    designing=false;
    const roomFacing = { foyer: 3.11, living: -.84, dining: 1.05, nook: -1.48, garage: 2.72, laundry: 2.68, kitchen: -.07,
      'main-east': .45, 'primary-bath': Math.PI/2, 'hall-bath': 1.98, 'lower-bath': .97, 'lower-kitchen': Math.PI / 2, primary: -.5 };
    yaw = roomFacing[room?.id] ?? (floorId === 'lower' && !room ? -Math.PI / 2 : 0);
    pitch = -.25;
    if(shelf) {
      const dx=shelf.x-position[0],dz=shelf.z-position[1];
      yaw=Math.atan2(dx,-dz);
      pitch=Math.atan2((shelf.lift+shelf.h/2)/12-5.45,Math.hypot(dx,dz));
    }
    walking = true;
    held.clear();
    sync();
    canvas.focus({ preventScroll: true });
  }

  function nearbyWalkable(anchor, room, preservePath = false) {
    const floor = floors[floorId];
    for (let radius = 0; radius <= 8; radius += .5) {
      for (let direction = 0; direction < (radius ? 16 : 1); direction++) {
        const angle = direction * Math.PI / 8;
        const point = [anchor[0] + radius * Math.cos(angle), anchor[1] + radius * Math.sin(angle)];
        if (room && !room.polygons.some(polygon => contains(polygon, point))) continue;
        if (!canStand(floor, point, furnished)) continue;
        if (preservePath && !clearPath(floor, anchor, point, radius)) continue;
        return point;
      }
    }
  }

  function clearPath(floor, from, to, distance) {
    const samples = Math.ceil(distance / .2);
    for (let step = 1; step < samples; step++) {
      const fraction = step / samples;
      const point = from.map((coordinate, axis) => coordinate + fraction * (to[axis] - coordinate));
      if (!canStand(floor, point)) return false;
    }
    return true;
  }

  function switchFloor(id) {
    if (id === floorId) return;
    floorId = id;
    designer.reset();
    if(planning) floors[id]=designer.floor();
    focus = null;
    zoom = 1;
    selected = null;
    rebuildRooms();
    if (walking) enter();
    else sync();
  }

  function adjustZoom(factor) {
    zoom = clamp(zoom * factor, .65, designing?6:2.9);
    schedule();
  }

  get('design').addEventListener('click',()=>{
    if(designing) return;
    designing=planning=furnished=true;
    walking=false;held.clear();
    floors[floorId]=designer.floor();
    focus=floors[floorId].rooms.find(r=>r.id===selected)?.anchor||null;
    zoom=focus?2.05:1;
    designer.save();sync();
  });
  get('as-listed').addEventListener('click', () => {
    if(planning) {
      planning=designing=false;
      designer.reset();
      Object.assign(floors,original);
      furnished=true;
      zoom=1;
      if(walking) position=nearbyWalkable(position,null)??floors[floorId].arrival;
      sync();return;
    }
    furnished = !furnished;
    if (walking && !canStand(floors[floorId], position, furnished)) {
      const next = nearbyWalkable(position, null, true);
      if (!next) {
        furnished = false;
        get('controls-hint').textContent = 'Move away from this fixture, then try As listed again.';
        return;
      }
      position = next;
    }
    sync();
  });
  get('source').addEventListener('click', () => get('source-dialog').showModal());
  get('overview').addEventListener('click', () => {
    if(designing) {
      designing=false;zoom=1;
      focus=floors[floorId].rooms.find(r=>r.id===selected)?.anchor||null;
      sync();return;
    }
    if (!walking) {
      get('reset').click();
      return;
    }
    walking = false;
    focus = null;
    zoom = 1;
    held.clear();
    sync();
  });
  get('walk').addEventListener('click', () => { if (!walking) enter(); });
  get('enter').addEventListener('click', () => enter());
  get('main-level').addEventListener('click', () => switchFloor('main'));
  get('lower-level').addEventListener('click', () => switchFloor('lower'));
  get('stairs').addEventListener('click', () => switchFloor(floorId === 'main' ? 'lower' : 'main'));
  get('zoom-in').addEventListener('click', () => adjustZoom(1.15));
  get('zoom-out').addEventListener('click', () => adjustZoom(1 / 1.15));
  get('reset').addEventListener('click', () => {
    if(designing) designer.reset();
    if (walking) enter();
    else {
      focus = null;
      selected = null;
      orbit = -.57;
      elevation = .87;
      zoom = 1;
      sync();
    }
  });

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = [event.clientX, event.clientY];
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || !event.isPrimary) return;
    const dx = event.clientX - drag[0];
    const dy = event.clientY - drag[1];
    drag = [event.clientX, event.clientY];
    if (walking) {
      yaw += dx * .006;
      pitch = clamp(pitch - dy * .006, -1.3, 1.3);
    } else {
      orbit -= dx * .008;
      elevation = clamp(elevation + dy * .006, .26, 1.51);
    }
    schedule();
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  for(const surface of [canvas,get('board')]) surface.addEventListener('wheel', event => {
    if (walking) return;
    event.preventDefault();
    adjustZoom(Math.exp(-event.deltaY * .0014));
  }, { passive: false });

  window.addEventListener('keydown', event => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if(document.querySelector('dialog[open]') || event.target.matches('input,select,textarea')) return;
    if(planning && (event.metaKey||event.ctrlKey) && key==='z') {
      event.preventDefault();get(event.shiftKey?'redo':'undo').click();return;
    }
    if (!walking || !movementKeys.has(key) || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    held.set(key, steps[key]);
    schedule();
  });
  window.addEventListener('keyup', event => held.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
  window.addEventListener('blur', () => held.clear());
  for (const button of get('movement').querySelectorAll('button')) {
    button.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId, steps[button.dataset.move]);
      schedule();
    });
    button.addEventListener('lostpointercapture', event => held.delete(event.pointerId));
    button.addEventListener('click', event => {
      if (event.detail || !walking) return;
      const angle = yaw - steps[button.dataset.move] * Math.PI / 2;
      const point = [position[0] + Math.sin(angle) * .35, position[1] - Math.cos(angle) * .35];
      if (canStand(floors[floorId], point, furnished)) position = point;
      schedule();
    });
  }

  try {
    scene = createScene(canvas,schedule);
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      get('error').textContent = 'The 3D view paused. Waiting for the browser to restore it.';
      get('error').hidden = false;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      scene = createScene(canvas,schedule);
      get('error').hidden = true;
      refreshMesh();
    });
    new ResizeObserver(schedule).observe(canvas);
  } catch (error) {
    get('error').textContent = error.message + ' You can still open the source plan and browse room dimensions.';
    get('error').hidden = false;
    get('walk').disabled = true;get('design').disabled=true;
  }
  rebuildRooms();
  sync();
})();
