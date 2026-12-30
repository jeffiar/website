// Silent front-panel prototype. The playback clock never opens an audio device.
const $=selector=>document.querySelector(selector);
const canvas=$('canvas'), reader=$('#reader'), carrier=$('#carrier'), dial=$('#volume');
const buttons=[...document.querySelectorAll('.context button')];
const transport=[...document.querySelectorAll('.transport button')];
const albums=assets.albums;
const scenario=$('#scenario');
const cases={
  unknown:{heading:'Unknown album card',detail:'Try another album card.',right:'OK'},
  noSD:{heading:'No SD card',detail:'Insert the microSD card and retry.',right:'RETRY'},
  badSD:{heading:'SD card unreadable',detail:'Check the microSD card and retry.',right:'RETRY'},
  noMP3:{heading:'MP3 file missing',detail:'Retry or skip to the next track.',left:'RETRY',right:'SKIP'},
  badMP3:{heading:'Cannot decode MP3',detail:'Skipping this track.'},
  finished:{heading:'Album finished'},
  disconnected:{heading:'Bluetooth disconnected'},
  search:{heading:'Searching...',detail:'Make your speaker discoverable.',icon:'bt',left:'CANCEL',right:'OK'},
  pair:{heading:'Pairing...',icon:'bt',left:'CANCEL',right:'CONNECT'},
  failed:{heading:'Connection failed',icon:'bt',left:'BACK',right:'RETRY'},
  low:{heading:'Low battery',detail:'Connect power to keep listening.',icon:'battery',right:'OK'},
  charging:{heading:'Charging',icon:'battery',right:'OK'},
  full:{heading:'Battery full',icon:'battery',right:'OK'}
};
const devices=['Studio speaker','Living room','Headphones'];
const deviceRows=[...devices,'Search for devices...'];
const model={
  state:'off', album:0, inserted:0, previousCard:null, track:0, elapsed:0, playing:false,
  first:0, cursor:0, lastMenu:menu[0], theme:0, brightness:100, volume:64, showVolume:false,
  bluetooth:false, connected:null, device:0, saved:[], info:null, dimmed:false, battery:76, batteryHidden:false, charging:false, seekSpeed:0, titleStart:0
};
let screens, bootTimer, volumeTimer, seekTimer, seek;
let lastTick=performance.now(), listened=0, phase=0;
let idleTimer, pairTimer, repeatTimer, infoTimer;
let positions={};
function rememberPosition() {
  if (model.album===null) return;
  const {album,track,elapsed}=model;
  if (track || elapsed>=1) positions[album]={track,elapsed:Math.floor(elapsed)};
  else delete positions[album];
  saveSettings();
}
function bookmark(album) {
  const mark=positions[album];
  const song=albums[album]?.tracks[mark?.track];
  return song && Number.isInteger(mark.track) && Number.isInteger(mark.elapsed)
    && mark.elapsed>=0 && mark.elapsed<seconds(song[1]) ? mark : null;
}
window.addEventListener('pagehide',rememberPosition);
const settingsKey='jukebox.settings.v1';
function saveSettings() {
  try {
    localStorage.setItem(settingsKey,JSON.stringify({
      volume:model.volume,brightness:model.brightness,theme:model.theme,
      lastMenu:model.lastMenu,positions,saved:model.saved
    }));
  } catch { /* In-memory settings still survive the power rocker. */ }
}
function loadSettings() {
  try {
    const prefs=JSON.parse(localStorage.getItem(settingsKey));
    if (!prefs) return;
    if (menu.includes(prefs.lastMenu)) model.lastMenu=prefs.lastMenu;
    if (prefs.positions && typeof prefs.positions==='object') positions=prefs.positions;
    if (Array.isArray(prefs.saved)) model.saved=prefs.saved.filter(i=>Number.isInteger(i)&&devices[i]);
    if (Number.isInteger(prefs.volume) && prefs.volume>=0 && prefs.volume<=100) model.volume=prefs.volume;
    if (Number.isInteger(prefs.theme) && styles[prefs.theme]) model.theme=prefs.theme;
    if (Number.isInteger(prefs.brightness) && prefs.brightness>=10 && prefs.brightness<=100 && prefs.brightness%10===0) {
      model.brightness=prefs.brightness;
    }
  } catch { /* Private browsing can block local storage. */ }
}
loadSettings();
function activity() {
  clearTimeout(idleTimer);
  canvas.classList.remove('dimming');
  model.dimmed=false;
  canvas.style.filter='brightness('+model.brightness+'%)';
  if (!ready()) return;
  idleTimer=setTimeout(()=>{
    if (model.state==='list'||model.state==='menu'||model.state in submenus||model.state==='device') {
      show('player');
      clearTimeout(idleTimer);
    }
    canvas.classList.add('dimming');
    model.dimmed=true;
    render();
  },30000);
}

// An informational popup leaves navigation, the selection and the transport intact.
function clearInfo() {
  clearTimeout(infoTimer);
  if (model.info===scenario.value) scenario.value='';
  model.info=null;
}
function inform(name) {
  if (['album','forget','low','noMP3'].includes(model.state)) return;
  clearInfo();
  model.info=name;
  infoTimer=setTimeout(()=>{clearInfo();render()},3000);
  render();
}
function stopRepeat() {clearTimeout(repeatTimer)}

const pad=n=>String(n).padStart(2,'0');
function seconds(time) {
  const [min,sec]=time.split(':').map(Number);
  return min*60+sec;
}
function clockTime(n) {return Math.floor(n/60)+':'+pad(Math.floor(n%60))}
const tracks=()=>albums[model.album]?.tracks||[];
const duration=()=>seconds(tracks()[model.track][1]);
const ready=()=>!['off','boot'].includes(model.state);
function statistics() {
  const all=albums.flatMap(album=>album.tracks);
  const hms=n=>Math.floor(n/3600)+':'+pad(Math.floor(n/60)%60)+':'+pad(Math.floor(n%60));
  return [['Albums',albums.length],['Artists',new Set(albums.map(a=>a.artist)).size],
    ['Tracks',all.length],['Total duration',hms(all.reduce((n,t)=>n+seconds(t[1]),0))],
    ['Listening time',hms(listened)]];
}
function actions() {
  if (model.info) return ['','','','','OK'];
  if (model.state==='album' && bookmark(model.inserted)) return ['NO','','','RESTART','YES'];
  const notice=cases[model.state];
  if (notice) return [notice.left||'','','','',notice.right];
  if (model.state==='bt' && !model.bluetooth) return ['BACK','','','',''];
  if (model.state==='device') return ['BACK','','','FORGET','OK'];
  if (model.state==='player' && model.album===null) return ['','','','','MENU'];
  return keyRows[model.state];
}

// Seven individual segments per digit, clockwise from the top, then the middle.
const shapes=['4,2 32,2 27,7 9,7','33,3 33,32 30,35 27,32 27,9',
  '33,38 33,67 27,61 27,39 30,36','4,68 32,68 27,63 9,63',
  '3,38 6,36 9,39 9,61 3,67','3,3 9,9 9,32 6,35 3,32','7,35 10,32 26,32 29,35 26,38 10,38'];
const patterns=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
$('#digits').innerHTML=('<svg viewBox="0 0 36 70">'+shapes.map(p=>'<polygon points="'+p+'"/>').join('')+'</svg>').repeat(2);
function numberDisplay(n) {
  const value=n?pad(n):'  ';
  if ($('#digits').dataset.value===value) return;
  $('#digits').dataset.value=value;
  $('#digits').setAttribute('aria-label',n?'Track '+n:'No track');
  [...$('#digits').children].forEach((svg,i)=>[...svg.children].forEach((part,j)=>{
    part.classList.toggle('on',Boolean(patterns[value[i]]?.includes('abcdefg'[j])));
  }));
}

function render() {
  const active=ready(), prompt=model.state==='album', hasTrack=model.album!==null;
  const row=actions();
  buttons.forEach((button,i)=>{
    button.disabled=!row[i];
    button.title=row[i]||'';
    button.setAttribute('aria-label',row[i]||'Inactive key '+(i+1));
  });
  transport.forEach(button=>{
    button.disabled=!active || model.state in cases || (prompt?button.id!=='play':!hasTrack);
  });
  $('#play').classList.toggle('lit',active && (model.playing||prompt));
  $('#play').classList.toggle('flash',prompt);
  $('#play').title=prompt?(bookmark(model.inserted)?'Resume album':'Play album'):model.playing?'Pause':'Play';
  $('#power').setAttribute('aria-checked',model.state!=='off');
  $('#output').setAttribute('aria-checked',model.bluetooth);
  dial.setAttribute('aria-valuenow',model.volume);
  dial.setAttribute('aria-disabled',!active);
  dial.querySelector('i').style.transform='rotate('+(model.volume*2.7-135)+'deg)';
  numberDisplay(model.state==='boot'?88:active && hasTrack?model.track+1:0);
  canvas.style.visibility=model.state==='off'?'hidden':'visible';
  if (model.state!=='off') screens[model.theme].draw(model,phase);
  const status=cases[model.info]?.heading || cases[model.state]?.heading || (prompt?$('#play').title+' '+albums[model.inserted].title+'?':
    model.state==='player' && hasTrack ? (model.playing?'Playing ':'Paused ')+tracks()[model.track][0]:model.state==='player'?'Choose an album':model.state);
  if ($('#announce').textContent!==status) $('#announce').textContent=status;
}
function show(state) {
  stopRepeat();
  clearTimeout(pairTimer);
  clearInfo();
  const previous=model.state;
  if (previous!==state && (previous in cases || previous==='bt' || state==='off')) {
    scenario.value='';
  }
  model.state=state;
  model.titleStart=performance.now();
  activity();
  model.showVolume=false;
  model.cursor=state==='bt'?model.device:0;
  if (state==='menu') {
    if (previous in submenus && model.lastMenu!==submenus[previous]) {
      model.lastMenu=submenus[previous];
      saveSettings();
    }
    model.cursor=menu.indexOf(model.lastMenu);
  }
  if (state==='style') model.cursor=model.theme;
  if (state==='list') {
    model.cursor=model.track;
    model.first=Math.max(0,Math.min(model.track-2,tracks().length-visibleRows));
  }
  render();
}
function power() {
  if (!screens) return;
  stopSeeking();
  clearTimeout(bootTimer);
  model.playing=false;
  if (model.state!=='off') {
    rememberPosition();
    return show('off');
  }
  if (model.inserted===null) {
    model.album=null;
    changeTrack(0);
  }
  model.previousCard=null;
  show('boot');
  bootTimer=setTimeout(()=>show(model.inserted!==null &&
    (model.inserted!==model.album || bookmark(model.inserted))?'album':'player'),1000);
}
$('#power').onclick=power;
$('#output').onclick=()=>{
  model.bluetooth=!model.bluetooth;
  activity();
  model.connected=model.bluetooth?model.saved[0]??null:null;
  if (model.connected!==null) model.device=model.connected;
  if (cases[model.state]?.icon==='bt'||['bt','device','forget'].includes(model.state)) return show('bt');
  render();
};

function changeTrack(index) {
  model.track=model.album===null?0:(index+tracks().length)%tracks().length;
  model.titleStart=performance.now();
  model.elapsed=0;
  lastTick=performance.now();
}
function playSelection(index) {
  changeTrack(index);
  model.playing=true;
  show('player');
}
function finishAlbum() {
  model.track=0;
  model.elapsed=0;
  model.playing=false;
  rememberPosition();
  inform('finished');
}
function tick() {
  const now=performance.now(), delta=(now-lastTick)/1000;
  lastTick=now;
  if (seek) {
    const held=(now-seek.start)/1000;
    const speed=3 * 2**Math.min(4,Math.floor(held/1.5));
    model.seekSpeed=seek.direction*speed;
    model.elapsed=Math.max(0,Math.min(duration()-.01,model.elapsed+model.seekSpeed*delta));
    render();
    return;
  }
  if (!model.playing) return;
  const before=Math.floor(model.elapsed);
  let remaining=delta;
  while (remaining>0 && model.playing) {
    const step=Math.min(remaining,duration()-model.elapsed);
    model.elapsed+=step;
    listened+=step;
    remaining-=step;
    if (model.elapsed>=duration()) {
      model.elapsed=0;
      if (model.track+1<tracks().length) model.track++;
      else finishAlbum();
      model.titleStart=now;
      render();
    }
  }
  if (before!==Math.floor(model.elapsed)) render();
}
function transportAction(id) {
  if (!ready() || $('#'+id).disabled) return;
  activity();
  if (model.state==='album') return context(4);
  if (id!=='play') {
    const lamp=$('#'+id);
    clearTimeout(lamp.timer);
    lamp.classList.add('lit');
    lamp.timer=setTimeout(()=>lamp.classList.remove('lit'),180);
  }
  tick();
  if (id==='play') {
    model.playing=!model.playing;
    render();
  } else if (id==='prev'||id==='next') {
    changeTrack(model.track+(id==='next'?1:model.elapsed>3?0:-1));
    render();
  } else {
    model.elapsed=Math.max(0,Math.min(duration()-1,model.elapsed+(id==='ff'?10:-10)));
    render();
  }
}
function stopSeeking() {
  if (!seek) return;
  tick();
  seek=null;
  model.seekSpeed=0;
  clearInterval(seekTimer);
  render();
}
transport.forEach(button=>{
  const id=button.id;
  button.title={prev:'Restart after 3 seconds, otherwise previous track',next:'Next track',rew:'Rewind 10 seconds · hold to accelerate',ff:'Forward 10 seconds · hold to accelerate'}[id]||'Play';
  button.addEventListener('click',e=>{
    if ((id==='ff'||id==='rew') && e.detail>0) return;
    transportAction(id);
  });
  if (id!=='ff' && id!=='rew') return;
  button.onpointerdown=e=>{
    if (button.disabled || e.button!==0) return;
    stopSeeking();
    button.setPointerCapture(e.pointerId);
    tick();
    activity();
    seek={direction:id==='ff'?1:-1,start:performance.now(),elapsed:model.elapsed};
    seekTimer=setInterval(tick,50);
  };
  button.onlostpointercapture=stopSeeking;
  button.onpointercancel=stopSeeking;
  button.onpointerup=()=>{
    if (!seek) return;
    const {start,elapsed}=seek;
    stopSeeking();
    if (performance.now()-start<300) {
      model.elapsed=elapsed;
      transportAction(id);
    }
  };
});
window.addEventListener('blur',stopSeeking);

function connectionLost() {
  // Keep the output switch on BT and retain the pairing for reconnection.
  model.connected=null;
  model.playing=false;
  if (model.state==='device' || model.state==='forget') show('bt');
  inform('disconnected');
}
function connectSpeaker() {
  model.connected=model.device;
  model.saved=[model.device,...model.saved.filter(i=>i!==model.device)];
  saveSettings();
  show('device');
}
function beginPairing() {
  show('pair');
  pairTimer=setTimeout(connectSpeaker,1600);
}
function searchSpeaker() {
  show('search');
  pairTimer=setTimeout(()=>show('bt'),1600);
}
function context(i) {
  activity();
  const key=actions()[i], state=model.state;
  if (!key) return;
  if (model.info) {clearInfo();return render()}
  if (state in cases) {
    if (state==='low' && model.inserted!==null && model.inserted!==model.album) return show('album');
    if (state==='search') return show('bt');
    if (key==='CONNECT') return connectSpeaker();
    if (key==='RETRY' && state==='failed') return beginPairing();
    if (key==='SKIP') return playSelection(model.track+1);
    if (key==='CANCEL'||key==='BACK') return show('bt');
    return show('player');
  }
  if (state==='forget') {
    if (key==='NO') return show('device');
    model.connected=null;
    model.saved=model.saved.filter(i=>i!==model.device);
    saveSettings();
    return show('bt');
  }
  if (state==='device' && key==='BACK') return show('bt');
  if (key==='MENU') return show('menu');
  if (key==='TRACKS') return show('list');
  if (key==='BACK'||key==='OK') return show(state in submenus?'menu':'player');
  if (key==='PLAY') {
    if (model.cursor===model.track) {
      model.playing=true;
      return show('player');
    }
    return playSelection(model.cursor);
  }
  if (state==='album') {
    if (key==='NO') {
      if (model.album===model.inserted) {
        model.album=null;
        changeTrack(0);
      }
      model.inserted=model.previousCard;
      placeCards();
      return show('player');
    }
    const mark=key==='YES'?bookmark(model.inserted):null;
    if (model.album!==model.inserted) rememberPosition();
    model.album=model.inserted;
    changeTrack(mark?.track??0);
    model.elapsed=mark?.elapsed??0;
    model.playing=true;
    rememberPosition();
    return show('player');
  }
  if (key==='FORGET') return show('forget');
  if (key==='-'||key==='+') {
    model.brightness=Math.max(10,Math.min(100,model.brightness+(key==='+'?10:-10)));
    saveSettings();
  }
  if (key==='DOWN'||key==='UP') {
    const count=state==='bt'?deviceRows.length:state==='style'?styles.length:state==='menu'?menu.length:tracks().length;
    model.titleStart=performance.now();
    model.cursor=(model.cursor+(key==='DOWN'?1:-1)+count)%count;
    if (state==='menu') {model.lastMenu=menu[model.cursor];saveSettings()}
    if (state==='style') {model.theme=model.cursor;saveSettings()}
    if (state==='list') model.first=Math.max(model.cursor-visibleRows+1,Math.min(model.cursor,model.first));
  }
  if (key==='SELECT') {
    if (state==='menu') return show(Object.keys(submenus).find(k=>submenus[k]===menu[model.cursor]));
    if (state==='bt') {
      if (model.cursor===devices.length) return searchSpeaker();
      model.device=model.cursor;
      return model.saved.includes(model.device)?connectSpeaker():beginPairing();
    }
  }
  render();
}
buttons.forEach((button,i)=>{
  let held=false;
  button.onpointerdown=e=>{
    held=false;
    if (e.button!==0 || !['DOWN','UP','-','+'].includes(actions()[i])) return;
    button.setPointerCapture(e.pointerId);
    stopRepeat();
    const repeat=()=>{
      held=true;
      context(i);
      repeatTimer=setTimeout(repeat,140);
    };
    repeatTimer=setTimeout(repeat,400);
  };
  button.onpointerup=button.onlostpointercapture=button.onpointercancel=stopRepeat;
  button.onclick=e=>{if (!held || !e.detail) context(i);held=false};
});
window.addEventListener('blur',stopRepeat);
function adjust(level) {
  if (!ready()) return;
  activity();
  model.volume=Math.min(100,Math.max(0,Math.round(level)));
  saveSettings();
  model.showVolume=!['low','album','forget','noMP3'].includes(model.state);
  clearTimeout(volumeTimer);
  if (!knob) hideVolumeSoon();
  render();
}
dial.title='Turn the rim, drag the center or scroll to change volume';
let knob;
function dialPoint(e) {
  const rect=dial.getBoundingClientRect();
  const dx=e.clientX-rect.left-rect.width/2, dy=e.clientY-rect.top-rect.height/2;
  return {radius:Math.hypot(dx,dy)/rect.width, angle:Math.atan2(dx,-dy)*180/Math.PI};
}
dial.onpointerdown=e=>{
  if (!ready()) return;
  dial.setPointerCapture(e.pointerId);
  const {radius,angle}=dialPoint(e);
  knob={x:e.clientX,y:e.clientY,start:model.volume,angle,turn:radius>.28,value:model.volume};
  adjust(model.volume);
};
dial.onpointermove=e=>{
  if (!dial.hasPointerCapture(e.pointerId)||!knob) return;
  if (knob.turn) {
    const {angle,radius}=dialPoint(e);
    if (radius<.08) return;
    const delta=(angle-knob.angle+540)%360-180;
    knob.angle=angle;
    knob.value=Math.min(100,Math.max(0,knob.value+delta/2.7));
    return adjust(knob.value);
  }
  adjust(knob.start+((e.clientX-knob.x)+(knob.y-e.clientY))*65/dial.clientWidth);
};
dial.onpointerup=e=>{
  if (!knob) return;
  if (Math.hypot(e.clientX-knob.x,e.clientY-knob.y)<3) {
    const {angle,radius}=dialPoint(e);
    if (radius>.16) adjust(50+angle/2.7);
  }
  knob=null;
};
function hideVolumeSoon() {
  clearTimeout(volumeTimer);
  volumeTimer=setTimeout(()=>{model.showVolume=false;render()},350);
}
dial.onlostpointercapture=()=>{knob=null;hideVolumeSoon()};
dial.onwheel=e=>{e.preventDefault();adjust(model.volume-Math.sign(e.deltaY)*2)};

let cardOffset=0, turning=null;
const deck=()=>cards.filter((_,i)=>model.inserted!==i);
function displayPair(upper,lower,moving=null) {
  const rest=deck().filter(card=>card!==moving);
  const start=rest.indexOf(upper);
  if (moving) moving.parentElement.hidden=true;
  rest.forEach((card,index)=>{
    const slot=card.parentElement;
    const ahead=(index-start+rest.length)%rest.length;
    const above=card===upper || (card!==lower && ahead>rest.length/2);
    const depth=above ? (rest.length-ahead)%rest.length : ahead-1;
    slot.hidden=false;
    slot.inert=depth>0;
    slot.style.order=above?0:1;
    slot.style.zIndex=3-depth;
    slot.style.setProperty('--offset',depth*5.8+'cqw');
    slot.classList.toggle('upper',above);
    slot.classList.toggle('behind',depth>0);
  });
}
function finishTurn() {
  if (turning) {
    turning.remove();
    turning=null;
  }
  const available=deck();
  cardOffset%=available.length;
  displayPair(available[cardOffset],available[(cardOffset+1)%available.length]);
}
function flip(direction) {
  if (turning) finishTurn();
  const available=deck();
  const at=i=>available[(cardOffset+i+available.length)%available.length];
  const moving=at(direction>0?1:0);
  // Both stacks stay flat. Reveal the card behind the one being lifted.
  displayPair(at(direction>0?0:-1),at(direction>0?2:1),moving);
  cardOffset=(cardOffset+direction+available.length)%available.length;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finishTurn();

  const leaf=document.createElement('div');
  leaf.className='leaf';
  leaf.inert=true;
  for (const upper of [false,true]) {
    const face=document.createElement('div');
    face.className='face';
    const side=document.createElement('div');
    side.className=upper?'slot upper':'slot';
    side.append(moving.cloneNode(true));
    face.append(side);
    leaf.append(face);
  }
  turning=leaf;
  carrier.append(leaf);
  const animation=leaf.animate([{transform:'rotateX(0deg)'},{transform:'rotateX(180deg)'}],{
    duration:430,easing:'cubic-bezier(.38,.05,.52,.98)',
    direction:direction>0?'normal':'reverse',fill:'both'
  });
  animation.onfinish=()=>{if (turning===leaf) finishTurn()};
}
document.querySelectorAll('.spindle button').forEach((button,i)=>button.onclick=()=>flip(i?-1:1));
$('aside').onwheel=e=>{
  e.preventDefault();
  if (!turning && e.deltaY) flip(-Math.sign(e.deltaY));
};
function placeCards() {
  cards.forEach((card,i)=>{
    const loaded=model.inserted===i;
    const slot=carrier.children[i];
    slot.hidden=loaded;
    (loaded?reader:slot).append(card);
    card.title=(loaded?'Drag to return to file':'Drag onto the reader')+' · '+albums[i].title;
    card.setAttribute('aria-label',card.title);
  });
  finishTurn();
}
function insert(id) {
  stopSeeking();
  if (id===null) cardOffset=model.inserted;
  // Removing a card changes the reader, never the active SD playback.
  if (model.state!=='album') model.previousCard=model.inserted;
  model.inserted=id;
  placeCards();
  if (!ready()) return;
  activity();
  if (model.state==='low') return;
  if (id!==null && id!==model.album) show('album');
  else if (model.state==='album') show('player');
  else render();
}
function draggable(card,id) {
  let start,ghost,scrollFrame;
  // A zoomed view can put the reader and file on different parts of the page.
  function followDrag() {
    const x=parseFloat(ghost.style.left),y=parseFloat(ghost.style.top);
    const edge=(p,size)=>Math.max(0,p-size+48)-Math.max(0,48-p);
    const dx=edge(x,innerWidth),dy=edge(y,innerHeight);
    if (dx||dy) window.scrollBy(dx/3,dy/3);
    const target=document.elementFromPoint(x,y);
    reader.classList.toggle('over',reader.contains(target));
    $('aside').classList.toggle('over',$('aside').contains(target));
    scrollFrame=requestAnimationFrame(followDrag);
  }
  function clear() {
    cancelAnimationFrame(scrollFrame);
    ghost?.remove();
    ghost=start=null;
    reader.classList.remove('over');
    $('aside').classList.remove('over');
  }
  card.onpointerdown=e=>{
    if (e.button!==0) return;
    card.setPointerCapture(e.pointerId);
    start={x:e.clientX,y:e.clientY};
  };
  card.onpointermove=e=>{
    if (!start || Math.hypot(e.clientX-start.x,e.clientY-start.y)<5 && !ghost) return;
    if (!ghost) {
      ghost=card.cloneNode(true);
      ghost.classList.add('ghost');
      ghost.style.width=card.getBoundingClientRect().width+'px';
      ghost.style.aspectRatio=getComputedStyle(card).aspectRatio;
      ghost.setAttribute('aria-hidden','true');
      document.body.append(ghost);
      scrollFrame=requestAnimationFrame(followDrag);
    }
    ghost.style.left=e.clientX+'px';
    ghost.style.top=e.clientY+'px';
  };
  card.onpointerup=e=>{
    if (!start) return;
    const target=document.elementFromPoint(e.clientX,e.clientY);
    const load=ghost && reader.contains(target);
    const eject=ghost && model.inserted===id && $('aside').contains(target);
    clear();
    if (load && model.inserted!==id) insert(id);
    else if (eject) insert(null);
  };
  card.onlostpointercapture=card.onpointercancel=clear;

}
const cards=albums.map((album,i)=>{
  const slot=document.createElement('div');
  slot.className='slot';
  carrier.append(slot);
  const card=document.createElement('div');
  card.setAttribute('role','img');
  card.className='card';
  card.dataset.id=i;
  const list=album.tracks.map(([title,time],n)=>'<span><b>'+pad(n+1)+'</b><em>'+title+'</em><i>'+time+'</i></span>').join('');
  card.innerHTML='<img draggable="false" alt="" src="'+assets.art[i]+'"><div class="paper"><strong>'+album.title+'</strong><small>'+album.artist+'</small><div class="tracks">'+list+'</div><label>JFC–0'+pad(i+1)+'<span>STEREO</span></label></div>';
  draggable(card,i);
  return card;
});
placeCards();
// Preview actions are external to the five-key player menu.
function previewCase(name) {
  if (!screens) return;
  stopSeeking();
  clearTimeout(bootTimer);
  clearInfo();
  activity();
  model.battery=76;
  model.batteryHidden=false;
  model.charging=false;
  const example=cases[name];
  if (name==='normal'||name==='long'||name==='end'||name==='idle') {
    model.album=model.inserted=name==='idle'?null:0;
    model.previousCard=null;
    model.playing=name==='long'||name==='end';
    model.bluetooth=false;
    model.connected=null;
    changeTrack(name==='long'?3:name==='end'?tracks().length-1:0);
    if (name==='end') model.elapsed=duration()-4;
    placeCards();
    return show('player');
  }
  if (name==='resume') {
    model.previousCard=model.inserted;
    model.inserted=model.album===1?2:1;
    positions[model.inserted]??={track:3,elapsed:98};
    placeCards();
    return show('album');
  }
  if (name==='disconnected') {
    if (!ready() || model.state in cases || model.state==='album') show('player');
    model.bluetooth=true;
    return connectionLost();
  }
  if (example?.icon==='bt'||name==='connected'||name==='bt') {
    model.bluetooth=true;
    model.connected=null;
    model.device=0;
    if (name==='connected') return connectSpeaker();
    return show(name);
  }
  if (example?.icon==='battery' || name==='badMP3') {
    if (!ready() || model.state in cases || ['album','forget'].includes(model.state)) show('player');
    if (name==='badMP3') {
      if (model.album===null) {model.album=model.inserted=0;placeCards()}
      if (model.track+1===tracks().length) finishAlbum();
      else {changeTrack(model.track+1);model.playing=true}
      return inform(name);
    }
    model.charging=name==='charging';
    model.battery={low:8,charging:56,full:100}[name];
    if (name!=='low') return inform(name);
  } else if (name!=='unknown') {
    model.playing=false;
    if (model.album===null) {
      model.album=model.inserted=0;
      placeCards();
    }
  }
  show(name);
}
scenario.onchange=()=>{
  const name=scenario.value;
  previewCase(name);
  scenario.value=name;
  scenario.blur();
};
document.addEventListener('keydown',e=>{
  if (e.target===scenario) return;
  if (e.ctrlKey||e.metaKey||e.altKey) return;
  if (e.target===dial && e.key.startsWith('Arrow')) {
    e.preventDefault();
    return adjust(model.volume+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1));
  }
  if (e.key===' ' && e.target===document.body) {
    e.preventDefault();
    if (!e.repeat) transportAction('play');
  } else if (/^[1-5]$/.test(e.key)) context(Number(e.key)-1);
  else if (e.key==='Escape') context(0);
  else if (['ArrowDown','ArrowUp','-','+','='].includes(e.key)) {
    e.preventDefault();
    if (model.state==='player') adjust(model.volume+(['ArrowDown','-'].includes(e.key)?-2:2));
    else {
      const slot=['ArrowDown','-'].includes(e.key)?2:3;
      if (['DOWN','UP','-','+'].includes(actions()[slot])) context(slot);
    }
  } else if (e.key==='Enter' && (e.target===document.body||e.target===canvas)) context(4);
});
// Establish a 1:1 baseline once. Recomputing on resize would cancel browser zoom.
document.documentElement.style.setProperty('--pixel',1/window.devicePixelRatio+'px');
async function decode(src) {
  const img=new Image();
  img.src=src;
  await img.decode();
  return img;
}
render();
Promise.all([assets.sprites,...assets.art].map(decode)).then(images=>{
  screens=styles.map((_,i)=>createScreen(canvas,i,images));
  power();
  scenario.disabled=false;
  setInterval(()=>{
    if (!ready() || model.battery>10 || model.charging) return;
    model.batteryHidden=!model.batteryHidden;
    screens[model.theme].headerBattery(model);
  },500);
  setInterval(()=>{
    tick();
    if (!model.info && model.state==='list' && model.playing && !model.showVolume && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      phase=(phase+1)%4;
      screens[model.theme].note(phase);
    }
  },200);
  setInterval(()=>{
    if (ready() && screens[model.theme].needsScroll()) screens[model.theme].draw(model,phase);
  },50);
});
