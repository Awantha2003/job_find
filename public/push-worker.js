self.addEventListener('push', event => {
  const job = event.data?.json() || {};
  event.waitUntil(self.registration.showNotification(job.title || 'New opportunity', {
    body: job.body || 'Open Firststep to view your matches.',
    icon: '/app-192.png', tag: job.id, data: {url:job.url},
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  let url = self.location.origin;
  try {
    const target = new URL(event.notification.data?.url);
    if (target.protocol === 'https:' && !target.username && !target.password) url = target.href;
  } catch { /* Open Explore when the job link is unavailable. */ }
  event.waitUntil(clients.openWindow(url));
});
