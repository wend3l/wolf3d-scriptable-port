// Wolf3D Scriptable Port UI. Copyright (C) 2026 Wolf3D Scriptable Port contributors. GPL-2.0-or-later.
// Retail game data is never bundled: `classic` stays null unless the player loads files they own.
const Pocket = (() => {
  'use strict';
  const by = id => document.getElementById(id);
  const controls = Array.from(document.querySelectorAll('[data-key]'));
  const held = new Map();
  let game, loaded = false, paused = false, muted = false, audio, toastTimer, imported;
  let deck = [], names = [], which = 0, original = null;
  let trackNode, trackGain, playingSong=null, trackStartedAt=0, trackVersion = 0, pendingSong=null;
  const padFingers=new Map(), menuFingers=new Map();
  let splashCursor=0,floorCursor=0;
  const nextCheats={god:false,ammo:false,used:false};
  let ghostKeys=new Set();
  let floorOpen=false, splashOpen=false, resumeAfterPicker=false, floorTrigger=null;
  const soundBuffers = {}, trackBuffers = {};
  const episodeNames=[1,2,3,4,5,6].map(n=>'Episode '+n);
  const songs = [
    3,11,9,12,3,11,9,12,2,0,
    8,18,17,4,8,18,4,17,2,1,
    6,20,22,21,6,20,22,21,19,26,
    3,11,9,12,3,11,9,12,2,0,
    8,18,17,4,8,18,4,17,2,1,
    6,20,22,21,6,20,22,21,19,15
  ];
  // Floor music and timings follow the DOS tables in WL_PLAY.C and WL_INTER.C.
  const parSeconds=[
    [90,120,120,210,180,180,150,150], [90,210,180,120,240,360,60,180],
    [90,90,150,150,210,150,120,360], [120,120,90,60,270,210,120,270],
    [150,90,150,150,240,180,270,210], [390,240,270,360,300,330,330,510]
  ];
  const secretReturn=[1,1,7,3,5,3];
  const trackNames=Array.from({length:27},(_,i)=>'Track '+String(i+1).padStart(2,'0'));
  let musicPreview=null,resultMusic=null, pauseAt=0, trackError=null, savedTrackPosition=null;
  function desiredSong(){return musicPreview ?? (game?.pocketClassic&&loaded?songs[which]:resultMusic ?? (splashOpen?14:null));}
  function previewTrack(id){
    if(id!==null&&musicPreview===null&&trackNode)savedTrackPosition={id:playingSong,position:(audio.currentTime-trackStartedAt)%trackNode.buffer.duration};
    musicPreview=id;unlock();playTrack();
  }
  function activeTimePaused(){return pauseAt?Math.max(0,Date.now()-pauseAt):0;}

  let pickerPhase='floors',pickerIntent='floors',pickerEpisode=0;
  const episodeCount=()=>Math.min(6,Math.ceil((original?.length||10)/10));
  function floorLabel(n){return 'E'+(Math.floor(n/10)+1)+' · '+(n%10===9?'Secret floor':'Floor '+(n%10+1));}

  const digi = {'sfx/001.wav':0,'sfx/002.wav':1,'sfx/007.wav':2,'sfx/010.wav':3,
    'sfx/011.wav':4,'sfx/012.wav':5,'sfx/013.wav':6,'sfx/015.wav':7,'sfx/017.wav':8,
    'sfx/025.wav':12,'sfx/026.wav':13,'sfx/086.wav':13,'sfx/088.wav':12,'sfx/105.wav':13,
    'sfx/024.wav':21,'sfx/046.wav':9,'lsfx/086.wav':13,'lsfx/005.wav':14,'lsfx/023.wav':null};
  const AD = 0xabcd, AREA = 108, MAPSIZE = 4096;

  function encodeMap(l1, l2, name) {
    const planes = [l1,l2,new Uint16Array(MAPSIZE)].map(plane => {
      const words = [8192];
      for(let i=0;i<MAPSIZE;){
        let n=1;
        while(i+n<MAPSIZE && plane[i+n]===plane[i]) n++;
        if(n>=4 || plane[i]===AD) words.push(AD,n,plane[i]);
        else for(let j=0;j<n;j++) words.push(plane[i]);
        i+=n;
      }
      const bytes = [(words.length*2)&255,(words.length*2)>>8];
      for(const w of words){
        if ((w>>8)===0xa7 || (w>>8)===0xa8) bytes.push(0,w>>8,w&255);
        else bytes.push(w&255,w>>8);
      }
      return bytes;
    });
    name=String(name).replace(/[^ -~]/g,'').slice(0,40)||'Floor';
    const part='00:30', data=[], b8=n=>data.push(n&255), b16=n=>{b8(n);b8(n>>8)}, b32=n=>{b16(n);b16(n>>16)}, str=s=>{for(const c of s)b8(c.charCodeAt(0))};
    b32(0x21444921);b16(AD);b16(64);b16(64);
    data.push(34,43,51,0,47,48,46,0);
    planes.forEach(p=>b16(p.length));
    let offset=49+name.length;
    planes.forEach(p=>{b32(offset);offset+=p.length;});
    b16(name.length);b16(0);b32(0);str(part);str(name);
    for(const p of planes) data.push(...p);
    return btoa(String.fromCharCode(...data));
  }
  function demoMap() {
    const a = new Uint16Array(MAPSIZE).fill(1), b = new Uint16Array(MAPSIZE);
    const idx=(x,y)=>(63-y)*64+x;
    const fill=(x1,y1,x2,y2,v)=>{for(let x=x1;x<=x2;x++)for(let y=y1;y<=y2;y++)a[idx(x,y)]=v;};
    fill(5,5,9,9,AREA);
    fill(10,7,14,7,AREA);
    fill(12,6,13,8,AREA);
    fill(14,6,14,6,2);fill(14,8,14,8,2);
    fill(16,5,20,9,AREA+1);
    fill(15,7,15,7,90);
    fill(21,7,21,7,21);
    fill(17,9,20,9,AREA+1);
    b[idx(6,7)]=20; b[idx(12,7)]=110; b[idx(8,6)]=48;
    b[idx(17,8)]=48; b[idx(18,8)]=49; b[idx(19,6)]=146;
    return encodeMap(a,b,'Relay Station');
  }

  function readPlane(view, pos, len, tag) {
    if (pos<0 || len<4 || pos+len>view.byteLength) throw Error('Incomplete map plane');
    const end=pos+len, size=view.getUint16(pos,true); pos+=2;
    if(size<2 || size>25000 || size%2) throw Error('Unsupported map compression');
    const words=[];
    const byte=()=>{if(pos>=end) throw Error('Truncated map plane');return view.getUint8(pos++);};
    while(words.length<size/2) {
      const count=byte(), code=byte();
      if(code!==0xa7 && code!==0xa8){ words.push((code<<8)|count);continue; }
      if(!count){ words.push((code<<8)|byte());continue; }
      let src=code===0xa7 ? words.length-byte() : byte()|(byte()<<8);
      if(src<0 || src>=words.length || words.length+count>size/2) throw Error('Invalid map compression');
      for(let i=0;i<count;i++) words.push(words[src++]);
    }
    if(words[0]!==8192) throw Error('Only 64 × 64 DOS maps are supported');
    const result=new Uint16Array(MAPSIZE);
    let i=1,j=0;
    while(j<MAPSIZE){
      if(i>=words.length) throw Error('Incomplete map data');
      const n=words[i++];
      if(n!==tag){result[j++]=n;continue;}
      const repeat=words[i++], v=words[i++];
      if(!repeat || v===undefined || j+repeat>MAPSIZE) throw Error('Invalid map run');
      result.fill(v,j,j+repeat);j+=repeat;
    }
    return result;
  }

  function unbase(text) {return Uint8Array.from(atob(text),c=>c.charCodeAt(0));}
  function readLocal(file) {
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error||Error('Could not read '+file.name));
      reader.readAsArrayBuffer(file);
    });
  }
  function importDOS(head,maps) {
    const mh=new DataView(head), mv=new DataView(maps), res=[];
    if(mh.byteLength<6 || mv.byteLength<42) throw Error('Missing or empty DOS files');
    const tag=mh.getUint16(0,true);
    for(let i=0;i<60 && 2+4*i+4<=mh.byteLength;i++){
      const offset=mh.getInt32(2+4*i,true);
      if(offset<=0) continue;
      if(offset+38>mv.byteLength) throw Error('MAPHEAD and GAMEMAPS do not match');
      if(mv.getUint16(offset+18,true)!==64 || mv.getUint16(offset+20,true)!==64) throw Error('Only 64 × 64 DOS maps are supported');
      const p=(n)=>readPlane(mv,mv.getUint32(offset+4*n,true),mv.getUint16(offset+12+2*n,true),tag);
      const a=p(0),b=p(1);
      let spawns=0;
      for(let j=0;j<MAPSIZE;j++){
        if(a[j]>145) throw Error('Unsupported tile in DOS map');
        if(b[j]>=19 && b[j]<=22) spawns++;
      }
      if(spawns!==1) throw Error('Expected one player start per level');
      let label='';
      for(let j=0;j<16 && mv.getUint8(offset+22+j);j++) label+=String.fromCharCode(mv.getUint8(offset+22+j));
      label=label.replace(/[^ -~]/g,'').trim() || 'Floor '+(i+1);
      res.push({label,map:encodeMap(a,b,label)});
    }
    if(!res.length) throw Error('No levels found');
    return res;
  }

  function resize() {
    const stage=by('stage'), bounded=window.DosUI?.prefs.view==='bordered';
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    const inset=bounded?.84:1, sx=w/608*inset, sy=h/304*inset;
    const x=(w-608*sx)/2, y=(h-304*sy)/2;
    by('game').style.transform='translate('+x+'px,'+y+'px) scale('+sx+','+sy+')';
    window.ManicSkin?.syncMonitor();
  }
  function pushKeys(){
    const keys=new Set([...Array.from(held.values()).flat(),...Array.from(padFingers.values()).flat()]);
    for(const k of ghostKeys)if(!keys.has(k))Wolf.Input.setTouchKey(k,false);
    for(const k of keys)if(!ghostKeys.has(k))Wolf.Input.setTouchKey(k,true);
    controls.forEach(b=>b.classList.toggle('held',keys.has(b.dataset.key)));
    by('dpad').classList.toggle('active-pad',padFingers.size>0&&['UP','DOWN','LEFT','RIGHT'].some(k=>keys.has(k)));
    document.querySelectorAll('.skin-key[data-bind]').forEach(b=>b.classList.toggle('held',b.dataset.bind.split(',').every(k=>keys.has(k))));
    ghostKeys=keys;
  }
  function clearInput() {
    document.querySelectorAll('[data-cycle].held').forEach(b=>b.classList.remove('held'));
    held.clear();padFingers.clear();clearMenuPad();pushKeys();Wolf.Input.reset();
  }
  function activeMenu(){
    if(window.DosUI?.isOpen())return 'options';
    if(floorOpen)return 'floors';
    if(splashOpen)return 'splash';
    if((paused||resultMusic!==null||game&&!loaded&&!by('start').disabled)&&!by('cover').hidden)return 'cover';
    return null;
  }
  function menuButtons(kind){
    return kind==='splash'?['splashStart','splashFloors','splashOptions'].map(by):
      [...by('floorButtons').querySelectorAll('button'),by('floorCancel')];
  }
  function highlightMenu(kind, index, scroll=true){
    const buttons=menuButtons(kind), i=Math.max(0,Math.min(index,buttons.length-1));
    if(kind==='splash')splashCursor=i;else floorCursor=i;
    buttons.forEach((b,j)=>{if(i===j)b.dataset.padSelected='true';else delete b.dataset.padSelected;});
    if(scroll&&kind==='floors'&&buttons[i]!==by('floorCancel')){
      const el=by('floorButtons'), r=el.getBoundingClientRect(), k=buttons[i].getBoundingClientRect();
      if(k.top<r.top)el.scrollTop+=k.top-r.top;
      else if(k.bottom>r.bottom)el.scrollTop+=k.bottom-r.bottom;
    }
  }
  function menuInput(action){
    const kind=activeMenu();
    if(!kind)return false;
    if(kind==='options')return DosUI.control(action);
    if(kind==='cover'){
      if(action==='select'||action==='back'&&paused)by('start').click();
      return true;
    }
    const buttons=menuButtons(kind), cursor=kind==='splash'?splashCursor:floorCursor;
    if(action==='select'){buttons[cursor]?.click();return true;}
    if(action==='back'){if(kind==='floors')backPicker();else highlightMenu(kind,0);return true;}
    const step=(action==='up'||action==='left'?-1:1)*(kind==='floors'&&pickerPhase==='floors'&&['up','down'].includes(action)?2:1);
    if(['up','down','left','right'].includes(action)){
      const i=kind==='splash'?(cursor+buttons.length+step)%buttons.length:cursor+step;
      highlightMenu(kind,i);return true;
    }
    return false;
  }
  function cycleWeapon(step){
    if(!loaded||paused||activeMenu()||!game?.player)return;
    const p=game.player, firing=!!(p.flags&Wolf.PL_FLAG_ATTCK);
    const from=firing&&p.pendingWeapon>=0?p.pendingWeapon:p.weapon;
    for(let skip=1;skip<=Wolf.WEAPON_TYPES;skip++){
      const w=(from+step*skip+Wolf.WEAPON_TYPES)%Wolf.WEAPON_TYPES;
      if(!(p.items&(Wolf.ITEM_WEAPON_1<<w)) || (w!==Wolf.WEAPON_KNIFE&&!p.ammo[Wolf.AMMO_BULLETS]))continue;
      p.pendingWeapon=w;if(!firing)p.weapon=w;
      return;
    }
  }
  const heldEl=new Map();
  function press(id,b) {
    heldEl.set(id,b);
    if(b.dataset.cycle){
      if(!held.has(id)&&loaded&&!paused&&!activeMenu()){held.set(id,[]);cycleWeapon(Number(b.dataset.cycle));b.classList.add('held');}
      return;
    }
    const bound=b.dataset.bind?b.dataset.bind.split(','):[b.dataset.key];
    if(activeMenu()){
      const key=bound[0],name=b.dataset.manickey;
      if(['UP','DOWN','LEFT','RIGHT'].includes(key))menuInput(key.toLowerCase());
      else if(key==='X'||(key==='SPACE'&&['space','return'].includes(name)))menuInput('select');
      else if(key==='SPACE')menuInput('back');
      return;
    }
    if(b.disabled||!loaded||paused||floorOpen||splashOpen||held.has(id))return;
    held.set(id,bound);b.classList.add('held');pushKeys();
  }
  function release(id,b) {
    b=b||heldEl.get(id);heldEl.delete(id);
    if(held.delete(id))pushKeys();
    if(b&&![...heldEl.values()].includes(b))b.classList.remove('held');
  }
  function wireHold(b) {
    const active={passive:false};
    b.addEventListener('touchstart',e=>{
      if(e.cancelable)e.preventDefault();
      for(const touch of e.changedTouches)press('t'+touch.identifier,b);
    },active);
    b.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault();},active);
    for(const type of ['touchend','touchcancel']) b.addEventListener(type,e=>{
      if(e.cancelable)e.preventDefault();
      for(const touch of e.changedTouches)release('t'+touch.identifier,b);
    },active);
    b.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch'||e.button!==0)return;
      if(e.cancelable)e.preventDefault();
      press('p'+e.pointerId,b);
      try{b.setPointerCapture(e.pointerId);}catch(_){}
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])
      b.addEventListener(type,e=>release('p'+e.pointerId,b));
  }
  function stopMenuFinger(id){
    const entry=menuFingers.get(id);
    if(entry){clearTimeout(entry.timer);menuFingers.delete(id);}
    by('dpad').classList.toggle('menu-pad-active',Array.from(menuFingers.values()).some(s=>s.key));
  }
  function clearMenuPad(){for(const id of menuFingers.keys())stopMenuFinger(id);}
  function wireDpad(){
    const pad=by('dpad'), active={passive:false};
    function move(id,x,y){
      const rect=pad.getBoundingClientRect(),dx=(x-rect.left)/rect.width*2-1,dy=(y-rect.top)/rect.height*2-1;
      const ax=Math.abs(dx),ay=Math.abs(dy), directions=[];
      const arrow=window.ManicSkin?.getArrow(x,y);
      if(menuFingers.has(id)){
        const current=menuFingers.get(id);
        if(activeMenu()!==current.kind){stopMenuFinger(id);return;}
        const key=arrow?.toLowerCase()||(Math.max(ax,ay)<.26?null:
          ay>=ax?(dy<0?'up':'down'):(dx<0?'left':'right'));
        if(current.key===key)return;
        clearTimeout(current.timer);current.key=key;
        pad.classList.toggle('menu-pad-active',!!key);
        if(!key)return;
        const tick=()=>{
          if(menuFingers.get(id)!==current||current.key!==key||activeMenu()!==current.kind){stopMenuFinger(id);return;}
          menuInput(key);current.timer=setTimeout(tick,135);
        };
        menuInput(key);current.timer=setTimeout(tick,350);
        return;
      }
      if(!padFingers.has(id)||paused||splashOpen)return;
      if(arrow){directions.push(arrow);}
      else{
        if(ay>.24 && ay>=ax*.42)directions.push(dy<0?'UP':'DOWN');
        if(ax>.25 && ax>=ay*.42)directions.push(dx<0?'LEFT':'RIGHT');
      }
      if(window.DosUI?.prefs.pad==='strafe'&&directions.some(k=>k==='LEFT'||k==='RIGHT'))directions.push('Z');
      padFingers.set(id,directions);pushKeys();
    }
    function start(id,x,y){
      const kind=activeMenu();
      if(kind){menuFingers.set(id,{key:null,timer:0,kind});move(id,x,y);}
      else if(loaded&&!paused&&!floorOpen&&!splashOpen){padFingers.set(id,[]);move(id,x,y);}
    }
    function end(id){stopMenuFinger(id);if(padFingers.delete(id))pushKeys();}
    pad.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault();for(const t of e.changedTouches)start('t'+t.identifier,t.clientX,t.clientY);},active);
    pad.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault();for(const t of e.changedTouches)move('t'+t.identifier,t.clientX,t.clientY);},active);
    for(const type of ['touchend','touchcancel'])pad.addEventListener(type,e=>{
      if(e.cancelable)e.preventDefault();for(const t of e.changedTouches)end('t'+t.identifier);
    },active);
    pad.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'||e.button!==0)return;if(e.cancelable)e.preventDefault();
      start('p'+e.pointerId,e.clientX,e.clientY);try{pad.setPointerCapture(e.pointerId);}catch(_){}
    });
    window.addEventListener('pointermove',e=>move('p'+e.pointerId,e.clientX,e.clientY));
    for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,e=>end('p'+e.pointerId));
  }
  function unlock() {
    if(!audio){
      const C=window.AudioContext||window.webkitAudioContext;
      if(C){try{audio=new C();}catch(_){}}
    }
    if(audio && audio.state!=='running') audio.resume().catch(()=>{});
  }
  function stopTrack() {
    trackVersion++;
    pendingSong=null;playingSong=null;
    if(trackNode){try{trackNode.stop();}catch(_){}}
    trackNode=null;trackGain=null;
  }
  function musicLevel(){return muted||window.DosUI?.prefs.music===false?0:.18;}
  async function playTrack() {
    const id=desiredSong();
    if(id===null||!classic?.music[id]){stopTrack();return;}
    if(!audio)return;
    if(!trackNode&&!pendingSong&&musicLevel()===0)return;
    if(playingSong===id && trackNode){
      trackGain.gain.setTargetAtTime(musicLevel(),audio.currentTime,.025);
      if(audio.state!=='running')audio.resume().catch(()=>{});
      return;
    }
    if(pendingSong===id)return;
    stopTrack();pendingSong=id;trackError=null;const version=trackVersion;
    try{
      await audio.resume();
      let decoded=trackBuffers[id];
      if(!decoded&&version===trackVersion) decoded=classic.musicFormat==='imf'
        ? await window.PocketIMF.decode(audio,classic.music[id],classic.opl,()=>version!==trackVersion)
        : await audio.decodeAudioData(unbase(classic.music[id]).buffer);
      if(version!==trackVersion||!decoded)return;
      trackBuffers[id]=decoded;
      const kept=Object.keys(trackBuffers).filter(k=>k!==String(id));
      while(kept.length)delete trackBuffers[kept.shift()];
      const src=audio.createBufferSource(), gain=audio.createGain();
      src.buffer=decoded;src.loop=true;gain.gain.value=musicLevel();
      const offset=musicPreview===null&&savedTrackPosition?.id===id?savedTrackPosition.position:0;
      if(musicPreview===null)savedTrackPosition=null;
      src.connect(gain);gain.connect(audio.destination);src.start(0,offset);
      trackNode=src;trackGain=gain;playingSong=id;trackStartedAt=audio.currentTime-offset;
    }catch(e){if(version===trackVersion)trackError=String(e);}
    finally{if(version===trackVersion)pendingSong=null;}
  }
  function effect(posPlayer,posSound,entNum,chan,file,volume) {
    if(!audio || audio.state!=='running' || muted || window.DosUI?.prefs.effects===false || paused) return;
    const now=audio.currentTime, gain=audio.createGain(), osc=audio.createOscillator();
    const kind=chan===Wolf.CHAN_WEAPON?'fire':chan===Wolf.CHAN_ITEM?'item':'world';
    let k=kind==='fire'?0.13:kind==='item'?0.16:0.09;
    if(posPlayer && posSound) k/=1+Math.hypot(posPlayer.x-posSound.x,posPlayer.y-posSound.y)/Wolf.TILEGLOBAL*.5;
    const sample=digi[file] ?? ((chan===Wolf.CHAN_WEAPON && file!=='lsfx/023.wav')?5:null);
    if(game?.pocketClassic && sample!==null && classic.sfx[sample]){
      try{
        if(!soundBuffers[sample]){
          const raw=unbase(classic.sfx[sample]), buf=audio.createBuffer(1,raw.length,7042);
          const channel=buf.getChannelData(0);
          for(let i=0;i<raw.length;i++)channel[i]=(raw[i]-128)/128;
          soundBuffers[sample]=buf;
        }
        const src=audio.createBufferSource();
        src.buffer=soundBuffers[sample];gain.gain.value=Math.min(.52,k*3);
        src.connect(gain);gain.connect(audio.destination);src.start();return;
      }catch(_){}
    }
    osc.type=kind==='fire'?'sawtooth':kind==='item'?'sine':'triangle';
    osc.frequency.setValueAtTime(kind==='fire'?145:kind==='item'?455:107,now);
    osc.frequency.exponentialRampToValueAtTime(kind==='fire'?38:kind==='item'?820:61,now+.105);
    gain.gain.setValueAtTime(Math.max(.001,k*(volume||1)),now);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.16);
    osc.connect(gain);gain.connect(audio.destination);osc.start(now);osc.stop(now+.17);
  }
  function toast(msg){
    clearTimeout(toastTimer);by('toast').textContent=msg;
    toastTimer=setTimeout(()=>{by('toast').textContent='';},1750);
  }
  function setButtons(canPlay){
    controls.forEach(b=>{b.disabled=!canPlay});
  }
  function cover(kicker,title,desc,label,action) {
    by('floorStats').hidden=true;by('pickFromTitle').hidden=true;by('cover').hidden=false;by('eyebrow').textContent=kicker;by('headline').textContent=title;
    by('subtitle').textContent=desc||'';by('start').textContent=label;by('start').onclick=action;
  }
  function pause(want) {
    if(!loaded || want===paused) return;
    paused=want;
    if(want)pauseAt=Date.now();
    else if(pauseAt){game.level.state.startTime+=Date.now()-pauseAt;pauseAt=0;}
    clearInput();Wolf.Game.setPaused(want);
    setButtons(!want);by('pause').textContent=want?'Resume':'Pause';
    if(want){cover('PAUSED',names[which],'Your run is still here.','Resume',()=>pause(false));window.ManicSkin?.revealMonitor();}
    else {by('cover').hidden=true;by('game').focus({preventScroll:true});unlock();playTrack();}
  }
  function launch(mode,index=0,carry=null,difficulty=Wolf.gd_easy,snapshot=null,cheats=null) {
    dismissSplash();musicPreview=resultMusic=savedTrackPosition=null;pauseAt=0;
    unlock();clearInput();Wolf.Input.reset();
    if(paused) Wolf.Game.setPaused(false);
    if(mode==='demo'){deck=[demoMap()];names=['Relay Station'];}
    else {
      const chosen=mode==='classic'?original:imported;
      deck=chosen.map(x=>x.map);names=chosen.map(x=>x.label);
    }
    which=index;loaded=false;paused=false;
    by('pause').disabled=true;by('pause').textContent='Pause';
    setButtons(false);
    by('import').disabled=true;
    Wolf.MapData={};
    deck.forEach((m,i)=>{Wolf.MapData['pocket/'+i]=m});
    Wolf.Episodes=[{enabled:true,name:'Pocket',levels:deck.map((_,i)=>({file:'pocket/'+i,partime:1}))}];
    if(snapshot){
      game=snapshot;Wolf.Game.restoreSnapshot(game);return;
    }
    game=Wolf.Game.startGame(difficulty);
    game.pocketCheats=cheats?{...cheats}:{...nextCheats};
    if(!cheats)Object.assign(nextCheats,{god:false,ammo:false,used:false});
    game.pocketMode=mode;game.pocketClassic=mode==='classic';game.pocketImported=mode==='imported';
    if(carry)game.player=carry;
    Wolf.Game.startLevel(game,0,index);
  }
  function openSplash() {
    splashOpen=true;resultMusic=null;
    playTrack();
    by('splash').hidden=false;by('shell').inert=false;
    setButtons(true);highlightMenu('splash',0,false);
    if(classic?.vga?.title){
      by('splashArt').src=classic.vga.title;by('splashArt').hidden=false;by('splashWordmark').hidden=true;
    }
    by('splashStart').onclick=()=>openFloorPicker(null,'start');
    by('splashFloors').onclick=openFloorPicker;
    by('splashOptions').onclick=()=>window.DosUI.open();
  }
  function dismissSplash() {
    if(!splashOpen)return;
    splashOpen=false;by('splash').hidden=true;by('shell').inert=floorOpen;
  }
  function showClassicHome() {
    cover('YOUR GAME DATA','Your floors','Choose an episode from the data files you loaded.','Start Game',()=>openFloorPicker(null,'start'));
    by('pickFromTitle').hidden=false;
  }
  function closeFloorPicker(resume) {
    if(!floorOpen)return;
    floorOpen=false;
    by('floorDialog').hidden=true;
    by('shell').inert=false;
    by('splash').inert=false;
    document.body.classList.remove('floor-open');
    clearInput();
    if(resume && resumeAfterPicker && loaded && paused) pause(false);
    else setButtons(splashOpen||loaded&&!paused);
    if(resume && floorTrigger && !floorTrigger.hidden) floorTrigger.focus({preventScroll:true});
    floorTrigger=null;resumeAfterPicker=false;
  }
  function backPicker(){
    if(pickerPhase==='floors'&&episodeCount()>1)renderEpisodePicker();
    else closeFloorPicker(true);
  }
  function bindChoice(el,label,action,artSrc){
    const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',label);
    if(artSrc){
      const art=document.createElement('img');art.className='episode-emblem';art.alt='';art.draggable=false;art.src=artSrc;b.append(art);
      const txt=document.createElement('span');txt.textContent=label;b.append(txt);
    }else b.textContent=label;
    b.onclick=action;el.append(b);return b;
  }
  function renderEpisodePicker(){
    if(!floorOpen)return;
    pickerPhase='episodes';by('floorDialog').dataset.mode='episodes';const list=by('floorButtons');list.classList.add('episode-list');list.replaceChildren();list.scrollTop=0;
    by('floorTitle').textContent='Which episode to play?';
    by('floorNote').textContent=pickerIntent==='start'?'':'Select an episode to see its ten floors.';
    by('floorCancel').textContent='Back';
    for(let ep=0;ep<episodeCount();ep++){
      bindChoice(list,episodeNames[ep],()=>{
        pickerEpisode=ep;
        if(pickerIntent==='start'){
          closeFloorPicker(false);window.DosUI.open('new',ep);
        }else renderFloors();
      },classic?.vga?.episodes?.[ep]);
    }
    highlightMenu('floors',pickerEpisode);
  }
  function renderFloors(){
    pickerPhase='floors';by('floorDialog').dataset.mode='floors';
    const list=by('floorButtons'), from=pickerEpisode*10;
    list.classList.remove('episode-list');list.replaceChildren();list.scrollTop=0;
    by('floorTitle').textContent=episodeNames[pickerEpisode];
    by('floorNote').textContent=loaded?'Picking another floor starts a fresh run.':'Choose a floor';
    by('floorCancel').textContent=episodeCount()>1?'Episodes':'Back';
    for(let i=from;i<Math.min(from+10,original.length);i++){
      const label=i%10===9?'Secret floor':'Floor '+(i%10+1);
      const current=loaded&&game.pocketClassic&&i===which;
      const b=bindChoice(list,label,()=>{
        if(current){closeFloorPicker(true);return;}
        closeFloorPicker(false);window.DosUI.loading(i,()=>launch('classic',i));
      });
      if(current){b.classList.add('current');b.setAttribute('aria-current','true');b.setAttribute('aria-label',label+' (current, continue)');}
    }
    highlightMenu('floors',loaded&&game.pocketClassic&&Math.floor(which/10)===pickerEpisode?which%10:0);
  }
  function openFloorPicker(event,intent='floors'){
    if(!original || floorOpen)return;
    floorOpen=true;
    pickerIntent=intent;
    pickerEpisode=loaded&&game.pocketClassic?Math.floor(which/10):0;
    floorTrigger=event?.currentTarget||document.activeElement;
    resumeAfterPicker=loaded&&!paused;
    if(resumeAfterPicker)pause(true);
    by('floorDialog').hidden=false;by('shell').inert=false;by('splash').inert=true;
    document.body.classList.add('floor-open');
    window.ManicSkin?.syncMonitor();setButtons(true);
    if(episodeCount()>1)renderEpisodePicker();
    else if(intent==='start'){
      closeFloorPicker(false);window.DosUI.open('new',0);
    }else renderFloors();
    if(floorOpen){window.ManicSkin?.revealMonitor();by('floorDialog').focus({preventScroll:true});}
  }
  function cheatState(){
    if(!loaded||!game?.player)return nextCheats;
    return game.pocketCheats ||= {god:false,ammo:false,used:false};
  }
  function applyCheats(g){
    const p=g?.player,c=g?.pocketCheats;
    if(!c||!p)return;
    if(c.god)p.flags|=Wolf.FL_GODMODE;
    else p.flags&=~Wolf.FL_GODMODE;
    if(c.ammo && !p.ammo[Wolf.AMMO_BULLETS])Wolf.Player.giveAmmo(p,Wolf.AMMO_BULLETS,99);
  }
  function setCheat(name){
    const c=cheatState(), p=loaded?game?.player:null;
    if(name==='god'||name==='ammo'){
      c[name]=!c[name];
      if(p)c.used ||= c[name];else c.used=!!(c.god||c.ammo);
    }else if(p){
      if(name==='refill'){Wolf.Player.giveHealth(p,100,100);Wolf.Player.giveAmmo(p,Wolf.AMMO_BULLETS,99);}
      else if(name==='weapons'){
        p.flags&=~Wolf.PL_FLAG_ATTCK;p.attackCount=0;p.attackFrame=0;p.weaponFrame=0;
        for(let i=0;i<Wolf.WEAPON_TYPES;i++)Wolf.Player.giveWeapon(p,i);
      }
      else if(name==='keys'){Wolf.Player.giveKey(p,0);Wolf.Player.giveKey(p,1);}
      else return;
      c.used=true;
    }
    if(p){applyCheats(game);hud(game,p.weapon*5+p.weaponFrame);}
  }
  function loadedGame(g) {
    applyCheats(g);
    loaded=true;setButtons(true);by('pause').disabled=false;by('import').disabled=false;
    by('cover').hidden=true;resize();
    by('game').classList.toggle('classic',g.pocketClassic);
    const hasFace=!!(g.pocketClassic&&classic?.vga?.faces?.length);
    by('hud').classList.toggle('has-face',hasFace);by('hudFace').hidden=!hasFace;
    toast(g.pocketMode!=='demo'?names[which]:'Relay Station · Find the exit switch');playTrack();
  }
  function finish(isWin) {
    const mode=game.pocketMode;
    let next=which+1<deck.length?which+1:null;
    if(mode==='classic'){
      const ep=Math.floor(which/10), level=which%10, first=ep*10;
      if(game.player.playstate===Wolf.ex_secretlevel && level<8 && first+9<deck.length)next=first+9;
      else if(level===8)next=null;
      else if(level===9)next=first+(secretReturn[ep]??1);
    }
    const nextPlayer=game.player, skill=game.skill, runCheats=game.pocketCheats;
    const ls=game.level.state, floor=which%10;
    const ratio=(n,d)=>d?Math.min(100,Math.floor(n*100/d)):0;
    const stats=[ratio(ls.killedMonsters,ls.totalMonsters),ratio(ls.foundSecrets,ls.totalSecrets),ratio(ls.foundTreasure,ls.totalTreasure)];
    const seconds=Math.min(5940,Math.max(0,Math.floor(((ls.elapsedTime||0)+(pauseAt||Date.now())-ls.startTime)/1000)));
    const par=parSeconds[Math.floor(which/10)]?.[floor]||0;
    const bonus=!isWin||!game.pocketClassic?0:floor===8||floor===9?15000:Math.max(0,par-seconds)*500+stats.filter(n=>n===100).length*10000;
    if(bonus)Wolf.Player.givePoints(game.player,bonus);
    if(isWin&&game.pocketClassic&&!runCheats?.used)window.DosUI?.addScore(game.player.score,which);
    loaded=false;paused=false;pauseAt=0;clearInput();setButtons(true);by('pause').disabled=true;
    resultMusic=isWin&&game.pocketClassic?(floor===8?24:16):null;
    playTrack();
    by('import').disabled=false;
    const hasNext=isWin&&next!==null;
    cover(isWin?'FLOOR CLEARED':'GAME OVER',isWin?'Exit secured':'Out of lives',
      isWin&&game.pocketClassic?'':isWin?('Score '+game.player.score):'Try a fresh run.', 
      hasNext?'Next floor':isWin&&mode==='classic'&&episodeCount()>1?'Choose episode':'Play again',()=>{
        if(!hasNext&&isWin&&mode==='classic'&&episodeCount()>1){showAttract();openFloorPicker(null,'start');return;}
        const restart=mode==='classic'?Math.floor(which/10)*10:0;
        window.DosUI.loading(hasNext?next:restart,()=>launch(mode,hasNext?next:restart,hasNext?nextPlayer:null,skill,null,hasNext?runCheats:null));
      });
    if(isWin&&game.pocketClassic){
      const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
      const stat=by('floorStats');
      stat.replaceChildren(...[['Time',clock(seconds)],['Par',par?clock(par):'—'],['Bonus',bonus.toLocaleString()],
        ['Kills',stats[0]+'%'],['Secrets',stats[1]+'%'],['Treasure',stats[2]+'%']].map(([label,value])=>{
        const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=label;dd.textContent=value;div.append(dt,dd);return div;
      }));
      stat.hidden=false;hud(game,game.player.weapon*5+game.player.weaponFrame);
    }
  }
  const hudImages=new Map();
  let lastDosHud='';
  function refreshHud(){if(game?.level&&game.player)hud(game,game.player.weapon*5+game.player.weaponFrame);}
  function classicStatus(g,face){
    const art=classic?.vga, p=g.player, cv=by('dosHud'), ctx=cv.getContext('2d');
    if(cv.hidden||!art?.status||!ctx)return;
    const signature=[which,p.score,p.lives,p.health,p.ammo[Wolf.AMMO_BULLETS],p.items,p.weapon,face].join('/');
    if(signature===lastDosHud)return;
    let ready=true;
    const draw=(src,x,y)=>{
      if(!src)return;
      let img=hudImages.get(src);
      if(!img){img=new Image();img.onload=refreshHud;img.src=src;hudImages.set(src,img);}
      if(img.complete&&img.naturalWidth)ctx.drawImage(img,x,y);else ready=false;
    };
    const num=(n,x,digits)=>[...String(Math.max(0,n||0)).slice(-digits).padStart(digits,' ')].forEach((c,i)=>draw(art.digits[c===' '?0:Number(c)+1],(x+i)*8,16));
    draw(art.status,0,0);
    num(which%10+1,2,2);num(p.score,6,6);num(p.lives,14,1);
    num(p.health,21,3);num(p.ammo[Wolf.AMMO_BULLETS],27,2);
    draw(art.faces[face],136,4);draw(art.weapons[p.weapon],256,8);
    draw(art.keys[(p.items&Wolf.ITEM_KEY_1)?1:0],240,4);
    draw(art.keys[(p.items&Wolf.ITEM_KEY_2)?2:0],240,20);
    cv.setAttribute('aria-label','Floor '+(which%10+1)+' · Score '+p.score+' · Lives '+p.lives+' · Health '+p.health+' · Ammo '+p.ammo[Wolf.AMMO_BULLETS]);
    if(ready)lastDosHud=signature;
  }
  function hud(g,f){
    const p=g.player, useDos=!!(g.pocketClassic&&classic?.vga?.status&&window.DosUI?.prefs.hud==='dos');
    by('dosHud').hidden=!useDos;by('hud').classList.toggle('original-dos-hud',useDos);
    for(const [key,value] of Object.entries({hp:p.health,ammo:p.ammo[Wolf.AMMO_BULLETS],lives:p.lives,score:p.score})){
      const el=by(key), str=String(Math.max(0,value||0)); if(el.textContent!==str)el.textContent=str;
    }
    if(g.pocketClassic&&classic.vga?.faces?.length){
      const fidx=p.health<=0?7:Math.min(6,Math.floor((100-p.health)/16));
      if(useDos)classicStatus(g,fidx);
      const face=by('hudFace');
      if(face.dataset.face!==String(fidx)){
        face.src=classic.vga.faces[fidx];face.dataset.face=String(fidx);
      }
    }
    const w=document.querySelector('.player-weapon');
    const id=(g.pocketClassic?'c':'d')+f;
    const weaponIDs=['SPR_KNIFEREADY','SPR_PISTOLREADY','SPR_MACHINEGUNREADY','SPR_CHAINREADY'];
    const src=g.pocketClassic?originalSprite(Wolf[weaponIDs[p.weapon]]+p.weaponFrame):art.weapon[f%5]||art.weapon[0];
    if(w.dataset.frame!==id){w.style.backgroundImage='url('+(src||art.weapon[0])+')';w.dataset.frame=id;}

  }
  let spriteNames;
  function originalSprite(i){
    if(!spriteNames){
      spriteNames=Object.entries(Wolf).filter(([k,v])=>/^(SPR_|MACHINEGUNATK)/.test(k)&&Number.isInteger(v)).reduce((o,[k,v])=>{o[v]=k;return o;},{});
    }
    return classic?.sprites[spriteNames[i]];
  }
  function boot() {
    by('stage').append(by('splash'));
    Wolf.Input.init();
    Wolf.Input.bindKey('P',()=>{if(!floorOpen&&!window.DosUI?.isOpen())pause(!paused);});
    Wolf.Sound.startSound=effect;
    Wolf.Sound.startMusic=()=>{};
    controls.filter(b=>!b.closest('#dpad')).forEach(wireHold);wireDpad();
    window.addEventListener('pointerup',e=>release('p'+e.pointerId));
    window.addEventListener('pointercancel',e=>release('p'+e.pointerId));
    for(const event of ['contextmenu','selectstart','dragstart']){
      document.addEventListener(event,e=>{if(e.cancelable)e.preventDefault();});
    }
    // A real user gesture is required by iOS, even for the title track.
    for(const type of ['touchend','pointerup','keydown']) document.addEventListener(type,()=>{
      if(desiredSong()!==null&&(!audio||audio.state!=='running'||!trackNode&&!pendingSong)){
        unlock();playTrack();
      }
    },{capture:true,passive:true});
    by('start').onclick=()=>launch('demo');
    if(classic){
      try{
        original=importDOS(unbase(classic.maphead).buffer,unbase(classic.gamemaps).buffer);
        by('levels').hidden=false;by('levels').onclick=openFloorPicker;
        by('pickFromTitle').onclick=openFloorPicker;
        by('floorCancel').onclick=backPicker;
        const keys={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'select',' ':'select',Escape:'back',Backspace:'back'};
        document.addEventListener('keydown',e=>{
          const kind=activeMenu(),act=keys[e.key];
          if(!act||!kind||kind==='options')return;
          e.preventDefault();e.stopImmediatePropagation();
          if(!e.repeat||['up','down','left','right'].includes(act))menuInput(act);
        },true);
        by('editionNote').textContent=original.length+' floors from your files - '+episodeCount()+' episodes - offline';
        showClassicHome();openSplash();
      }catch(err){error(err);}
    }
    by('pause').onclick=()=>pause(!paused);

    by('import').onclick=()=>{if(loaded)pause(true);by('files').click();};
    by('files').onchange=async e=>{
      const files=Array.from(e.target.files);
      if(!files.length) return;
      const head=files.find(x=>/^maphead\.wl[16]$/i.test(x.name));
      const maps=head&&files.find(x=>x.name.toLowerCase()==='gamemaps.'+head.name.toLowerCase().split('.').pop());
      if(!head||!maps){e.target.value='';toast('Select MAPHEAD and GAMEMAPS with matching .WL1 or .WL6');return;}
      if(head.size>4096||maps.size>4000000) {e.target.value='';toast('Those map files are too large');return;}
      try{
        imported=importDOS(await readLocal(head),await readLocal(maps));
        cover('YOUR MAPS - POCKET ART',imported[0].label,imported.length+' floor(s) loaded. Original graphics and music are not imported.','Play imported maps',()=>launch('imported'));
      }catch(err){toast(err.message);}finally{e.target.value='';}
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();if(loaded)pause(true);}});
    window.addEventListener('blur',()=>{clearInput();});
    new ResizeObserver(resize).observe(by('stage'));resize();
  }
  function error(e){loaded=false;by('import').disabled=false;cover('LOAD ERROR','Could not start',e.message,'Try demo',()=>launch('demo'));}
  function showAttract(){
    if(loaded){Wolf.Game.stop();loaded=false;paused=false;pauseAt=0;stopTrack();clearInput();setButtons(false);by('pause').disabled=true;by('pause').textContent='Pause';}
    showClassicHome();openSplash();
  }
  return {boot,loaded:loadedGame,previewTrack,trackNames,activeTimePaused,refreshHud,resize,floorLabel,episodeCount,episodeNames,wireHold,clearInput,setButtons,applyCheats,cheatState,setCheat,menuInput,activeMenu,pause,playTrack,unlock,launch,showAttract,
    status(){return {loaded,paused,splashOpen,floorOpen,game,classic:!!original};},complete:()=>finish(true),lose:()=>finish(false),hud,toast,
    error, floor(g,l){return g.pocketClassic?classic.floor:l.floor;}, ceiling(g,l){return g.pocketClassic?(classic.ceiling[which]||classic.ceiling[0]):l.ceiling;},
    wall(i){return (game?.pocketClassic && classic.walls[i])||art.walls[i]||art.walls[i%2];},
    sprite(i){if(game?.pocketClassic){const src=originalSprite(i);if(src)return src;}if(i>=Wolf.SPR_GRD_S_1 && i<=Wolf.SPR_GRD_SHOOT3){
      if(i>=Wolf.SPR_GRD_DIE_1 && i<=Wolf.SPR_GRD_DEAD && i!==Wolf.SPR_GRD_PAIN_2)return art.down;
      return art.guard[i>=Wolf.SPR_GRD_SHOOT1?3:i%2];
    } return i===Wolf.SPR_STAT_25||i===Wolf.SPR_STAT_24?art.med:i===Wolf.SPR_STAT_26?art.ammo:i<54?art.crate:art.guard[i%2];},
    musicStatus(){return {expected:desiredSong(),playing:playingSong,pending:pendingSong,started:trackStartedAt,elapsed:trackNode?audio.currentTime-trackStartedAt:null,error:trackError,length:trackNode?.buffer?.length, hash:trackNode?.buffer&&Array.from({length:256},(_,i)=>Math.round(trackNode.buffer.getChannelData(0)[Math.floor(i*trackNode.buffer.length/256)]*32768)).reduce((a,b)=>Math.imul(a^b,16777619),2166136261)};},
    // Read-only diagnostics for offline regression tests.
    inspect(){ if(!game||!game.player)return null; const p=game.player,s=game.level.state;return {x:p.position.x,y:p.position.y,angle:p.angle,ammo:p.ammo[Wolf.AMMO_BULLETS],hp:p.health,score:p.score,kills:s.killedMonsters,playing:loaded,paused,level:which,mode:game.pocketMode,track:!!trackNode,trackId:playingSong,trackStarted:trackNode?trackStartedAt:null,trackElapsed:trackNode?audio.currentTime-trackStartedAt:null,sampled:Object.keys(soundBuffers).length,door:(game.pocketClassic?game.level.state.doorMap[32]?.[6]:game.level.state.doorMap[15]?.[7])?.action}; }
  };
})();
// Portrait and landscape layouts for the original Field Radio skin (src/assets/skins, CC0).
window.ManicSkin=(()=>{
  const by=id=>document.getElementById(id);
  const labels={X:'Fire',SPACE:'Use door or switch',Z:'Strafe modifier',SHIFT:'Run',
    UP:'Move forward',DOWN:'Move backward',LEFT:'Turn left',RIGHT:'Turn right',
    STRAFE_L:'Strafe left',STRAFE_R:'Strafe right',
    OPTIONS:'Options',PAUSE:'Pause or resume',FLOORS:'Choose floor',KEYBOARD:'Switch to DOS Keyboard',
    STANDARD:'Switch to DOS',SAVE:'Save game',LOAD:'Load game',SOUND:'Sound options',CONTROL:'Control options',
    '1':'Knife','2':'Pistol','3':'Machine gun','4':'Chain gun',PREV:'Previous weapon',NEXT:'Next weapon'};
  let current=null, marks;
  const overlays=['dosOverlay','floorDialog','dosLoading'];
  function setup(){
    if(marks)return;
    marks=Object.fromEntries(['stage','hud','dpad','splash',...overlays].map(k=>{
      const e=by(k),m=document.createComment('default '+k);e.before(m);return [k,m];
    }));
  }
  function setFrame(el,f,v,trim=0){
    const [x,y,w,h]=f, visible=v.h-trim;
    Object.assign(el.style,{left:(x/v.w*100)+'%',top:((y-trim)/visible*100)+'%',width:(w/v.w*100)+'%',height:(h/visible*100)+'%'});
  }
  let lastSize='';
  function viewportSize(){
    // A position:fixed inset:0 probe measures the real web view, not 100dvh or
    // safe-area guesses, and is unaffected by any zoom.
    const vp=by('skinViewport'),de=document.documentElement;
    return [vp.clientWidth||de.clientWidth||window.innerWidth||0, vp.clientHeight||de.clientHeight||window.innerHeight||0];
  }
  function pinScroll(){
    if(!current)return;
    if(window.scrollX||window.scrollY)window.scrollTo(0,0);
    for(const id of ['shell','skinRig','skinScreen']){const e=by(id);if(e&&(e.scrollTop||e.scrollLeft)){e.scrollTop=0;e.scrollLeft=0;}}
  }
  // Aspect-fit the whole skin: one uniform scale, centred, nothing cropped.
  function fit(){
    if(!current)return;
    const rig=by('skinRig'),art=by('skinArt');
    const [W,H]=viewportSize();
    if(W<=0||H<=0)return;
    lastSize=W+'x'+H;
    const want=oriented(current.base);
    if(current.view!==want)build(want);
    const dpr=window.devicePixelRatio||1, snap=n=>Math.round(n*dpr)/dpr;
    const {view:v,frames}=current;
    let scale=Math.min(W/v.w,H/v.h);
    if(v.w>v.h){
      // Scriptable keeps landscape pages out of the side safe areas, so fitting the
      // whole case leaves bars above and below. Zoom until the outermost control is
      // just inside the edge; only the empty outer rim of the case is trimmed.
      let lo=Infinity,hi=-Infinity;
      for(const r of [v.screen,v.pad,...v.buttons.map(b=>b[2])]){lo=Math.min(lo,r[0]);hi=Math.max(hi,r[0]+r[2]);}
      const trim=Math.max(0,Math.min(lo,v.w-hi)-4);
      scale=Math.max(scale,Math.min(H/v.h,W/(v.w-2*trim)));
    }
    const rw=snap(v.w*scale), rh=snap(v.h*scale);
    current.trim=0;delete rig.dataset.trimmed;
    Object.assign(rig.style,{width:rw+'px',height:rh+'px',left:snap((W-rw)/2)+'px',top:snap((H-rh)/2)+'px'});
    Object.assign(art.style,{top:'0',height:'100%'});
    for(const [el,f] of frames)setFrame(el,f,v,0);
    pinScroll();
    Pocket.resize();syncMonitor();
  }
  function refit(){if(current)fit();}
  function checkSize(){if(current){const [W,H]=viewportSize();if(W+'x'+H!==lastSize)fit();}}
  // Landscape art when the web view is wider than tall (and the skin has it).
  function oriented(base){const [W,H]=viewportSize();return W>H&&base.landscape?base.landscape:base;}
  function build(view){
    if(current.view)Pocket.clearInput();
    current.view=view;current.frames=[];
    by('skinRig').style.setProperty('--skin-ratio',view.w/view.h);
    by('skinRig').dataset.orient=view.w>view.h?'landscape':'portrait';
    by('skinArt').src=view.image;
    current.frames.push([by('skinScreen'),view.screen]);
    current.frames.push([by('dpad'),view.pad]);
    const buttons=view.buttons.map(([name,action,r])=>{
      if(name==='l3')action='PREV';else if(name==='r3')action='NEXT';
      const b=document.createElement('button');
      b.type='button';b.className='skin-key';b.dataset.manickey=name;
      b.setAttribute('aria-label',labels[action]||name);
      current.frames.push([b,r]);
      const invoke={
        OPTIONS:()=>['options','floors'].includes(Pocket.activeMenu())?Pocket.menuInput('back'):DosUI.open(),PAUSE:()=>Pocket.activeMenu()?Pocket.menuInput('select'):by('pause').click(),FLOORS:()=>['options','floors'].includes(Pocket.activeMenu())?Pocket.menuInput('back'):by(Pocket.status().splashOpen?'splashFloors':'levels').click(),
        KEYBOARD:()=>DosUI.setSkin('dos'),STANDARD:()=>DosUI.setSkin('field'),
        SAVE:()=>DosUI.open('save'),LOAD:()=>DosUI.open('load'),SOUND:()=>DosUI.open('sound'),CONTROL:()=>DosUI.open('control')
      }[action];
      if(invoke){b.classList.add('ui');b.onclick=invoke;}
      else{
        if(action==='PREV'||action==='NEXT')b.dataset.cycle=action==='PREV'?'-1':'1';
        b.dataset.bind=action==='STRAFE_L'?'LEFT,Z':action==='STRAFE_R'?'RIGHT,Z':action;
        Pocket.wireHold(b);
      }
      return b;
    });
    by('skinControls').replaceChildren(...buttons);
  }
  function clearFrame(el){for(const k of ['left','top','width','height'])el.style.removeProperty(k);}
  function mount(id){
    setup();
    const view=typeof suppliedSkins==='object'?suppliedSkins[id]:null;
    if((!current&&!view)||(current?.id===id&&current.base===view))return;
    Pocket.clearInput();
    if(!view){
      current=null;by('dpad').classList.remove('keyboard-pad');
      for(const [k,m] of Object.entries(marks)){m.after(by(k));clearFrame(by(k));}
      by('skinControls').replaceChildren();
      by('skinRig').hidden=true;by('utility').hidden=false;
      delete document.body.dataset.supplied;
      Pocket.resize();return;
    }
    current={id,base:view,view:null,trim:0,frames:[]};by('dpad').classList.toggle('keyboard-pad',id==='sup_keyboard');
    document.body.dataset.supplied='true';
    by('utility').hidden=true;by('skinRig').hidden=false;by('skinRig').setAttribute('aria-label',view.name+' skin');
    by('skinRig').dataset.profile='tall';
    by('skinScreen').replaceChildren(...['stage','hud','splash',...overlays].map(by));
    by('skinRig').append(by('dpad'));
    // Decode both orientations up front so rotating swaps instantly.
    for(const v of [view,view.landscape])if(v){const im=new Image();im.src=v.image;im.decode?.().catch(()=>{});}
    fit();
    requestAnimationFrame(refit);setTimeout(refit,150);setTimeout(refit,700);
  }
  function syncMonitor(){
    const pre=by(current?'skinScreen':'stage').getBoundingClientRect(), hud=by('hud').getBoundingClientRect();
    const box={left:pre.left,top:pre.top,width:pre.width,height:current?pre.height:Math.max(pre.height,hud.bottom-pre.top)};
    const style=document.body.style;
    for(const [k,v] of Object.entries({x:box.left,y:box.top,w:box.width,h:box.height}))style.setProperty('--skin-monitor-'+k,v+'px');
  }
  window.addEventListener('resize',refit);
  window.addEventListener('orientationchange',()=>{refit();setTimeout(refit,250);});
  window.addEventListener('pageshow',refit);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refit();});
  window.visualViewport?.addEventListener('resize',refit);
  if('ResizeObserver' in window)new ResizeObserver(checkSize).observe(by('skinViewport'));
  setInterval(checkSize,500);
  window.addEventListener('scroll',()=>{pinScroll();syncMonitor();},{passive:true});
  // Block WebKit pinch gestures so the skin can never be zoomed out of alignment.
  for(const t of ['gesturestart','gesturechange','gestureend'])document.addEventListener(t,e=>{if(e.cancelable)e.preventDefault();},{passive:false});
  // Everything is already on screen; just undo any stray scroll.
  function revealMonitor(){
    if(!current)return;
    pinScroll();syncMonitor();
  }
  function getArrow(x,y){
    if(current?.id!=='sup_keyboard')return null;
    const v=current.view,q=by('skinRig').getBoundingClientRect();
    const sx=(x-q.left)/q.width*v.w,sy=(y-q.top)/q.height*(v.h-current.trim)+current.trim;
    for(const [key,[left,top,w,h]] of Object.entries(v.arrows)){
      if(sx>=left&&sx<=left+w&&sy>=top&&sy<=top+h)return key.toUpperCase();
    }
    return null;
  }
  return {mount,getArrow,syncMonitor,revealMonitor,active:()=>!!current,names(){return Object.entries(suppliedSkins).map(([id,v])=>[id,v.name]);}};
})();
// Decode original AdLib IMF data offline with the bundled Nuked OPL adapter.
window.PocketIMF=(()=>{
  let modulePromise;
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  async function decode(audio,raw,wasm,cancelled){
    modulePromise ||= WebAssembly.compile(bytes(wasm));
    const e=(await WebAssembly.instantiate(await modulePromise)).exports;
    const d=bytes(raw), rate=22050;
    let duration=0;
    for(let i=0;i<d.length;i+=4)duration+=d[i+2]|(d[i+3]<<8);
    if(!duration||duration>700*240)throw Error('DOS music duration is out of bounds');
    const len=Math.floor(duration*rate/700), result=audio.createBuffer(1,len,rate), out=result.getChannelData(0);
    e.pocket_reset(rate);
    const scratch=new Int16Array(e.memory.buffer,e.pocket_buffer(),4096);
    let clock=0,dest=0,peak=0,deadline=performance.now()+9;
    for(let i=0;i<d.length;i+=4){
      if(cancelled())return null;
      e.pocket_reg(d[i],d[i+1]);
      clock+=d[i+2]|(d[i+3]<<8);
      const until=Math.floor(clock*rate/700);
      while(dest<until){
        const n=Math.min(4096,until-dest);
        e.pocket_render(n);
        for(let j=0;j<n;j++){
          const v=scratch[j];out[dest++]=v/32768;peak=Math.max(peak,Math.abs(v));
        }
      }
      if((i&63)===0&&performance.now()>=deadline){await tick();deadline=performance.now()+9;}
    }
    const gain=peak?Math.min(16,24500/peak):1;
    for(let i=0;i<out.length;i++){
      out[i]*=gain;
      if((i&16383)===0&&performance.now()>=deadline){if(cancelled())return null;await tick();deadline=performance.now()+9;}
    }
    return result;
  }
  return {decode};
})();
// DOS-style interface and persistent state, GPL-2.0-or-later.
window.DosUI=(()=>{
  const by=id=>document.getElementById(id), storageKey='wolf3d-pocket-v1';
  const blank=()=>({prefs:{skin:suppliedSkins.field?'field':'dos',music:true,effects:true,pad:'turn',view:'wide',hud:'compact',fillRevision:1},slots:Array(10).fill(null),scores:[]});
  let state=blank(), open=false, pane='root', back='root', shouldResume=false, native=false, nextEpisode=0;
  let revision=0, dirty=null, saveToasts=new Set(), timer=0, loader=0;
  const prefs=state.prefs;
  let highlighted=null, jukeboxSelection=null;
  const allowed=new Set(['__proto__','prototype','constructor']);
  function put(input){
    if(!input||typeof input!=='object')return;
    const p=input.prefs||{};
    Object.assign(prefs,{
      skin:['dos','handheld',...Object.keys(suppliedSkins)].includes(p.skin)?p.skin:(suppliedSkins.field?'field':'dos'),music:p.music!==false,effects:p.effects!==false,
      pad:p.pad==='strafe'?'strafe':'turn',view:p.fillRevision===1&&p.view==='bordered'?'bordered':'wide',hud:p.hud==='dos'?'dos':'compact',fillRevision:1
    });
    state.slots=Array.from({length:10},(_,i)=>{
      const x=input.slots?.[i];
      return x&&x.mode==='classic'&&Number.isInteger(x.floor)&&x.floor>=0&&x.floor<Pocket.episodeCount()*10
        &&typeof x.graph==='string'&&x.graph.length<650000?x:null;
    });
    state.scores=(Array.isArray(input.scores)?input.scores:[]).filter(x=>x&&Number.isSafeInteger(x.score)&&x.score>=0&&Number.isInteger(x.floor)).slice(0,10);
    apply();
  }
  function tell(message){by('dosStatus').textContent=message;}
  // Native storage: one file per save slot plus prefs.json. Only files whose
  // contents changed are handed to the launcher; failed writes are re-queued.
  const written=new Map(), inflight=new Map();
  function fileSet(){
    const out={'prefs.json':JSON.stringify({prefs:state.prefs,scores:state.scores})};
    state.slots.forEach((x,i)=>{out['slot-'+(i+1)+'.json']=JSON.stringify(x);});
    return out;
  }
  function persist(toast=false){
    const r=++revision;
    if(native){dirty=r;if(toast)saveToasts.add(r);return null;}
    try{localStorage.setItem(storageKey,JSON.stringify(state));return true;}catch(_){return false;}
  }
  function takeWrite(){
    if(!dirty)return null;
    const r=dirty, files={};dirty=null;
    for(const [name,text] of Object.entries(fileSet()))if(written.get(name)!==text){files[name]=text;inflight.set(name,text);}
    if(!Object.keys(files).length){writeResult(r,true,[]);return null;}
    return JSON.stringify({r,files});
  }
  function writeResult(r,ok,failed){
    failed=Array.isArray(failed)?failed:[];
    for(const [name,text] of inflight){if(!failed.includes(name))written.set(name,text);}
    inflight.clear();
    if(!ok||failed.length){dirty=dirty||r;}
    const relevant=Array.from(saveToasts).some(x=>x<=r);
    for(const x of saveToasts)if(x<=r)saveToasts.delete(x);
    if(relevant)tell(ok&&!failed.length?'Game saved on this device.':'The save could not be written to Files. Retrying...');
  }
  function restoreStore(raw){
    native=true;
    if(raw){try{
      const x=typeof raw==='string'?JSON.parse(raw):raw;
      const st={prefs:x.prefs?.prefs||{},scores:x.prefs?.scores||[],slots:Array.isArray(x.slots)?x.slots:[]};
      put(st);
      for(const [name,text] of Object.entries(fileSet()))written.set(name,text);
    }catch(_){}}
    apply();
  }
  // Autosave: when the app goes to the background, keep the run in slot 10 (AUTO).
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)return;
    const g=Pocket.status();
    if(g.loaded&&g.game?.pocketClassic){try{save(9,true);}catch(_){}}
    else if(dirty===null&&native)persist();
  });
  function apply(){
    document.body.dataset.skin=prefs.skin;window.ManicSkin.mount(prefs.skin);
    const g=Pocket.status();
    if(!open&&!loader&&!g.floorOpen&&g.splashOpen)by('shell').inert=false;
    Pocket.resize();Pocket.refreshHud();
  }
  function pack(root){
    const refs=new Map(), entries=[];
    function write(value){
      if(value===null||['string','boolean'].includes(typeof value))return value;
      if(typeof value==='number')return Number.isFinite(value)?value:null;
      if(value===undefined||typeof value!=='object'||value instanceof Node)return null;
      if(refs.has(value))return [refs.get(value)];
      const id=entries.length;
      if(id>=30000)throw Error('Save data too large');
      refs.set(value,id);entries.push(null);
      const rows=Object.entries(value).filter(([k,v])=>k!=='div'&&!allowed.has(k)&&v!==undefined&&!(v instanceof Node)).map(([k,v])=>[k,write(v)]);
      entries[id]=[Array.isArray(value)?value.length:-1,rows];return [id];
    }
    const graph=JSON.stringify({root:write(root),entries});
    if(graph.length>=650000)throw Error('Save data too large');
    return graph;
  }
  function unpack(raw){
    const data=JSON.parse(raw);
    if(!Array.isArray(data.entries)||!data.entries.length||data.entries.length>30000)throw Error('Invalid save');
    function box(node){
      if(!Array.isArray(node)||!Number.isInteger(node[0])||node[0]<-1||node[0]>30000||!Array.isArray(node[1]))throw Error('Invalid save node');
      return node[0]===-1?{}:new Array(node[0]);
    }
    const entries=data.entries.map(box);
    function read(v){
      if(Array.isArray(v)){
        if(v.length!==1||!Number.isInteger(v[0])||v[0]<0||v[0]>=entries.length)throw Error('Invalid save reference');
        return entries[v[0]];
      }
      if(v===null||['string','number','boolean'].includes(typeof v))return v;
      throw Error('Invalid saved value');
    }
    data.entries.forEach((n,i)=>{
      for(const [k,v] of n[1]){
        if(typeof k!=='string'||allowed.has(k)||k==='div'||k==='length')throw Error('Invalid save key');
        entries[i][k]=read(v);
      }
    });
    return read(data.root);
  }
  function save(i,quiet=false){
    const g=Pocket.status().game;
    if(!g?.pocketClassic||!Pocket.status().loaded)return;
    try{
      const levelState=g.level.state, start=levelState.startTime;
      let graph;
      try{levelState.startTime=start+Pocket.activeTimePaused();graph=pack({...g,savedAt:Date.now()});}
      finally{levelState.startTime=start;}
      state.slots[i]={mode:'classic',floor:g.levelNum,score:g.player.score,stamp:Date.now(),graph};
      const ok=persist(true);
      if(quiet)return;
      render('save');
      tell(ok===true?'Game saved on this device.':ok===null?'Writing save…':'Saved for this session only.');
    }catch(e){tell('Could not save this run: '+e.message);}
  }
  function load(i){
    const slot=state.slots[i];if(!slot)return;
    try{
      const snap=unpack(slot.graph);
      if(!snap.pocketClassic||!snap.level?.state||!snap.player?.position||snap.levelNum!==slot.floor)throw Error('Invalid save state');
      leave(false);loading(slot.floor,()=>Pocket.launch('classic',slot.floor,null,snap.skill,snap));
    }catch(e){tell('Could not read that save.');}
  }
  function addScore(score,floor){
    if(!Number.isSafeInteger(score)||score<=0)return;
    state.scores.push({score,floor,stamp:Date.now()});
    state.scores.sort((a,b)=>b.score-a.score||b.floor-a.floor);
    state.scores=state.scores.slice(0,10);persist();
  }
  function row(label,run,detail='',enabled=true){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=!enabled;
    if(run)b.onclick=run;
    if(detail){const small=document.createElement('span');small.textContent=detail;b.append(small);}
    by('dosItems').append(b);
    if(open&&enabled&&(!highlighted||highlighted===by('dosBack')||!highlighted.isConnected))highlight(b,false);
    return b;
  }
  function setPref(key,value){
    prefs[key]=value;apply();persist();if(key==='music')Pocket.playTrack();
  }
  function selectable(){return [...by('dosItems').querySelectorAll('button:not(:disabled)'),by('dosBack')];}
  function highlight(b,scroll=true){
    if(highlighted&&highlighted!==b){delete highlighted.dataset.active;highlighted.removeAttribute('aria-current');}
    highlighted=b;if(!b)return;
    b.dataset.active='true';b.setAttribute('aria-current','true');
    if(scroll&&b.parentElement===by('dosItems')){
      const el=by('dosItems'), box=el.getBoundingClientRect(), item=b.getBoundingClientRect();
      if(item.top<box.top)el.scrollTop+=item.top-box.top;
      else if(item.bottom>box.bottom)el.scrollTop+=item.bottom-box.bottom;
    }
  }
  function control(action){
    if(!open)return false;
    if(action==='back'){pane==='root'?leave(true):render(back);return true;}
    const options=selectable();
    const i=options.indexOf(highlighted);
    if(action==='select'){(options[i]||options[0]).click();return true;}
    const step=action==='up'||action==='left'?-1:1;
    if(['up','down','left','right'].includes(action)){
      highlight(options[(i<0?(step<0?options.length-1:0):(i+options.length+step)%options.length)]);
      return true;
    }
    return false;
  }
  function render(page='root'){
    if(pane==='jukebox'&&page!=='jukebox'){jukeboxSelection=null;Pocket.previewTrack(null);}
    pane=page;
    const title={root:'Options',episodes:'Select an Episode',new:'New Game',sound:'Sound',jukebox:'DOS Soundtrack',control:'Control',help:'Control Reference',load:'Load Game',save:'Save Game',view:'Change View',skins:'Console Skin',scores:'View Scores',cheats:'Cheats',quit:'Quit',demo:'Back to Demo',replace:'Save Game',loadConfirm:'Load Game'};
    const tips={episodes:'Pick any of the six original episodes.',new:'Choose a difficulty. A new game starts on Floor 1.',sound:'Music and sound effects can be controlled separately.',jukebox:'Play a DOS track. Your game music resumes when you exit.',control:'Drag the D-pad into a corner to combine directions.',skins:'Choose one of the supplied skins or a Pocket layout.',save:'Save your current position and level state.',load:'Choose a saved run.',view:'Choose how much of the monitor the game fills.',scores:'Best scores from completed floors on this device.',cheats:'Single-player only. Runs that use cheats do not record high scores.',quit:'Return to the title screen? Unsaved progress will be lost.',demo:'Return to the title and credits loop? Unsaved progress will be lost.',replace:'Overwrite this saved game?',loadConfirm:'Load this save and replace your current run?'};
    by('dosHeading').textContent=title[page];by('dosHeading').hidden=page==='root'&&!!classic?.vga?.options;
    by('dosBanner').hidden=page!=='root'||!classic?.vga?.options;
    by('dosHint').hidden=!tips[page];by('dosHint').textContent=tips[page]||'';
    highlight(null,false);by('dosItems').replaceChildren();by('dosItems').scrollTop=0;tell('');
    const g=Pocket.status();
    if(page==='root'){
      row('New Game',()=>{nextEpisode=0;if(g.loaded){render('newConfirm');return;}render(Pocket.episodeCount()>1?'episodes':'new');},' ',g.classic);
      row('Sound',()=>render('sound'));
      row('Control',()=>render('control'));
      row('Load Game',()=>render('load'),'',g.classic);
      row('Save Game',()=>render('save'),'',g.loaded&&g.game.pocketClassic);
      row('Change View',()=>render('view'));
      row('View Scores',()=>render('scores'));
      row('Cheats',()=>render('cheats'));
      row('Back to Demo',()=>render('demo'),'',g.classic);
      row('Quit',()=>render('quit'),'',g.classic);
      if(window.PocketBuild?.native!==false)row('Game data...',()=>render('data'));
    }else if(page==='episodes'){
      for(let ep=0;ep<Pocket.episodeCount();ep++){
        const b=row(Pocket.episodeNames[ep],()=>{nextEpisode=ep;render('new');});
        const src=classic?.vga?.episodes?.[ep];
        if(src){const art=document.createElement('img');art.alt='';art.src=src;art.className='episode-emblem';b.prepend(art);}
      }
    }else if(page==='new'){
      ['Easy','Normal','Hard','Very hard'].forEach((label,i)=>{
        row(label,()=>{leave(false);loading(nextEpisode*10,()=>Pocket.launch('classic',nextEpisode*10,null,i));},i===1?'NORMAL':'');
      });
    }else if(page==='sound'){
      row('AdLib music',()=>{setPref('music',!prefs.music);render(page);},prefs.music?'ON':'OFF');
      row('Sound effects',()=>{setPref('effects',!prefs.effects);render(page);},prefs.effects?'ON':'OFF');
      if(Object.keys(classic?.music||{}).length)row('Soundtrack (your data)',()=>render('jukebox'));
    }else if(page==='jukebox'){
      Pocket.trackNames.forEach((name,i)=>{if(!classic.music[i])return;row(String(i+1).padStart(2,'0')+'  '+name,()=>{
        if(!prefs.music)setPref('music',true);
        jukeboxSelection=i;Pocket.previewTrack(i);render('jukebox');highlight(selectable()[i]);
      },i===jukeboxSelection?'PLAYING':'');});
    }else if(page==='control'){
      row('Console skin',()=>render('skins'),skinName(prefs.skin));
      row('Control reference',()=>render('help'));
      row('D-pad ← / →',()=>{setPref('pad',prefs.pad==='turn'?'strafe':'turn');render(page);},prefs.pad==='turn'?'TURN':'STRAFE');
    }else if(page==='help'){
      const kb=false;
      const bindings=kb?[['Move / turn','Arrows or WASD'],['Fire / use','Ctrl or X / Space'],['Run / strafe','Shift / Alt or Z'],['Weapons','1–4'],['Menu','Esc'],['Save / load','F2 / F3']]:
        [['Move / turn','D-pad · drag for diagonals'],['Fire / use','A / B'],['Strafe / run','L1 or R1 / Y'],['Weapon cycle','L3 / R3'],['Options / floors','Gear / Select'],['Pause / resume','Start']];
      for(const [label,detail] of bindings)row(label,null,detail,false);
    }else if(page==='skins'){
      for(const [id,label] of skinChoices())row(label,()=>{setPref('skin',id);render('skins');},prefs.skin===id?'SELECTED':'');

    }else if(page==='view'){
      row('Full monitor',()=>{setPref('view','wide');render(page);},prefs.view==='wide'?'SELECTED':'');
      row('Classic border',()=>{setPref('view','bordered');render(page);},prefs.view==='bordered'?'SELECTED':'');
      if(classic?.vga?.status)row('Status bar',()=>{setPref('hud',prefs.hud==='dos'?'compact':'dos');render(page);},prefs.hud==='dos'?'CLASSIC':'COMPACT');
    }else if(page==='save'||page==='load'){
      state.slots.forEach((x,i)=>{
        row(i===9?'Slot 10 (AUTO)':'Slot '+(i+1),()=>{
          if(page==='save'&&x){render('replace');row('Overwrite Slot '+(i+1),()=>save(i));}
          else if(page==='save'){save(i);}
          else if(g.loaded){render('loadConfirm');row('Load Slot '+(i+1),()=>load(i));}
          else load(i);
        },x?(Pocket.floorLabel(x.floor)+' · '+x.score.toLocaleString()):'EMPTY',page==='save'||!!x);
      });
    }else if(page==='cheats'){
      const c=Pocket.cheatState(), change=name=>{const i=selectable().indexOf(highlighted);Pocket.setCheat(name);render('cheats');highlight(selectable()[Math.max(0,i)]||by('dosBack'));};
      row('God Mode',()=>change('god'),c.god?'ON':'OFF');
      row('Infinite Ammo',()=>change('ammo'),c.ammo?'ON':'OFF');
      row('Refill Health & Ammo',()=>{change('refill');tell('Health and ammo refilled.');},'',g.loaded);
      row('All Weapons',()=>{change('weapons');tell('All weapons added.');},'',g.loaded);
      row('Both Keys',()=>{change('keys');tell('Gold and silver keys added.');},'',g.loaded);
      if(!g.loaded)tell('Toggles apply to your next run. Item grants unlock once you start.');
    }else if(page==='scores'){
      if(!state.scores.length) tell('Clear a floor to record a score.');
      for(const [i,x] of state.scores.entries())row((i+1)+'. '+x.score.toLocaleString(),null,Pocket.floorLabel(x.floor),false);
    }else if(page==='data'){
      tell(classic?'Playing with the data files you loaded ('+classic.edition+').':'Playing the free Relay Station demo.');
      row('Choose game data at next launch',()=>{window.PocketControl='choose-data';tell('Close this window and run the script again to pick or import data files.');});
    }else if(page==='newConfirm'){
      tell('This ends the current run. Unsaved progress is lost.');
      row('Start a new game',()=>render(Pocket.episodeCount()>1?'episodes':'new'));
    }else if(page==='quit'||page==='demo'){
      tell('This ends the current run. Unsaved progress is lost.');
      row(page==='quit'?'Return to title':'Start attract screens',()=>{leave(false);Pocket.showAttract();if(page==='demo')startDemo();});
    }
    back=page==='replace'?'save':page==='loadConfirm'?'load':(page==='skins'||page==='help')?'control':page==='data'?'root':page==='jukebox'?'sound':page==='new'&&Pocket.episodeCount()>1?'episodes':'root';
    by('dosBack').textContent=page==='root'?(g.loaded?'Close options':'Back'):'Back';
    if(!highlighted)highlight(by('dosBack'),false);
  }
  function skinChoices(){return [...window.ManicSkin.names(),['dos','Plain (beige)'],['handheld','Plain (teal)']];}
  function skinName(id){return skinChoices().find(([k])=>k===id)?.[1]||id;}
  function openMenu(startPane='root',episode=0){
    if(open)return;
    const g=Pocket.status();if(g.floorOpen)return;
    stopDemo();
    open=true;shouldResume=g.loaded&&!g.paused;
    if(shouldResume)Pocket.pause(true);
    window.ManicSkin.syncMonitor();by('dosOverlay').hidden=false;
    by('shell').inert=false;by('splash').inert=true;document.body.classList.add('dos-menu-open');
    if(typeof startPane!=='string' || !['save','load','sound','control','new'].includes(startPane))startPane='root';
    if(startPane==='save'&&(!g.loaded||!g.game?.pocketClassic))startPane='root';
    if(startPane==='new')nextEpisode=episode;
    Pocket.setButtons(true);render(startPane);window.ManicSkin?.revealMonitor();by('dosOverlay').focus({preventScroll:true});
  }
  function leave(resume){
    if(by('dosOverlay').contains(document.activeElement))document.activeElement.blur();
    if(pane==='jukebox'){jukeboxSelection=null;Pocket.previewTrack(null);}
    open=false;highlight(null,false);Pocket.clearInput();document.body.classList.remove('dos-menu-open');by('dosOverlay').hidden=true;by('splash').inert=false;
    by('shell').inert=false;
    if(resume&&shouldResume&&Pocket.status().loaded&&Pocket.status().paused)Pocket.pause(false);
    const g=Pocket.status();Pocket.setButtons(g.splashOpen||g.loaded&&!g.paused);
    shouldResume=false;
  }
  function startDemo(){
    stopDemo();
    if(!classic?.vga?.credits)return;
    let title=true;
    timer=setInterval(()=>{
      if(by('splash').hidden){stopDemo();return;}
      title=!title;by('splashArt').src=title?classic.vga.title:classic.vga.credits;
      by('splashArt').alt=title?'Title screen from your game data':'Credits screen from your game data';
    },5200);
  }
  function stopDemo(){clearInterval(timer);timer=0;if(classic?.vga?.title){by('splashArt').src=classic.vga.title;by('splashArt').alt='Title screen from your game data';}}
  function loading(index,action){
    if(loader)return;
    stopDemo();Pocket.unlock();
    window.ManicSkin.syncMonitor();
    by('dosLoadingFloor').textContent=Pocket.floorLabel(index);
    by('dosLoading').hidden=false;
    by('shell').inert=true;by('splash').inert=true;
    const bar=by('dosLoading').querySelector('.load-rail i');
    bar.style.animation='none';void bar.offsetWidth;bar.style.animation='';
    loader=setTimeout(()=>{
      loader=0;by('dosLoading').hidden=true;
      by('splash').inert=false;by('shell').inert=false;
      action();
    },500);
  }
  function boot(){
    if(classic?.vga?.options)by('dosBanner').src=classic.vga.options;
    if(classic?.vga?.loading){by('dosLoadingArt').src=classic.vga.loading;by('dosLoadingArt').hidden=false;}
    try{put(JSON.parse(localStorage.getItem(storageKey)));}catch(_){}
    apply();
    by('dosMenu').onclick=openMenu;
    by('dosBack').onclick=()=>control('back');
    document.addEventListener('focusin',e=>{
      if(open&&(e.target===by('dosBack')||e.target.parentElement===by('dosItems'))&&!e.target.disabled)highlight(e.target,false);
    });
    document.addEventListener('keydown',e=>{
      if(!open)return;
      const actions={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'select',' ':'select',Escape:'back',Backspace:'back'};
      const act=actions[e.key];if(!act)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat||['up','down','left','right'].includes(act))control(act);
    },true);
  }
  return {boot,open:openMenu,control, isOpen:()=>open,prefs,setSkin:id=>{if(skinChoices().some(x=>x[0]===id))setPref('skin',id);},addScore,loading,restoreStore,takeWrite,writeResult};
})();

