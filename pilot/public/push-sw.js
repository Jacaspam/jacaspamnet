
'use strict';

// JACASPAMNET V3.2
// Push Notification Service Worker

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

// Receive push notifications

self.addEventListener('push', event => {

  let data = {};

  try {
    data = event.data?.json() || {};
  } catch (error) {}

  let message = 'You have a new notification.';

  switch (data.type) {

    case 'message':
      message = 'You have a new message.';
      break;

    case 'voice':
      message = 'You have a new voice message.';
      break;

    case 'friend_request':
      message = 'You have a new friend request.';
      break;

  }

  event.waitUntil(
    self.registration.showNotification(
      'JACASPAMNET',
      {
        body: message,
        tag: 'jacaspamnet-' + Date.now(),
        data: {
          url: '/accounts'
        }
      }
    )
  );

});

// Open JACASPAMNET when notification is clicked

self.addEventListener('notificationclick', event => {

  event.notification.close();

  event.waitUntil((async () => {

    const target = new URL(
      '/accounts',
      self.location.origin
    ).href;

    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    for (const client of windows) {

      if (client.url === target && 'focus' in client) {
        return client.focus();
      }

    }

    return self.clients.openWindow(target);

  })());

});

// END — JACASPAMNET V3.2
