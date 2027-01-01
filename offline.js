// -*- mode: js; js-indent-level: 2 -*-
// Copyright (c) 2027 by zrajm. License: GPLv2.
//
// Service worker: Network first, falling back to cache when offline. API calls
// are never cached (notes are stored in IndexedDB).
//
// There is no file list. Everything fetched through the worker is cached, and
// the page sends a message listing what it loaded (for files which were loaded
// before the worker took over).

const CACHE = 'nimnote'
const API = new URL('api/', registration.scope).href

/** Functions ****************************************************************/

// True for files belonging to the app (but not API calls).
function isAppFile(url) {
  return url.startsWith(registration.scope) && !url.startsWith(API)
}

// Add files to cache. Failures (e.g. when offline) keep any old copy.
async function addFiles(files) {
  const cache = await caches.open(CACHE)
  await Promise.allSettled(files
    .map(x => new URL(x, registration.scope).href)
    .filter(isAppFile)
    .map(x => cache.add(new Request(x, { cache: 'no-cache' }))))
}

async function respond(request) {
  const isPage = request.mode === 'navigate'
  const cache = await caches.open(CACHE)
  try {
    const reply = await fetch(request, { cache: 'no-cache' })
    if (reply.ok && !reply.redirected) {       // ignore '?id=' for pages
      const key = isPage ? request.url.split('?')[0] : request
      await cache.put(key, reply.clone()).catch(console.warn)
    }
    return reply
  } catch (err) {
    const hit = await cache.match(request, { ignoreSearch: isPage })
    if (hit) { return hit }
    throw err
  }
}

/** Main *********************************************************************/

addEventListener('install', () => skipWaiting())
addEventListener('activate', e => { e.waitUntil(clients.claim()) })
addEventListener('message', e => { e.waitUntil(addFiles(e.data)) })
addEventListener('fetch', e => {
  if (e.request.method === 'GET' && isAppFile(e.request.url)) {
    e.respondWith(respond(e.request))
  }
})

//EOF
