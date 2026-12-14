
'use strict';
const $=id=>document.getElementById(id), MAX=10*1024*1024;
let state=null, opening=false;const players=new Set(), urls=new Set();
const fmt=n=>{n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
function message(t){$('status').textContent=t||''}
function supportedType(){return ['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t))||''}
function stopOthers(a){for(const p of players)if(p!==a)p.pause()}
// A stable inline player, even before the audio file is available.
let playbackIntent=0;
function makePlayer(blob,seconds,loader=null){
 const wrap=document.createElement('div');wrap.className='player';
 const a=document.createElement('audio');a.preload='metadata';a.hidden=true;
 const b=document.createElement('button');b.className='play';b.textContent='▶';b.setAttribute('aria-label','Play');
 const track=document.createElement('div');track.className='track';
 const range=document.createElement('input');range.type='range';range.min=0;range.max=1000;range.value=0;range.setAttribute('aria-label','Playback position');
 const time=document.createElement('div');time.className='timing';track.append(range,time);
 const speed=document.createElement('button');speed.className='speed';speed.textContent='1×';speed.setAttribute('aria-label','Playback speed');
 const rates=[1,1.5,2];let i=0,url=null,loading=null,disposed=false,ready=false;
 speed.onclick=()=>{i=(i+1)%rates.length;a.playbackRate=rates[i];speed.textContent=rates[i]+'×'};
 const duration=()=>Number.isFinite(a.duration)&&a.duration>0?a.duration:seconds;
 function update(){if(disposed)return;const d=duration();range.value=d?Math.round(a.currentTime/d*1000):0;time.textContent=fmt(a.currentTime)+' / '+(d>0?fmt(d):'–:––')}
 function attach(data){if(disposed)return false;url=URL.createObjectURL(data);urls.add(url);players.add(a);a.src=url;ready=true;range.disabled=false;update();return true;}
 function preload(){
  if(disposed)return Promise.resolve(false);if(ready)return Promise.resolve(true);if(loading)return loading;if(!loader)return Promise.resolve(false);
  wrap.classList.add('audio-loading');b.setAttribute('aria-busy','true');
  loading=Promise.resolve().then(loader).then(result=>{if(disposed)return false;if(result.seconds>0)seconds=result.seconds;return attach(result.blob);}).finally(()=>{loading=null;wrap.classList.remove('audio-loading');b.removeAttribute('aria-busy');});
  return loading;
 }
 b.onclick=async()=>{
  const intent=++playbackIntent;if(!a.paused){a.pause();return;}
  stopOthers(a);
  try{if(!ready&&!(await preload()))return;if(disposed||intent!==playbackIntent)return;stopOthers(a);await a.play();}
  catch(e){if(!disposed&&intent===playbackIntent)message(e.name==='NotAllowedError'?'Voice ready. Tap Play again.':'Unable to play voice yet. Tap Play to retry.');}
 };
 a.onplay=()=>{stopOthers(a);b.textContent='Ⅱ';b.setAttribute('aria-label','Pause')};
 a.onpause=a.onended=()=>{b.textContent='▶';b.setAttribute('aria-label','Play');update()};
 a.ontimeupdate=a.onloadedmetadata=a.ondurationchange=update;
 range.oninput=()=>{const d=duration();if(ready&&d>0){try{a.currentTime=d*Number(range.value)/1000}catch(e){}update()}};
 a.onerror=()=>{if(!disposed&&ready){ready=false;range.disabled=true;if(url){URL.revokeObjectURL(url);urls.delete(url);url=null;}players.delete(a);b.textContent='▶';b.setAttribute('aria-label','Play');}};
 wrap.append(b,track,speed,a);range.disabled=true;update();if(blob)attach(blob);
 return {el:wrap,preload,dispose(){disposed=true;a.pause();a.removeAttribute('src');a.load();players.delete(a);if(url){URL.revokeObjectURL(url);urls.delete(url);url=null;}}};
}
function release(s){clearInterval(s.timer);cancelAnimationFrame(s.raf);s.stream?.getTracks().forEach(t=>t.stop());if(s.ctx)s.ctx.close().catch(()=>{});}
function reset(){const s=state;state=null;if(s){s.cancelled=true;if(s.rec?.state==='recording')s.rec.stop();release(s);s.preview?.dispose()}$('record').hidden=true;$('composer').hidden=false;$('preview').replaceChildren();$('preview').hidden=true;$('live').hidden=false;$('stop').hidden=false;$('send').hidden=true;updateComposer();}
function draw(s){if(state!==s||s.cancelled||!s.analyser)return;const canvas=$('wave'),ctx=canvas.getContext('2d'),v=new Uint8Array(s.analyser.fftSize);s.analyser.getByteTimeDomainData(v);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle='#008069';ctx.lineWidth=2;ctx.beginPath();for(let i=0;i<v.length;i++){const x=i/(v.length-1)*canvas.width,y=v[i]/255*canvas.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke();s.raf=requestAnimationFrame(()=>draw(s))}
$('mic').onclick=async()=>{if(opening||state||!auth||!currentChat?.canSend||busy)return;if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){message('Microphone recording needs HTTPS and a compatible browser.');return}const sessionEpoch=epoch;opening=true;updateComposer();message('Allow microphone access when prompted.');let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:true});if(sessionEpoch!==epoch||!auth||!currentChat?.canSend){stream.getTracks().forEach(t=>t.stop());return}const type=supportedType();const rec=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:64000});const s={stream,rec,parts:[],bytes:0,started:performance.now(),cancelled:false};state=s;rec.ondataavailable=e=>{if(s.cancelled||!e.data.size)return;s.bytes+=e.data.size;if(s.bytes>MAX){s.tooLarge=true;if(rec.state==='recording')rec.stop();return}s.parts.push(e.data);if(s.bytes>MAX*.9&&rec.state==='recording'){message('Recording approaching the 10 MB limit. Finishing now.');rec.stop()}};rec.onerror=()=>{if(state===s){reset();message('Recording failed. Try again.')}};rec.onstop=()=>{release(s);if(state!==s||s.cancelled)return;if(s.tooLarge){reset();message('Recording exceeded the 10 MB limit. Please record a shorter message.');return}const mime=rec.mimeType||s.parts[0]?.type||type;const blob=new Blob(s.parts,{type:mime});if(!blob.size||blob.size>MAX){reset();message('No valid recording was captured.');return}s.blob=blob;s.seconds=(performance.now()-s.started)/1000;s.preview=makePlayer(blob,s.seconds);$('preview').replaceChildren(s.preview.el);$('preview').hidden=false;$('live').hidden=true;$('stop').hidden=true;$('send').hidden=false;message('')};rec.start(500);$('composer').hidden=true;$('record').hidden=false;$('duration').textContent='0:00';s.timer=setInterval(()=>{$('duration').textContent=fmt((performance.now()-s.started)/1000)},200);try{const AC=window.AudioContext||window.webkitAudioContext;if(AC){s.ctx=new AC();s.analyser=s.ctx.createAnalyser();s.analyser.fftSize=512;s.ctx.createMediaStreamSource(stream).connect(s.analyser);s.ctx.resume().catch(()=>{});draw(s)}}catch(e){}message('');}catch(e){stream?.getTracks().forEach(t=>t.stop());reset();message('Microphone unavailable or permission denied. Check your browser settings.')}finally{opening=false;updateComposer()}};
$('stop').onclick=()=>{if(state?.rec.state==='recording'){ $('stop').disabled=true;state.rec.stop();$('stop').disabled=false}};$('cancel').onclick=()=>{reset();message('')};
let auth=null,currentChat=null,busy=false,polling=false,epoch=0,signature='',lastRead=0;const rendered=new Map(), pending=new Map();let serverSnapshot=null,uploading=false,mutationRevision=0,chatManagement=false,deleteTarget=null,deleting=false,rememberSupported=false;
function updateComposer(){const allowed=!!auth&&!!currentChat?.canSend&&!busy; $('text').disabled=$('sendText').disabled=!allowed; $('mic').disabled=!allowed||opening; $('chatMenu').disabled=!chatManagement||!auth||!currentChat||busy||deleting||!!pending.size||!!state||opening;document.querySelectorAll('.message-menu').forEach(b=>b.disabled=$('chatMenu').disabled);}
const permittedHost=location.protocol==='https:'&&!location.hostname.endsWith('.github.io')&&location.hostname.endsWith('.workers.dev');
async function rpc(method,data={}){if(!permittedHost)throw Error('Open the approved Workers pilot address, not GitHub Pages.');const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',...(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function'?{signal:AbortSignal.timeout(90000)}:{}),body:JSON.stringify({method,data})});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Request failed');return j.result;}
function sessionCall(method,data={}){if(!auth)throw Error('Log in first.');return rpc(method,{...data,...auth});}
function msgError(e){const t=String(e.message||e);message(t==='JC_REFRESH_REQUIRED'?'Administrator requested an update. Log out, refresh and log in again.':t==='SESSION_EXPIRED'?'Session expired. Log out and log in again.':t);}
async function ping(){if(!permittedHost){$('connection').textContent='Login disabled on GitHub Pages. Deploy to the approved Workers host.';return}try{const info=await rpc('ping');if(info.version!=='JC_PILOT_21')throw Error('V2.1 backend not published yet.');chatManagement=info.chatManagement===true;rememberSupported=info.rememberMe===true;$('remember').disabled=!rememberSupported;$('connection').textContent='Backend connection confirmed. Test accounts only.';for(const id of ['id','code','loginBtn','togglePassword'])$(id).disabled=false}catch(e){$('connection').textContent=e.message;}}
function setPasswordVisible(visible){
 const input=$('code'), button=$('togglePassword');
 input.type=visible?'text':'password';
 button.setAttribute('aria-label',visible?'Hide password':'Show password');
 button.setAttribute('aria-pressed',String(visible));
 $('eyeOpen').hidden=visible; $('eyeClosed').hidden=!visible;
}
$('togglePassword').onclick=()=>setPasswordVisible($('code').type==='password');
setPasswordVisible(false);
function enterSession(r){
 if(!r?.snapshot?.me?.id||!r.ticket||(!r.remembered&&!r.token))throw Error('Login not confirmed.');
 auth={...(r.remembered?{remembered:true}:{token:r.token}),ticket:r.ticket,expectedActor:r.snapshot.me.id};
 $('code').value='';epoch++;lastRead=0;signature='';$('login').hidden=true;$('workspace').hidden=false;render(r.snapshot);message('');
}
function lockLogin(locked){for(const id of ['id','code','loginBtn','togglePassword'])$(id).disabled=locked;$('remember').disabled=locked||!rememberSupported;}
async function start(){
 busy=true;try{await ping();if(!rememberSupported)return;lockLogin(true);try{const r=await rpc('resume');enterSession(r);}catch(e){if(!['NO_REMEMBERED_SESSION','SESSION_EXPIRED'].includes(e.message))message('Remembered login could not be restored. You can log in again.');}}finally{busy=false;if(rememberSupported)lockLogin(false);if(auth){updateComposer();poll();}}
}
$('ping').onclick=()=>{if(!busy)start()};start();
$('loginBtn').onclick=async()=>{if(busy)return;busy=true;setPasswordVisible(false);lockLogin(true);try{const r=await rpc('login',{id:$('id').value,code:$('code').value,remember:rememberSupported&&$('remember').checked});enterSession(r);}catch(e){msgError(e)}finally{busy=false;lockLogin(false);if(auth){updateComposer();poll()}}};
function clearRendered(){if($('deleteDialog').open)$('deleteDialog').close();deleteTarget=null;prefetchJob=null;playbackIntent++;pending.clear();serverSnapshot=null;for(const r of rendered.values())r.player?.dispose();rendered.clear();$('chat').replaceChildren()}
function base64Blob(base64,mime){const bin=atob(base64),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new Blob([bytes],{type:mime})}
function voiceSeconds(name){return Number((String(name||'').match(/voice-\d{13}-(\d{1,8})\./)||[])[1]||0)/1000;}
// Turn HTTP(S) URLs into safe, tappable links without interpreting chat text as HTML.
function appendMessageText(container, value){
 const text=String(value??'');
 const pattern=/(^|[\s([{"'<>])((?:https?:\/\/|www\.)[^\s<>"'`]+)/giu;
 let cursor=0;
 for(const match of text.matchAll(pattern)){
  const start=match.index+match[1].length;
  let label=match[2];
  // Leave sentence punctuation and unmatched closing brackets outside the link.
  while(label){
   const last=label.slice(-1), opener={')':'(',']':'[','}':'{'}[last];
   if(/[.,!?;:]/.test(last)|| (opener&&label.split(last).length>label.split(opener).length))label=label.slice(0,-1);
   else break;
  }
  let url;
  try{url=new URL(/^www\./i.test(label)?'https://'+label:label);}catch(e){continue;}
  if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)continue;
  container.append(document.createTextNode(text.slice(cursor,start)));
  const link=document.createElement('a');link.className='message-link';link.href=url.href;link.textContent=label;
  link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';
  container.append(link);cursor=start+label.length;
 }
 container.append(document.createTextNode(text.slice(cursor)));
}
function createMessage(m){
 const mine=m.sender===currentChat?.me,bubble=document.createElement('div');bubble.className='bubble '+(mine?'sent':'received');
 const content=document.createElement('div');content.className='text';const meta=document.createElement('div');meta.className='meta';
 const item={el:bubble,content,meta,player:null,deleted:m.deleted,prefetchAttempted:false};
 const voice=!m.deleted&&m.id.startsWith('DOC-')&&String(m.text).startsWith('🎙 Voice message:');
 if(voice){
  const n=epoch;
  item.player=makePlayer(m.blob||null,m.seconds||voiceSeconds(m.text),async()=>{
   if(n!==epoch||!auth||rendered.get(m.id)!==item)throw Error('Voice unavailable.');
   const r=await sessionCall('loadAudio',{messageId:m.id});
   if(n!==epoch||!auth||rendered.get(m.id)!==item)throw Error('Voice unavailable.');
   return {blob:base64Blob(r.base64,r.mime),seconds:voiceSeconds(r.name)};
  });content.append(item.player.el);item.prefetchAttempted=!!m.blob;
 }else if(m.deleted)content.textContent=m.text;else appendMessageText(content,m.text);
 bubble.append(content,meta);return item;
}
// Warm only the three most recent received recordings, one at a time.
// No autoplay, no public URLs, no persistent audio cache.
let prefetchJob=null;
function prefetchRecent(){
 if(prefetchJob||!auth||!currentChat?.canSend||document.hidden||navigator.connection?.saveData)return;
 const incoming=(serverSnapshot?.messages||[]).filter(m=>m.sender!==currentChat.me&&!m.deleted&&m.id.startsWith('DOC-')&&String(m.text).startsWith('🎙 Voice message:')).slice(-3).reverse();
 const item=incoming.map(m=>rendered.get(m.id)).find(r=>r?.player&&!r.prefetchAttempted);
 if(!item)return;item.prefetchAttempted=true;
 const job={epoch};prefetchJob=job;
 item.player.preload().catch(()=>{}).finally(()=>{if(prefetchJob===job){prefetchJob=null;if(job.epoch===epoch)prefetchRecent();}});
}
function render(s,local=false){if(!auth||!s)return;if(!local){serverSnapshot=s;for(const m of s.messages||[])if(pending.has(m.id)){pending.delete(m.id);}}currentChat=s.chat?{...s.chat,me:s.me.id}:null;$('peer').textContent=currentChat?currentChat.peer:'No accepted test contact';$('presence').textContent=currentChat?.online?' · Online':'';updateComposer();
const list=[...(s.messages||[]),...Array.from(pending.values()).filter(m=>!(s.messages||[]).some(x=>x.id===m.id))], next=new Set(list.map(m=>m.id));for(const [id,item] of rendered){if(!next.has(id)){item.player?.dispose();item.el.remove();rendered.delete(id)}}
if(!list.length){if(!rendered.size)$('chat').textContent=currentChat?'No messages yet.':'Create an accepted friend connection between your two test accounts in the existing app.';return}
const wasBottom=$('chat').scrollHeight-$('chat').scrollTop-$('chat').clientHeight<80;if(!rendered.size)$('chat').replaceChildren();
for(const m of list){let item=rendered.get(m.id);if(item&&item.deleted!==m.deleted){item.player?.dispose();item.el.remove();rendered.delete(m.id);item=null}if(!item){item=createMessage(m);rendered.set(m.id,item);$('chat').append(item.el)}item.meta.replaceChildren(document.createTextNode(m.time?new Date(m.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):''));if(m.sender===s.me.id&&!m.deleted){const check=document.createElement('span');check.className='check'+(m.read?' read':'');check.textContent=['sending','queued'].includes(m.phase)?' ✓':m.phase==='failed'?' !':' ✓✓';if(m.phase==='failed'){check.className='check failed';const retry=document.createElement('button');retry.className='retry';retry.textContent='Retry';retry.disabled=!currentChat?.canSend;retry.onclick=()=>submitPending(m);item.meta.append(retry)}check.title=m.phase==='queued'?'Queued for upload':m.phase==='sending'?'Uploading':m.phase==='failed'?'Not confirmed':m.read?'Read':'Saved';check.setAttribute('aria-label',check.title);item.meta.append(check)}if(chatManagement&&!pending.has(m.id)){const menu=document.createElement('button');menu.className='message-menu';menu.textContent='⋮';menu.setAttribute('aria-label','Message options');menu.disabled=busy||deleting||!!pending.size||!!state||opening;menu.onclick=()=>openDelete(m);item.meta.append(menu)}}if(wasBottom||local)$('chat').scrollTop=$('chat').scrollHeight;if(!local)prefetchRecent();
const seq=Math.max(0,...list.filter(m=>m.sender!==s.me.id&&!m.deleted).map(m=>m.seq||0));if(!local&&seq>lastRead&&!document.hidden&&document.hasFocus()){lastRead=seq;const n=epoch;sessionCall('read',{seq}).catch(()=>{if(n===epoch)lastRead=0})}}
async function poll(){if(!auth||polling||busy||deleting||document.hidden)return;polling=true;const n=epoch,rev=mutationRevision;try{const s=await sessionCall('poll');if(n===epoch&&rev===mutationRevision&&!busy&&!deleting){render(s);drainQueue()}}catch(e){if(n===epoch)msgError(e)}finally{polling=false}}setInterval(poll,12000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});window.addEventListener('focus',poll);
function localRender(){if(serverSnapshot)render(serverSnapshot,true)}
function queueMessage(text,blob,seconds,name){
 if(!auth||!currentChat?.canSend||busy)return false;if(pending.size>=5){message('Retry or confirm existing messages before sending more.');return false;}
 const requestId=crypto.randomUUID(),id=(blob?'DOC-':'')+requestId;
 const m={id,requestId,sender:currentChat.me,text:blob?'🎙 Voice message: '+name:text,blob,seconds,name,time:new Date().toISOString(),read:false,deleted:false,phase:'queued'};
 pending.set(id,m);localRender();drainQueue();return true;
}
// Keep one upload in flight, but allow the user to compose and queue more.
function submitPending(m){
 if(!auth||busy||!currentChat?.canSend||pending.get(m.id)!==m||m.phase!=='failed')return;
 m.phase='queued';message('');localRender();drainQueue();
}
async function drainQueue(){
 if(!auth||busy||deleting||uploading||!currentChat?.canSend)return;
 const m=Array.from(pending.values()).find(x=>x.phase==='queued');
 if(!m)return;
 const n=epoch;uploading=true;m.phase='sending';localRender();
 try{
  const data={requestId:m.requestId};if(m.blob){data.name=m.name;data.base64=await encodeBlob(m.blob);}else data.text=m.text;
  if(n!==epoch)return;
  const r=await sessionCall(m.blob?'audio':'send',data);
  if(n!==epoch)return;
  if(!r.saved||r.messageId!==m.id)throw Error('Send not confirmed.');
  if(pending.has(m.id))m.phase='saved';
 }catch(e){if(n===epoch&&pending.has(m.id))m.phase='failed';}
 finally{if(n===epoch){uploading=false;localRender();poll();drainQueue();}}
}
function resizeText(){const t=$('text');t.style.height='auto';const h=t.scrollHeight+2;t.style.height=Math.min(h,132)+'px';t.style.overflowY=h>132?'auto':'hidden';t.scrollLeft=0;}
$('text').addEventListener('input',resizeText);window.addEventListener('resize',resizeText);$('text').addEventListener('compositionend',resizeText);$('text').addEventListener('focus',resizeText);
function sendText(){if(!auth||busy||!currentChat?.canSend)return;const text=$('text').value.trim();if(text&&queueMessage(text)){$('text').value='';resizeText();message('');}}$('sendText').onclick=sendText;
$('text').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&!matchMedia('(pointer: coarse)').matches){e.preventDefault();sendText()}});
function encodeBlob(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=reject;r.onload=()=>resolve(String(r.result).split(',')[1]);r.readAsDataURL(blob)})}
$('send').onclick=()=>{const s=state;if(!s?.blob||!auth||busy||!currentChat?.canSend)return;const mime=s.blob.type.split(';')[0];const ext={'audio/mp4':'m4a','audio/webm':'weba','audio/ogg':'ogg','audio/wav':'wav','audio/mpeg':'mp3'}[mime];if(!ext){message('Unsupported recording format.');return}const name='voice-'+Date.now()+'-'+Math.round(s.seconds*1000)+'.'+ext;if(queueMessage('',s.blob,s.seconds,name)){reset();message('');}};
$('logout').onclick=async()=>{if(busy||deleting){message('Please finish the deletion before logging out.');return;}if(pending.size&&!confirm('Unconfirmed or recently sent messages may be lost from this device. Log out?'))return;const old=auth;epoch++;auth=null;currentChat=null;uploading=false;reset();clearRendered();$('workspace').hidden=true;$('login').hidden=false;$('id').value='';$('code').value='';$('remember').checked=false;setPasswordVisible(false);message('Logged out locally.');if(old)try{await rpc('logout',old)}catch(e){message('Logged out locally; server revocation not confirmed.')}};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('pagehide',()=>{epoch++;auth=null;reset();clearRendered();for(const p of players)p.pause();for(const u of urls)URL.revokeObjectURL(u);urls.clear();players.clear()});

// Chat management: server-side authorization and existing per-user deletion records.
function openDelete(m){
 if(!chatManagement||!auth||!currentChat||busy||deleting||pending.size||state||opening)return;
 deleteTarget=m?{id:m.id,epoch}: {all:true,epoch};
 $('deleteTitle').textContent=m?'Delete message?':'Clear conversation?';
 $('deleteInfo').textContent=m?'Delete for me hides this message only in your account.':'All existing messages in this chat will be removed from your account only. Your friend keeps their copy.';
 $('deleteMe').hidden=!m;$('deleteEveryone').hidden=!m||m.sender!==currentChat.me||m.deleted;
 $('deleteAll').hidden=!!m;$('deleteDialog').showModal();
}
$('chatMenu').onclick=()=>openDelete(null);
$('deleteCancel').onclick=()=>{$('deleteDialog').close();deleteTarget=null};
$('deleteDialog').addEventListener('cancel',()=>{deleteTarget=null});
$('deleteMe').onclick=()=>performDeletion('me');$('deleteEveryone').onclick=()=>performDeletion('everyone');$('deleteAll').onclick=()=>performDeletion('all');
async function performDeletion(mode){
 const t=deleteTarget;if(!t||t.epoch!==epoch||!auth||busy||deleting||pending.size||state||opening)return;
 if((mode==='all')!==!!t.all)return;
 deleteTarget=null;$('deleteDialog').close();deleting=true;mutationRevision++;const n=epoch;
 const before=serverSnapshot;
 // Optimistic presentation only. Never change the peer's local state here.
 if(before)serverSnapshot={...before,messages:mode==='all'?[]:before.messages.flatMap(m=>m.id!==t.id?[m]:mode==='me'?[]:[{...m,deleted:true,text:'This message was deleted.'}])};
 localRender();updateComposer();$('deleteProgress').hidden=false;
 $('deleteProgress').textContent=mode==='all'?'Clearing previous messages…':'Confirming deletion…';
 let confirmed=false;
 try{
  if(mode==='all'){
   let cutoff=null,previous=Infinity;
   for(let i=0;i<200;i++){
    const r=await sessionCall('clearChat',{cutoff});if(n!==epoch)return;
    if(!r.success||!Number.isSafeInteger(r.cutoff)||r.cutoff<0||!Number.isSafeInteger(r.remaining)||r.remaining<0||r.remaining>=previous)throw Error('Clear chat not fully confirmed.');
    cutoff=r.cutoff;previous=r.remaining;if(!r.remaining)break;
   }
   if(previous!==0)throw Error('Clear chat partially completed.');
  }else{
   const r=await sessionCall('deleteMessage',{messageId:t.id,mode});if(n!==epoch)return;
   if(!r.success)throw Error('Deletion not confirmed.');
  }
  confirmed=true;
 }catch(e){if(n===epoch)message('Deletion not fully confirmed. Checking your conversation…');}
 finally{
  if(n===epoch){
   // Reconcile against the database before sending queued new messages.
   try{const fresh=await sessionCall('poll');if(n===epoch){render(fresh);if(confirmed)message('');else message('Deletion may be incomplete. Review the conversation before retrying.');}}
   catch(e){if(n===epoch){if(!confirmed&&before){serverSnapshot=before;localRender();}message(confirmed?'Deletion confirmed. Conversation refresh pending.':'Deletion status unknown. Messages restored locally until the next refresh.');}}
   if(n===epoch){deleting=false;mutationRevision++;$('deleteProgress').hidden=true;updateComposer();drainQueue();poll();}
  }
 }
}
