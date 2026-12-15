'use strict';
// JACASPAMNET V4.0 — notification display and direct chat routing.
const APP='/accounts';
const validId=id=>typeof id==='string'&&/^JCP\d{5}$/.test(id);
const validType=t=>['message','voice','friend_request'].includes(t);
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{
  let p={};try{p=e.data?.json()||{};}catch(err){}
  const type=validType(p.type)?p.type:'message';
  const data={type};
  if(validId(p.peer)&&validId(p.recipient)&&p.peer!==p.recipient){data.peer=p.peer;data.recipient=p.recipient;}
  const body=type==='voice'?'You have a new voice message.':type==='friend_request'?'You have a new friend request.':'You have a new message.';
  const name=typeof p.senderName==='string'?p.senderName.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,120):'';
  e.waitUntil((async()=>{
    await self.registration.showNotification('JACASPAMNET',{body:name?name+'\n'+body:body,tag:'jacaspamnet-'+Date.now()+'-'+Math.random().toString(36).slice(2),timestamp:Date.now(),data});
    // While closed, signal activity without inventing a numeric unread total.
    // The authenticated app reconciles the exact count on its next refresh.
    if(type!=='friend_request'&&self.navigator.setAppBadge){try{await self.navigator.setAppBadge();}catch(err){}}
  })());
});
self.addEventListener('notificationclick',e=>{
  const d=e.notification.data||{};e.notification.close();
  e.waitUntil((async()=>{
    const target=new URL(APP,self.location.origin);
    const route={type:validType(d.type)?d.type:'message'};
    if(validId(d.peer)&&validId(d.recipient)&&d.peer!==d.recipient){
      route.peer=d.peer;route.recipient=d.recipient;
      target.hash=new URLSearchParams({notification:route.type,peer:route.peer,recipient:route.recipient}).toString();
    }
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for(const client of windows){
      const u=new URL(client.url);
      if(u.origin!==self.location.origin||u.pathname!==APP)continue;
      try{await client.focus();client.postMessage({action:'JC_OPEN_NOTIFICATION',...route});return;}catch(err){}
    }
    if(self.clients.openWindow)await self.clients.openWindow(target.href);
  })());
});
