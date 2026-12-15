
// ============================================
// JACASPAMNET V3.3C
// DIRECT CHAT NOTIFICATION SERVICE WORKER
// ============================================

'use strict';

const APP_NAME = 'JACASPAMNET';

const APP_PATH = '/accounts';

const validId = id =>
  typeof id === 'string' &&
  /^JCP\d{5}$/.test(id);

// ============================================
// INSTALLATION
// ============================================

self.addEventListener('install', event => {

  event.waitUntil(
    self.skipWaiting()
  );

});

// ============================================
// ACTIVATION
// ============================================

self.addEventListener('activate', event => {

  event.waitUntil(
    self.clients.claim()
  );

});

// ============================================
// RECEIVE PUSH NOTIFICATIONS
// ============================================

self.addEventListener('push', event => {

  let payload = {};

  try {

    payload = event.data
      ? event.data.json()
      : {};

  } catch(error) {}

  if(!payload || typeof payload !== 'object'){
    payload = {};
  }

  const type = [
    'message',
    'voice',
    'friend_request'
  ].includes(payload.type)
    ? payload.type
    : 'message';

  let body = 'You have a new message.';

  if(type === 'voice'){

    body = 'You have a new voice message.';

  }

  if(type === 'friend_request'){

    body = 'You have a new friend request.';

  }

  // Keep private account information out
  // of the visible notification.

  const data = { type };

  if(
    validId(payload.peer) &&
    validId(payload.recipient) &&
    payload.peer !== payload.recipient
  ){

    data.peer = payload.peer;

    data.recipient = payload.recipient;

  }

  event.waitUntil(

    self.registration.showNotification(

      APP_NAME,

      {

        body,

        tag: 'jacaspamnet-' + Date.now(),

        timestamp: Date.now(),

        data

      }

    )

  );

});

// ============================================
// OPEN CHAT WHEN NOTIFICATION IS CLICKED
// ============================================

self.addEventListener(
  'notificationclick',
  event => {

    const data = event.notification.data || {};

    event.notification.close();

    event.waitUntil(

      (async () => {

        const target = new URL(
          APP_PATH,
          self.location.origin
        );

        const type = [
          'message',
          'voice',
          'friend_request'
        ].includes(data.type)
          ? data.type
          : 'message';

        const route = { type };

        if(
          validId(data.peer) &&
          validId(data.recipient) &&
          data.peer !== data.recipient
        ){

          route.peer = data.peer;

          route.recipient = data.recipient;

          const params = new URLSearchParams();

          params.set('notification', type);

          params.set('peer', route.peer);

          params.set(
            'recipient',
            route.recipient
          );

          target.hash = params.toString();

        }

        // Find an existing JACASPAMNET window.

        const windows = await self.clients.matchAll({

          type: 'window',

          includeUncontrolled: true

        });

        for(const client of windows){

          const current = new URL(client.url);

          if(
            current.origin !== self.location.origin ||
            current.pathname !== APP_PATH
          ){

            continue;

          }

          // Open the requested chat without
          // reloading the existing application.

          try {

            await client.focus();

            client.postMessage({

              action: 'JC_OPEN_NOTIFICATION',

              ...route

            });

            return;

          } catch(error) {}

        }

        // Open JACASPAMNET if no window exists.

        if(self.clients.openWindow){

          await self.clients.openWindow(
            target.href
          );

        }

      })()

    );

  }
);

// ============================================
// END — JACASPAMNET V3.3C
// ============================================
