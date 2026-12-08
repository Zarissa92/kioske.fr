// Historique des lectures : les articles que la personne a ouverts à la source (lien « Lire sur … » d'une page
// d'article ou d'une carte ouverte). Désactivé par défaut : rien n'est noté tant que l'interrupteur (page
// Paramètres, ou onglet « Lus ») n'est pas allumé. Tout reste dans le navigateur (localStorage), rien n'est envoyé.
//   kioske_historique        : la liste (donnée, comme les favoris : hors de REGLAGES, suit la sauvegarde des favoris,
//                              jamais dans un lien partagé). Du plus récent au plus ancien, HISTORIQUE_MAX au plus ;
//                              un article relu remonte en tête au lieu d'être doublé. Clé : le lien d'origine (lien).
//   kioske_historique_actif  : l'interrupteur ('1' = activé). Réglage : dans REGLAGES (static/theme.js).
// Affichage : onglet « Lus » de la page Mes favoris (/menu/favoris/#lus), à côté de l'onglet « Favoris ».
const CLE_HISTORIQUE = 'kioske_historique';
const CLE_HISTORIQUE_ACTIF = 'kioske_historique_actif';
const HISTORIQUE_MAX = 200;
// En-tête de la page Mes favoris quand l'onglet « Lus » est choisi : titre et phrase à la place de ceux des favoris
const TITRE_HISTORIQUE = 'Mon historique';
const PHRASE_HISTORIQUE = `Les articles que tu as ouverts à la source (« Lire sur … »), du plus récent au plus ancien, `
  + `${HISTORIQUE_MAX} au plus. Ils restent dans ton navigateur : rien n'est envoyé au site.`;

function historiqueActif() {
  try { return localStorage.getItem(CLE_HISTORIQUE_ACTIF) === '1'; } catch (e) { return false; }
}

// Entrées valables seulement (une valeur abîmée ou venue d'un fichier trafiqué est ignorée), de la plus récente à la
// plus ancienne ; un article présent deux fois (fichier importé) garde sa lecture la plus récente.
function nettoyerHistorique(liste) {
  if (!Array.isArray(liste)) return [];
  const vus = new Set();
  return liste.filter(e => e && typeof e === 'object' && typeof e.lien === 'string' && e.lien
      && typeof e.lu === 'number' && isFinite(e.lu))
    .sort((a, b) => b.lu - a.lu)
    .filter(e => !vus.has(e.lien) && vus.add(e.lien))
    .slice(0, HISTORIQUE_MAX);
}

function lireHistorique() {
  try { return nettoyerHistorique(JSON.parse(localStorage.getItem(CLE_HISTORIQUE) || '[]')); } catch (e) { return []; }
}

function ecrireHistorique(liste) {
  try {
    const propre = nettoyerHistorique(liste);
    if (propre.length) localStorage.setItem(CLE_HISTORIQUE, JSON.stringify(propre));
    else localStorage.removeItem(CLE_HISTORIQUE);
  } catch (e) {}
  document.dispatchEvent(new Event('kioske-historique'));
}

// Ajoute (ou remonte en tête) l'article ouvert à la source. Rien si l'historique est désactivé.
function noterLecture(lienSource) {
  if (!historiqueActif()) return;
  const lien = lienSource.getAttribute('href');
  if (!lien) return;
  const entree = { ...donneesArticle(lienSource.closest('.panel-article'), lien), lu: Date.now() };   // favoris.js
  ecrireHistorique([entree, ...lireHistorique().filter(e => e.lien !== lien)]);
}

// Clic (souris, Entrée, Ctrl+clic) et clic du milieu sur « Lire sur … ». Le lien s'ouvre normalement.
function surLienSource(e) {
  if (e.type === 'auxclick' && e.button !== 1) return;
  const lien = e.target.closest ? e.target.closest('.panel-article .article-lien') : null;
  if (lien) noterLecture(lien);
}
document.addEventListener('click', surLienSource);
document.addEventListener('auxclick', surLienSource);

// ----- Interrupteur : boutons [data-reglage="historique"] (page Paramètres et onglet « Lus »)
function majBoutonsHistorique() {
  const actif = historiqueActif();
  document.querySelectorAll('[data-reglage="historique"]').forEach(b => {
    b.setAttribute('aria-pressed', String(actif));
    b.textContent = `🕘 Historique des lectures : ${actif ? 'activé' : 'désactivé'}`;
  });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest ? e.target.closest('[data-reglage="historique"]') : null;
  if (!b) return;
  try {
    if (historiqueActif()) localStorage.removeItem(CLE_HISTORIQUE_ACTIF);
    else localStorage.setItem(CLE_HISTORIQUE_ACTIF, '1');
  } catch (e) {}
  majBoutonsHistorique();
  document.dispatchEvent(new Event('kioske-historique'));
});

// ----- Onglet « Lus » de la page Mes favoris
const dateLecture = (ms) => {
  const d = new Date(ms);
  const n = (x) => String(x).padStart(2, '0');
  return `Lu le ${n(d.getDate())}/${n(d.getMonth() + 1)}/${d.getFullYear()} à ${n(d.getHours())}:${n(d.getMinutes())}`;
};

function afficherHistorique() {
  const section = document.getElementById('historique-lus');
  if (!section) return;
  const liste = lireHistorique();
  const onglet = document.getElementById('onglet-lus');
  if (onglet) onglet.textContent = `Lus (${liste.length})`;
  const grille = section.querySelector('.grille');
  const effacer = section.querySelector('[data-historique="effacer"]');
  if (effacer) effacer.hidden = !liste.length;
  grille.replaceChildren();
  if (!liste.length) {
    const p = document.createElement('p');
    p.className = 'grille-vide';
    p.textContent = historiqueActif()
      ? 'Aucun article lu pour le moment. Les articles que tu ouvres avec « Lire sur … » s\'ajoutent ici.'
      : 'L\'historique est désactivé. Active-le pour retrouver ici les articles que tu ouvres avec « Lire sur … ».';
    p.append(' ', lienAide('tes-lectures'));
    grille.appendChild(p);
    return;
  }
  const favorites = getFavorites();   // un article lu qui est aussi en favori garde son allure de favori
  const mythiques = getMythiques();
  liste.forEach(data => {
    // Même carte que dans l'onglet « Favoris » (boiteCarte, accueil_favoris.js) : « Récupérer » et mythiques compris
    const boite = boiteCarte(data.lien, data, {
      meta: [dateLecture(data.lu), data.source].filter(x => x).join(' · '),
      favori: Boolean(favorites[data.lien]),
      mythiques
    });
    boite.classList.add('carte-lue');
    const retirer = document.createElement('button');
    retirer.type = 'button';
    retirer.className = 'historique-retirer';
    retirer.textContent = '×';
    retirer.setAttribute('aria-label', 'Retirer de l\'historique : ' + (data.title || data.titre || 'article'));
    boite.append(retirer);
    grille.appendChild(boite);
  });
}

// Titre de la page (h1 et onglet du navigateur) et phrase sous le titre : ceux de l'onglet choisi (« Lus » :
// l'historique ; « Collection » : les mythiques, collection.js), ceux des favoris sinon. Les textes des favoris
// (écrits par render_page_favoris, kioske/rendu.py) sont gardés au premier passage, pour être remis tels quels.
// Onglets de la page : nom → identifiant de l'onglet, panneau, ancre de l'adresse, titre et phrase (null : ceux
// des favoris), affichage à l'ouverture. « Collection » n'existe que si collection.js a posé son panneau.
const ONGLETS_FAVORIS = {
  favoris: { onglet: 'onglet-favoris', panneau: 'favoris', ancre: '', titre: null, phrase: null },
  lus: { onglet: 'onglet-lus', panneau: 'historique-lus', ancre: '#lus', titre: TITRE_HISTORIQUE, phrase: PHRASE_HISTORIQUE,
         afficher: () => afficherHistorique() },
  collection: { onglet: 'onglet-collection', panneau: 'collection-mythiques', ancre: '#collection',
                titre: 'Ma collection', phrase: 'Les cartes mythiques que tu as récupérées, rangées par type. '
                  + 'Elles restent dans ton navigateur : rien n\'est envoyé au site.',
                afficher: () => { if (typeof afficherCollection === 'function') afficherCollection(); } },
  graphe: { onglet: 'onglet-graphe', panneau: 'graphe-etiquettes', ancre: '#graphe',
            titre: 'Graphe de mes étiquettes', phrase: 'Deux étiquettes posées sur la même carte sont reliées. '
              + 'Tout est calculé dans ton navigateur : rien n\'est envoyé au site.',
            afficher: () => { if (typeof afficherGraphe === 'function') afficherGraphe(); } },
};
const ongletsPresents = () => Object.keys(ONGLETS_FAVORIS).filter(nom => document.getElementById(ONGLETS_FAVORIS[nom].onglet));
// Onglet demandé par l'adresse (#lus, #collection, #graphe), « favoris » sinon
function ongletDeLAdresse() {
  return Object.keys(ONGLETS_FAVORIS).find(nom => ONGLETS_FAVORIS[nom].ancre && location.hash === ONGLETS_FAVORIS[nom].ancre) || 'favoris';
}

function changerEntete(nom) {
  const choix = ONGLETS_FAVORIS[nom] || ONGLETS_FAVORIS.favoris;
  const page = document.getElementById('page-favoris');
  const titre = page && page.parentNode.querySelector('h1');
  const phrase = page && page.previousElementSibling && page.previousElementSibling.matches('p.menu-description')
    ? page.previousElementSibling : null;
  [[titre, choix.titre], [phrase, choix.phrase]].forEach(([el, texte]) => {
    if (!el) return;
    if (el.dataset.texteFavoris === undefined) el.dataset.texteFavoris = el.textContent;
    el.textContent = texte || el.dataset.texteFavoris;
  });
  if (titre) {
    if (document.documentElement.dataset.titreFavoris === undefined) document.documentElement.dataset.titreFavoris = document.title;
    const favoris = document.documentElement.dataset.titreFavoris;
    document.title = choix.titre ? favoris.replace(/^[^—]*—/, choix.titre + ' —') : favoris;
  }
}

// Bascule entre les onglets (« favoris », « lus », « collection » ; true / false : « lus » / « favoris », comme
// avant) ; l'adresse garde le choix (#lus, #collection), sans entrée d'historique du navigateur
function montrerOnglet(nom, majAdresse = true) {
  if (nom === true) nom = 'lus';
  if (nom === false || !ONGLETS_FAVORIS[nom] || !document.getElementById(ONGLETS_FAVORIS[nom].panneau)) nom = 'favoris';
  if (!document.getElementById('favoris') || !document.getElementById('historique-lus')) return;
  Object.entries(ONGLETS_FAVORIS).forEach(([n, o]) => {
    const panneau = document.getElementById(o.panneau);
    if (panneau) panneau.hidden = n !== nom;
    const onglet = document.getElementById(o.onglet);
    if (onglet) {
      onglet.setAttribute('aria-selected', String(n === nom));
      onglet.tabIndex = n === nom ? 0 : -1;
    }
  });
  changerEntete(nom);
  if (ONGLETS_FAVORIS[nom].afficher) ONGLETS_FAVORIS[nom].afficher();
  if (majAdresse) {
    try { history.replaceState(history.state, '', location.pathname + location.search + ONGLETS_FAVORIS[nom].ancre); } catch (e) {}
  }
}

(function installerOngletLus() {
  const installer = () => {
    const page = document.getElementById('page-favoris');
    const favoris = document.getElementById('favoris');
    // Liste partagée reçue (#liste=…) : la page montre la liste de l'autre, sans onglets
    if (!page || !favoris || location.hash.startsWith('#liste=') || document.getElementById('historique-lus')) return;
    const onglets = document.createElement('div');
    onglets.className = 'onglets-favoris';
    onglets.setAttribute('role', 'tablist');
    onglets.setAttribute('aria-label', 'Mes favoris, mes lectures, mon KiosKe ou mon graphe');
    const onglet = (id, texte, panneau) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = id;
      b.className = 'menu-button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', panneau);
      b.textContent = texte;
      return b;
    };
    favoris.setAttribute('role', 'tabpanel');
    favoris.setAttribute('aria-labelledby', 'onglet-favoris');
    onglets.append(onglet('onglet-favoris', '♡ Favoris', 'favoris'), onglet('onglet-lus', 'Lus', 'historique-lus'));
    // Collection des mythiques (collection.js) : son onglet et son panneau, après « Lus »
    const collection = typeof creerSectionCollection === 'function' ? creerSectionCollection() : null;
    if (collection) onglets.append(onglet('onglet-collection', '✦ Ma collection', 'collection-mythiques'));
    // Graphe des étiquettes (graphe.js) : le dernier onglet
    const graphe = typeof creerSectionGraphe === 'function' ? creerSectionGraphe() : null;
    if (graphe) onglets.append(onglet('onglet-graphe', 'Graphe', 'graphe-etiquettes'));

    const section = document.createElement('section');
    section.id = 'historique-lus';
    section.className = 'historique-lus';
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', 'onglet-lus');
    section.hidden = true;
    const outils = document.createElement('p');
    outils.className = 'historique-outils';
    const interrupteur = document.createElement('button');
    interrupteur.type = 'button';
    interrupteur.className = 'menu-button';
    interrupteur.dataset.reglage = 'historique';
    const effacer = document.createElement('button');
    effacer.type = 'button';
    effacer.className = 'menu-button';
    effacer.dataset.historique = 'effacer';
    effacer.textContent = 'Effacer l\'historique';
    outils.append(interrupteur, effacer);
    const grille = document.createElement('div');
    grille.className = 'grille';
    section.append(outils, grille);

    page.insertBefore(onglets, favoris);
    favoris.after(section);
    if (collection) section.after(collection);
    if (graphe) (collection || section).after(graphe);
    majBoutonsHistorique();
    montrerOnglet(ongletDeLAdresse(), false);
    afficherHistorique();   // compte de l'onglet
    if (collection && typeof compterCollection === 'function') compterCollection();   // compte de l'onglet « Collection »
  };
  // Après installerPageFavoris (accueil_favoris.js), qui pose le panneau #favoris dans la page
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(installer, 0));
  else setTimeout(installer, 0);
})();

document.addEventListener('click', (e) => {
  if (!e.target.closest) return;
  const onglet = e.target.closest('.onglets-favoris [role="tab"]');
  if (onglet) { montrerOnglet(Object.keys(ONGLETS_FAVORIS).find(n => ONGLETS_FAVORIS[n].onglet === onglet.id)); return; }
  const retirer = e.target.closest('.historique-retirer');
  if (retirer) {
    const cle = retirer.closest('.carte-lue')?.dataset.cle;
    ecrireHistorique(lireHistorique().filter(x => x.lien !== cle));
    return;
  }
  // « Effacer l'historique » : deux clics, confirmation sur le bouton (pas de fenêtre), retour au texte après 5 s
  const effacer = e.target.closest('[data-historique="effacer"]');
  if (!effacer) return;
  if (effacer.dataset.confirmer !== 'oui') {
    effacer.dataset.confirmer = 'oui';
    effacer.textContent = 'Confirmer : tout effacer ?';
    clearTimeout(effacer.minuterie);
    effacer.minuterie = setTimeout(() => {
      delete effacer.dataset.confirmer;
      effacer.textContent = 'Effacer l\'historique';
    }, 5000);
    return;
  }
  clearTimeout(effacer.minuterie);
  delete effacer.dataset.confirmer;
  effacer.textContent = 'Effacer l\'historique';
  ecrireHistorique([]);
});

// Flèches gauche et droite entre les onglets (motif « onglets » de l'accessibilité), en boucle
document.addEventListener('keydown', (e) => {
  const onglet = e.target.closest ? e.target.closest('.onglets-favoris [role="tab"]') : null;
  if (!onglet || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  const noms = ongletsPresents();
  const ici = noms.findIndex(n => ONGLETS_FAVORIS[n].onglet === onglet.id);
  const suivant = noms[(ici + (e.key === 'ArrowRight' ? 1 : -1) + noms.length) % noms.length];
  montrerOnglet(suivant);
  document.getElementById(ONGLETS_FAVORIS[suivant].onglet).focus();
  e.preventDefault();
});

document.addEventListener('kioske-historique', afficherHistorique);
document.addEventListener('kioske-favoris', () => {
  if (!document.getElementById('historique-lus')?.hidden) afficherHistorique();
});
document.addEventListener('DOMContentLoaded', majBoutonsHistorique);
