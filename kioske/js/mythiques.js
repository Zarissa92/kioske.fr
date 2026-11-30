// « Récupérer » : les articles les plus lus du jour (00h00-24h, heure de Paris) ont un bouton partout où on peut les
// lire : galeries et panneaux de l'accueil, cartes des catégories, des panneaux et de la recherche, page d'article.
// Récupéré, l'article entre dans « Mes favoris » et sa carte est mythique (bordure épaisse, reflet, halo : style_favoris.css).
// Un article ne se récupère qu'une fois : les identifiants récupérés (kioske_mythiques) restent même si le favori est
// retiré. C'est une donnée du navigateur : elle ne part jamais dans un lien partagé, mais elle suit la sauvegarde
// des favoris (exportFavorites, accueil_favoris.js).
// Les identifiants du jour viennent de /top-jour.json (écrit à chaque build, kioske/construction.py).
// Types de mythiques : le même fichier donne le type de chaque article qui en a un ({"top": [...], "types": {id: nom}},
// kioske/mythiques.py). Une carte mythique d'un type porte data-mythique="<nom>" : ses couleurs (style_favoris.css,
// règles générées depuis kioske.cfg [mythique.<nom>]). Sans type, elle garde les couleurs du thème.
// Le jour même, une carte du top pas encore récupérée porte aussi son type (sur l'enveloppe .recuperable, et sur le
// bouton de la page d'article) : bordure fixe et bouton à ses couleurs.
const CLE_MYTHIQUES = 'kioske_mythiques';
const ID_MYTHIQUE = /^[0-9a-f]{12}$/;   // identifiant d'article (article_id, texte.py)
const DUREE_ANIMATION = 700;         // ms : le bouton reste pendant la pulsation et les étoiles (animerAjout)

// Identifiant d'article d'une adresse du site (/articles/<id>-…), ou '' : sert aux cartes et aux favoris
function idArticleDuLien(url) {
  const m = /^\/articles\/([0-9a-f]{12})-/.exec(String(url || ''));
  return m ? m[1] : '';
}

// Identifiants récupérés, ceux qui ne sont pas des identifiants d'article sont écartés
function idsMythiques(liste) {
  return Array.isArray(liste) ? liste.filter(i => typeof i === 'string' && ID_MYTHIQUE.test(i)) : [];
}
// Ancienne clé (avant le renommage « dorée » → « mythique », 2026-11-24) : reprise une fois, puis effacée
const CLE_MYTHIQUES_ANCIENNE = 'kioske_dorees';
function getMythiques() {
  try {
    let brut = localStorage.getItem(CLE_MYTHIQUES);
    if (brut === null) {
      brut = localStorage.getItem(CLE_MYTHIQUES_ANCIENNE);
      if (brut !== null) {
        localStorage.setItem(CLE_MYTHIQUES, brut);
        localStorage.removeItem(CLE_MYTHIQUES_ANCIENNE);
      }
    }
    return idsMythiques(JSON.parse(brut || '[]'));
  } catch (e) {
    return [];
  }
}
function saveMythiques(liste) {
  try {
    localStorage.setItem(CLE_MYTHIQUES, JSON.stringify([...new Set(idsMythiques(liste))]));
  } catch (e) {}
}

// Top du jour : chargé une fois par page. Vide si le fichier manque (page hors site, build sans journal).
let promesseTop = null;
let ensembleTop = new Set();
let typesMythiques = new Map();
let libellesMythiques = new Map();   // nom du type → nom affiché ('' : sans type), dans l'ordre de kioske.cfg
let carteDuJour = null;              // [id, titre, image, adresse, source] du n° 1 du top (l'article du jour)
const NOM_TYPE_MYTHIQUE = /^[a-z0-9-]+$/;   // comme kioske/mythiques.py : sûr dans un attribut
// Contenu de top-jour.json : objet {top, types}, ou l'ancienne liste d'identifiants (fichier d'avant les types)
function lireTopJour(donnees) {
  const top = Array.isArray(donnees) ? donnees : (donnees && Array.isArray(donnees.top) ? donnees.top : []);
  ensembleTop = new Set(top.filter(i => typeof i === 'string' && ID_MYTHIQUE.test(i)));
  const types = donnees && !Array.isArray(donnees) && donnees.types && typeof donnees.types === 'object' ? donnees.types : {};
  typesMythiques = new Map(Object.entries(types).filter(([id, nom]) => ID_MYTHIQUE.test(id) && typeof nom === 'string' && NOM_TYPE_MYTHIQUE.test(nom)));
  // Noms affichés des types et carte du n° 1 (top-jour.json depuis le 2026-11-28 ; absents d'un fichier plus ancien)
  const libelles = donnees && !Array.isArray(donnees) && donnees.libelles && typeof donnees.libelles === 'object' ? donnees.libelles : {};
  libellesMythiques = new Map(Object.entries(libelles).filter(([nom, texte]) => (nom === '' || NOM_TYPE_MYTHIQUE.test(nom)) && typeof texte === 'string'));
  const premier = donnees && !Array.isArray(donnees) ? donnees.premier : null;
  carteDuJour = Array.isArray(premier) && premier.length === 5 && premier.every(x => typeof x === 'string')
    && ID_MYTHIQUE.test(premier[0]) && ensembleTop.has(premier[0]) && premier[3].startsWith('/articles/') ? premier : null;
}
function chargerTopJour() {
  if (!promesseTop) {
    promesseTop = fetch('/top-jour.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : []))
      .then(lireTopJour)
      .catch(() => {});
  }
  return promesseTop;
}

// Type de mythique d'un article ('' sans type), posé sur l'élément qui porte la classe mythique
function typeMythique(id) {
  return typesMythiques.get(id) || '';
}
function colorerMythique(element, id) {
  if (!element) return;
  const nom = typeMythique(id);
  if (nom) element.dataset.mythique = nom;
  else delete element.dataset.mythique;
}
// Identifiant d'une carte : celui de son enveloppe (data-id), sinon celui de son adresse (/articles/<id>-…)
function idDeCarte(carte) {
  const enveloppe = carte.closest('[data-id]');
  if (enveloppe && ID_MYTHIQUE.test(enveloppe.dataset.id || '')) return enveloppe.dataset.id;
  try { return idArticleDuLien(new URL(carte.getAttribute('href') || '', location.href).pathname); } catch (e) { return ''; }
}
// Toutes les cartes mythiques de racine (racine comprise) : galeries, listes, « Mes favoris » (accueil_cartes.js)
function colorerMythiques(racine = document) {
  if (!racine || !racine.querySelectorAll) return;
  const cartes = [...racine.querySelectorAll('a.carte-mythique, a.galerie-mythique')];
  if (racine.matches && racine.matches('a.carte-mythique, a.galerie-mythique')) cartes.push(racine);
  cartes.forEach(c => colorerMythique(c, idDeCarte(c)));
}

// Carte d'une galerie ou d'une liste (.galerie-carte-wrapper, data-top="1") : mythique si récupérée, sinon avec son
// bouton « Récupérer » à la place du titre. Le lien est a.galerie-carte (galeries) ou a.carte (listes, enveloppées).
function decorerCarte(enveloppe) {
  if (!enveloppe) return;
  const id = enveloppe.dataset.id || '';
  const doree = getMythiques().includes(id);
  // Top du jour : top-jour.json quand il est chargé (plus récent qu'une page gardée en cache), sinon le marquage
  // data-top="1" posé au build (rendu.py, galerie.js, accueil_panneaux.js)
  if (ensembleTop.size) {
    if (ensembleTop.has(id)) enveloppe.dataset.top = '1';
    else delete enveloppe.dataset.top;
  }
  // Sans récupération, seule une carte du top du jour est concernée (bouton « Récupérer »)
  if (!doree && enveloppe.dataset.top !== '1') {
    // Plus récupérable (sortie du top) : elle perd le type et l'état « récupérable » qu'elle avait peut-être
    enveloppe.classList.remove('recuperable');
    colorerMythique(enveloppe, '');
    return;
  }
  const lien = enveloppe.querySelector(':scope > a.galerie-carte, :scope > a.carte');
  if (!lien) return;
  lien.classList.toggle(lien.classList.contains('carte') ? 'carte-mythique' : 'galerie-mythique', doree);
  colorerMythique(lien, doree ? id : '');
  const recuperable = !doree && enveloppe.dataset.top === '1';
  enveloppe.classList.toggle('recuperable', recuperable);
  // Le jour même, avant récupération : le type colore déjà la carte (bordure fixe) et son bouton. Posé sur
  // l'enveloppe, pour que le lien et le bouton prennent tous deux ses couleurs.
  colorerMythique(enveloppe, recuperable ? id : '');
  let bouton = enveloppe.querySelector(':scope > .bouton-recuperer');
  if (doree || enveloppe.dataset.top !== '1') {
    // Le bouton reste le temps de son animation (étoiles, pulsation : animerAjout, favoris.js), puis il part
    if (bouton) setTimeout(() => bouton.remove(), DUREE_ANIMATION);
    return;
  }
  if (!bouton) {
    bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'bouton-recuperer';
    bouton.textContent = 'Récupérer';
    bouton.setAttribute('aria-label', 'Récupérer en version mythique : ' + (lien.title || 'article'));
    enveloppe.appendChild(bouton);
  }
  bouton.dataset.id = id;
}

// Étiquettes des favoris par identifiant d'article : une carte d'un favori étiqueté les affiche (en lecture seule)
function etiquettesParArticle() {
  const par = new Map();
  Object.values(getFavorites()).forEach(f => {
    if (!f || typeof f !== 'object') return;
    const id = idArticleDuLien(f.url || f.lien);
    const liste = typeof etiquettesDe === 'function' ? etiquettesDe(f) : [];
    if (id && liste.length) par.set(id, liste);
  });
  return par;
}

// Les cartes concernées dans racine, racine comprise (galeries, enveloppes d'article)
function cartesDans(racine) {
  const liste = [...racine.querySelectorAll('.galerie-carte-wrapper[data-id], .carte-enveloppe[data-id]')];
  if (racine.matches && racine.matches('.galerie-carte-wrapper[data-id], .carte-enveloppe[data-id]')) liste.push(racine);
  return liste.filter(c => !c.closest('.carte-fav, #fav-grille, .carte-ouverte'));
}

// Étiquettes posées sur les cartes de racine : on enlève celles d'avant, puis on pose celles des favoris étiquetés
function rafraichirEtiquettesCartes(racine = document) {
  if (!racine.querySelectorAll) return;
  if (racine.querySelectorAll) racine.querySelectorAll('.etiquettes-carte').forEach(z => z.remove());
  const par = etiquettesParArticle();
  if (!par.size || typeof etiquettesDeLecture !== 'function') return;
  cartesDans(racine).forEach(carte => {
    const liste = par.get(carte.dataset.id);
    if (!liste) return;
    const zone = etiquettesDeLecture(liste);
    zone.classList.add('etiquettes-carte');
    carte.appendChild(zone);
  });
}

// Cartes d'article d'une liste (a.carte) du top du jour : mises dans une enveloppe, pour que le bouton soit à côté
// du lien. Pas les cartes des favoris (#fav-grille, .carte-fav), ni la carte ouverte, ni celles déjà enveloppées.
function preparerCartes(racine) {
  if (!racine || !racine.querySelectorAll) return;
  const cartes = [...racine.querySelectorAll('a.carte[href]')];
  if (racine.matches && racine.matches('a.carte[href]')) cartes.push(racine);
  const mythiques = getMythiques();
  const etiquetes = etiquettesParArticle();
  cartes.forEach(lien => {
    const id = idArticleDuLien(lien.getAttribute('href'));
    if (!ensembleTop.has(id) && !mythiques.includes(id) && !etiquetes.has(id)) return;
    if (lien.closest('.carte-fav, #fav-grille, .carte-ouverte, .galerie, .carte-enveloppe')) return;
    const enveloppe = document.createElement('div');
    enveloppe.className = 'carte-enveloppe';
    enveloppe.dataset.id = id;
    if (ensembleTop.has(id)) enveloppe.dataset.top = '1';
    lien.parentNode.insertBefore(enveloppe, lien);
    enveloppe.appendChild(lien);
    decorerCarte(enveloppe);
  });
}

// Page d'article et carte ouverte (panneau .panel-article) : le bouton est sur toute la largeur, juste au-dessus du
// lien « Lire sur … » (si l'article est du top du jour et pas encore récupéré). Identifiant : celui de la carte
// ouverte (data-article-id, carte_ouverte.js), sinon celui de l'adresse de la page.
function preparerArticle(panneau = document.querySelector('.panel-article')) {
  if (!panneau) return;
  const id = panneau.dataset.articleId || idArticleDuLien(location.pathname);
  if (!id || !ensembleTop.has(id) || getMythiques().includes(id)) return;
  const lien = panneau.querySelector('.article-lien');
  const bloc = lien && lien.closest('p');
  if (!bloc || panneau.querySelector('.bouton-recuperer-article')) return;
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'bouton-recuperer bouton-recuperer-article';
  bouton.textContent = 'Récupérer';
  bouton.dataset.id = id;
  colorerMythique(bouton, id);   // couleurs du type, le jour même
  bouton.setAttribute('aria-label', 'Récupérer cet article du top du jour en version mythique');
  bloc.before(bouton);
}

// Cartes de « Mes favoris » (.carte-fav) : un favori du top du jour pas encore récupéré a son bouton « Récupérer »
// sur toute la largeur, en bas de la carte, au-dessus du « + » des étiquettes. Hors du lien (a.carte), jamais dedans.
function preparerCartesFavoris(racine = document) {
  if (!racine || !racine.querySelectorAll) return;
  const boites = [...racine.querySelectorAll('.carte-fav')];
  if (racine.matches && racine.matches('.carte-fav')) boites.push(racine);
  boites.forEach(boite => {
    const lien = boite.querySelector(':scope > a.carte');
    const id = lien ? idDeCarte(lien) : '';
    const ancien = boite.querySelector(':scope > .bouton-recuperer-fav');
    if (!id || !ensembleTop.has(id) || getMythiques().includes(id)) {
      if (ancien && !ancien.classList.contains('fete')) ancien.remove();
      return;
    }
    if (ancien) return;
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'bouton-recuperer bouton-recuperer-fav';
    bouton.textContent = 'Récupérer';
    bouton.dataset.id = id;
    colorerMythique(bouton, id);
    bouton.setAttribute('aria-label', 'Récupérer en version mythique : ' + (lien.title || 'article'));
    lien.after(bouton);
  });
}

// Une seule fonction par page : les cartes déjà là et celles qui arrivent (panneaux, recherche, catégories)
function preparerTout(racine = document) {
  preparerCartes(racine);
  rafraichirEtiquettesCartes(racine);
  if (racine === document) {
    document.querySelectorAll('.galerie-carte-wrapper[data-id]').forEach(decorerCarte);
    document.querySelectorAll('.panel-article').forEach(p => preparerArticle(p));
    preparerCartesFavoris(document);
  }
}

// Après une récupération : toutes les cartes de cet article (originales et copies du défilement) et son bouton
// sur la page d'article, la carte ouverte et « Mes favoris » sont mis à jour
function mettreAJourMythiques(id) {
  document.querySelectorAll('.galerie-carte-wrapper[data-id="' + id + '"], .carte-enveloppe[data-id="' + id + '"]').forEach(decorerCarte);
  document.querySelectorAll('.bouton-recuperer-article[data-id="' + id + '"], .bouton-recuperer-fav[data-id="' + id + '"]').forEach(b => setTimeout(() => b.remove(), DUREE_ANIMATION));
}

// Le bouton récupère l'article : favori (avec ses données de l'index des articles), puis mythique
async function recupererArticle(id) {
  let index;
  try {
    index = await chargerIndexArticles();
  } catch (e) {
    return;   // pas d'index : rien n'est récupéré, le bouton reste (on réessaiera)
  }
  const article = index.find(a => idArticleDuLien(a.url) === id);
  if (!article) return;
  const favorites = getFavorites();
  if (!favorites[article.link]) favorites[article.link] = favoriDepuisArticle(article);
  saveMythiques([...getMythiques(), id]);
  saveFavorites(favorites);   // met aussi à jour les ♡ et les cartes des favoris
  mettreAJourMythiques(id);
}

// Fête de la récupération : bouton qui rebondit, anneau qui s'élargit, une douzaine d'étoiles de toutes tailles
// qui partent du bouton. Plus visible que l'ajout d'un favori. Désactivée par « réduire les animations » et le
// mode sobre (comme animerAjout). Rien n'est gardé dans la page : tout est retiré à la fin.
const ETOILES_FETE = 14;
function animerFete(bouton) {
  if (document.documentElement.dataset.sobre === 'oui') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  bouton.classList.remove('fete');
  void bouton.offsetWidth;   // relance l'animation si elle était déjà jouée
  bouton.classList.add('fete');
  const r = bouton.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const groupe = document.createElement('span');
  groupe.className = 'etoiles fete-groupe';
  groupe.style.left = x + 'px';
  groupe.style.top = y + 'px';
  const anneau = document.createElement('span');
  anneau.className = 'fete-anneau';
  groupe.appendChild(anneau);
  const couleurs = ['var(--neon-coeur)', '#fff', 'var(--neon-halo)', 'var(--color-text-main)'];
  for (let i = 0; i < ETOILES_FETE; i++) {
    const angle = (i / ETOILES_FETE) * Math.PI * 2 + Math.random() * 0.3;
    const distance = r.width * (1.8 + Math.random() * 1.6) + 40;
    const etoile = document.createElement('span');
    etoile.className = 'fete-etoile';
    etoile.style.setProperty('--dx', (Math.cos(angle) * distance).toFixed(1) + 'px');
    etoile.style.setProperty('--dy', (Math.sin(angle) * distance).toFixed(1) + 'px');
    etoile.style.setProperty('--taille', (1.1 + Math.random() * 1.3).toFixed(2) + 'rem');
    etoile.style.setProperty('--couleur', couleurs[i % couleurs.length]);
    etoile.style.animationDelay = (i * 18) + 'ms';
    groupe.appendChild(etoile);
  }
  document.body.appendChild(groupe);
  setTimeout(() => { groupe.remove(); bouton.classList.remove('fete'); }, 1300);
}

document.addEventListener('click', (e) => {
  const bouton = e.target.closest('.bouton-recuperer');
  if (!bouton || !bouton.dataset.id) return;
  e.preventDefault();
  animerFete(bouton);   // la fête de la récupération (plus visible que l'ajout d'un favori)
  recupererArticle(bouton.dataset.id);
});

// Les cartes qui arrivent après coup (panneau ouvert, résultats de recherche) sont préparées à leur arrivée
if (typeof MutationObserver === 'function') {
  new MutationObserver(mutations => {
    mutations.forEach(m => m.addedNodes.forEach(n => {
      if (n.nodeType !== 1 || n.classList.contains('etiquettes-carte') || (n.closest && n.closest('.etiquettes-carte'))) return;
      preparerCartes(n);
      rafraichirEtiquettesCartes(n);
      colorerMythiques(n);   // cartes mythiques de « Mes favoris », créées sans passer par decorerCarte
      preparerCartesFavoris(n);   // « Récupérer » des favoris du top du jour
    }));
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// Mythique : article du top du jour, ou déjà récupéré
function estMythique(id) {
  return ensembleTop.has(id) || getMythiques().includes(id);
}

// Favoris modifiés (ajout, étiquette, retrait) : les étiquettes des cartes suivent (saveFavorites, favoris.js)
document.addEventListener('kioske-favoris', () => rafraichirEtiquettesCartes(document));

chargerTopJour().then(() => {
  preparerTout(document);
  colorerMythiques(document);   // cartes affichées avant l'arrivée des types
  if (typeof marquerCarteOuverte === 'function') marquerCarteOuverte();   // carte ouverte avant le chargement du top
});
