'use strict';
const cacheName = 'ielts-practice-1';
const resources = ['./', './index.html', './style.css', './schedule.js', './app.js',
  './data/topics.json', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const urls = resources.map((path) => new URL(path, self.registration.scope).href);
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll(urls.map((url) => new Request(url, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) =>
    key.startsWith('ielts-practice-') && key !== cacheName).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const parsed = new URL(event.request.url);
  parsed.search = '';
  if (!urls.includes(parsed.href)) return;
  event.respondWith(caches.open(cacheName).then(async (cache) =>
    (await cache.match(parsed.href)) || fetch(event.request)));
});
self.addEventListener('message', (event) => {
  if (event.data !== 'CACHE_STATUS' || !event.ports[0]) return;
  event.waitUntil(caches.open(cacheName).then(async (cache) => {
    const entries = await Promise.all(urls.map((url) => cache.match(url)));
    event.ports[0].postMessage({ready: entries.every((entry) => entry?.ok)});
  }).catch(() => event.ports[0].postMessage({ready: false})));
});
