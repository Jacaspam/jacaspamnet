
// ============================================
// JACASPAMNET V4.0
// PUSH NOTIFICATIONS + SESSION PROTECTION
// ============================================

import {
  pushPublic,
  pushSubscribe,
  pushUnsubscribe,
  pushNotify,
  pushRevokeSession,
  pushRevokeAccount
} from './push.mjs';

const API='https://script.google.com/macros/s/AKfycbyJMuTH2XjztpygLK8cjGQeYKDu5pdS557mzzrGDHDE2MEJrbcO3O2kIp7j2D5nduEu/exec';

const methods=new Set([
  'ping',
  'login',
  'poll',
  'send',
  'read',
  'audio',
  'loadAudio',
  'logout',
  'deleteMessage',
  'clearChat',
  'resume'
]);

const v3Methods=new Set([
  'v3RegisterCode',
  'v3ResetCode',
  'v3Register',
  'v3Reset',
  'v3Login',
  'v3Salt'
]);

const V31=new Set([
  'v31Login',
  'v31Logout',
  'v31Home',
  'v31Search',
  'v31Request',
  'v31Respond',
  'v31Chat',
  'v31Send',
  'v31Read',
  'v31Clear',
  'v31Delete',
  'v31Voice',
  'v31LoadVoice',
  'v31Block',
  'v31Unblock',
  'v31PushPublic',
  'v31PushSubscribe',
  'v31PushUnsubscribe'
]);

const PUSH_METHODS=new Set([
  'v31PushPublic',
  'v31PushSubscribe',
  'v31PushUnsubscribe'
]);

// ============================================
// PUSH ACTIVATION
// ============================================

function pushEnabled(env){

  return env.JC_PUSH_ENABLED==='true'
    && !!env.JC_PUSH_DB
    && !!env.JC_PUSH_VAPID;

}

function background(ctx,task){

  ctx.waitUntil(

    Promise.resolve()

      .then(task)

      .catch(()=>{

        console.warn(
          'Background notification action not confirmed.'
        );

      })

  );

}

// ============================================
// NOTIFICATION SESSION CLEANUP
// ============================================

async function safeRevokeSession(env,session){

  if(!session||!env.JC_PUSH_DB)return;

  try{

    await pushRevokeSession(
      env,
      session
    );

  }catch(e){

    console.warn(
      'Notification session cleanup not confirmed.'
    );

  }

}

async function safeRevokeAccount(env,id){

  if(!env.JC_PUSH_DB)return;

  try{

    await pushRevokeAccount(
      env,
      id
    );

  }catch(e){

    console.warn(
      'Notification account cleanup not confirmed.'
    );

  }

}

// ============================================
// PASSWORD SECURITY
// ============================================

function checkHash(d){

  if(

    typeof d.hash!=='string'||

    !/^[a-f0-9]{64}$/.test(d.hash)

  ){

    throw Error(
      'Invalid password request. Refresh the account page.'
    );

  }

  return d.hash;

}

// ============================================
// EMAIL VERIFICATION
// ============================================

function otp8(){

  let n;

  do{

    n=crypto.getRandomValues(
      new Uint32Array(1)
    )[0];

  }while(n>=4200000000);

  return String(
    n%100000000
  ).padStart(8,'0');

}

// ============================================
// GOOGLE APPS SCRIPT CONNECTION
// ============================================

async function v3Up(env,method,data){

  const res=await fetch(API,{

    method:'POST',

    headers:{

      'Content-Type':'text/plain;charset=UTF-8'

    },

    body:JSON.stringify({

      v:'JC_PILOT_1',

      secret:env.JC_PILOT_SECRET,

      method,

      data

    }),

    redirect:'follow'

  });

  if(

    !res.ok||

    !res.headers.get('content-type')
      ?.includes('application/json')

  ){

    throw Error(
      'Account backend unavailable.'
    );

  }

  const j=await res.json();

  if(!j.ok){

    throw Error(
      j.error||'Account request failed.'
    );

  }

  return j.result;

}

// ============================================
// ACCOUNT REGISTRATION AND RECOVERY
// ============================================

async function v3Handle(env,method,d){

  try{

    if(

      method==='v3RegisterCode'||

      method==='v3ResetCode'

    ){

      return json({

        ok:true,

        result:await v3Up(
          env,
          method,
          {
            email:d.email,
            otp:otp8()
          }
        )

      });

    }

    if(method==='v3Salt'){

      return json({

        ok:true,

        result:await v3Up(
          env,
          method,
          {
            id:d.id
          }
        )

      });

    }

    if(method==='v3Login'){

      return json({

        ok:true,

        result:await v3Up(
          env,
          method,
          {
            id:d.id,
            hash:checkHash(d)
          }
        )

      });

    }

    if(

      typeof d.salt!=='string'||

      !/^[a-f0-9]{32}$/.test(d.salt)

    ){

      throw Error(
        'Invalid password request. Refresh the account page.'
      );

    }

    const result=await v3Up(

      env,

      method,

      {

        email:d.email,

        code:d.code,

        name:d.name,

        country:d.country,

        language:d.language,

        salt:d.salt,

        hash:checkHash(d)

      }

    );

    // Revoke subscriptions after password reset.

    if(

      method==='v3Reset'&&

      result?.id

    ){

      await safeRevokeAccount(
        env,
        result.id
      );

    }

    return json({

      ok:true,

      result

    });

  }catch(e){

    return json({

      ok:false,

      error:String(
        e.message||'Account request failed.'
      ).slice(0,180)

    });

  }

}

// ============================================
// ACCOUNT SESSION COOKIE
// ============================================

const NEW_COOKIE='__Host-jc31_session';

const newFlags=
  '; Path=/; Secure; HttpOnly; SameSite=Strict';

function newCookie(req){

  const t=(req.headers.get('Cookie')||'')

    .split(';')

    .map(x=>x.trim())

    .find(
      x=>x.startsWith(NEW_COOKIE+'=')
    )

    ?.slice(NEW_COOKIE.length+1)||'';

  return /^[a-f0-9]{64}$/.test(t)?t:'';

}

// ============================================
// SECURE PUSH SUBSCRIPTIONS
// ============================================

async function handlePush(
  env,
  method,
  d,
  session
){

  if(

    method!=='v31PushUnsubscribe'&&

    !pushEnabled(env)

  ){

    throw Error(
      'Push notifications are not enabled yet.'
    );

  }

  if(

    typeof d.expectedActor!=='string'||

    !/^JCP\d{5}$/.test(d.expectedActor)

  ){

    throw Error('Invalid account.');

  }

  // Confirm account identity using Apps Script.

  const home=await v3Up(

    env,

    'v31Home',

    {

      session,

      expectedActor:d.expectedActor

    }

  );

  const actor=home?.me?.id;

  if(

    !actor||

    actor!==d.expectedActor

  ){

    throw Error('ACCOUNT_CHANGED');

  }

  if(method==='v31PushPublic'){

    return pushPublic(env);

  }

  // V3.2 FINAL SESSION EXPIRATION PROTECTION

  if(method==='v31PushSubscribe'){

    return pushSubscribe(

      env,

      actor,

      session,

      d,

      Number(home.sessionExpiresAt)

    );

  }

  if(method==='v31PushUnsubscribe'){

    return pushUnsubscribe(

      env,

      actor,

      session,

      d

    );

  }

  throw Error(
    'Unsupported notification action.'
  );

}

// ============================================
// SEND PUSH AFTER MESSAGE IS SAVED
// ============================================

function notifyAfterSave(
  env,
  ctx,
  method,
  d,
  result
){

  if(!pushEnabled(env))return;

  const peer=String(
    d.peer||''
  ).trim().toUpperCase();

  if(!/^JCP\d{5}$/.test(peer))return;

  // The backend has already verified expectedActor against the session.
  // Never use this field before a successful authenticated response.
  const sender=d.expectedActor;
  if(typeof sender!=='string'||!/^JCP\d{5}$/.test(sender)||sender===peer)return;

  // Text and voice notifications

  if(

    (

      method==='v31Send'||

      method==='v31Voice'

    )&&

    result?.saved===true&&

    result.id===d.id&&

    /^[a-f0-9-]{36}$/.test(d.id)

  ){

    const type=

      method==='v31Voice'

        ?'voice'

        :'message';

    background(

      ctx,

      ()=>pushNotify(

        env,

        peer,

        type,

        d.id,
        sender,
        result.senderName

      )

    );

  }

  // Friend request notifications

  if(

    method==='v31Request'&&

    result?.success===true

  ){

    background(

      ctx,

      ()=>pushNotify(

        env,

        peer,

        'friend_request',

        crypto.randomUUID(),
        sender,
        result.senderName

      )

    );

  }

}

// ============================================
// ACCOUNT AND MESSAGING HANDLER
// ============================================

async function v31Handle(
  request,
  env,
  ctx,
  method,
  d
){

  let session='';

  try{

    // Account login

    if(method==='v31Login'){

      const oldSession=newCookie(request);

      session=Array.from(

        crypto.getRandomValues(
          new Uint8Array(32)
        ),

        x=>x.toString(16).padStart(2,'0')

      ).join('');

      const remember=d.remember===true;

      const result=await v3Up(

        env,

        method,

        {

          id:d.id,

          hash:checkHash(d),

          remember,

          session

        }

      );

      if(oldSession){

        await safeRevokeSession(

          env,

          oldSession

        );

      }

      return json(

        {

          ok:true,

          result

        },

        200,

        NEW_COOKIE+'='+session+

        newFlags+

        (

          remember

            ?'; Max-Age=2592000'

            :''

        )

      );

    }

    session=newCookie(request);

    if(!session){

      return json({

        ok:false,

        error:'SESSION_EXPIRED'

      });

    }

    // Push notification controls

    if(PUSH_METHODS.has(method)){

      const result=await handlePush(

        env,

        method,

        d,

        session

      );

      return json({

        ok:true,

        result

      });

    }

    // Existing messaging system

    const result=await v3Up(

      env,

      method,

      {

        ...d,

        session

      }

    );

    // Revoke notifications when user signs out.

    if(

      method==='v31Logout'&&

      result?.success===true

    ){

      await safeRevokeSession(

        env,

        session

      );

    }

    // Notify only after successful backend response.

    notifyAfterSave(

      env,

      ctx,

      method,

      d,

      result

    );

    return json(

      {

        ok:true,

        result

      },

      200,

      method==='v31Logout'

        ?NEW_COOKIE+'='+newFlags+'; Max-Age=0'

        :''

    );

  }catch(e){

    const error=String(

      e.message||'Request not confirmed.'

    ).slice(0,180);

    if(

      error==='SESSION_EXPIRED'&&

      session

    ){

      await safeRevokeSession(

        env,

        session

      );

    }

    return json(

      {

        ok:false,

        error

      },

      200,

      ''

    );

  }

}

// ============================================
// LEGACY ACCOUNT SUPPORT
// ============================================

const COOKIE='__Host-jc_pilot_session';

const COOKIE_FLAGS=

  '; Path=/; Secure; HttpOnly; SameSite=Strict';

const TTL=30*86400;

const tokenValid=t=>

  typeof t==='string'&&

  /^[a-fA-F0-9-]{72}$/.test(t);

const readCookie=request=>{

  const m=(request.headers.get('Cookie')||'')

    .split(';')

    .map(v=>v.trim())

    .find(

      v=>v.startsWith(COOKIE+'=')

    );

  const t=m?.slice(

    COOKIE.length+1

  );

  return tokenValid(t)?t:'';

};

const expiredCookie=

  COOKIE+'='+COOKIE_FLAGS+'; Max-Age=0';

// ============================================
// SECURE JSON RESPONSE
// ============================================

const json=(body,status=200,cookie='')=>

  new Response(

    JSON.stringify(body),

    {

      status,

      headers:{

        'Content-Type':'application/json',

        'Cache-Control':'no-store',

        'X-Content-Type-Options':'nosniff',

        ...(cookie?{'Set-Cookie':cookie}:{})

      }

    }

  );

// ============================================
// CLOUDFLARE WORKER
// ============================================

export default {

  async fetch(request,env,ctx){

    const u=new URL(request.url);

    // ========================================
    // SERVE EXISTING APPLICATION FILES
    // ========================================

    if(u.pathname!=='/api'){

      const clean=new Headers(

        request.headers

      );

      clean.delete('If-None-Match');

      clean.delete('If-Modified-Since');

      const res=await env.ASSETS.fetch(

        new Request(

          request,

          {headers:clean}

        )

      );

      const headers=new Headers(

        res.headers

      );

      headers.set(

        'Content-Security-Policy',

        "default-src 'self'; "+

        "script-src 'self'; "+

        "style-src 'self'; "+

        "media-src 'self' blob:; "+

        "connect-src 'self'; "+

        "worker-src 'self'; "+

        "img-src 'self' data:; "+

        "frame-ancestors 'none'; "+

        "base-uri 'none'; "+

        "form-action 'none'; "+

        "object-src 'none'"

      );

      headers.set(

        'Cache-Control',

        'no-store, max-age=0, must-revalidate'

      );

      headers.delete('ETag');

      headers.delete('Last-Modified');

      headers.set(

        'Permissions-Policy',

        'microphone=(self), camera=()'

      );

      headers.set(

        'Referrer-Policy',

        'no-referrer'

      );

      headers.set(

        'X-Content-Type-Options',

        'nosniff'

      );

      return new Response(

        res.body,

        {

          status:res.status,

          headers

        }

      );

    }

    // ========================================
    // API REQUEST SECURITY
    // ========================================

    if(

      request.method!=='POST'||

      request.headers.get('Origin')!==u.origin||

      !request.headers.get('Content-Type')

        ?.startsWith('application/json')

    ){

      return json(

        {

          ok:false,

          error:'Request denied.'

        },

        403

      );

    }

    if(

      !/^[a-f0-9]{64}$/i.test(

        env.JC_PILOT_SECRET||''

      )

    ){

      return json(

        {

          ok:false,

          error:'Hosting secret not configured.'

        },

        503

      );

    }

    let clearCookieOnError=false;

    try{

      // Request size protection

      const len=Number(

        request.headers.get('Content-Length')||0

      );

      if(len>14000000){

        return json(

          {

            ok:false,

            error:'Request too large.'

          },

          413

        );

      }

      const reader=request.body.getReader();

      let count=0;

      const chunks=[];

      while(true){

        const {

          done,

          value

        }=await reader.read();

        if(done)break;

        count+=value.length;

        if(count>14000000){

          await reader.cancel();

          return json(

            {

              ok:false,

              error:'Request too large.'

            },

            413

          );

        }

        chunks.push(value);

      }

      const bytes=new Uint8Array(count);

      let pos=0;

      for(const c of chunks){

        bytes.set(c,pos);

        pos+=c.length;

      }

      const q=JSON.parse(

        new TextDecoder().decode(bytes)

      );

      // ======================================
      // NEW ACCOUNT SYSTEM
      // ======================================

      if(q&&V31.has(q.method)){

        return await v31Handle(

          request,

          env,

          ctx,

          q.method,

          q.data&&

          typeof q.data==='object'&&

          !Array.isArray(q.data)

            ?q.data

            :{}

        );

      }

      // ======================================
      // ACCOUNT REGISTRATION
      // ======================================

      if(q&&v3Methods.has(q.method)){

        return await v3Handle(

          env,

          q.method,

          q.data&&

          typeof q.data==='object'

            ?q.data

            :{}

        );

      }

      // ======================================
      // LEGACY ACCOUNT SYSTEM
      // ======================================

      if(!q||!methods.has(q.method)){

        return json(

          {

            ok:false,

            error:'Unsupported action.'

          },

          400

        );

      }

      const input=

        q.data&&

        typeof q.data==='object'&&

        !Array.isArray(q.data)

          ?{...q.data}

          :{};

      const remembered=

        q.method==='resume'||

        input.remembered===true;

      if(

        remembered&&

        q.method!=='login'&&

        q.method!=='ping'

      ){

        const token=readCookie(request);

        if(!token){

          return json(

            {

              ok:false,

              error:'NO_REMEMBERED_SESSION'

            },

            200,

            expiredCookie

          );

        }

        input.token=token;

        input.remembered=true;

      }

      if(

        q.method==='logout'&&

        remembered

      ){

        clearCookieOnError=true;

      }

      const res=await fetch(API,{

        method:'POST',

        headers:{

          'Content-Type':'text/plain;charset=UTF-8'

        },

        body:JSON.stringify({

          v:'JC_PILOT_1',

          secret:env.JC_PILOT_SECRET,

          method:q.method,

          data:input

        }),

        redirect:'follow'

      });

      if(

        !res.ok||

        !res.headers.get('content-type')

          ?.includes('application/json')

      ){

        return json(

          {

            ok:false,

            error:'Apps Script did not return JSON. Check deployment access and version.'

          },

          502,

          clearCookieOnError

            ?expiredCookie

            :''

        );

      }

      const data=await res.json();

      // Legacy remembered login

      if(q.method==='login'&&data.ok){

        if(input.remember===true){

          if(

            !tokenValid(data.result?.token)||

            data.result?.remembered!==true

          ){

            return json(

              {

                ok:false,

                error:'Remembered login not enabled on backend.'

              },

              502

            );

          }

          const token=data.result.token;

          delete data.result.token;

          return json(

            data,

            200,

            COOKIE+'='+token+

            COOKIE_FLAGS+

            '; Max-Age='+TTL

          );

        }

        return json(

          data,

          200,

          expiredCookie

        );

      }

      if(

        q.method==='resume'&&

        data.ok&&

        data.result

      ){

        delete data.result.token;

        data.result.remembered=true;

      }

      if(

        clearCookieOnError||

        (

          remembered&&

          data.error==='SESSION_EXPIRED'

        )

      ){

        return json(

          data,

          200,

          expiredCookie

        );

      }

      return json(data);

    }catch(e){

      return json(

        {

          ok:false,

          error:'Connection not confirmed. Check the conversation before retrying.'

        },

        502,

        clearCookieOnError

          ?expiredCookie

          :''

      );

    }

  }

};

// ============================================
// END — JACASPAMNET V4.0
// ============================================
