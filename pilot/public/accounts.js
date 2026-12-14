'use strict';
const $=id=>document.getElementById(id);let mode='register',busy=false;
const labels={register:'Create account',login:'Log in',reset:'Reset password'};
function status(s){$('result').textContent=s;}
function showMode(next){if(busy)return;mode=next;$('profile').hidden=true;$('accountForm').hidden=false;$('modeTitle').hidden=false;$('modeTitle').textContent=labels[mode];$('submit').textContent=labels[mode];$('registerFields').hidden=mode!=='register';$('emailFields').hidden=mode==='login';$('idFields').hidden=mode!=='login';$('passwordLabel').textContent=mode==='login'?'Password':mode==='reset'?'New password':'Create password';$('password').autocomplete=mode==='login'?'current-password':'new-password';$('password').value='';$('verification').value='';$('password').type='password';$('eye').setAttribute('aria-pressed','false');$('eye').setAttribute('aria-label','Show password');for(const id of ['fullName','country'])$(id).required=mode==='register';for(const id of ['email','verification'])$(id).required=mode!=='login';$('accountId').required=mode==='login';$('password').required=true;document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));status('');}
function setBusy(v){busy=v;document.querySelectorAll('#accountPanel button,#accountForm input,#accountForm select').forEach(el=>el.disabled=v);}
async function rpc(method,data){const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({method,data})});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Account request not confirmed.');return j.result;}
// V3.0.1: keep the same verifier as V3.0 without Worker PBKDF2 limits.
const toHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function accountHash(password,salt){
  if(typeof password!=='string'||password.length<12||password.length>128)throw Error('Use a password of 12 to 128 characters.');
  if(!/^[a-f0-9]{32}$/.test(salt))throw Error('Invalid account or password.');
  if(!globalThis.crypto?.subtle)throw Error('Open JACASPAMNET in an updated browser over HTTPS.');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const bytes=Uint8Array.from(salt.match(/../g),b=>parseInt(b,16));
  return toHex(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes,iterations:600000,hash:'SHA-256'},key,256)));
}
async function accountSubmit(method,data){
  const password=data.password;
  const safe={...data};delete safe.password;
  if(method==='v3Login'){
    const {salt}=await rpc('v3Salt',{id:safe.id});
    return rpc(method,{id:safe.id,hash:await accountHash(password,salt)});
  }
  const salt=toHex(crypto.getRandomValues(new Uint8Array(16)));
  return rpc(method,{email:safe.email,code:safe.code,name:safe.name,country:safe.country,language:safe.language,salt,hash:await accountHash(password,salt)});
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>showMode(b.dataset.mode));$('eye').onclick=()=>{const visible=$('password').type==='password';$('password').type=visible?'text':'password';$('eye').setAttribute('aria-pressed',String(visible));$('eye').setAttribute('aria-label',visible?'Hide password':'Show password');};
$('sendCode').onclick=async()=>{if(busy||mode==='login'||!$('email').reportValidity())return;const email=$('email').value;setBusy(true);status('Requesting verification code…');try{const r=await rpc(mode==='register'?'v3RegisterCode':'v3ResetCode',{email});status(r.message);}catch(e){status(e.message)}finally{setBusy(false)}};
$('accountForm').onsubmit=async e=>{e.preventDefault();if(busy)return;const data={name:$('fullName').value,country:$('country').value,language:$('language').value,email:$('email').value,code:$('verification').value,id:$('accountId').value,password:$('password').value};setBusy(true);status('Checking account…');try{const r=await accountSubmit({register:'v3Register',login:'v3Login',reset:'v3Reset'}[mode],data);$('password').value='';$('verification').value='';if(mode==='login'){$('accountForm').hidden=true;$('modeTitle').hidden=true;$('profile').hidden=false;$('profileName').textContent=r.name;$('profileId').textContent='ID: '+r.id;status('');}else{const completed=mode;setBusy(false);showMode('login');$('accountId').value=r.id;status((completed==='register'?'Account created.':'Password updated.')+' Your ID is '+r.id+'. '+(r.emailSent?'Confirmation email sent.':'Confirmation email was not confirmed. Save your ID.'));}}catch(e){status(e.message)}finally{setBusy(false)}};
$('signOut').onclick=()=>{$('profileName').textContent='';$('profileId').textContent='';showMode('login');};showMode('register');
