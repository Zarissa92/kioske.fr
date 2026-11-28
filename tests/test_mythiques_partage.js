// « Récupérer » depuis un lien partagé : article du top du jour reçu dans une liste partagée (/menu/favoris/#liste=…,
// où mène aussi un lien court /l/…) ou seul (#etiquettes=…). Le bouton est sur la carte de la liste, dans la carte
// ouverte au clic, et sur la page de l'article (mythiques.js : preparerCartesFavoris, preparerArticle).
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const { BUILD, attendre, charger, clic, suite } = require('./outils');

(async () => {
  const t = suite('Récupérer depuis un lien partagé');
  const dossier = fs.readdirSync(path.join(BUILD, 'articles')).find(n => /^[0-9a-f]{12}-/.test(n));
  const id = dossier.slice(0, 12);
  const base64Url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const maintenant = Date.now();
  // Même format que le site : préfixe « z », deflate-raw, base64url ; l'article est donné par son identifiant court
  const code = 'z' + base64Url(zlib.deflateRawSync(Buffer.from(JSON.stringify(
    { v: 1, p: 'Zed', c: maintenant, x: maintenant + 864e5, f: [[id, '', '', '', '', []]] }), 'utf8')));
  // L'article est dans le top du jour (le build local n'a pas de journal d'accès : top-jour.json simulé)
  const ouvrir = (fichier, adresse) => charger(fichier, adresse.split('#')[0], { avant: (f) => {
    Object.assign(f, { CompressionStream, DecompressionStream, Blob, Response, TextEncoder, TextDecoder });
    const original = f.fetch;
    f.fetch = (a, o) => String(a).startsWith('/top-jour.json')
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ top: [id], types: { [id]: 'lgbtqia' } }) })
      : original(a, o);
    f.history.replaceState(null, '', adresse);
  } });

  // 1. Liste partagée
  const l = ouvrir('menu/favoris/index.html', '/menu/favoris/#liste=' + code);
  await attendre(800);
  const carte = l.d.querySelector('#fav-grille .carte-fav');
  t.verif('liste partagée : la carte de l\'article est là', !!carte);
  const boutonCarte = carte && carte.querySelector(':scope > .bouton-recuperer');
  t.verif('liste partagée : « Récupérer » sur la carte, hors du lien', !!boutonCarte && !boutonCarte.closest('a'));
  clic(l.w, carte.querySelector('a.carte'));
  await attendre(500);
  const ouverte = l.d.querySelector('.carte-ouverte:not([hidden])');
  t.verif('liste partagée : le clic ouvre la carte de l\'article', !!ouverte);
  const boutonOuvert = ouverte && ouverte.querySelector('.bouton-recuperer-article');
  t.verif('liste partagée : « Récupérer » dans la carte ouverte, au-dessus de « Lire sur … »', !!boutonOuvert
    && boutonOuvert.nextElementSibling === ouverte.querySelector('.article-lien').closest('p'));
  t.verif('liste partagée : couleurs du type', !!boutonOuvert && boutonOuvert.dataset.mythique === 'lgbtqia');
  t.verif('liste partagée : aucune erreur JavaScript', l.erreurs.length === 0, l.erreurs.join(' | '));
  l.w.close();

  // 2. Article partagé seul, avec des étiquettes
  const a = ouvrir('articles/' + dossier + '/index.html', '/articles/' + dossier + '/#etiquettes=lgbt');
  await attendre(800);
  t.verif('article partagé : « Récupérer » présent', !!a.d.querySelector('.panel-article .bouton-recuperer-article'));
  t.verif('article partagé : bandeau des étiquettes présent', !!a.d.querySelector('.etiquettes-partagees'));
  t.verif('article partagé : aucune erreur JavaScript', a.erreurs.length === 0, a.erreurs.join(' | '));
  a.w.close();
  t.fin();
})();
