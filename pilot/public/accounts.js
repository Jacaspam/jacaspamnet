
'use strict';
const $=id=>document.getElementById(id);
let mode='register',busy=false;
const labels={register:'Create account',login:'Log in',reset:'Reset password'};

function status(s){
 $('result').textContent=s;
 $('chatStatus31').textContent=s;
}

function showMode(next){
 if(busy||me31)return;
 mode=next;
 $('profile').hidden=true;
 $('accountForm').hidden=false;
 $('modeTitle').hidden=false;
 $('modeTitle').textContent=labels[mode];
 $('submit').textContent=labels[mode];
 $('registerFields').hidden=mode!=='register';
 $('emailFields').hidden=mode==='login';
 $('idFields').hidden=mode!=='login';
 $('passwordLabel').textContent=mode==='login'?'Password':mode==='reset'?'New password':'Create password';
 $('password').autocomplete=mode==='login'?'current-password':'new-password';
 $('password').value='';
 $('verification').value='';
 $('password').type='password';
 $('eye').setAttribute('aria-pressed','false');
 $('eye').setAttribute('aria-label','Show password');
 for(const id of ['fullName','country'])$(id).required=mode==='register';
 for(const id of ['email','verification'])$(id).required=mode!=='login';
 $('accountId').required=mode==='login';
 $('password').required=true;
 $('rememberRow').hidden=mode!=='login';
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 status('');
}

function setBusy(v){
 busy=v;
 document.querySelectorAll('#accountPanel button,#accountForm input,#accountForm select').forEach(el=>el.disabled=v);
}

async function rpc(method,data){
 const r=await fetch('/api',{
  method:'POST',
  headers:{'Content-Type':'application/json'},
  cache:'no-store',
  body:JSON.stringify({
   method,
   data:method.startsWith('v31')&&method!=='v31Login'&&me31?{...data,expectedActor:me31.id}:data
  })
 });
 const j=await r.json();
 if(!r.ok||!j.ok)throw Error(j.error||'Account request not confirmed.');
 return j.result;
}

// Account security

const toHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');

async function accountHash(password,salt){
 if(typeof password!=='string'||password.length<12||password.length>128)throw Error('Use a password of 12 to 128 characters.');
 if(!/^[a-f0-9]{32}$/.test(salt))throw Error('Invalid account or password.');
 if(!globalThis.crypto?.subtle)throw Error('Open JACASPAMNET in an updated browser over HTTPS.');

 const key=await crypto.subtle.importKey(
  'raw',
  new TextEncoder().encode(password),
  'PBKDF2',
  false,
  ['deriveBits']
 );

 const bytes=Uint8Array.from(salt.match(/../g),b=>parseInt(b,16));

 return toHex(new Uint8Array(await crypto.subtle.deriveBits({
  name:'PBKDF2',
  salt:bytes,
  iterations:600000,
  hash:'SHA-256'
 },key,256)));
}

async function accountSubmit(method,data){
 const password=data.password;
 const safe={...data};
 delete safe.password;

 if(method==='v31Login'){
  const {salt}=await rpc('v3Salt',{id:safe.id});
  return rpc(method,{
   id:safe.id,
   hash:await accountHash(password,salt),
   remember:$('remember31').checked
  });
 }

 const salt=toHex(crypto.getRandomValues(new Uint8Array(16)));

 return rpc(method,{
  email:safe.email,
  code:safe.code,
  name:safe.name,
  country:safe.country,
  language:safe.language,
  salt,
  hash:await accountHash(password,salt)
 });
}

document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>showMode(b.dataset.mode));

$('eye').onclick=()=>{
 const visible=$('password').type==='password';
 $('password').type=visible?'text':'password';
 $('eye').setAttribute('aria-pressed',String(visible));
 $('eye').setAttribute('aria-label',visible?'Hide password':'Show password');
};

$('sendCode').onclick=async()=>{
 if(busy||mode==='login'||!$('email').reportValidity())return;

 const email=$('email').value;
 setBusy(true);
 status('Requesting verification code…');

 try{
  const r=await rpc(mode==='register'?'v3RegisterCode':'v3ResetCode',{email});
  status(r.message);
 }catch(e){
  status(e.message);
 }finally{
  setBusy(false);
 }
};

$('accountForm').onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;

 const data={
  name:$('fullName').value,
  country:$('country').value,
  language:$('language').value,
  email:$('email').value,
  code:$('verification').value,
  id:$('accountId').value,
  password:$('password').value
 };

 setBusy(true);
 status('Checking account…');

 try{
  const r=await accountSubmit({
   register:'v3Register',
   login:'v31Login',
   reset:'v3Reset'
  }[mode],data);

  $('password').value='';
  $('verification').value='';

  if(mode==='login'){
   enter31(r.me);
  }else{
   const completed=mode;
   setBusy(false);
   showMode('login');
   $('accountId').value=r.id;
   status((completed==='register'?'Account created.':'Password updated.')+' Your ID is '+r.id+'. '+(r.emailSent?'Confirmation email sent.':'Confirmation email was not confirmed. Save your ID.'));
  }

 }catch(e){
  status(e.message);
 }finally{
  setBusy(false);
 }
};

// Application state

let me31=null,peer31=null,epoch31=0,revision31=0;
let polling31=false,mutating31=false;
let home31=[],snapshot31=[],cutoff31=0;

const pending31=new Map();

let sending31=false,rec31=null;
let requestingMic31=false,menuResolve31=null;

const audio31=new Map(),nodes31=new Map();
let prefetching31=false;

// ======================================
// V3.1D — INSTANT CHAT HISTORY
// ======================================

const CACHE31='jc31d.history.';
const history31=new Map();
const voiceMemory31=new Map();

const MAX_CHATS31=12;
const MAX_VOICE31=24*1024*1024;
const MAX_AGE31=24*3600000;

let cacheOwner31='';
let voiceBytes31=0;
let chatConfirmed31=false;
let chatLoadError31=false;
let chatRequest31=null;

function cacheStorage31(){
 try{
  return window.sessionStorage;
 }catch(e){
  return null;
 }
}

function clearCache31(){
 history31.clear();
 voiceMemory31.clear();
 voiceBytes31=0;
 cacheOwner31='';

 try{
  const st=cacheStorage31();

  if(st){
   for(let i=st.length-1;i>=0;i--){
    const k=st.key(i);
    if(k?.startsWith(CACHE31))st.removeItem(k);
   }
  }
 }catch(e){}
}

function validSnapshot31(v,owner,peer){
 return !!v&&
 Number.isFinite(v.at)&&
 Date.now()-v.at<MAX_AGE31&&
 v.at<=Date.now()&&
 Number.isSafeInteger(v.cutoff)&&
 v.cutoff>=0&&
 Array.isArray(v.messages)&&
 v.messages.length<=100&&
 v.messages.every(m=>
  m&&
  typeof m.id==='string'&&
  /^[a-f0-9-]{36}$/.test(m.id)&&
  Number.isSafeInteger(m.seq)&&
  m.seq>0&&
  m.seq<=v.cutoff&&
  (m.sender===owner||m.sender===peer)&&
  typeof m.text==='string'&&
  m.text.length<=2000&&
  typeof m.time==='string'&&
  Number.isFinite(Date.parse(m.time))&&
  typeof m.read==='boolean'&&
  typeof m.deleted==='boolean'&&
  typeof m.voice==='boolean'
 );
}

function startCache31(owner){
 history31.clear();
 voiceMemory31.clear();
 voiceBytes31=0;
 cacheOwner31=owner;

 try{
  const st=cacheStorage31();
  if(!st)return;

  for(let i=st.length-1;i>=0;i--){
   const k=st.key(i);
   if(k?.startsWith(CACHE31)&&k!==CACHE31+owner)st.removeItem(k);
  }

  const raw=JSON.parse(st.getItem(CACHE31+owner)||'[]');

  if(Array.isArray(raw)){
   for(const item of raw.slice(-MAX_CHATS31)){
    if(
     Array.isArray(item)&&
     /^JCP\d{5}$/.test(item[0])&&
     item[0]!==owner&&
     validSnapshot31(item[1],owner,item[0])
    ){
     history31.set(item[0],item[1]);
    }
   }
  }

  persistCache31();

 }catch(e){}
}

function persistCache31(){
 if(!cacheOwner31)return;

 try{
  cacheStorage31()?.setItem(
   CACHE31+cacheOwner31,
   JSON.stringify([...history31])
  );
 }catch(e){}
}

function forgetVoice31(key){
 const v=voiceMemory31.get(key);

 if(v){
  voiceBytes31-=v.blob.size;
  voiceMemory31.delete(key);
 }
}

function pruneVoice31(peer,messages){
 const ids=new Set(
  messages.filter(m=>m.voice&&!m.deleted).map(m=>m.id)
 );

 for(const [key,v] of voiceMemory31){
  if(v.peer===peer&&!ids.has(v.id)){
   forgetVoice31(key);
  }
 }
}

function forgetChat31(peer){
 history31.delete(peer);
 pruneVoice31(peer,[]);
 persistCache31();
}

function pruneChats31(friends){
 const allowed=new Set(
  friends.filter(f=>f.status==='accepted'&&!f.blocked).map(f=>f.id)
 );

 for(const peer of [...history31.keys()]){
  if(!allowed.has(peer))forgetChat31(peer);
 }

 for(const [key,v] of voiceMemory31){
  if(!allowed.has(v.peer))forgetVoice31(key);
 }
}

function saveChat31(peer,messages,cutoff){
 if(!me31||cacheOwner31!==me31.id)return;

 const v={
  at:Date.now(),
  cutoff,
  messages:messages.map(({
   id,seq,sender,text,time,read,deleted,voice
  })=>({
   id,seq,sender,text,time,read,deleted,voice
  }))
 };

 if(!validSnapshot31(v,cacheOwner31,peer))return;

 history31.delete(peer);
 history31.set(peer,v);

 pruneVoice31(peer,v.messages);

 while(history31.size>MAX_CHATS31){
  const oldest=history31.keys().next().value;
  history31.delete(oldest);
  pruneVoice31(oldest,[]);
 }

 persistCache31();
}

function readChat31(peer){
 const v=history31.get(peer);

 if(cacheOwner31!==me31?.id||!validSnapshot31(v,cacheOwner31,peer)){
  if(v)forgetChat31(peer);
  return null;
 }

 return v;
}

function voiceKey31(peer,id){
 return cacheOwner31+'|'+peer+'|'+id;
}

function rememberVoice31(peer,id,blob){
 if(
  !me31||
  cacheOwner31!==me31.id||
  !peer||
  !(blob instanceof Blob)||
  !blob.size||
  blob.size>10*1024*1024
 )return;

 const key=voiceKey31(peer,id);

 forgetVoice31(key);

 voiceMemory31.set(key,{peer,id,blob});
 voiceBytes31+=blob.size;

 while(voiceBytes31>MAX_VOICE31||voiceMemory31.size>24){
  forgetVoice31(voiceMemory31.keys().next().value);
 }
}

function cachedVoice31(peer,id){
 if(!me31||cacheOwner31!==me31.id)return null;

 const key=voiceKey31(peer,id);
 const v=voiceMemory31.get(key);

 if(!v)return null;

 voiceMemory31.delete(key);
 voiceMemory31.set(key,v);

 return v.blob;
}

// Clear cached messages when signing out in another tab

let cacheChannel31=null;

try{
 cacheChannel31=new BroadcastChannel('jc31d.session');

 cacheChannel31.onmessage=e=>{
  if(e.data?.type==='logout'&&e.data.id===me31?.id){
   leave31();
   status('Signed out in another tab.');
  }
 };
}catch(e){}

// Internal buttons and menus

function button31(text,fn,cls='secondary'){
 const b=document.createElement('button');
 b.type='button';
 b.className=cls;
 b.textContent=text;
 b.onclick=fn;
 return b;
}

function choice31(title,text,choices){
 const dlg=$('menu31');

 if(dlg.open)return Promise.resolve(null);

 $('menuTitle31').textContent=title;
 $('menuText31').textContent=text;
 $('menuActions31').replaceChildren();

 return new Promise(resolve=>{
  menuResolve31=resolve;

  for(const [label,value,cls] of choices){
   $('menuActions31').append(button31(label,()=>dlg.close(value),cls||'secondary'));
  }

  $('menuActions31').append(button31('Cancel',()=>dlg.close('cancel')));

  dlg.returnValue='';
  dlg.showModal();
 });
}

$('menu31').addEventListener('close',()=>{
 const resolve=menuResolve31;
 menuResolve31=null;
 resolve?.($('menu31').returnValue==='cancel'?null:$('menu31').returnValue||null);
});

function resetAudio31(){
 for(const entry of audio31.values()){
  entry.audio?.pause();
  if(entry.url)URL.revokeObjectURL(entry.url);
 }

 audio31.clear();
 nodes31.clear();
}

// Recording timer and waveform

function finishVisual31(state){
 if(!state)return;

 clearInterval(state.timer);

 if(state.frame)cancelAnimationFrame(state.frame);

 if(state.ctx){
  try{
   state.source?.disconnect();
   state.analyser?.disconnect();
   state.ctx.close().catch(()=>{});
  }catch(e){}
 }
}

function hideRecording31(){
 document.body.classList.remove('recording31');
 $('record31').hidden=true;
 resize31();
}

function stopRecording31(){
 const state=rec31;

 if(state){
  state.cancelled=true;
  finishVisual31(state);

  try{
   if(state.rec.state!=='inactive')state.rec.stop();
  }catch(e){}

  state.stream.getTracks().forEach(t=>t.stop());
  rec31=null;
 }

 hideRecording31();
}

function startVisual31(state){
 $('recordLabel31').textContent='0:00';
 $('record31').hidden=false;
 document.body.classList.add('recording31');
 $('chat31').scrollTop=$('chat31').scrollHeight;

 state.timer=setInterval(()=>{
  if(rec31===state){
   $('recordLabel31').textContent=clock31((Date.now()-state.start)/1000);
  }
 },250);

 const canvas=$('wave31');
 const g=canvas?.getContext('2d');

 if(!g)return;

 const C=window.AudioContext||window.webkitAudioContext;
 let samples=null;

 try{
  if(C){
   state.ctx=new C();
   state.source=state.ctx.createMediaStreamSource(state.stream);
   state.analyser=state.ctx.createAnalyser();
   state.analyser.fftSize=1024;
   state.source.connect(state.analyser);

   samples=new Uint8Array(state.analyser.fftSize);

   state.ctx.resume().catch(()=>{});
  }
 }catch(e){}

 function draw(){
  if(rec31!==state||state.cancelled)return;

  const w=canvas.width;
  const h=canvas.height;

  g.clearRect(0,0,w,h);
  g.fillStyle='#008069';

  if(samples)state.analyser.getByteTimeDomainData(samples);

  const count=40;

  for(let i=0;i<count;i++){
   let peak=0;

   if(samples&&state.ctx.state==='running'){
    const a=Math.floor(i*samples.length/count);
    const b=Math.floor((i+1)*samples.length/count);

    for(let k=a;k<b;k++){
     peak=Math.max(peak,Math.abs(samples[k]-128)/128);
    }
   }

   const bar=Math.max(3,Math.min(h-4,peak*h*2));

   g.fillRect(
    i*w/count+1,
    (h-bar)/2,
    Math.max(2,w/count-3),
    bar
   );
  }

  state.frame=requestAnimationFrame(draw);
 }

 draw();
}

// Account sessions

function enter31(me){
 if(!me?.id)throw Error('Login not confirmed.');

 me31=me;
 startCache31(me.id);
 epoch31++;

 $('accountForm').hidden=true;
 $('modeTitle').hidden=true;
 $('profile').hidden=false;
 $('profileName').textContent=me.name;
 $('profileId').textContent='ID: '+me.id;

 document.querySelector('.account-tabs').hidden=true;

 status('');
 poll31();
}

function closeChat31(){
 epoch31++;
 revision31++;
 peer31=null;
 snapshot31=[];
 cutoff31=0;
 chatConfirmed31=false;
 chatLoadError31=false;
 chatRequest31=null;

 resetAudio31();

 $('conversation31').hidden=true;
 document.body.classList.remove('chat-open');
 $('chat31').replaceChildren();
 $('message31').value='';

 resize31();
}

function leave31(){
 if($('menu31').open)$('menu31').close('cancel');

 stopRecording31();
 closeChat31();
 clearCache31();

 me31=null;
 home31=[];
 pending31.clear();
 sending31=false;
 mutating31=false;

 $('friends').replaceChildren();
 $('searchResult').replaceChildren();
 $('profileName').textContent='';
 $('profileId').textContent='';

 document.querySelector('.account-tabs').hidden=false;

 showMode('login');
}

function handle31(e){
 if(['SESSION_EXPIRED','ACCOUNT_CHANGED'].includes(e.message)){
  setBusy(false);
  leave31();

  status(e.message==='ACCOUNT_CHANGED'?
   'Account changed in another tab. Log in again in a separate browser window.':
   'Session expired. Log in again.'
  );
 }else{
  status(e.message);
 }
}

async function action31(method,d){
 const n=epoch31;

 try{
  const r=await rpc(method,d);

  if(n===epoch31&&me31){
   status('');
   return r;
  }
 }catch(e){
  if(n===epoch31)handle31(e);
 }

 return null;
}

$('signOut').onclick=async()=>{
 const n=epoch31;

 if(sending31||mutating31||pending31.size||rec31){
  if(!await choice31(
   'Sign out?',
   'Unconfirmed actions may be lost.',
   [['Sign out','yes','danger']]
  ))return;
 }

 if(n!==epoch31)return;

 const r=await action31('v31Logout',{});

 if(r?.success){
  try{
   cacheChannel31?.postMessage({
    type:'logout',
    id:me31.id
   });
  }catch(e){}

  leave31();
  status('Signed out.');
 }
};

// Friends list

function renderFriends31(){
 const root=$('friends');
 root.replaceChildren();

 if(!home31.length)root.textContent='No friends yet.';

 for(const f of home31){
  const row=document.createElement('div');
  row.className='friend-row';

  const text=document.createElement('div');

  text.textContent=f.name+' · '+f.id+
   (f.blocked?' · '+(f.blockedByMe?'Blocked':'Unavailable'):
   f.status==='accepted'?(f.online?' · Online':' · Offline'):
   ' · '+f.status);

  row.append(text);

  if(f.status==='accepted'&&!f.blocked){
   row.append(button31('Chat',()=>open31(f)));
  }

  if(f.status==='pending'&&f.incoming&&!f.blocked){
   for(const [label,response] of [
    ['Accept','accepted'],
    ['Decline','declined']
   ]){
    row.append(button31(label,async()=>{
     if(await action31('v31Respond',{peer:f.id,response}))poll31();
    }));
   }
  }

  if(f.blockedByMe||!f.blocked){
   row.append(button31(
    f.blockedByMe?'Unblock':'Block',
    ()=>block31(f)
   ));
  }

  root.append(row);
 }
}

async function block31(f){
 const n=epoch31;
 const unblock=f.blockedByMe;

 if(!await choice31(
  unblock?'Unblock contact?':'Block contact?',
  unblock?
   'Allow this contact to communicate again if neither account blocks the other.':
   'Both accounts will be unable to chat while blocked. Existing messages are retained.',
  [[unblock?'Unblock':'Block','yes',unblock?'':'danger']]
 ))return;

 if(n!==epoch31)return;

 if(await action31(unblock?'v31Unblock':'v31Block',{peer:f.id})){
  forgetChat31(f.id);

  if(peer31===f.id){
   stopRecording31();
   pending31.clear();
   sending31=false;
   mutating31=false;
   closeChat31();
  }

  poll31();
 }
}

$('searchFriend').onclick=async()=>{
 const peer=$('friendId').value.trim().toUpperCase();

 const r=await action31('v31Search',{peer});

 if(!r)return;

 const root=$('searchResult');

 root.replaceChildren(
  document.createTextNode(r.name+' · '+r.id+' · '+r.status)
 );

 if(['none','declined'].includes(r.status)){
  root.append(button31('Send friend request',async()=>{
   if(await action31('v31Request',{peer:r.id})){
    root.textContent='Friend request sent.';
    poll31();
   }
  }));
 }
};

// ======================================
// OPEN CONVERSATION INSTANTLY
// ======================================

function open31(f){
 if(mutating31||sending31||pending31.size||rec31){
  status('Resolve pending messages before switching chats.');
  return;
 }

 closeChat31();

 peer31=f.id;

 // Restore previously confirmed messages immediately

 const cached=readChat31(f.id);

 if(cached){
  snapshot31=cached.messages;
  cutoff31=cached.cutoff;
 }

 $('chatName').textContent=f.name+' · '+f.id;
 $('chatPresence').textContent=f.online?'Online':'Offline';
 $('conversation31').hidden=false;

 document.body.classList.add('chat-open');

 status('');
 render31();

 $('chat31').scrollTop=$('chat31').scrollHeight;

 // Synchronize silently in the background

 syncChat31();
}

$('back31').onclick=()=>{
 if(mutating31||sending31||pending31.size||rec31||requestingMic31){
  status('Resolve pending messages or recording before leaving this chat.');
  return;
 }

 closeChat31();
 status('');
 poll31();
};

// Clickable links

function appendLinks31(el,text){
 const re=/(^|[\s([{"'<>])((?:https?:\/\/|www\.)[^\s<>"'`]+)/giu;
 let cursor=0;

 for(const m of text.matchAll(re)){
  let label=m[2].replace(/[.,!?;:]+$/,'');
  const i=m.index+m[1].length;
  let u;

  try{
   u=new URL(/^www\./i.test(label)?'https://'+label:label);
  }catch(e){
   continue;
  }

  if(!['https:','http:'].includes(u.protocol)||u.username||u.password)continue;

  el.append(document.createTextNode(text.slice(cursor,i)));

  const a=document.createElement('a');
  a.href=u.href;
  a.textContent=label;
  a.target='_blank';
  a.rel='noopener noreferrer';

  el.append(a);
  cursor=i+label.length;
 }

 el.append(document.createTextNode(text.slice(cursor)));
}

function clock31(seconds){
 const s=Math.max(0,Math.floor(Number.isFinite(seconds)?seconds:0));

 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}

// ======================================
// VOICE PLAYER WITH MEMORY CACHE
// ======================================

function audioEntry31(m){
 let e=audio31.get(m.id);

 if(e)return e;

 const box=document.createElement('div');
 box.className='voice31';

 const controls=document.createElement('div');
 controls.className='voice-controls31';

 const audio=document.createElement('audio');
 audio.preload='metadata';
 audio.hidden=true;
 audio.setAttribute('playsinline','');

 const track=document.createElement('div');
 track.className='voice-track31';

 const seek=document.createElement('input');
 seek.type='range';
 seek.min='0';
 seek.max='100';
 seek.step='0.1';
 seek.value='0';
 seek.disabled=true;
 seek.setAttribute('aria-label','Voice message progress');

 const timing=document.createElement('small');
 timing.className='voice-time31';
 timing.textContent='0:00 / —';

 const note=document.createElement('small');
 note.className='voice-note';
 note.setAttribute('role','status');

 const play=button31('▶',async()=>{
  try{
   if(!audio.paused){
    audio.pause();
    return;
   }

   if(!e.url)await loadAudio31(m);

   if(audio31.get(m.id)!==e||!e.url)return;

   for(const other of audio31.values()){
    if(other!==e)other.audio.pause();
   }

   if(audio.ended)audio.currentTime=0;

   await audio.play();

  }catch(err){
   if(audio31.get(m.id)===e){
    note.textContent=e.url?
     'Tap play again, or this format may not be supported.':
     'Could not load. Tap play to retry.';
   }
  }
 },'voice-play31');

 play.setAttribute('aria-label','Play voice message');

 track.append(seek,timing);
 controls.append(play,track);
 box.append(controls,audio,note);

 e={
  box,
  audio,
  load:play,
  note,
  url:null,
  loading:null,
  attempted:false
 };

 audio31.set(m.id,e);

 function update(){
  const d=audio.duration;
  const t=audio.currentTime;

  const known=Number.isFinite(d)&&d>0;

  seek.disabled=!known;

  if(known){
   seek.value=String(Math.min(100,t/d*100));
  }

  timing.textContent=clock31(t)+' / '+(known?clock31(d):'—');

  play.textContent=audio.paused?'▶':'Ⅱ';

  play.setAttribute(
   'aria-label',
   audio.paused?'Play voice message':'Pause voice message'
  );
 }

 for(const event of [
  'loadedmetadata',
  'durationchange',
  'timeupdate',
  'play',
  'pause',
  'ended'
 ]){
  audio.addEventListener(event,update);
 }

 seek.oninput=()=>{
  if(Number.isFinite(audio.duration)&&audio.duration>0){
   audio.currentTime=Number(seek.value)/100*audio.duration;
  }
 };

 // Reuse a recording that has already been downloaded

 const localBlob=m.blob||cachedVoice31(peer31,m.id);

 if(localBlob){
  e.url=URL.createObjectURL(localBlob);
  audio.src=e.url;
 }

 audio.addEventListener('error',()=>{
  if(e.url)note.textContent='This browser cannot play this recording format.';
 });

 return e;
}

async function loadAudio31(m){
 const e=audioEntry31(m);

 if(e.url)return;
 if(e.loading)return e.loading;

 const n=epoch31;
 const p=peer31;

 e.attempted=true;
 e.note.textContent='';
 e.load.classList.add('is-loading');
 e.load.setAttribute('aria-busy','true');

 e.loading=(async()=>{
  try{
   const r=await rpc('v31LoadVoice',{peer:p,id:m.id});

   if(n!==epoch31||audio31.get(m.id)!==e)return;

   const raw=atob(r.base64);
   const bytes=new Uint8Array(raw.length);

   for(let i=0;i<raw.length;i++){
    bytes[i]=raw.charCodeAt(i);
   }

   const blob=new Blob([bytes],{type:r.mime});

   rememberVoice31(p,m.id,blob);

   e.url=URL.createObjectURL(blob);
   e.audio.src=e.url;
   e.note.textContent='';

  }catch(err){
   if(n===epoch31&&audio31.get(m.id)===e){
    e.note.textContent='Tap play to retry.';

    if(['SESSION_EXPIRED','ACCOUNT_CHANGED'].includes(err.message)){
     handle31(err);
    }
   }

   throw err;

  }finally{
   e.loading=null;
   e.load.classList.remove('is-loading');
   e.load.removeAttribute('aria-busy');
  }
 })();

 return e.loading;
}

async function prefetch31(){
 if(prefetching31||document.hidden||!peer31)return;

 prefetching31=true;

 const n=epoch31;

 try{
  const recent=snapshot31.filter(
   x=>x.voice&&!x.deleted&&x.sender!==me31?.id
  ).slice(-2).reverse();

  for(const m of recent){
   if(n!==epoch31)break;

   const e=audio31.get(m.id);

   if(!e||e.attempted||e.url||e.loading)continue;

   try{
    await loadAudio31(m);
   }catch(err){}
  }

 }finally{
  prefetching31=false;
 }
}

// ======================================
// DISPLAY MESSAGES
// ======================================

function render31(){
 const root=$('chat31');

 const bottom=root.scrollHeight-root.scrollTop-root.clientHeight<90;

 const list=[
  ...snapshot31,
  ...[...pending31.values()].filter(
   p=>!snapshot31.some(x=>x.id===p.id)
  )
 ];

 const keep=new Set(list.map(m=>m.id));

 for(const [id,node] of nodes31){
  if(!keep.has(id)){
   node.el.remove();
   nodes31.delete(id);
  }
 }

 for(const [id,e] of audio31){
  if(!list.some(m=>m.id===id&&m.voice&&!m.deleted)){
   e.audio.pause();
   if(e.url)URL.revokeObjectURL(e.url);
   audio31.delete(id);
  }
 }

 const empty=root.querySelector('.empty31');

 if(empty)empty.remove();

 let cursor=root.firstElementChild;

 for(const m of list){

  const mine=m.sender===me31?.id;

  let node=nodes31.get(m.id);

  if(!node){
   const el=document.createElement('div');
   const t=document.createElement('div');
   const meta=document.createElement('div');

   t.className='text';
   meta.className='meta';

   el.append(t,meta);

   node={el,t,meta,key:null};

   nodes31.set(m.id,node);
  }

  node.el.className='bubble '+(mine?'sent':'received');
  node.el.dataset.mid=m.id;

  const key=JSON.stringify([m.voice,m.deleted,m.text]);

  if(key!==node.key){
   node.t.replaceChildren();

   if(m.voice&&!m.deleted){
    node.t.append(audioEntry31(m).box);
   }else{
    appendLinks31(node.t,m.text);
   }

   node.key=key;
  }

  node.meta.replaceChildren(
   document.createTextNode(
    new Date(m.time).toLocaleTimeString([],{
     hour:'2-digit',
     minute:'2-digit'
    })
   )
  );

  // Message delivery and read receipts

  if(mine&&!m.deleted){
   const c=document.createElement('span');

   c.className='check'+(m.read?' read':'');

   c.textContent=m.phase==='failed'?' !':
    m.phase&&m.phase!=='saved'?' ✓':' ✓✓';

   node.meta.append(c);
  }

  if(m.phase==='failed'){

   node.meta.append(button31('Retry',()=>{
    m.phase='queued';
    render31();
    drain31();
   }));

   node.meta.append(button31('Discard',async()=>{
    if(await choice31(
     'Discard local message?',
     'It may already be saved on the server.',
     [['Discard','yes','danger']]
    )){
     pending31.delete(m.id);
     render31();
     poll31();
    }
   }));

  }else if(!m.phase){

   const b=button31('⋮',()=>delete31(m),'message-menu');

   b.setAttribute('aria-label','Message options');

   node.meta.append(b);
  }

  if(node.el!==cursor){
   root.insertBefore(node.el,cursor);
  }

  cursor=node.el.nextElementSibling;
 }

 // Only display empty conversation after confirmation

 if(!list.length){
  const el=document.createElement('div');

  el.className='empty31';

  el.textContent=chatConfirmed31?
   'No messages yet.':
   chatLoadError31?
   'Could not load conversation. Reconnecting…':
   'Loading conversation…';

  root.append(el);
 }

 if(bottom)root.scrollTop=root.scrollHeight;
}

// ======================================
// BLUE DOUBLE CHECKS
// ======================================

async function markRead31(n,p){
 if(
  n!==epoch31||
  p!==peer31||
  !chatConfirmed31||
  mutating31||
  document.hidden||
  !document.hasFocus()||
  $('menu31').open
 )return;

 const root=$('chat31').getBoundingClientRect();

 const visible=snapshot31.filter(m=>{
  const r=nodes31.get(m.id)?.el.getBoundingClientRect();

  return m.sender!==me31.id&&
   !m.read&&
   !m.deleted&&
   r&&
   r.top<root.bottom&&
   r.bottom>root.top;
 });

 if(visible.length){
  await rpc('v31Read',{
   peer:p,
   cutoff:Math.max(...visible.map(m=>m.seq)),
   ids:visible.map(m=>m.id)
  });
 }
}

// ======================================
// BACKGROUND CHAT SYNCHRONIZATION
// ======================================

function refreshChat31(n,p){
 const rev=revision31;

 if(
  chatRequest31?.n===n&&
  chatRequest31.p===p&&
  chatRequest31.rev===rev
 ){
  return chatRequest31.promise;
 }

 const job={n,p,rev,promise:null};

 chatRequest31=job;

 job.promise=(async()=>{
  try{
   const r=await rpc('v31Chat',{peer:p});

   if(
    n!==epoch31||
    p!==peer31||
    mutating31||
    rev!==revision31
   )return;

   if(r.me?.id!==me31.id){
    throw Error('ACCOUNT_CHANGED');
   }

   const candidate={
    at:Date.now(),
    messages:r.messages,
    cutoff:r.cutoff
   };

   if(!validSnapshot31(candidate,me31.id,p)){
    throw Error('Invalid conversation response.');
   }

   const first=!chatConfirmed31;

   chatConfirmed31=true;
   chatLoadError31=false;

   snapshot31=r.messages;
   cutoff31=r.cutoff;

   for(const m of snapshot31){

    const pending=pending31.get(m.id);

    if(pending?.blob&&m.voice&&!m.deleted){
     rememberVoice31(p,m.id,pending.blob);
    }

    pending31.delete(m.id);
   }

   saveChat31(p,snapshot31,cutoff31);

   render31();

   if(
    first&&
    $('chat31').scrollHeight-
    $('chat31').scrollTop-
    $('chat31').clientHeight<100
   ){
    $('chat31').scrollTop=$('chat31').scrollHeight;
   }

   prefetch31();

   await markRead31(n,p);

  }finally{

   if(chatRequest31===job){
    chatRequest31=null;
   }

  }
 })();

 return job.promise;
}

function syncChat31(){
 if(!me31||!peer31||mutating31||document.hidden){
  return Promise.resolve();
 }

 const n=epoch31;
 const p=peer31;
 const rev=revision31;

 return refreshChat31(n,p).catch(e=>{

  if(n!==epoch31||p!==peer31||rev!==revision31)return;

  if(/Conversation (blocked|unavailable)|Account unavailable|not (friends|accepted)|friendship required|Accept a friend request first/i.test(e.message)){

   forgetChat31(p);
   stopRecording31();
   pending31.clear();
   sending31=false;
   mutating31=false;

   closeChat31();

   status('Conversation unavailable.');

   return;
  }

  chatLoadError31=true;

  handle31(e);

  if(n===epoch31&&p===peer31){
   render31();
  }
 });
}

async function poll31(){
 if(!me31||polling31||document.hidden)return;

 polling31=true;

 const n=epoch31;
 const p=peer31;

 try{
  const r=await rpc('v31Home',{});

  if(n!==epoch31)return;

  if(r.me?.id!==me31.id){
   throw Error('ACCOUNT_CHANGED');
  }

  home31=r.friends;

  pruneChats31(home31);
  renderFriends31();

  if(p&&!mutating31){

   const f=home31.find(
    x=>x.id===p&&x.status==='accepted'&&!x.blocked
   );

   if(!f){
    forgetChat31(p);
    stopRecording31();
    pending31.clear();
    sending31=false;
    closeChat31();

    status('Conversation unavailable.');

    return;
   }

   $('chatPresence').textContent=f.online?'Online':'Offline';

   await syncChat31();
  }

 }catch(e){

  if(n===epoch31)handle31(e);

 }finally{

  polling31=false;

 }
}

// Refresh silently while application is open

setInterval(poll31,6000);

document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)poll31();
});

window.addEventListener('focus',poll31);

let scrollTimer31;

$('chat31').addEventListener('scroll',()=>{
 clearTimeout(scrollTimer31);

 scrollTimer31=setTimeout(()=>{
  if(me31&&peer31){

   const n=epoch31;

   markRead31(n,peer31).catch(e=>{
    if(n===epoch31)handle31(e);
   });
  }
 },400);
});

// Message input

function resize31(){
 const t=$('message31');

 t.style.height='auto';
 t.style.height=Math.min(132,t.scrollHeight+2)+'px';
 t.style.overflowY=t.scrollHeight>132?'auto':'hidden';
}

$('message31').addEventListener('input',resize31);

// Instant local sending

function queue31(m){
 if(!me31||!peer31||pending31.size>=10){
  status('Too many pending messages. Try again.');
  return false;
 }

 const id=crypto.randomUUID();

 pending31.set(id,{
  ...m,
  id,
  sender:me31.id,
  time:new Date().toISOString(),
  phase:'queued'
 });

 render31();

 $('chat31').scrollTop=$('chat31').scrollHeight;

 drain31();

 return true;
}

$('send31').onclick=()=>{
 const text=$('message31').value.trim();

 if(text&&queue31({text})){
  $('message31').value='';
  resize31();
 }
};

function encode31(blob){
 return new Promise((res,rej)=>{
  const fr=new FileReader();

  fr.onload=()=>res(String(fr.result).split(',')[1]);

  fr.onerror=()=>rej(Error('Recording could not be read.'));

  fr.readAsDataURL(blob);
 });
}

// Upload messages in the background

async function drain31(){
 if(!me31||!peer31||sending31)return;

 const m=[...pending31.values()].find(x=>x.phase==='queued');

 if(!m)return;

 const n=epoch31;
 const p=peer31;

 sending31=true;
 m.phase='sending';

 render31();

 try{

  let data={
   peer:p,
   id:m.id,
   text:m.text
  };

  if(m.voice){

   const base64=await encode31(m.blob);

   if(n!==epoch31)return;

   data={
    peer:p,
    id:m.id,
    mime:m.mime,
    base64
   };
  }

  const r=await rpc(
   m.voice?'v31Voice':'v31Send',
   data
  );

  if(n!==epoch31)return;

  if(!r.saved||r.id!==m.id){
   throw Error('Send not confirmed.');
  }

  m.phase='saved';

 }catch(e){

  if(n===epoch31){
   m.phase='failed';
   handle31(e);
  }

 }finally{

  if(n===epoch31){

   sending31=false;

   render31();
   syncChat31();
   drain31();

  }
 }
}

// ======================================
// DELETE MESSAGES
// ======================================

async function delete31(m){
 if(mutating31)return;

 const n=epoch31;

 const options=[
  ['Delete for me','me']
 ];

 if(m.sender===me31.id&&!m.deleted){
  options.push(['Delete for everyone','everyone','danger']);
 }

 const mode=await choice31(
  'Delete message?',
  'Choose who can see this message.',
  options
 );

 if(!mode||n!==epoch31)return;

 await mutate31(
  'v31Delete',
  {id:m.id,mode},
  snapshot31.flatMap(x=>
   x.id!==m.id?[x]:
   mode==='me'?[]:[{
    ...x,
    text:'This message was deleted.',
    deleted:true,
    voice:false
   }]
  )
 );
}

$('clear31').onclick=async()=>{

 if(mutating31||!peer31)return;

 if(!chatConfirmed31){
  status('Synchronizing conversation. Try chat options again shortly.');
  syncChat31();
  return;
 }

 const n=epoch31;

 const mode=await choice31(
  'Chat options',
  'Clear only your copy of the conversation, or block this contact.',
  [
   ['Clear chat','clear','danger'],
   ['Block contact','block']
  ]
 );

 if(!mode||n!==epoch31)return;

 if(mode==='block'){
  const f=home31.find(x=>x.id===peer31);

  if(f)await block31(f);

  return;
 }

 if(
  await choice31(
   'Clear chat?',
   'Your friend keeps their copy. Unconfirmed messages are not cleared.',
   [['Clear chat','yes','danger']]
  )&&n===epoch31
 ){
  await mutate31(
   'v31Clear',
   {cutoff:cutoff31},
   []
  );
 }
};

// Synchronize message deletion and local cache

async function mutate31(method,d,optimistic){
 if(mutating31)return;

 const n=epoch31;
 const p=peer31;
 const before=snapshot31;

 mutating31=true;
 revision31++;

 history31.delete(p);
 persistCache31();

 snapshot31=optimistic;

 render31();

 try{

  const r=await rpc(method,{
   peer:p,
   ...d
  });

  if(!r.success){
   throw Error('Deletion not confirmed.');
  }

  if(n===epoch31){
   saveChat31(p,snapshot31,cutoff31);
  }

 }catch(e){

  if(n===epoch31){
   snapshot31=before;
   handle31(e);
  }

 }finally{

  if(n===epoch31){

   mutating31=false;
   revision31++;

   render31();
   syncChat31();
   drain31();

  }
 }
}

// ======================================
// V3.1C VOICE RECORDING PRESERVED
// ======================================

$('mic31').onclick=async()=>{

 if(!me31||!peer31||rec31||requestingMic31)return;

 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
  status('Voice recording is unavailable in this browser.');
  return;
 }

 const n=epoch31;

 requestingMic31=true;

 let stream,state;

 try{

  stream=await navigator.mediaDevices.getUserMedia({
   audio:true
  });

  if(n!==epoch31){
   stream.getTracks().forEach(t=>t.stop());
   return;
  }

  const mime=[
   'audio/mp4',
   'audio/webm;codecs=opus',
   'audio/webm',
   'audio/ogg;codecs=opus'
  ].find(m=>MediaRecorder.isTypeSupported(m));

  let rec;

  try{

   rec=new MediaRecorder(stream,{
    ...(mime?{mimeType:mime}:{}),
    audioBitsPerSecond:48000
   });

  }catch(e){

   rec=mime?
    new MediaRecorder(stream,{mimeType:mime}):
    new MediaRecorder(stream);

  }

  state={
   rec,
   stream,
   chunks:[],
   size:0,
   cancelled:false,
   start:Date.now()
  };

  rec31=state;

  rec.ondataavailable=e=>{

   if(e.data.size&&!state.cancelled){

    state.size+=e.data.size;

    if(state.size>10*1024*1024){

     state.cancelled=true;

     status('Recording exceeds 10 MB. Try a shorter recording.');

     if(rec.state!=='inactive'){
      rec.stop();
     }

    }else{

     state.chunks.push(e.data);

    }
   }
  };

  rec.onerror=()=>{

   state.cancelled=true;

   status('Recording failed.');

   if(rec.state!=='inactive'){
    rec.stop();
   }else if(rec31===state){
    stopRecording31();
   }
  };

  rec.onstop=()=>{

   finishVisual31(state);

   stream.getTracks().forEach(t=>t.stop());

   if(rec31===state){
    rec31=null;
    hideRecording31();
   }

   if(n!==epoch31||state.cancelled)return;

   const type=(
    rec.mimeType||
    state.chunks[0]?.type||
    ''
   ).split(';')[0];

   const blob=new Blob(state.chunks,{
    type
   });

   if(
    !blob.size||
    blob.size>10*1024*1024||
    ![
     'audio/mp4',
     'audio/webm',
     'audio/ogg',
     'audio/wav',
     'audio/mpeg'
    ].includes(type)
   ){
    status('Unsupported or empty voice recording.');
    return;
   }

   queue31({
    text:'Voice message',
    voice:true,
    blob,
    mime:type
   });
  };

  rec.start(1000);

  startVisual31(state);

  status('');

 }catch(e){

  if(state&&rec31===state){

   stopRecording31();

  }else{

   stream?.getTracks().forEach(t=>t.stop());

  }

  status('Microphone unavailable. Check browser permission.');

 }finally{

  requestingMic31=false;

 }
};

// Blue arrow sends the recording

$('finishVoice31').onclick=()=>{
 if(rec31&&rec31.rec.state!=='inactive'){
  rec31.rec.stop();
 }
};

// Trash icon cancels the recording

$('cancelVoice31').onclick=stopRecording31;

// Update the visible version number

document.title='JACASPAMNET V3.1D Accounts';

for(const el of document.querySelectorAll('header small,main > footer')){
 el.textContent=el.textContent.replace('V3.1C','V3.1D');
}

// Automatic account recovery

showMode('login');

(async()=>{

 setBusy(true);

 try{

  const r=await rpc('v31Home',{});

  enter31(r.me);

 }catch(e){

  if(['SESSION_EXPIRED','ACCOUNT_CHANGED'].includes(e.message)){
   clearCache31();
  }else{
   status(e.message);
  }

 }finally{

  setBusy(false);

 }
})();

// END — JACASPAMNET V3.1D

// ==========================================
// JACASPAMNET V3.2
// PUSH NOTIFICATION SETTINGS
// ==========================================

(function(){

  const profile = document.getElementById('profile');

  if(!profile) return;

  if(document.getElementById('jcPushPanel')) return;

  const panel = document.createElement('section');

  panel.id = 'jcPushPanel';

  const heading = document.createElement('h3');

  heading.textContent = 'Push Notifications';

  const description = document.createElement('p');

  description.textContent =
    'Receive message and friend request alerts.';

  const enable = document.createElement('button');

  enable.type = 'button';
  enable.textContent = 'Enable Notifications';

  const disable = document.createElement('button');

  disable.type = 'button';
  disable.className = 'secondary';
  disable.textContent = 'Disable Notifications';

  const message = document.createElement('p');

  message.setAttribute('role','status');

  panel.append(
    heading,
    description,
    enable,
    disable,
    message
  );

  profile.append(panel);

  let prepared = null;
  let working = false;

  function supported(){

    return window.isSecureContext &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;

  }

  function display(text){

    message.textContent = text;

  }

  function lock(value){

    working = value;
    enable.disabled = value;
    disable.disabled = value;

    const logout =
      document.getElementById('signOut');

    if(logout) logout.disabled = value;

  }

  function keyBytes(value){

    const padding =
      '='.repeat((4-value.length%4)%4);

    const base64 = (value+padding)
      .replace(/-/g,'+')
      .replace(/_/g,'/');

    return Uint8Array.from(
      atob(base64),
      c=>c.charCodeAt(0)
    );

  }

  function sameKey(sub,key){

    const old = new Uint8Array(
      sub.options.applicationServerKey || []
    );

    return old.length===key.length &&
      old.every((v,i)=>v===key[i]);

  }

  function checkAccount(actor){

    if(!me31 || me31.id!==actor){

      throw Error('Account changed. Try again.');

    }

  }

  async function prepare(actor){

    const result = await rpc(
      'v31PushPublic',
      {}
    );

    checkAccount(actor);

    const key = keyBytes(result.publicKey);

    if(key.length!==65 || key[0]!==4){

      throw Error('Invalid notification key.');

    }

    const registration =
      await navigator.serviceWorker.register(
        '/push-sw.js',
        {scope:'/accounts'}
      );

    checkAccount(actor);

    if(!registration.active){

      throw Error(
        'Notification service is starting. Tap again.'
      );

    }

    let subscription =
      await registration.pushManager.getSubscription();

    if(subscription && !sameKey(subscription,key)){

      await subscription.unsubscribe();

      subscription = null;

    }

    checkAccount(actor);

    prepared = {
      actor,
      registration,
      key,
      subscription
    };

  }

  // Enable push notifications

  enable.onclick = async function(){

    if(working || !me31) return;

    if(!supported()){

      display(
        'Open JACASPAMNET in a supported browser. '+
        'On iPhone, use the Home Screen app.'
      );

      return;

    }

    if(Notification.permission==='denied'){

      display(
        'Notifications are blocked. Enable them '+
        'in your browser or device settings.'
      );

      return;

    }

    const actor = me31.id;

    lock(true);

    let created = null;

    try{

      if(!prepared || prepared.actor!==actor){

        display('Preparing notifications...');

        await prepare(actor);

        display(
          'Ready. Tap Enable Notifications again.'
        );

        return;

      }

      checkAccount(actor);

      let subscription = prepared.subscription;

      if(!subscription){

        subscription =
          await prepared.registration.pushManager.subscribe({

            userVisibleOnly:true,

            applicationServerKey:prepared.key

          });

        created = subscription;

      }

      checkAccount(actor);

      const result = await rpc(
        'v31PushSubscribe',
        {
          subscription:subscription.toJSON()
        }
      );

      checkAccount(actor);

      if(!result.success){

        throw Error(
          'Notification registration not confirmed.'
        );

      }

      prepared.subscription = subscription;

      display(
        'Notifications enabled on this device.'
      );

    }catch(error){

      if(created){

        try{

          await created.unsubscribe();

        }catch(e){}

      }

      prepared = null;

      display(error.message);

    }finally{

      lock(false);

    }

  };

  // Disable push notifications

  disable.onclick = async function(){

    if(working || !me31) return;

    if(!supported()){

      display('Notifications are unavailable.');

      return;

    }

    const actor = me31.id;

    lock(true);

    try{

      const registration =
        await navigator.serviceWorker.getRegistration(
          '/accounts'
        );

      checkAccount(actor);

      const expected = new URL(
        '/accounts',
        location.origin
      ).href;

      if(!registration ||
         registration.scope!==expected){

        prepared = null;

        display(
          'Notifications are already disabled.'
        );

        return;

      }

      const subscription =
        await registration.pushManager.getSubscription();

      if(subscription){

        const endpoint = subscription.endpoint;

        await subscription.unsubscribe();

        checkAccount(actor);

        await rpc(
          'v31PushUnsubscribe',
          {endpoint}
        );

      }

      prepared = null;

      display(
        'Notifications disabled on this device.'
      );

    }catch(error){

      prepared = null;

      display(
        'Notification cleanup not confirmed: '+
        error.message
      );

    }finally{

      lock(false);

    }

  };

  // Reset settings display on account changes

  const observer = new MutationObserver(()=>{

    if(profile.hidden ||
       (prepared && prepared.actor!==me31?.id)){

      prepared = null;

      display('');

    }

  });

  observer.observe(profile,{
    attributes:true,
    attributeFilter:['hidden']
  });

})();

// END — JACASPAMNET V3.2 PUSH SETTINGS

// ============================================
// JACASPAMNET V3.3D
// DIRECT CHAT NOTIFICATION ROUTING
// ============================================

(function(){

  'use strict';

  const validId = id =>
    typeof id === 'string' &&
    /^JCP\d{5}$/.test(id);

  const types = [
    'message',
    'voice',
    'friend_request'
  ];

  let pending = null;
  let running = false;
  let owner = me31?.id || '';

  function accept(data){

    if(
      !data ||
      !types.includes(data.type) ||
      !validId(data.peer) ||
      !validId(data.recipient) ||
      data.peer === data.recipient
    ) return;

    if(me31 && me31.id !== data.recipient)
      return;

    pending = {
      type: data.type,
      peer: data.peer,
      recipient: data.recipient,
      expires: Date.now()+300000
    };

    route();

  }

  // Read notification details when
  // opening the application.

  function fromHash(){

    const p = new URLSearchParams(
      location.hash.slice(1)
    );

    if(!p.has('notification')) return;

    const data = {
      type: p.get('notification'),
      peer: p.get('peer'),
      recipient: p.get('recipient')
    };

    history.replaceState(
      history.state,
      '',
      location.pathname+location.search
    );

    accept(data);

  }

  // Protect unsent messages and recordings.

  function cannotSwitch(){

    return mutating31 ||
      sending31 ||
      pending31.size ||
      rec31 ||
      requestingMic31 ||
      $('menu31').open ||
      $('message31').value.trim();

  }

  // Confirm account and friendship
  // before opening a conversation.

  async function route(){

    if(
      running ||
      !pending ||
      !me31 ||
      document.hidden
    ) return;

    const job = pending;

    pending = null;

    if(
      job.expires < Date.now() ||
      me31.id !== job.recipient
    ) return;

    const n = epoch31;
    const actor = me31.id;

    running = true;

    try{

      const fresh = await rpc(
        'v31Home',
        {}
      );

      if(
        n !== epoch31 ||
        me31?.id !== actor ||
        pending
      ) return;

      if(fresh.me?.id !== actor){

        throw Error('ACCOUNT_CHANGED');

      }

      if(!Array.isArray(fresh.friends)){

        throw Error('Invalid friends response.');

      }

      if(document.hidden){

        pending = job;
        return;

      }

      home31 = fresh.friends;

      pruneChats31(home31);
      renderFriends31();

      const friend = home31.find(
        f => f.id === job.peer && !f.blocked
      );

      // Open incoming friend requests.

      if(job.type === 'friend_request'){

        if(
          !friend ||
          friend.status !== 'pending' ||
          !friend.incoming
        ){

          status(
            'Friend request is no longer pending.'
          );

          return;

        }

        if(cannotSwitch()){

          status(
            'New friend request. Open your friends list when ready.'
          );

          return;

        }

        if(peer31) closeChat31();

        $('friends').scrollIntoView({
          block:'start'
        });

        status(
          'You have a new friend request.'
        );

        return;

      }

      // Reject unavailable or blocked chats.

      if(
        !friend ||
        friend.status !== 'accepted'
      ){

        forgetChat31(job.peer);

        status('Conversation unavailable.');

        return;

      }

      // Refresh the existing conversation.

      if(peer31 === friend.id){

        await syncChat31();

        return;

      }

      // Do not interrupt unsent messages.

      if(cannotSwitch()){

        status(
          'New message. Finish your current chat before switching.'
        );

        return;

      }

      // Open the correct conversation.

      open31(friend);

    }catch(e){

      if(
        n === epoch31 &&
        me31?.id === actor
      ){

        handle31(e);

      }

    }finally{

      running = false;

      if(pending && !document.hidden){

        route();

      }

    }

  }

  // Receive notification instructions
  // from the existing service worker.

  if('serviceWorker' in navigator){

    navigator.serviceWorker.addEventListener(
      'message',
      e=>{

        if(
          e.source?.scriptURL !==
          new URL(
            '/push-sw.js',
            location.origin
          ).href
        ) return;

        if(
          e.data?.action ===
          'JC_OPEN_NOTIFICATION'
        ){

          accept(e.data);

        }

      }
    );

    // Update the existing service worker.

    navigator.serviceWorker.getRegistration(
      '/accounts'
    ).then(reg=>{

      if(
        reg?.scope ===
        new URL(
          '/accounts',
          location.origin
        ).href
      ){

        return reg.update();

      }

    }).catch(()=>{});

  }

  // Account change and login protection.

  const observer = new MutationObserver(()=>{

    const current = me31?.id || '';

    if(owner && owner !== current){

      pending = null;

    }

    owner = current;

    route();

  });

  observer.observe(
    $('profile'),
    {
      attributes:true,
      attributeFilter:['hidden']
    }
  );

  window.addEventListener(
    'hashchange',
    fromHash
  );

  window.addEventListener(
    'focus',
    route
  );

  document.addEventListener(
    'visibilitychange',
    route
  );

  document.title =
    'JACASPAMNET V3.3D Accounts';

  fromHash();

})();

// ============================================
// END — JACASPAMNET V3.3D
// ============================================
