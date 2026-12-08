// Nouveautés (nouveautes.js) : date de visite (nouvelle visite après 30 min sans activité), galerie « Depuis ta
// visite », points sur les étiquettes des sources, « Tout marquer comme vu », interrupteurs de la page Paramètres,
// bandeau « Reprendre où tu en étais » (favoris pas encore lus, dernière lecture avec l'historique).
const fs = require('fs');
const path = require('path');
const { BUILD, attendre, charger, clic, suite } = require('./outils');

const VISITE = 'kioske_visite';
const lireVisite = (w) => JSON.parse(w.localStorage.getItem(VISITE) || 'null');
const donnees = JSON.parse(fs.readFileSync(path.join(BUILD, 'nouveautes.json'), 'utf8'));
const MIN = 60000;

// Référence : juste avant la moitié la plus récente des arrivées (il y a donc des nouveautés, mais pas toutes)
const minutes = [...new Set(donnees.articles.map(a => a[1]))].sort((a, b) => b - a);
const reference = (minutes[Math.floor(minutes.length / 2)] || minutes[0] || 0) * MIN - 1;
const attendues = donnees.articles.filter(a => a[1] * MIN > reference);
const parSource = new Map();
attendues.forEach(a => parSource.set(donnees.sources[a[2]], (parSource.get(donnees.sources[a[2]]) || 0) + 1));

const accueil = (avant) => charger('site/index.html', '/site/', { avant });
const visite = (w, v) => w.localStorage.setItem(VISITE, JSON.stringify(v));
const favori = (i, ajoute) => [`https://exemple.test/f${i}`,
  { url: `/articles/f${i}/`, title: `Favori ${i}`, source: 'Exemple', date: '01/11/2026', ajoute }];

(async () => {
  const t = suite('Nouveautés et « Reprendre où tu en étais »');
  t.verif('nouveautes.json : des arrivées pour le test', attendues.length > 0, `${attendues.length} sur ${donnees.articles.length}`);
  t.verif('nouveautes.json : de la plus récente à la plus ancienne',
    donnees.articles.every((a, i) => i === 0 || donnees.articles[i - 1][1] >= a[1]));

  // ----- Première visite : la date est notée, rien n'est « nouveau »
  let r = accueil();
  await attendre(150);
  let v = lireVisite(r.w);
  t.verif('première visite : activité notée, sans référence', v && typeof v.activite === 'number' && v.reference === null, JSON.stringify(v));
  t.verif('première visite : pas de galerie ni de point', !r.d.querySelector('.galerie-nouveautes') && !r.d.querySelector('.point-nouveau'));

  // ----- Bienvenue : seulement à la première visite ; la fermer donne une référence, il ne revient plus
  let bienvenue = r.d.querySelector('.bienvenue');
  t.verif('première visite : bandeau de bienvenue', !!bienvenue);
  const lienBienvenue = bienvenue && bienvenue.querySelector('a.lien-aide');
  t.verif('bienvenue : lien vers « Comment ça marche ? »', !!lienBienvenue && lienBienvenue.getAttribute('href') === '/menu/fonctionnement/#ce-quest-kioske',
    lienBienvenue && lienBienvenue.getAttribute('href'));
  t.verif('bienvenue : avant « Les derniers articles »', !!bienvenue &&
    !!(bienvenue.compareDocumentPosition(r.d.querySelector('.galerie-derniers')) & r.w.Node.DOCUMENT_POSITION_FOLLOWING));
  clic(r.w, bienvenue.querySelector('.bienvenue-fermer'));
  await attendre(50);
  t.verif('bienvenue fermé : bandeau retiré, focus sur le contenu', !r.d.querySelector('.bienvenue') && r.d.activeElement === r.d.getElementById('contenu'));
  t.verif('bienvenue fermé : la visite a sa référence', typeof lireVisite(r.w).reference === 'number');
  const apres = lireVisite(r.w);
  r = accueil(w => visite(w, apres));
  await attendre(150);
  t.verif('bienvenue fermé : ne revient pas', !r.d.querySelector('.bienvenue'));
  r = accueil(w => w.localStorage.setItem('kioske-nouveautes', '0'));
  await attendre(150);
  t.verif('nouveautés désactivées : pas de bandeau, rien d\'écrit', !r.d.querySelector('.bienvenue') && lireVisite(r.w) === null);

  // ----- Même visite (activité il y a 5 min) : la référence ne bouge pas
  const maintenant = Date.now();
  r = accueil(w => visite(w, { reference, activite: maintenant - 5 * MIN, sources: {} }));
  await attendre(200);
  v = lireVisite(r.w);
  t.verif('même visite : référence gardée, activité mise à jour', v.reference === reference && v.activite >= maintenant);
  const bloc = r.d.querySelector('.galerie-nouveautes');
  t.verif('galerie « Depuis ta visite » affichée', !!bloc);
  t.verif('galerie placée avant « Les derniers articles »', !!bloc && !!bloc.nextElementSibling &&
    [...r.d.querySelectorAll('main.panel > *')].indexOf(bloc) < [...r.d.querySelectorAll('main.panel > *')].indexOf(r.d.querySelector('.galerie-derniers')));
  const resume = r.d.querySelector('.nouveautes-resume');
  t.verif('résumé : nombre d\'articles arrivés', !!resume && resume.textContent.startsWith(String(attendues.length) + ' nouve'), resume && resume.textContent);
  const cartes = () => [...r.d.querySelectorAll('.galerie-nouveautes .galerie > .galerie-carte-wrapper:not(.galerie-copie)')];
  t.verif('12 cartes tout de suite (ou moins)', cartes().length === Math.min(12, attendues.length), String(cartes().length));
  t.verif('cartes : la plus récente d\'abord, avec son identifiant', cartes()[0] && cartes()[0].dataset.id === attendues[0][0]);
  const galerie = r.d.querySelector('.galerie-nouveautes .galerie');
  galerie.dispatchEvent(new r.w.Event('pointerdown'));
  await attendre(100);
  // Par paquets (galerie.js, PAQUET_CARTES) : le premier geste en ajoute un, les suivants viennent près du bout
  t.verif('premier geste : un paquet de 24 arrivées de plus', cartes().length === Math.min(12 + 24, attendues.length), String(cartes().length));

  // Points sur les étiquettes
  const points = [...r.d.querySelectorAll('.nuage .tag .point-nouveau')];
  const sourcesAvecPoint = points.map(p => p.closest('.tag').dataset.sourceKey);
  const tagsAttendus = [...r.d.querySelectorAll('.nuage .tag[data-source-key]')].filter(tg => parSource.has(tg.dataset.sourceKey));
  t.verif('un point sur chaque source qui a du nouveau, et seulement elles',
    points.length === tagsAttendus.length && sourcesAvecPoint.every(cle => parSource.has(cle)), `${points.length} / ${tagsAttendus.length}`);
  const tag = tagsAttendus[0];
  const texte = tag && tag.querySelector('.point-nouveau-texte');
  t.verif('point : nombre lu par les lecteurs d\'écran', !!texte && texte.textContent.includes(String(parSource.get(tag.dataset.sourceKey))), texte && texte.textContent);
  t.verif('point : caché aux lecteurs d\'écran (le texte suffit)', tag && tag.querySelector('.point-nouveau').getAttribute('aria-hidden') === 'true');

  // Étiquette ouverte : son point s'éteint, et le reste à la visite suivante… de cette même visite
  clic(r.w, tag);
  await attendre(50);
  t.verif('étiquette ouverte : son point s\'éteint', !tag.querySelector('.point-nouveau'));
  v = lireVisite(r.w);
  t.verif('étiquette ouverte : notée dans la visite', typeof v.sources[tag.dataset.sourceKey] === 'number');
  const cleVue = tag.dataset.sourceKey;
  const sources = v.sources;
  r = accueil(w => visite(w, { reference, activite: Date.now() - MIN, sources }));
  await attendre(200);
  const tagRecharge = [...r.d.querySelectorAll('.nuage .tag[data-source-key]')].find(tg => tg.dataset.sourceKey === cleVue);
  t.verif('rechargée dans la même visite : le point reste éteint', !!tagRecharge && !tagRecharge.querySelector('.point-nouveau'));

  // « Tout marquer comme vu »
  const avantClic = Date.now();
  clic(r.w, r.d.querySelector('.nouveautes-vu'));
  await attendre(100);
  v = lireVisite(r.w);
  t.verif('« Tout marquer comme vu » : galerie et points retirés', !r.d.querySelector('.galerie-nouveautes') && !r.d.querySelector('.point-nouveau'));
  t.verif('« Tout marquer comme vu » : référence à maintenant', v.reference >= avantClic);

  // ----- Nouvelle visite (plus de 30 min sans activité) : la fin de la visite d'avant devient la référence
  const fin = maintenant - 2 * 3600 * 1000;
  r = accueil(w => visite(w, { reference: 1, activite: fin, sources: { x: fin } }));
  await attendre(150);
  v = lireVisite(r.w);
  t.verif('nouvelle visite : référence = dernière activité d\'avant', v.reference === fin && Object.keys(v.sources).length === 0, JSON.stringify(v));

  // ----- Désactivées (page Paramètres) : rien d'affiché, rien d'écrit
  r = accueil(w => { w.localStorage.setItem('kioske-nouveautes', '0'); visite(w, { reference, activite: 5, sources: {} }); });
  await attendre(150);
  t.verif('désactivées : pas de galerie ni de point', !r.d.querySelector('.galerie-nouveautes') && !r.d.querySelector('.point-nouveau'));
  t.verif('désactivées : la date de visite n\'avance pas', lireVisite(r.w).activite === 5);
  t.verif('aucune erreur JavaScript (nouveautés)', r.erreurs.length === 0, r.erreurs.join(' | '));

  // ----- « Reprendre où tu en étais »
  r = accueil();
  await attendre(100);
  t.verif('sans favori : pas de bandeau « Reprendre »', !r.d.querySelector('.reprendre'));

  const favs = Object.fromEntries(Array.from({ length: 8 }, (_, i) => favori(i, 1000 + i)));
  r = accueil(w => w.localStorage.setItem('kioske_favoris', JSON.stringify(favs)));
  await attendre(150);
  let titres = [...r.d.querySelectorAll('.reprendre .carte-fav .carte-titre')].map(e => e.textContent);
  t.verif('sans historique : les 6 derniers favoris ajoutés', titres.join(',') === 'Favori 7,Favori 6,Favori 5,Favori 4,Favori 3,Favori 2', titres.join(','));
  t.verif('sans historique : lien pour l\'activer', !!r.d.querySelector('.reprendre-liens a[href="/menu/parametres/"]'));
  t.verif('cartes faites par boiteCarte (.carte-fav > a.carte)', r.d.querySelectorAll('.reprendre .carte-fav > a.carte').length === 6);
  const blocs = [...r.d.querySelectorAll('main.panel > *')];
  const place = (sel) => blocs.indexOf(r.d.querySelector(sel));
  t.verif('« Reprendre » en dernier : après « Les derniers articles » et « Les plus vus », avant les blocs',
    place('.reprendre') > place('.galerie-derniers')
    && (!r.d.querySelector('.galerie-plus-lus') || place('.reprendre') > place('.galerie-plus-lus'))
    && place('.reprendre') < place('main.panel > .groupes'));

  const lus = [{ lien: 'https://exemple.test/f7', url: '/articles/f7/', title: 'Favori 7', source: 'Exemple', lu: 3000 },
               { lien: 'https://exemple.test/f5', url: '/articles/f5/', title: 'Favori 5', source: 'Exemple', lu: 2000 }];
  r = accueil(w => {
    w.localStorage.setItem('kioske_favoris', JSON.stringify(favs));
    w.localStorage.setItem('kioske_historique_actif', '1');
    w.localStorage.setItem('kioske_historique', JSON.stringify(lus));
  });
  await attendre(150);
  titres = [...r.d.querySelectorAll('.reprendre .carte-fav .carte-titre')].map(e => e.textContent);
  const metas = [...r.d.querySelectorAll('.reprendre .carte-fav .meta')].map(e => e.textContent);
  t.verif('avec historique : la dernière lecture, puis les favoris pas encore lus',
    titres.join(',') === 'Favori 7,Favori 6,Favori 4,Favori 3,Favori 2,Favori 1', titres.join(','));
  t.verif('avec historique : « Dernière lecture » et « Pas encore lu »', metas[0].startsWith('Dernière lecture') && metas[1].startsWith('Pas encore lu'), metas.slice(0, 2).join(' | '));
  t.verif('avec historique : pas de lien pour l\'activer', !r.d.querySelector('.reprendre-liens a[href="/menu/parametres/"]'));

  // Un favori retiré : le bandeau suit
  const sansF6 = { ...favs };
  delete sansF6['https://exemple.test/f6'];
  r.w.saveFavorites(sansF6);
  await attendre(50);
  titres = [...r.d.querySelectorAll('.reprendre .carte-fav .carte-titre')].map(e => e.textContent);
  t.verif('favori retiré : le bandeau suit', !titres.includes('Favori 6') && titres.length === 6, titres.join(','));

  r = accueil(w => { w.localStorage.setItem('kioske_favoris', JSON.stringify(favs)); w.localStorage.setItem('kioske-reprendre', '0'); });
  await attendre(100);
  t.verif('« Reprendre » désactivé : pas de bandeau', !r.d.querySelector('.reprendre'));
  t.verif('aucune erreur JavaScript (reprendre)', r.erreurs.length === 0, r.erreurs.join(' | '));

  // ----- « L'article du jour » : une étoile dans le coin, qui ouvre la carte du n° 1 du top
  const premier = donnees.articles[0];
  const carte = [premier[0], premier[3], premier[4], premier[5], premier[6]];
  const avecTop = (w, autre) => {
    const fetchSite = w.fetch;
    w.fetch = (a, o) => String(a).startsWith('/top-jour.json')
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ top: [premier[0]], types: {}, libelles: {}, premier: carte }) })
      : fetchSite(a, o);
    if (autre) autre(w);
  };
  r = accueil(w => avecTop(w));
  await attendre(200);
  const coin = r.d.querySelector('main.panel > .article-du-jour-coin');
  const etoile = coin && coin.querySelector(':scope > .etoile-du-jour');
  const fenetre = r.d.getElementById('article-du-jour');
  t.verif('article du jour : une pastille sur sa ligne, en tête du grand panneau, fenêtre fermée',
    !!etoile && !!fenetre && fenetre.parentElement === coin && fenetre.hidden && etoile.getAttribute('aria-expanded') === 'false'
    && coin.previousElementSibling?.tagName === 'H1');
  t.verif('article du jour : la pastille brille tant qu\'il n\'est pas récupéré', etoile.classList.contains('etoile-a-recuperer'));
  t.verif('article du jour : libellé visible, étoile et point décoratifs',
    etoile.querySelector('.etoile-du-jour-libelle')?.textContent === 'Article du jour'
    && etoile.querySelector('.etoile-du-jour-icone')?.getAttribute('aria-hidden') === 'true'
    && etoile.querySelector('.etoile-du-jour-point')?.getAttribute('aria-hidden') === 'true');
  t.verif('article du jour : le nom commence par le libellé visible', /^Article du jour/.test(etoile.getAttribute('aria-label') || ''));
  clic(r.w, etoile);
  t.verif('clic sur l\'étoile : la fenêtre s\'ouvre', !fenetre.hidden && etoile.getAttribute('aria-expanded') === 'true');
  t.verif('fenêtre : la carte du n° 1 et son bouton « Récupérer »',
    fenetre.querySelector('.galerie-carte-wrapper')?.dataset.id === premier[0] && !!fenetre.querySelector('.bouton-recuperer'));
  t.verif('fenêtre : titre « L\'article du jour »', fenetre.querySelector('h2')?.textContent === 'L\'article du jour');
  r.d.dispatchEvent(new r.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  t.verif('Échap : la fenêtre se ferme', fenetre.hidden && etoile.getAttribute('aria-expanded') === 'false');
  clic(r.w, etoile);
  clic(r.w, r.d.querySelector('main.panel > h1'));
  t.verif('clic ailleurs : la fenêtre se ferme', fenetre.hidden);
  t.verif('aucune erreur JavaScript (article du jour)', r.erreurs.length === 0, r.erreurs.join(' | '));

  r = accueil(w => avecTop(w, x => x.localStorage.setItem('kioske_mythiques', JSON.stringify([premier[0]]))));
  await attendre(200);
  t.verif('déjà récupéré : l\'étoile ne brille plus', !!r.d.querySelector('.etoile-du-jour') && !r.d.querySelector('.etoile-du-jour').classList.contains('etoile-a-recuperer'));
  r = accueil(w => avecTop(w, x => x.localStorage.setItem('kioske-article-jour', '0')));
  await attendre(200);
  t.verif('article du jour désactivé : pas de pastille', !r.d.querySelector('.article-du-jour-coin, .etoile-du-jour') && !r.d.getElementById('article-du-jour'));

  // ----- Page Paramètres : les interrupteurs
  r = charger('menu/parametres/index.html', '/menu/parametres/');
  await attendre(100);
  const bNouv = r.d.getElementById('btn-nouveautes');
  const bRep = r.d.getElementById('btn-reprendre');
  t.verif('Paramètres : deux boutons, actifs par défaut', bNouv && bRep && bNouv.getAttribute('aria-pressed') === 'true' && bRep.getAttribute('aria-pressed') === 'true');
  clic(r.w, bNouv);
  clic(r.w, bRep);
  t.verif('Paramètres : désactivés après clic', r.w.localStorage.getItem('kioske-nouveautes') === '0' && r.w.localStorage.getItem('kioske-reprendre') === '0'
    && r.d.documentElement.dataset.nouveautes === 'non' && r.d.documentElement.dataset.reprendre === 'non');
  t.verif('Paramètres : textes à jour', bNouv.textContent.includes('masquée') && bRep.textContent.includes('masqué'), bNouv.textContent + ' | ' + bRep.textContent);
  const bArt = r.d.getElementById('btn-article-jour');
  t.verif('Paramètres : « L\'article du jour » affiché par défaut', bArt && bArt.getAttribute('aria-pressed') === 'true' && bArt.textContent.includes('L\'article du jour : affiché'), bArt && bArt.textContent);
  t.verif('aucune erreur JavaScript (Paramètres)', r.erreurs.length === 0, r.erreurs.join(' | '));

  t.fin();
})();
