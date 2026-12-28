const CACHE_NAME = 'geoinformatics-shell-v9';
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/assets/logo.jpg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html')));
    return;
  }
  if (url.pathname.startsWith('/assets/') || /\.(?:js|css|woff2?)$/.test(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
      return response;
    })));
  }
});

// Device payloads have no actor ID. Only label exact technical aliases in
// generated actor positions; never replace words in user comments or titles.
function deviceMessage(payload) {
  const text = payload.bodyAr;
  if (typeof text !== 'string' || !text) return 'لديك تحديث جديد. اضغط لعرض التفاصيل.';
  const label = name => /^(?:الأدمن|الادمن|مدير النظام|admin|sys[-_]admin|system admin(?:istrator)?|platform administrator|platform\.admin@geoinformatics\.invalid)$/i.test(name.trim())
    ? 'إدارة المنصة' : name;
  const route = payload.actionUrl?.split(':')[0];
  if (payload.notificationId?.startsWith('ceo_activity_')) {
    const parts = text.split(' · ');
    if (parts.length > 1) {
      if (route === 'notification') parts[0] = label(parts[0]);
      if (['tasks_team', 'leaves_dual_approval', 'kpi_team', 'pm_room'].includes(route)) {
        parts[parts.length - 1] = label(parts[parts.length - 1]);
      }
    }
    return parts.join(' · ');
  }
  if (route === 'task' && payload.notificationId?.startsWith('comment_')) {
    const end = text.indexOf(' أضاف تعليقًا على المهمة «');
    if (end > 0) return label(text.slice(0, end)) + text.slice(end);
  }
  if (route === 'task' && payload.titleAr?.startsWith('تحديث مهمة · ')) {
    const marker = ` إلى ${payload.titleAr.slice('تحديث مهمة · '.length)} بواسطة `;
    const prefix = text.indexOf(marker);
    const start = prefix + marker.length;
    const end = text.indexOf('. الأولوية: ', start);
    if (prefix > 0 && end > start) {
      return text.slice(0, start) + label(text.slice(start, end)) + text.slice(end);
    }
  }
  return text;
}

self.addEventListener('push', (event) => {
  const payload = event.data ? event.data.json() : {};
  const title = payload.titleAr || 'إشعار جديد من جيوإنفورماتكس';
  const body = deviceMessage(payload);
  const legacyCover = payload.title === 'Leave Cover Assignment' || payload.titleAr === 'تكليف بتغطية مهام زميل';
  const actionUrl = payload.notificationId && (!payload.actionUrl || payload.actionUrl === '/' || legacyCover)
    ? `notification:${payload.notificationId}` : payload.actionUrl || '/';
  event.waitUntil((async () => {
    // Deliver to the device notification centre even when a tab is visible.
    await self.registration.showNotification(title, {
      body,
      icon: '/assets/logo.jpg',
      badge: '/assets/logo.jpg',
      tag: payload.notificationId || `geoinformatics-${Date.now()}`,
      renotify: true,
      silent: false,
      lang: 'ar',
      dir: 'rtl',
      vibrate: [180, 80, 180],
      data: { actionUrl },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const actionUrl = event.notification.data?.actionUrl || '';
  const destination = new URL('/', self.location.origin);
  if (actionUrl) destination.searchParams.set('notification', actionUrl);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => client.url.startsWith(self.location.origin));
    if (existing) {
      await existing.focus();
      existing.postMessage({ type: 'OPEN_NOTIFICATION_ACTION', actionUrl });
      return;
    }
    await self.clients.openWindow(destination.href);
  })());
});
