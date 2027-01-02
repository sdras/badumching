// Shows push notifications, and opens the app on the matching screen when one is tapped. It caches nothing.
self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('push', (event) => {
  const { title = 'badumching', body = '', tag, url = '/' } = event.data ? event.data.json() : {}
  // Keep to 2 actions to respect desktop Chromium's Notification.maxActions = 2; tapping opens NudgeSheet with full refocus options.
  const actions = url.includes('nudge=') ? [{ action: 'done', title: 'Done' }, { action: 'snooze', title: 'In 30 min' }] : []
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, data: { url }, actions, icon: '/icons/icon-192.png' }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data.url, self.location.origin)
  if (event.action) url.searchParams.set('do', event.action)
  event.waitUntil(self.clients.openWindow(url.href))
})
