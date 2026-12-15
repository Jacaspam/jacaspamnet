
// JACASPAMNET V3.2
// Web Push for Cloudflare Workers

const enc = s => new TextEncoder().encode(s);

const b64 = a => btoa(
  String.fromCharCode(...new Uint8Array(a))
).replace(/\+/g,'-')
 .replace(/\//g,'_')
 .replace(/=+$/,'');

function un64(s,n){

  if(
    typeof s!=='string'||
    !/^[A-Za-z0-9_-]+$/.test(s)||
    s.length>100
  ){
    throw Error('Invalid push key.');
  }

  const a=Uint8Array.from(
    atob(
      s.replace(/-/g,'+')
       .replace(/_/g,'/')+
      '='.repeat((4-s.length%4)%4)
    ),
    c=>c.charCodeAt(0)
  );

  if(a.length!==n||b64(a)!==s){
    throw Error('Invalid push key.');
  }

  return a;
}

function cat(...parts){

  const out=new Uint8Array(
    parts.reduce((n,p)=>n+p.length,0)
  );

  let i=0;

  for(const p of parts){
    out.set(p,i);
    i+=p.length;
  }

  return out;
}

// Supported notification services

function endpoint(s){

  if(typeof s!=='string'||s.length>2048){
    throw Error('Invalid push endpoint.');
  }

  const u=new URL(s);
  const h=u.hostname;

  const allowed=
    h==='fcm.googleapis.com'||
    h==='updates.push.services.mozilla.com'||
    h==='web.push.apple.com'||
    h.endsWith('.web.push.apple.com')||
    h.endsWith('.notify.windows.com');

  if(
    !allowed||
    u.protocol!=='https:'||
    u.port||
    u.username||
    u.password||
    u.hash||
    u.pathname==='/'
  ){
    throw Error('Unsupported push service.');
  }

  return u;
}

const actorOK=id=>
  typeof id==='string'&&/^JCP\d{5}$/.test(id);

async function digest(s){

  return b64(
    await crypto.subtle.digest(
      'SHA-256',
      enc(s)
    )
  );

}

// Secure notification configuration

async function config(env){

  const v=JSON.parse(
    env.JC_PUSH_VAPID||'null'
  );

  if(
    !v||
    typeof v.subject!=='string'||
    !/^(https:\/\/|mailto:)/.test(v.subject)
  ){
    throw Error('Push configuration unavailable.');
  }

  const pub=un64(v.publicKey,65);
  const j=v.privateJwk;

  if(
    pub[0]!==4||
    !j||
    j.kty!=='EC'||
    j.crv!=='P-256'||
    b64(pub.slice(1,33))!==j.x||
    b64(pub.slice(33))!==j.y
  ){
    throw Error('Push key mismatch.');
  }

  const signer=await crypto.subtle.importKey(
    'jwk',
    j,
    {
      name:'ECDSA',
      namedCurve:'P-256'
    },
    false,
    ['sign']
  );

  const verifier=await crypto.subtle.importKey(
    'raw',
    pub,
    {
      name:'ECDSA',
      namedCurve:'P-256'
    },
    false,
    ['verify']
  );

  const test=enc('JC push key check');

  const sig=await crypto.subtle.sign(
    {
      name:'ECDSA',
      hash:'SHA-256'
    },
    signer,
    test
  );

  if(!await crypto.subtle.verify(
    {
      name:'ECDSA',
      hash:'SHA-256'
    },
    verifier,
    sig,
    test
  )){
    throw Error('Push key mismatch.');
  }

  return {...v,signer};
}

export async function pushPublic(env){

  return {
    publicKey:(await config(env)).publicKey
  };

}

// Automatic database initialization

async function dbReady(env){

  if(!env.JC_PUSH_DB){
    throw Error('Push database unavailable.');
  }

  const db=env.JC_PUSH_DB;

  await db.batch([

    db.prepare(`
      CREATE TABLE IF NOT EXISTS push_session_links (
        endpoint TEXT PRIMARY KEY,
        session_hash TEXT NOT NULL
      )
    `),

    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_push_session
      ON push_session_links(session_hash)
    `),

    db.prepare(`
      CREATE TABLE IF NOT EXISTS push_events (
        event_id TEXT PRIMARY KEY,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )
    `)

  ]);

  return db;
}

// Register a notification device

export async function pushSubscribe(
  env,actor,session,d
){

  if(!actorOK(actor)){
    throw Error('Invalid account.');
  }

  await config(env);

  const s=d.subscription||{};
  const ep=endpoint(s.endpoint).href;

  const p=s.keys?.p256dh;
  const a=s.keys?.auth;

  const point=un64(p,65);

  un64(a,16);

  if(point[0]!==4){
    throw Error('Invalid device key.');
  }

  await crypto.subtle.importKey(
    'raw',
    point,
    {
      name:'ECDH',
      namedCurve:'P-256'
    },
    false,
    []
  );

  const db=await dbReady(env);
  const hash=await digest(session);

  const out=await db.batch([

    db.prepare(`
      INSERT INTO push_subscriptions
      (endpoint,account_id,p256dh,auth)
      VALUES(?,?,?,?)

      ON CONFLICT(endpoint) DO UPDATE SET
      account_id=excluded.account_id,
      updated_at=CURRENT_TIMESTAMP

      WHERE push_subscriptions.p256dh=excluded.p256dh
      AND push_subscriptions.auth=excluded.auth
    `).bind(ep,actor,p,a),

    db.prepare(`
      INSERT INTO push_session_links
      (endpoint,session_hash)

      SELECT endpoint,?
      FROM push_subscriptions

      WHERE endpoint=?
      AND account_id=?
      AND p256dh=?
      AND auth=?

      ON CONFLICT(endpoint) DO UPDATE SET
      session_hash=excluded.session_hash
    `).bind(hash,ep,actor,p,a),

    db.prepare(`
      DELETE FROM push_subscriptions

      WHERE account_id=?

      AND endpoint NOT IN (
        SELECT endpoint
        FROM push_subscriptions
        WHERE account_id=?
        ORDER BY updated_at DESC,endpoint
        LIMIT 5
      )
    `).bind(actor,actor),

    db.prepare(`
      DELETE FROM push_session_links

      WHERE endpoint NOT IN (
        SELECT endpoint FROM push_subscriptions
      )
    `)

  ]);

  if(
    out[0].meta.changes!==1||
    out[1].meta.changes!==1
  ){
    throw Error('Device subscription conflict.');
  }

  return {success:true};

}

// Disable notifications

export async function pushUnsubscribe(
  env,actor,session,d
){

  const ep=endpoint(d.endpoint).href;
  const db=await dbReady(env);
  const hash=await digest(session);

  await db.batch([

    db.prepare(`
      DELETE FROM push_subscriptions

      WHERE endpoint=?
      AND account_id=?

      AND endpoint IN (
        SELECT endpoint
        FROM push_session_links
        WHERE session_hash=?
      )
    `).bind(ep,actor,hash),

    db.prepare(`
      DELETE FROM push_session_links

      WHERE endpoint=?
      AND session_hash=?

      AND endpoint NOT IN (
        SELECT endpoint FROM push_subscriptions
      )
    `).bind(ep,hash)

  ]);

  return {success:true};

}

// Remove notifications after sign-out

export async function pushRevokeSession(
  env,session
){

  const db=await dbReady(env);
  const hash=await digest(session);

  await db.batch([

    db.prepare(`
      DELETE FROM push_subscriptions

      WHERE endpoint IN (
        SELECT endpoint
        FROM push_session_links
        WHERE session_hash=?
      )
    `).bind(hash),

    db.prepare(`
      DELETE FROM push_session_links
      WHERE session_hash=?
    `).bind(hash)

  ]);

}

// Remove account subscriptions

export async function pushRevokeAccount(
  env,actor
){

  if(!actorOK(actor))return;

  const db=await dbReady(env);

  await db.batch([

    db.prepare(`
      DELETE FROM push_session_links

      WHERE endpoint IN (
        SELECT endpoint
        FROM push_subscriptions
        WHERE account_id=?
      )
    `).bind(actor),

    db.prepare(`
      DELETE FROM push_subscriptions
      WHERE account_id=?
    `).bind(actor)

  ]);

}

// Push notification encryption

async function hkdf(ikm,salt,info,n){

  const key=await crypto.subtle.importKey(
    'raw',
    ikm,
    'HKDF',
    false,
    ['deriveBits']
  );

  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name:'HKDF',
        hash:'SHA-256',
        salt,
        info
      },
      key,
      n*8
    )
  );

}

async function encrypt(row,type){

  const client=un64(row.p256dh,65);
  const auth=un64(row.auth,16);

  const peer=await crypto.subtle.importKey(
    'raw',
    client,
    {
      name:'ECDH',
      namedCurve:'P-256'
    },
    false,
    []
  );

  const keys=await crypto.subtle.generateKey(
    {
      name:'ECDH',
      namedCurve:'P-256'
    },
    true,
    ['deriveBits']
  );

  const server=new Uint8Array(
    await crypto.subtle.exportKey(
      'raw',
      keys.publicKey
    )
  );

  const shared=new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name:'ECDH',
        public:peer
      },
      keys.privateKey,
      256
    )
  );

  const salt=crypto.getRandomValues(
    new Uint8Array(16)
  );

  const ikm=await hkdf(
    shared,
    auth,
    cat(
      enc('WebPush: info\0'),
      client,
      server
    ),
    32
  );

  const cek=await hkdf(
    ikm,
    salt,
    enc('Content-Encoding: aes128gcm\0'),
    16
  );

  const nonce=await hkdf(
    ikm,
    salt,
    enc('Content-Encoding: nonce\0'),
    12
  );

  const key=await crypto.subtle.importKey(
    'raw',
    cek,
    'AES-GCM',
    false,
    ['encrypt']
  );

  const plaintext=cat(
    enc(JSON.stringify({type})),
    new Uint8Array([2])
  );

  const cipher=new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name:'AES-GCM',
        iv:nonce
      },
      key,
      plaintext
    )
  );

  return cat(
    salt,
    new Uint8Array([0,0,16,0,65]),
    server,
    cipher
  );

}

// Deliver notification

async function deliver(v,row,type){

  const ep=endpoint(row.endpoint);

  const jwt=

    b64(enc(JSON.stringify({
      typ:'JWT',
      alg:'ES256'
    })))

    +'.'+

    b64(enc(JSON.stringify({
      aud:ep.origin,
      exp:Math.floor(Date.now()/1000)+3600,
      sub:v.subject
    })));

  const sig=await crypto.subtle.sign(
    {
      name:'ECDSA',
      hash:'SHA-256'
    },
    v.signer,
    enc(jwt)
  );

  const token=jwt+'.'+b64(sig);

  const r=await fetch(ep.href,{

    method:'POST',

    redirect:'error',

    headers:{
      Authorization:
        'vapid t='+token+', k='+v.publicKey,

      'Content-Encoding':'aes128gcm',

      'Content-Type':'application/octet-stream',

      TTL:'120',

      Urgency:'normal'
    },

    body:await encrypt(row,type)

  });

  return r.status;

}

// Send WhatsApp-style notifications

export async function pushNotify(
  env,actor,type,eventId
){

  if(
    !actorOK(actor)||
    ![
      'message',
      'voice',
      'friend_request'
    ].includes(type)
  )return;

  const db=await dbReady(env);

  const {results}=await db.prepare(`

    SELECT s.*

    FROM push_subscriptions s

    JOIN push_session_links l
    ON s.endpoint=l.endpoint

    WHERE s.account_id=?

    AND s.updated_at>=datetime(
      'now','-30 days'
    )

    ORDER BY s.updated_at DESC

    LIMIT 5

  `).bind(actor).all();

  if(!results.length)return;

  const v=await config(env);

  // Prevent repeated notifications

  await db.prepare(`

    DELETE FROM push_events

    WHERE created_at<datetime(
      'now','-30 days'
    )

  `).run();

  const claim=await db.prepare(`

    INSERT OR IGNORE INTO push_events
    (event_id)

    VALUES(?)

  `).bind(
    actor+'|'+type+'|'+eventId
  ).run();

  if(claim.meta.changes!==1)return;

  await Promise.allSettled(

    results.map(async row=>{

      const current=await db.prepare(`

        SELECT account_id
        FROM push_subscriptions
        WHERE endpoint=?

      `).bind(row.endpoint).first();

      if(current?.account_id!==actor)return;

      const status=await deliver(
        v,row,type
      );

      // Remove expired subscriptions

      if(status===404||status===410){

        await db.batch([

          db.prepare(`

            DELETE FROM push_subscriptions

            WHERE endpoint=?
            AND account_id=?
            AND p256dh=?
            AND auth=?

          `).bind(
            row.endpoint,
            actor,
            row.p256dh,
            row.auth
          ),

          db.prepare(`

            DELETE FROM push_session_links

            WHERE endpoint=?

            AND endpoint NOT IN (
              SELECT endpoint
              FROM push_subscriptions
            )

          `).bind(row.endpoint)

        ]);

      }else if(status<200||status>=300){

        console.warn(
          'Push service status',
          status
        );

      }

    })

  );

}

// END — JACASPAMNET V3.2
