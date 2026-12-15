const API='https://script.google.com/macros/s/AKfycbyJMuTH2XjztpygLK8cjGQeYKDu5pdS557mzzrGDHDE2MEJrbcO3O2kIp7j2D5nduEu/exec';
const methods=new Set(['ping','login','poll','send','read','audio','loadAudio','logout','deleteMessage','clearChat','resume']);
const v3Methods=new Set(['v3RegisterCode','v3ResetCode','v3Register','v3Reset','v3Login','v3Salt']);
// The browser computes PBKDF2-SHA256 (600,000 iterations). The backend
// retains its existing keyed verifier. Derived credentials are sensitive.
function checkHash(d){if(typeof d.hash!=='string'||!/^[a-f0-9]{64}$/.test(d.hash))throw Error('Invalid password request. Refresh the account page.');return d.hash;}
function otp8(){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=4200000000);return String(n%100000000).padStart(8,'0');}
async function v3Up(env,method,data){const res=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({v:'JC_PILOT_1',secret:env.JC_PILOT_SECRET,method,data}),redirect:'follow'});if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))throw Error('Account backend unavailable.');const j=await res.json();if(!j.ok)throw Error(j.error||'Account request failed.');return j.result;}
async function v3Handle(env,method,d){
  try{
    if(method==='v3RegisterCode'||method==='v3ResetCode')return json({ok:true,result:await v3Up(env,method,{email:d.email,otp:otp8()})});
    if(method==='v3Salt')return json({ok:true,result:await v3Up(env,method,{id:d.id})});
    if(method==='v3Login')return json({ok:true,result:await v3Up(env,method,{id:d.id,hash:checkHash(d)})});
    if(typeof d.salt!=='string'||!/^[a-f0-9]{32}$/.test(d.salt))throw Error('Invalid password request. Refresh the account page.');
    return json({ok:true,result:await v3Up(env,method,{email:d.email,code:d.code,name:d.name,country:d.country,language:d.language,salt:d.salt,hash:checkHash(d)})});
  }catch(e){return json({ok:false,error:String(e.message||'Account request failed.').slice(0,180)});}
}
const V31=new Set(['v31Login','v31Logout','v31Home','v31Search','v31Request','v31Respond','v31Chat','v31Send','v31Read','v31Clear','v31Delete']);
const NEW_COOKIE='__Host-jc31_session';
const newFlags='; Path=/; Secure; HttpOnly; SameSite=Strict';
function newCookie(req){const t=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(NEW_COOKIE+'='))?.slice(NEW_COOKIE.length+1)||'';return /^[a-f0-9]{64}$/.test(t)?t:'';}
async function v31Handle(request,env,method,d){
 try{
  if(method==='v31Login'){
   const session=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
   const remember=d.remember===true;
   const result=await v3Up(env,method,{id:d.id,hash:checkHash(d),remember,session});
   return json({ok:true,result},200,NEW_COOKIE+'='+session+newFlags+(remember?'; Max-Age=2592000':''));
  }
  const session=newCookie(request);if(!session)return json({ok:false,error:'SESSION_EXPIRED'});
  const result=await v3Up(env,method,{...d,session});
  return json({ok:true,result},200,method==='v31Logout'?NEW_COOKIE+'='+newFlags+'; Max-Age=0':'');
 }catch(e){const error=String(e.message||'Request not confirmed.').slice(0,180);return json({ok:false,error},200,error==='SESSION_EXPIRED'?NEW_COOKIE+'='+newFlags+'; Max-Age=0':'');}
}
const COOKIE='__Host-jc_pilot_session';
const COOKIE_FLAGS='; Path=/; Secure; HttpOnly; SameSite=Strict';
const TTL=30*86400;
const tokenValid=t=>typeof t==='string'&&/^[a-fA-F0-9-]{72}$/.test(t);
const readCookie=request=>{const m=(request.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='));const t=m?.slice(COOKIE.length+1);return tokenValid(t)?t:'';};
const expiredCookie=COOKIE+'='+COOKIE_FLAGS+'; Max-Age=0';
const json=(body,status=200,cookie='')=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':cookie}:{})}});
export default {async fetch(request,env){
  const u=new URL(request.url);
  if(u.pathname!=='/api'){
    const clean=new Headers(request.headers);clean.delete('If-None-Match');clean.delete('If-Modified-Since');
    const res=await env.ASSETS.fetch(new Request(request,{headers:clean}));const headers=new Headers(res.headers);
    headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
    headers.set('Cache-Control','no-store, max-age=0, must-revalidate');headers.delete('ETag');headers.delete('Last-Modified');
    headers.set('Permissions-Policy','microphone=(self), camera=()');headers.set('Referrer-Policy','no-referrer');headers.set('X-Content-Type-Options','nosniff');
    return new Response(res.body,{status:res.status,headers});
  }
  if(request.method!=='POST'||request.headers.get('Origin')!==u.origin||!request.headers.get('Content-Type')?.startsWith('application/json'))return json({ok:false,error:'Request denied.'},403);
  if(!/^[a-f0-9]{64}$/i.test(env.JC_PILOT_SECRET||''))return json({ok:false,error:'Hosting secret not configured.'},503);
  let clearCookieOnError=false;
  try{
    const len=Number(request.headers.get('Content-Length')||0);if(len>14000000)return json({ok:false,error:'Request too large.'},413);
    const reader=request.body.getReader();let count=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>14000000){await reader.cancel();return json({ok:false,error:'Request too large.'},413)}chunks.push(value)}
    const bytes=new Uint8Array(count);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length}const q=JSON.parse(new TextDecoder().decode(bytes));
    if(q&&V31.has(q.method))return await v31Handle(request,env,q.method,q.data&&typeof q.data==='object'&&!Array.isArray(q.data)?q.data:{});
    if(q&&v3Methods.has(q.method))return await v3Handle(env,q.method,q.data&&typeof q.data==='object'?q.data:{});
    if(!q||!methods.has(q.method))return json({ok:false,error:'Unsupported action.'},400);
    const input=q.data&&typeof q.data==='object'&&!Array.isArray(q.data)?{...q.data}:{};
    const remembered=q.method==='resume'||input.remembered===true;
    if(remembered&&q.method!=='login'&&q.method!=='ping'){
      const token=readCookie(request);
      if(!token)return json({ok:false,error:'NO_REMEMBERED_SESSION'},200,expiredCookie);
      input.token=token;input.remembered=true;
    }
    if(q.method==='logout'&&remembered)clearCookieOnError=true;
    const res=await fetch(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({v:'JC_PILOT_1',secret:env.JC_PILOT_SECRET,method:q.method,data:input}),redirect:'follow'});
    if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))return json({ok:false,error:'Apps Script did not return JSON. Check deployment access and version.'},502,clearCookieOnError?expiredCookie:'');
    const data=await res.json();
    if(q.method==='login'&&data.ok){
      if(input.remember===true){
        if(!tokenValid(data.result?.token)||data.result?.remembered!==true)return json({ok:false,error:'Remembered login not enabled on backend.'},502);
        const token=data.result.token;delete data.result.token;
        return json(data,200,COOKIE+'='+token+COOKIE_FLAGS+'; Max-Age='+TTL);
      }
      return json(data,200,expiredCookie);
    }
    if(q.method==='resume'&&data.ok&&data.result){delete data.result.token;data.result.remembered=true;}
    if(clearCookieOnError||(remembered&&data.error==='SESSION_EXPIRED'))return json(data,200,expiredCookie);
    return json(data);
  }catch(e){return json({ok:false,error:'Connection not confirmed. Check the conversation before retrying.'},502,clearCookieOnError?expiredCookie:'')}
}};
