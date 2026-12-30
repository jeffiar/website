// All coordinates are display pixels. The two label atlases per face are small
// (controls, list) and large (metadata, dialogs). Artwork is separate.
const styles = [
  // Base, title, artist, album, line, active key, selected row, popup, lighter bars
  { name: 'Vintage LCD', face: 'FreeMono Bold',
    colors: ['#c8d4ad','#06190e','#40573c','#506344','#788b66','#213a2a','#213a2a','#f4f8d8','#dce6c2'] },
  { name: 'Classic hi-fi', face: 'FreeSans',
    colors: ['#120e08','#ffe7b2','#dda251','#c28a49','#795420','#ffbe58','#ffbe58','#21170b','#302413'] },
  { name: 'Retro graphical', face: 'FreeSans Bold',
    colors: ['#112536','#fff6e1','#91c4cc','#84a6bb','#466474','#ff9167','#ff9167','#193549','#203e53'] },
];
const visibleRows = 6;
const submenus = {bt:'Bluetooth',brightness:'Brightness',style:'Change style',stats:'Statistics',about:'About'};
const menu = Object.values(submenus);
const menuKeys = ['BACK', '', 'DOWN', 'UP', 'SELECT'];
const rowHeight = 46;
const keyRows = {
  boot: ['', '', '', '', ''],
  off: ['', '', '', '', ''],
  about: ['BACK','','','',''],
  stats: ['BACK','','','',''],
  brightness: ['BACK','','-','+','OK'],
  menu: menuKeys,
  bt: menuKeys,
  forget: ['NO','','','','YES'],
  style: ['BACK','','DOWN','UP','OK'],
  player: ['TRACKS', '', '', '', 'MENU'],
  album: ['NO', '', '', '', 'YES'],
  list: ['BACK', '', 'DOWN', 'UP', 'PLAY']
};

function rgb565(hex) {
  const n = parseInt(hex.slice(1),16);
  const q = (value, max) => Math.round(Math.round(value * max / 255) * 255 / max);
  return 'rgb(' + [q(n >> 16,31), q((n >> 8) & 255,63), q(n & 255,31)].join(',') + ')';
}

function createScreen(canvas, index, bitmaps) {
  const ctx = canvas.getContext('2d', {alpha:false});
  ctx.imageSmoothingEnabled = false;
  const theme = styles[index];
  const [base, ink, mid, muted, rule, active, selected, popup, light] = theme.colors.map(rgb565);
  const [atlas, ...covers] = bitmaps;
  const tile = document.createElement('canvas');
  tile.width = 900;
  tile.height = 40;
  const paint = tile.getContext('2d');
  const labels = assets.bounds[theme.face];
  let playingY, playingColor;

  function box(x,y,w,h,c) {
    ctx.fillStyle = c;
    ctx.fillRect(x,y,w,h);
  }

  function text(s,x,y,c,large=false,align='left') {
    const [u,v,w,h] = labels[Number(large)][s];
    const left = x - (align==='right' ? w : align==='center' ? Math.floor(w/2) : 0);
    paint.globalCompositeOperation = 'copy';
    paint.drawImage(atlas,u,v,w,h,0,0,w,h);
    paint.globalCompositeOperation = 'source-in';
    paint.fillStyle = c;
    paint.fillRect(0,0,w,h);
    ctx.drawImage(tile,0,0,w,h,left,y-Math.floor(h/2),w,h);
  }

  function digits(value,x,y,c,right=false) {
    const str=String(value);
    if (right) x-=str.length*11;
    for (const ch of str) {
      text(ch,x+5,y,c,false,'center');
      x+=11;
    }
  }

  let scrolling=false;
  function scrollingText(s,x,y,width,c,large,animate=true) {
    const extra=labels[Number(large)][s][2]-width;
    if (extra<=0) return text(s,x,y,c,large);
    let offset=0;
    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      scrolling=true;
      const travel=extra/32;
      const t=(performance.now()-model.titleStart)/1000%(travel+2.6);
      offset=Math.round(Math.min(extra,Math.max(0,(t-1.3)*32)));
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(x,y-20,width,40);
    ctx.clip();
    text(s,x-offset,y,c,large);
    ctx.restore();
  }

  function disc(x,y,r,c) {
    for (let dy=-r;dy<=r;dy++) {
      const half=Math.round(Math.sqrt(r*r-dy*dy));
      box(x-half,y+dy,half*2+1,1,c);
    }
  }

  function metadataIcon(kind,x,y,c,ground) {
    if (kind==='artist') {
      disc(x,y-5,5,c);
      disc(x,y-5,3,ground);
      box(x-5,y+2,11,2,c);
      box(x-7,y+3,3,2,c);
      box(x+5,y+3,3,2,c);
      box(x-8,y+5,2,5,c);
      box(x+7,y+5,2,5,c);
      box(x-7,y+8,15,2,c);
    } else {
      disc(x,y,9,c);
      disc(x,y,7,ground);
      disc(x,y,3,c);
      disc(x,y,1,ground);
    }
  }

  function battery(x,y,level,charging,scale=1) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    const color=level<=10 && index!==0 && !charging ? rgb565('#ff714c') : ink;
    box(0,0,36,18,color);
    box(36,5,3,8,color);
    box(2,2,32,14,light);
    box(4,4,Math.round(28*level/100),10,color);
    if (charging) {
      box(12,2,12,14,light);
      // A sharp diagonal bolt stays legible in a single-bit palette.
      for (let i=0;i<7;i++) {
        box(19-i,2+i,3+Math.floor(i/2),1,ink);
        box(17-Math.floor(i/2),9+i,6-Math.ceil(i/2),1,ink);
      }
    }
    ctx.restore();
  }

  function headerBattery(model) {
    box(421,13,39,18,light);
    if (!model.batteryHidden) battery(421,13,model.battery,model.charging);
  }

  function header(model,title) {
    if (model.seekSpeed) {
      const direction=model.seekSpeed>0?1:-1;
      for (let x of [26,39]) {
        for (let i=0;i<7;i++) box(x+direction*(i*2-6),15+i,2,14-i*2,active);
      }
      text(Math.abs(model.seekSpeed)+'x',56,22,ink);
    } else if (model.album===null) {
      text('READY',20,22,ink);
    } else if (!model.playing) {
      box(20,15,4,14,active);
      box(28,15,4,14,active);
      text('PAUSE',44,22,ink);
    } else {
      for (let i=0;i<7;i++) box(20+i*2,15+i,2,14-i*2,active);
      text('PLAY',44,22,ink);
    }
    if (title) text(title,240,22,ink,false,'center');
    const connected=model.bluetooth && model.connected!==null;
    if (connected) bluetoothIcon(396,22,ink);
    if (model.volume===0) {
      const x=connected?350:378;
      box(x,18,5,8,ink);
      for (let i=0;i<7;i++) box(x+4+i,18-i,1,8+2*i,ink);
      for (let i=0;i<9;i++) {
        box(x+15+i,17+i,2,2,ink);
        box(x+15+i,25-i,2,2,ink);
      }
    }
    headerBattery(model);
    box(0,43,480,1,rule);
  }

  function keys(row) {
    const keyFill=index===2 ? rgb565('#376372') : active;
    const keyText=index===2 ? ink : base;
    row.forEach((key,i)=>{
      if (!key) return;
      const center = i*96+48;
      box(i*96,275,96,45,keyFill);
      if (key==='-' || key==='+') {
        box(center-8,296,17,3,keyText);
        if (key==='+') box(center-1,289,3,17,keyText);
        return;
      }
      const arrow = key==='UP' || key==='DOWN';
      const width = labels[0][key][2];
      const start = center - Math.floor((width + (arrow?18:0))/2);
      text(key,start,297,keyText);
      if (arrow) {
        const x = start + width + 7;
        for (let j=-5;j<=5;j++) {
          box(x+5+j,296+(key==='UP'?1:-1)*(Math.abs(j)-2),1,2,keyText);
        }
      }
    });
    // Draw the separators last so the active fills never hide part of a line.
    box(0,274,480,1,rule);
    for (let x=96;x<480;x+=96) box(x,275,1,45,rule);
  }

  function progress(x,y,w,value,ground=base) {
    if (index===2) {
      const filled = Math.round(w*value);
      box(x,y-3,w,6,rule);
      box(x,y-3,filled,6,active);
      disc(x+filled,y,6,active);
      return;
    }
    box(x,y-6,w,12,active);
    box(x+2,y-4,w-4,8,ground);
    const filled = Math.round((w-8)*value);
    if (index===1) {
      for (let i=0;i<filled;i+=7) box(x+4+i,y-2,Math.min(5,filled-i),4,active);
    } else {
      box(x+4,y-2,filled,4,active);
    }
  }

  function player({album,track,elapsed}) {
    const record=assets.albums[album];
    const [title,duration]=record.tracks[track];
    const fraction=elapsed/seconds(duration);
    ctx.drawImage(covers[album],20,66,120,120);
    const x = 162;
    const top=82, spacing=44;
    scrollingText(title,x,top,298,ink,true);
    metadataIcon('artist',x+9,top+spacing,mid,base);
    scrollingText(record.artist,x+30,top+spacing,268,mid,true);
    metadataIcon('album',x+9,top+2*spacing,muted,base);
    scrollingText(record.title,x+30,top+2*spacing,268,muted,true);
    if (index===1) {
      digits(clockTime(elapsed),20,229,ink);
      progress(94,229,292,fraction);
      text(duration,460,229,mid,false,'right');
    } else {
      progress(20,226,440,fraction);
      digits(clockTime(elapsed),20,251,ink);
      text(duration,460,251,mid,false,'right');
    }
  }

  function panel(x,y,w,h) {
    box(x,y,w,h,ink);
    box(x+2,y+2,w-4,h-4,popup);
  }

  function volume(level) {
    panel(76,96,328,92);
    text('Volume',96,125,ink,true);
    text(String(level),384,125,ink,true,'right');
    progress(96,164,288,level/100,popup);
  }

  function detected(art) {
    const mark=bookmark(art);
    panel(72,61,336,mark?149:134);
    text(mark?'Resume Album?':'Play Album?',240,84,ink,true,'center');
    box(74,106,332,1,rule);
    ctx.drawImage(covers[art],88,115,72,72);
    metadataIcon('album',188,133,ink,popup);
    text(assets.albums[art].title,208,133,ink);
    metadataIcon('artist',188,161,mid,popup);
    text(assets.albums[art].artist,208,161,mid);
    if (mark) {
      text('Track',208,189,ink);
      digits(mark.track+1,274,189,ink);
      digits(clockTime(mark.elapsed),388,189,ink,true);
    }
  }

  function note(phase) {
    if (playingY===null) return;
    const y = playingY + [0,-2,-3,-1][phase];
    box(14,playingY-14,33,26,playingColor);
    musicNote(29,y,playingColor===selected ? base : active);
  }

  function musicNote(x,y,c,scale=1) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    box(-3,-8,2,13,c);
    box(7,-10,2,13,c);
    for (let i=0;i<12;i++) box(-3+i,-8-Math.floor(i/4),1,4,c);
    for (const [a,b] of [[-6,5],[4,3]]) {
      box(a-3,b-2,8,4,c);
      box(a-2,b-3,6,6,c);
    }
    ctx.restore();
  }

  function about() {
    musicNote(240,96,active,4);
    text("jeffjar's music player",240,164,ink,true,'center');
    text('Version 0.1.0',240,201,mid,false,'center');
  }

  function scrollbar(first,songs) {
    const x=464, y=66, height=187;
    const w=index===2 ? 6 : 12;
    for (let i=0;i<7;i++) {
      box(x-i,51+i,2*i+1,1,active);
      box(x-i,267-i,2*i+1,1,active);
    }
    const inset=index===2 ? 0 : 4;
    box(x-w/2,y,w,height,index===2 ? rule : active);
    if (inset) box(x-w/2+2,y+2,w-4,height-4,base);
    const inner=height-2*inset;
    const start=y+inset+Math.round(inner*first/songs.length);
    const end=y+inset+Math.round(inner*(first+visibleRows)/songs.length);
    box(x-w/2+inset,start,w-2*inset,end-start,active);
  }

  function listing({album,track:current,cursor:focusIndex,first,playing},phase) {
    const songs=assets.albums[album].tracks;
    playingY=null;
    songs.slice(first,first+visibleRows).forEach(([track,time],i)=>{
      const y=64+38*i, trackIndex=first+i;
      const focus = trackIndex===focusIndex;
      if (focus) box(0,y-18,451,37,selected);
      if (trackIndex===current) {
        playingY=y;
        playingColor=focus ? selected : base;
        note(playing?phase:0);
      } else {
        text(String(trackIndex+1).padStart(2,'0'),44,y,focus?base:mid,false,'right');
      }
      scrollingText(track,64,y,312,focus?base:ink,false,focus);
      text(time,439,y,focus?base:mid,false,'right');
    });
    scrollbar(first,songs);
  }

  function bluetoothIcon(x,y,color) {
    box(x,y-11,2,23,color);
    for (const sign of [-1,1]) {
      for (let i=0;i<=6;i++) {
        box(x+i,y+sign*(11-i),2,2,color);
        box(x+i,y+sign*i,2,2,color);
        box(x-i,y+sign*i,2,2,color);
      }
    }
  }

  function sunIcon(x,y,color,ground) {
    disc(x,y,6,color);
    disc(x,y,4,ground);
    for (const sign of [-1,1]) {
      box(x-1,y+sign*10-1,3,3,color);
      box(x+sign*10-1,y-1,3,3,color);
      for (const side of [-1,1]) {
        for (let i=6;i<=7;i++) box(x+side*i-1,y+sign*i-1,2,2,color);
      }
    }
  }

  function infoIcon(x,y,color,ground) {
    disc(x,y,10,color);
    disc(x,y,8,ground);
    box(x-1,y-6,3,3,color);
    box(x-1,y-1,3,7,color);
  }

  function settings({state,cursor,brightness,connected,saved}) {
    const rows=state==='bt'?deviceRows:state==='style'?styles.map(style=>style.name):menu;
    rows.forEach((name,i)=>{
      const y=44+rowHeight*i+rowHeight/2;
      const focused=i===cursor, color=focused?base:ink;
      if (focused) box(0,y-rowHeight/2,480,rowHeight,selected);
      text(name,20,y,color);
      if (state==='bt' && i!==connected) {
        if (saved.includes(i)) text('Saved',450,y,focused?base:mid,false,'right');
      } else if (state==='menu') {
        const iconX=20+labels[0][name][2]+18, ground=focused?selected:base;
        if (name==='Bluetooth') bluetoothIcon(iconX,y,color);
        if (name==='Brightness') sunIcon(iconX,y,color,ground);
        if (name==='About') infoIcon(iconX,y,color,ground);
        if (name==='Brightness') text(brightness+'%',440,y,focused?base:mid,false,'right');
        if (name==='Change style') text(theme.name,440,y,focused?base:mid,false,'right');
        for (let j=-6;j<=6;j++) box(458-Math.abs(j),y+j,3,1,color);
      } else if (state==='bt' || name===theme.name) {
        for (let j=0;j<6;j++) box(444+j,y+j,2,3,color);
        for (let j=0;j<12;j++) box(449+j,y+5-j,2,3,color);
      }
    });
  }

  function notice(model) {
    const {heading,detail,icon}=cases[model.state];
    if (icon==='bt') bluetoothIcon(240,99,active);
    else {
      disc(240,97,15,active);
      box(238,87,4,12,base);
      box(238,103,4,4,base);
    }
    text(heading,240,149,ink,true,'center');
    if (model.state==='pair') text(devices[model.device],240,193,mid,false,'center');
    else if (detail) text(detail,240,193,mid,false,'center');
  }

  function statusPopup(model) {
    const {heading,detail,icon}=cases[model.info||model.state];
    if (!detail && !icon) {
      const width=Math.max(328,labels[1][heading][2]+40);
      panel(Math.floor((480-width)/2),96,width,60);
      text(heading,240,126,ink,true,'center');
    } else if (icon==='battery') {
      const x=detail?52:76, y=126;
      panel(x,y-30,480-2*x,detail?100:60);
      text(heading,x+20,y,ink,true);
      text(model.battery+'%',411-x,y,ink,false,'right');
      battery(421-x,y-9,model.battery,model.charging);
      if (detail) text(detail,240,y+41,mid,false,'center');
    } else {
      panel(52,96,376,100);
      text(heading,240,126,ink,true,'center');
      text(detail,240,167,mid,false,'center');
    }
  }

  function idle() {
    musicNote(240,99,active,3);
    text('Choose an album',240,155,ink,true,'center');
    text('Place an album card on the reader',240,198,mid,false,'center');
  }

  function draw(model,phase) {
    scrolling=false;
    const {state,brightness,bluetooth}=model;
    canvas.style.filter='brightness('+(model.dimmed?brightness*0.3:brightness)+'%)';
    box(0,0,480,320,base);
    if (state==='boot') return about();
    box(0,0,480,43,light);
    const titles={list:'TRACKS',menu:'MENU',style:'STYLE',stats:'STATISTICS',brightness:'BRIGHTNESS',bt:'BLUETOOTH',device:'BLUETOOTH',forget:'BLUETOOTH',about:'ABOUT'};
    header(model,titles[state]);
    const overlay=state==='noMP3'||state==='low';
    if (state in cases && !overlay) notice(model);
    else if (state==='list') listing(model,phase);
    else if (state==='about') about();
    else if (state==='menu'||state==='style'||(state==='bt' && bluetooth)) settings(model);
    else if (state==='stats') {
      statistics().forEach(([label,value],i)=>{
        const y=44+rowHeight*(i+0.5);
        text(label,20,y,mid);
        digits(value,460,y,ink,true);
      });
    } else if (state==='bt'||state==='device'||state==='forget') {
      bluetoothIcon(240,112,active);
      text(devices[model.device],240,159,ink,false,'center');
      text(!bluetooth?'Switch output to BT':'Connected',240,198,mid,false,'center');
      if (state==='forget') {
        panel(62,82,356,132);
        text('Forget device?',240,122,ink,true,'center');
        text(devices[model.device],240,171,mid,false,'center');
      }
    } else if (state==='brightness') {
      sunIcon(68,133,ink,base);
      text(brightness+'%',424,133,ink,false,'right');
      progress(56,173,368,brightness/100);
    } else {
      if (model.album!==null) player(model);
      else if (state!=='album') idle();
      if (state==='album') detected(model.inserted);
    }
    if (model.showVolume) volume(model.volume);
    else if (overlay || model.info) statusPopup(model);
    keys(actions());
  }
  return {draw,note,headerBattery,needsScroll:()=>scrolling};
}
