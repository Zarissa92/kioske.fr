const CACHE_VERSION = 'kioske-dev'; // remplacé au build par une empreinte du contenu (kioske/construction.py)
const ASSETS_TO_CACHE = [
  '/',
  '/site/',
  '/site/index.html',
  '/rss.html',
  '/hors-ligne.html',        // page montrée sans réseau quand la page demandée n'est pas en cache
  '/menu/',                  // Menu : disponible hors ligne dès l'installation
  '/menu/parametres/',       // page Paramètres
  '/theme.js',
  '/entree.js',              // page d'entrée : son script envoie au KiosKe, aussi hors ligne
  '/pluie.js',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/preview.png',
  '/manifest.json',
  '/icon-96.png',
  '/icon-128.png',
  '/icon-192.png',
  '/icon-256.png',
  '/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE).catch(() => {
        // Si certains assets ne peuvent pas être cachés, continuer quand même
        return Promise.resolve();
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_VERSION) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Sans réseau : la copie en cache, sinon, pour une page (navigation), la page « Hors ligne ».
const PAGE_HORS_LIGNE = '/hors-ligne.html';
function repliHorsLigne(request) {
  return caches.match(request).then((copie) => {
    if (copie) return copie;
    if (request.mode === 'navigate' || request.destination === 'document') return caches.match(PAGE_HORS_LIGNE);
    return Response.error();
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Ne cacher que les requêtes GET
  if (event.request.method !== 'GET') {
    return;
  }

  // Fichiers d'autres sites (images des sources) : le navigateur les gère, pas le service worker
  if (url.origin !== self.location.origin) {
    return;
  }

  // Pages HTML et articles : network-first (chercher le frais en priorité)
  // theme.js : son code change avec les réglages de la page (galeries, mode sobre) ; une copie ancienne
  // en cache ferait réapparaître ce que le visiteur a masqué (seul Ctrl+Maj+R la remplaçait).
  // articles-index.json (recherche, favoris) et robots.txt changent à chaque build sans que la version du
  // cache change : en cache-first, ils resteraient figés (nouveaux articles absents de la recherche).
  // Feuilles de thème (style_<thème>.css) : le nom ne change pas quand le contenu change ; en cache-first,
  // une ancienne couleur restait affichée tant que le service worker n'était pas remplacé.
  if (url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.json') ||
      url.pathname.endsWith('.txt') ||
      url.pathname === '/theme.js' ||
      /^\/style[A-Za-z0-9_-]*\.css$/.test(url.pathname) ||
      url.pathname.endsWith('/') ||
      url.pathname.includes('/img/') ||
      url.pathname.includes('/rss.xml') ||
      url.pathname.endsWith('.xml')) {
    // cache: 'no-cache' : le navigateur revérifie auprès du serveur au lieu de répondre avec sa copie HTTP
    // (sinon une page peut rester ancienne jusqu'à 30 min, et ses nouvelles tuiles n'apparaissent pas).
    // referrer et referrerPolicy recopiés : avec des options, fetch() prend sinon le service worker comme référent,
    // et le journal du serveur montrait « https://kioske.fr/sw.js » à la place de la page qui demandait.
    event.respondWith(
      fetch(event.request, {
        cache: 'no-cache',
        referrer: event.request.referrer,
        referrerPolicy: event.request.referrerPolicy,
      })
        .then((response) => {
          if (response && response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return response;
        })
        .catch(() => repliHorsLigne(event.request))
    );
    return;
  }

  // Assets (CSS, JS, images, fonts, icônes) : cache-first
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return response;
        })
        .catch(() => repliHorsLigne(event.request));
    })
  );
});
