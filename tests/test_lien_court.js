// Lien court d'une liste partagée (kioske/js/favoris_partage.js, creerLienCourt) : envoi au serveur seulement sur
// clic, adresse affichée, échec sans effet sur le lien long, résultat ignoré si le choix a changé.
const { attendre, charger, clic, suite } = require('./outils');
const zlib = require('zlib');

const base64Url = (tampon) => tampon.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const injecter = (f) => Object.assign(f, { CompressionStream, DecompressionStream, Blob, Response, TextEncoder, TextDecoder });

// Une liste assez longue pour dépasser 200 caractères (titres longs)
// (titres aléatoires : des titres répétés se compresseraient et le lien resterait court)
const aleatoire = (n) => Array.from({ length: n }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
const longs = {};
for (let i = 0; i < 4; i++) {
  const titre = 'Titre ' + i + ' ' + aleatoire(100);
  longs[`https://exemple.test/${i}`] = { title: titre, titre,
    url: `/articles/${i}/`, lien: `https://exemple.test/${i}`, source: 'Reporterre', date: '2026-11-0' + (i + 1), etiquettes: [] };
}

(async () => {
  const t = suite('Lien court pour une liste partagée');
  const appels = [];
  const p = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => {
      injecter(f);
      f.localStorage.setItem('kioske_favoris', JSON.stringify(longs));
      f.fetch = async (url, options) => {
        appels.push({ url, corps: JSON.parse(options.body), methode: options.method });
        return { status: 201, ok: true, json: async () => ({ lien: f.location.origin + '/l/abcd2345' }) };
      };
    },
  });
  const { w, d } = p;
  await attendre(300);
  const bouton = (action) => d.querySelector(`#fav-bandeau [data-action="${action}"]`);
  clic(w, bouton('partager'));
  await attendre(30);
  const pseudo = d.querySelector('#fav-bandeau [data-role="pseudo"]');
  pseudo.value = 'Zed';
  t.verif('aucun envoi au serveur avant le clic', appels.length === 0);
  clic(w, bouton('creer-lien'));
  await attendre(300);
  t.verif('un seul envoi, en POST, vers /api/lien', appels.length === 1 && appels[0].url === '/api/lien' && appels[0].methode === 'POST');
  t.verif("l'envoi ne contient que le fragment de la liste (pas d'adresse complète)",
    appels[0] && /^z[A-Za-z0-9_-]+$/.test(appels[0].corps.liste));
  const court = d.querySelector('#fav-bandeau [data-role="lien-court"]');
  t.verif('l’adresse courte est affichée', !!court && court.value === w.location.origin + '/l/abcd2345', court && court.value);
  t.verif('le lien long n’est pas affiché (champ caché seulement)', !d.querySelector('#fav-bandeau input[type="text"][data-role="lien"]'));
  t.verif('pas de bouton « Créer un lien court » (une seule création)', !bouton('lien-court'));
  t.verif('bouton « Copier le lien » sur l’adresse courte', !!bouton('copier-lien-court'));
  t.verif('aucune erreur JavaScript (lien court)', p.erreurs.length === 0, p.erreurs.join(' | '));

  // Échec du serveur : message, pas de lien court, lien long intact
  const p2 = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => {
      injecter(f);
      f.localStorage.setItem('kioske_favoris', JSON.stringify(longs));
      f.fetch = async () => ({ status: 429, ok: false, json: async () => ({ erreur: 'trop' }) });
    },
  });
  await attendre(300);
  clic(p2.w, p2.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  p2.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Zed';
  clic(p2.w, p2.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(300);
  t.verif('échec : message clair', /lien court n’a pas pu être créé/.test(p2.d.querySelector('#fav-bandeau').textContent));
  t.verif('échec : pas de lien court affiché', !p2.d.querySelector('#fav-bandeau [data-role="lien-court"]'));
  t.verif('échec : le lien long reste', !!p2.d.querySelector('#fav-bandeau [data-role="lien"]'));

  // Réponse d'une adresse qui n'a pas la forme attendue : refusée
  const p3 = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => {
      injecter(f);
      f.localStorage.setItem('kioske_favoris', JSON.stringify(longs));
      f.fetch = async () => ({ status: 201, ok: true, json: async () => ({ lien: 'https://exemple.org/l/abcd2345' }) });
    },
  });
  await attendre(300);
  clic(p3.w, p3.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  p3.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Zed';
  clic(p3.w, p3.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(300);
  t.verif('adresse hors du site refusée', !p3.d.querySelector('#fav-bandeau [data-role="lien-court"]'));

  t.fin();
})();
