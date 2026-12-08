const CACHE_VERSION = 'kioske-dev'; // remplacé au build par une empreinte du contenu (kioske/construction.py)
// Pages et données visitées (réseau d'abord) : un cache à part, limité à PAGES_MAX entrées. Sans limite, chaque
// article ouvert s'y ajoutait jusqu'au prochain changement de version (des centaines de pages chez un lecteur assidu).
const CACHE_PAGES = CACHE_VERSION + '-pages';
const PAGES_MAX = 150;
const ASSETS_TO_CACHE = [
  '/',
  '/site/',
  '/site/index.html',
  '/rss.html',
  '/hors-ligne.html',        // page montrée sans réseau quand la page demandée n'est pas en cache
  '/menu/',                  // Menu : disponible hors ligne dès l'installation
  '/menu/parametres/',       // page Paramètres
  '/menu/fonctionnement/',   // « Comment ça marche ? » : l'aide se lit aussi sans réseau (lien du pied de page)
  '/theme.js',               // nom fixe : pour les pages hors ligne enregistrées avant le 2026-11-30
  // FICHIERS_VERSIONNES : remplacé au build par la feuille commune, le script des thèmes et le bundle (noms à empreinte)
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
          if (cacheName !== CACHE_VERSION && cacheName !== CACHE_PAGES) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      // Préchargement des navigations : le navigateur demande la page au serveur pendant que le service worker
      // démarre, au lieu d'attendre qu'il soit prêt pour lancer fetch() (gagne ce temps de démarrage à chaque page).
      // Absent de certains navigateurs (Firefox, Safari) : la page est alors demandée par fetch(), comme avant.
      if (self.registration.navigationPreload) return self.registration.navigationPreload.enable();
    })
  );
  self.clients.claim();
});

// Sans réseau : la copie en cache, sinon, pour une page (navigation), la page « Hors ligne ».
// Le cache des pages d'abord : il a la copie la plus récente (celle de l'installation peut dater de plusieurs jours).
const PAGE_HORS_LIGNE = '/hors-ligne.html';
function repliHorsLigne(request) {
  return caches.open(CACHE_PAGES)
    .then(cache => cache.match(request))
    .then(copie => copie || caches.match(request))
    .then((copie) => {
      if (copie) return copie;
      // Mon KiosKe (/site/?vue=mon-kioske) est la page de l'accueil : sans copie à lui, celle de l'accueil convient
      if (new URL(request.url).pathname === '/site/') return caches.match('/site/').then(accueil => accueil || caches.match(PAGE_HORS_LIGNE));
      if (request.mode === 'navigate' || request.destination === 'document') return caches.match(PAGE_HORS_LIGNE);
      return Response.error();
    });
}

// Garde une copie d'une page ou d'une donnée, puis retire les plus anciennes au-delà de PAGES_MAX. Les clés
// d'un cache sont rendues dans l'ordre d'ajout : les premières sont les plus anciennes.
function garderPage(request, reponse) {
  return caches.open(CACHE_PAGES)
    .then(cache => cache.put(request, reponse).then(() => cache.keys())
      .then(cles => Promise.all(cles.slice(0, Math.max(0, cles.length - PAGES_MAX)).map(cle => cache.delete(cle)))))
    .catch(() => {});   // quota dépassé, navigation privée : la page s'affiche quand même, sans copie
}

// Pages, données et fichiers à nom fixe : réseau d'abord, copie en cache pour le hors-ligne.
// Navigation : la réponse préchargée (navigationPreload) si le navigateur en a une, sinon fetch().
function reseauDAbord(event) {
  const request = event.request;
  // cache: 'no-cache' : le navigateur revérifie auprès du serveur au lieu de répondre avec sa copie HTTP
  // (sinon une page peut rester ancienne jusqu'à 30 min, et ses nouvelles tuiles n'apparaissent pas).
  // referrer et referrerPolicy recopiés : avec des options, fetch() prend sinon le service worker comme référent,
  // et le journal du serveur montrait « https://kioske.fr/sw.js » à la place de la page qui demandait.
  const telecharger = () => fetch(request, {
    cache: 'no-cache',
    referrer: request.referrer,
    referrerPolicy: request.referrerPolicy,
  });
  const reponse = request.mode === 'navigate' && event.preloadResponse
    ? Promise.resolve(event.preloadResponse).then(prechargee => prechargee || telecharger())
    : telecharger();
  return reponse
    .then((response) => {
      if (response && response.status === 200) {
        event.waitUntil(garderPage(request, response.clone()));
      }
      return response;
    })
    .catch(() => repliHorsLigne(request));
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

  // Images du site (cartes de partage, img/) : le navigateur les gère avec son propre cache (nginx : 30 jours).
  // Avant le 2026-11-30, elles passaient par « réseau d'abord » en cache: 'no-cache' : chaque image était
  // revérifiée auprès du serveur à chaque page (un aller-retour par carte), et toutes s'ajoutaient au cache du
  // service worker sans limite (environ 150 Ko par carte).
  if (url.pathname.startsWith('/img/')) {
    return;
  }

  // Pages HTML et articles : network-first (chercher le frais en priorité). Toute navigation y passe (même une
  // adresse sans extension connue), pour profiter du préchargement et ne jamais servir une page périmée.
  // theme.js : son code change avec les réglages de la page (galeries, mode sobre) ; une copie ancienne
  // en cache ferait réapparaître ce que le visiteur a masqué (seul Ctrl+Maj+R la remplaçait).
  // articles-index.json (recherche, favoris) et robots.txt changent à chaque build sans que la version du
  // cache change : en cache-first, ils resteraient figés (nouveaux articles absents de la recherche).
  // Feuilles de thème (style_<thème>.css) : le nom ne change pas quand le contenu change ; en cache-first,
  // une ancienne couleur restait affichée tant que le service worker n'était pas remplacé.
  if (event.request.mode === 'navigate' ||
      url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.json') ||
      url.pathname.endsWith('.txt') ||
      url.pathname === '/theme.js' ||
      /^\/style[A-Za-z0-9_-]*\.css$/.test(url.pathname) ||
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('.xml')) {
    event.respondWith(reseauDAbord(event));
    return;
  }

  // Fichiers à nom fixe ou à empreinte (feuille commune /css/, scripts /js/, polices, icônes) : cache-first.
  // Un fichier à empreinte ne change jamais sous le même nom : sa copie en cache est toujours bonne.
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
