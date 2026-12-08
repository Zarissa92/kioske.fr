// Nouveautés : ce qui donne envie de revenir, sans rien envoyer au site.
//  - « Depuis ta visite » (accueil) : galerie des articles arrivés depuis la dernière visite, et un point sur
//    l'étiquette de chaque source qui a du nouveau. Les arrivées de la semaine sont dans /nouveautes.json
//    (donnees_nouveautes, kioske/rendu.py : [id, arrivée en minutes, rang de la source, titre, image, adresse,
//    source]) ; la comparaison avec la dernière visite se fait ici, dans le navigateur.
//  - Bienvenue (accueil) : à la toute première visite, une ligne mène à « Comment ça marche ? ». Elle se fonde sur
//    kioske_visite (pas de référence = première visite) : aucune clé de plus. La fermer, ou suivre son lien, fait
//    comme « Tout marquer comme vu » (la référence passe à maintenant) : elle ne revient plus.
//  - « Reprendre où tu en étais » (accueil) : les derniers favoris pas encore lus, et la dernière lecture quand
//    l'historique est activé. Cartes faites par boiteCarte (accueil_favoris.js), comme partout ailleurs.
//
// Visite : une nouvelle visite commence après PAUSE_VISITE sans activité sur le site (toutes les pages comptent).
// Sa référence est la fin de la visite d'avant (dernière activité) : est « nouveau » ce qui est arrivé depuis.
// Clés du navigateur :
//   kioske_visite       : donnée {reference, activite, sources} (ms). sources : {clé de source: ms}, l'étiquette
//                         ouverte pendant la visite (son point s'éteint). Hors de REGLAGES, hors de la sauvegarde.
//   kioske-nouveautes   : interrupteur de la galerie et des points (GALERIES, static/theme.js : un réglage).
//   kioske-reprendre    : interrupteur du bandeau « Reprendre » (GALERIES, static/theme.js : un réglage).
// Désactivées, les nouveautés n'écrivent plus rien (la date de visite n'avance plus).

const CLE_VISITE = 'kioske_visite';
const PAUSE_VISITE = 30 * 60 * 1000;          // ms sans activité : la visite suivante est une nouvelle visite
const INTERVALLE_ACTIVITE = 60 * 1000;        // ms entre deux notes d'activité, page visible
const FICHIER_NOUVEAUTES = '/nouveautes.json';
const NOUVEAUTES_MAX = 300;                   // cartes de la galerie « Depuis ta visite », au plus
const NOUVEAUTES_DANS_LA_PAGE = 12;           // créées tout de suite ; les autres au premier geste (completerGalerie)
const REPRENDRE_MAX = 6;                      // cartes du bandeau « Reprendre où tu en étais »

const nouveautesActives = () => document.documentElement.dataset.nouveautes !== 'non';
const reprendreActif = () => document.documentElement.dataset.reprendre !== 'non';
const estNombre = (n) => typeof n === 'number' && isFinite(n);

// ----- Visite -----

function lireVisite() {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_VISITE) || 'null');
    if (!v || typeof v !== 'object' || !estNombre(v.activite)) return null;
    const sources = {};
    if (v.sources && typeof v.sources === 'object') {
      Object.entries(v.sources).forEach(([cle, ms]) => { if (estNombre(ms)) sources[cle] = ms; });
    }
    return { reference: estNombre(v.reference) ? v.reference : null, activite: v.activite, sources };
  } catch (e) { return null; }
}

function ecrireVisite(v) {
  try { localStorage.setItem(CLE_VISITE, JSON.stringify(v)); } catch (e) {}
}

// Note l'activité. Après PAUSE_VISITE sans activité, la visite d'avant devient la référence (les étiquettes
// ouvertes pendant elle sont oubliées). Première visite : pas de référence, donc rien de « nouveau ».
// Renvoie la visite, et si une nouvelle visite vient de commencer.
function noterVisite(maintenant = Date.now()) {
  const v = lireVisite();
  if (!v) {
    const premiere = { reference: null, activite: maintenant, sources: {} };
    ecrireVisite(premiere);
    return { visite: premiere, nouvelle: true };
  }
  const nouvelle = maintenant - v.activite > PAUSE_VISITE;
  const visite = nouvelle
    ? { reference: v.activite, activite: maintenant, sources: {} }
    : { reference: v.reference, activite: Math.max(v.activite, maintenant), sources: v.sources };
  ecrireVisite(visite);
  return { visite, nouvelle };
}

// « Tout marquer comme vu » : la référence passe à maintenant
function marquerToutVu(maintenant = Date.now()) {
  ecrireVisite({ reference: maintenant, activite: maintenant, sources: {} });
}

// Étiquette d'une source ouverte : son point s'éteint jusqu'à la prochaine arrivée
function marquerSourceVue(cle, maintenant = Date.now()) {
  const v = lireVisite();
  if (!v || !cle) return;
  v.sources[cle] = maintenant;
  ecrireVisite(v);
}

// ----- Données -----

let nouveautesCache = null;   // promesse du fichier, une fois par page
function chargerNouveautes() {
  if (!nouveautesCache) {
    nouveautesCache = fetch(FICHIER_NOUVEAUTES, { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => (d && Array.isArray(d.articles) && Array.isArray(d.sources) ? d : { sources: [], articles: [] }))
      .catch(() => { nouveautesCache = null; return { sources: [], articles: [] }; });
  }
  return nouveautesCache;
}

// Arrivées postérieures à la référence (déjà triées de la plus récente à la plus ancienne par le build)
function arriveesDepuis(donnees, reference) {
  if (!estNombre(reference)) return [];
  return donnees.articles.filter(a => Array.isArray(a) && estNombre(a[1]) && a[1] * 60000 > reference);
}

// Nombre d'arrivées par source, sans celles d'avant l'ouverture de son étiquette pendant cette visite
function comptesParSource(donnees, visite) {
  const comptes = new Map();
  arriveesDepuis(donnees, visite.reference).forEach(a => {
    const cle = donnees.sources[a[2]];
    if (typeof cle !== 'string') return;
    const vue = visite.sources[cle];
    if (estNombre(vue) && a[1] * 60000 <= vue) return;
    comptes.set(cle, (comptes.get(cle) || 0) + 1);
  });
  return comptes;
}

// « aujourd'hui à 14 h 05 », « hier à 9 h 30 », « mardi 25/11 à 18 h 00 »
function dateDeVisite(ms, maintenant = Date.now()) {
  const d = new Date(ms);
  const heure = d.getHours() + ' h ' + String(d.getMinutes()).padStart(2, '0');
  const jour = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ecart = Math.round((jour(new Date(maintenant)) - jour(d)) / 86400000);
  if (ecart === 0) return 'aujourd\'hui à ' + heure;
  if (ecart === 1) return 'hier à ' + heure;
  const nom = d.toLocaleDateString('fr-FR', { weekday: 'long' });
  return nom + ' ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + ' à ' + heure;
}

// ----- Affichage : points sur les étiquettes -----

function poserPoints(comptes) {
  document.querySelectorAll('.nuage .tag[data-source-key]').forEach(tag => {
    tag.querySelectorAll(':scope > .point-nouveau, :scope > .point-nouveau-texte').forEach(el => el.remove());
    tag.classList.remove('tag-nouveau');
    const n = comptes.get(tag.dataset.sourceKey) || 0;
    if (!n) return;
    const point = document.createElement('span');
    point.className = 'point-nouveau';
    point.setAttribute('aria-hidden', 'true');
    point.title = n + (n > 1 ? ' nouveaux articles' : ' nouvel article') + ' depuis ta visite';
    const texte = document.createElement('span');
    texte.className = 'point-nouveau-texte sr-only';
    texte.textContent = ' (' + n + (n > 1 ? ' nouveaux' : ' nouveau') + ')';
    tag.classList.add('tag-nouveau');
    tag.append(point, texte);
  });
}

// ----- Affichage : galerie « Depuis ta visite » -----

function placerSurAccueil(section, avant) {
  const main = document.querySelector('main.panel');
  if (!main) return false;
  const repere = avant && main.querySelector(avant);
  if (repere) main.insertBefore(section, repere);
  else {
    const titre = main.querySelector(':scope > .mon-kioske-entete, :scope > h1');   // Mon KiosKe : le h1 est dans l'en-tête
    main.insertBefore(section, titre ? titre.nextSibling : main.firstChild);
  }
  return true;
}

function afficherGalerieNouveautes(arrivees, reference) {
  document.querySelectorAll('.galerie-nouveautes').forEach(el => el.remove());
  arrivees = arrivees.filter(a => sourceDansMonKioske(a[6]));   // Mon KiosKe : le nombre annoncé suit les sources cochées
  if (!arrivees.length) return;
  const liste = arrivees.slice(0, NOUVEAUTES_MAX).map(a => [a[0], a[3], a[4], a[5], a[6]]);

  const bloc = document.createElement('div');
  bloc.className = 'galerie-nouveautes';
  const titre = document.createElement('h2');
  titre.className = 'galerie-titre';
  titre.id = 'titre-nouveautes';
  titre.textContent = 'Depuis ta visite';
  const resume = document.createElement('p');
  resume.className = 'nouveautes-resume';
  const n = arrivees.length;
  resume.textContent = n + (n > 1 ? ' nouveaux articles' : ' nouvel article') + ' depuis ' + dateDeVisite(reference) + '. ';
  const vu = document.createElement('button');
  vu.type = 'button';
  vu.className = 'nouveautes-vu';
  vu.textContent = 'Tout marquer comme vu';
  vu.addEventListener('click', () => {
    marquerToutVu();
    afficherNouveautes();
    const suite = document.querySelector('main.panel h2, main.panel .tag');
    if (suite && typeof suite.focus === 'function') { suite.setAttribute('tabindex', '-1'); suite.focus(); }
  });
  resume.append(vu, ' ', lienAide('depuis-ta-derniere-visite'));

  const slider = document.createElement('section');
  slider.className = 'galerie-slider';
  slider.setAttribute('aria-labelledby', 'titre-nouveautes');
  const gauche = document.createElement('button');
  gauche.className = 'galerie-arrow-left';
  gauche.type = 'button';
  gauche.setAttribute('aria-label', 'Défiler vers la gauche');
  gauche.textContent = '<';
  const droite = document.createElement('button');
  droite.className = 'galerie-arrow-right';
  droite.type = 'button';
  droite.setAttribute('aria-label', 'Défiler vers la droite');
  droite.textContent = '>';
  const galerie = document.createElement('div');
  galerie.className = 'galerie';
  galerie.dataset.cartes = 'enveloppe';
  galerie.dataset.repli = 'carte';
  liste.slice(0, NOUVEAUTES_DANS_LA_PAGE).forEach(carte => galerie.appendChild(creerCarteGalerie(galerie, carte)));
  // Le reste au premier geste (completerGalerie, galerie.js), comme les autres galeries
  galerie.resteACharger = liste.slice(NOUVEAUTES_DANS_LA_PAGE);
  galerie.creerCarte = (carte) => creerCarteGalerie(galerie, carte);
  galerie.apresChargement = () => { if (typeof appliquerFiltreAccueil === 'function') appliquerFiltreAccueil(); };
  slider.append(gauche, galerie, droite);
  bloc.append(titre, resume, slider);

  // Après « Les Unes du Jour » et « Les plus vus » : le repère est la galerie qui les suit, toujours écrite
  if (!placerSurAccueil(bloc, '.galerie-derniers')) return;
  brancherGalerie(slider);
  brancherBoucle(galerie);
  if (typeof updateCartesFavorites === 'function') updateCartesFavorites();
  // Sources cochées (flux personnalisé) et catégories masquées : comme pour les autres galeries
  if (typeof appliquerFiltreAccueil === 'function') appliquerFiltreAccueil();
  remplirGaleriesMonKioske();
}

let affichageEnCours = 0;
async function afficherNouveautes() {
  if (document.body.dataset.page !== 'accueil') return;
  const tour = ++affichageEnCours;
  if (!nouveautesActives()) { poserPoints(new Map()); afficherGalerieNouveautes([], null); return; }
  const visite = lireVisite();
  if (!visite || !estNombre(visite.reference)) { poserPoints(new Map()); afficherGalerieNouveautes([], null); return; }
  const donnees = await chargerNouveautes();
  if (tour !== affichageEnCours) return;   // un affichage plus récent a été demandé entre-temps
  poserPoints(comptesParSource(donnees, visite));
  afficherGalerieNouveautes(arriveesDepuis(donnees, visite.reference), visite.reference);
}

// ----- Affichage : bienvenue (première visite) -----

// Première visite : kioske_visite existe (noterVisite vient de l'écrire) mais n'a pas encore de référence. Elle en
// reçoit une après 30 min d'absence, ou quand on ferme ce bandeau. Nouveautés désactivées : rien n'est noté, on ne
// sait donc pas si c'est une première visite, et le bandeau ne s'affiche pas (il écrirait dans kioske_visite).
function afficherBienvenue() {
  if (document.body.dataset.page !== 'accueil') return;
  document.querySelectorAll('.bienvenue').forEach(el => el.remove());
  if (!nouveautesActives()) return;
  const visite = lireVisite();
  if (!visite || visite.reference !== null) return;

  const bandeau = document.createElement('aside');
  bandeau.className = 'bienvenue';
  bandeau.setAttribute('aria-label', 'Bienvenue');
  const texte = document.createElement('p');
  texte.append('Première visite ? KiosKe rassemble des articles de médias indépendants, sans compte ni pistage. ');
  const lien = lienAide('ce-quest-kioske', 'Voir comment ça marche →');
  texte.appendChild(lien);
  const fermer = document.createElement('button');
  fermer.type = 'button';
  fermer.className = 'bienvenue-fermer';
  fermer.setAttribute('aria-label', 'Fermer le message de bienvenue');
  fermer.textContent = '×';
  // Fermer ou suivre le lien : vu une fois, c'est assez. marquerToutVu donne la référence qui manquait (rien n'est
  // « nouveau » à la première visite : on ne perd aucune nouveauté).
  lien.addEventListener('click', () => marquerToutVu());
  fermer.addEventListener('click', () => {
    marquerToutVu();
    bandeau.remove();
    // Le bouton disparaît avec le bandeau : le focus irait sur <body>. On le pose sur le contenu (lien d'évitement).
    const contenu = document.getElementById('contenu');
    if (contenu) contenu.focus();
  });
  bandeau.append(texte, fermer);
  placerSurAccueil(bandeau, '.galerie-nouveautes, .galerie-derniers, .galerie-unes, .galerie-plus-lus');
}

// ----- Affichage : « Reprendre où tu en étais » -----

const dateAjout = (ms) => {
  const d = new Date(ms);
  return 'Ajouté le ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
};

// Cartes du bandeau : la dernière lecture (historique activé), puis les favoris pas encore lus, du plus récent
// ajout au plus ancien. Sans historique, on ne sait pas ce qui a été lu : les derniers favoris ajoutés.
function articlesAReprendre() {
  const favoris = getFavorites();
  const actif = typeof historiqueActif === 'function' && historiqueActif();
  const lus = actif && typeof lireHistorique === 'function' ? lireHistorique() : [];
  const dejaLus = new Set(lus.map(e => e.lien));
  const cartes = [];
  if (lus.length) {
    cartes.push({ cle: lus[0].lien, data: lus[0], favori: Boolean(favoris[lus[0].lien]),
                  meta: ['Dernière lecture', lus[0].source].filter(x => x).join(' · ') });
  }
  Object.entries(favoris)
    .filter(([cle, data]) => data && typeof data === 'object' && !dejaLus.has(cle))
    .sort((a, b) => horodatageAjout(b[1]) - horodatageAjout(a[1]))
    .slice(0, REPRENDRE_MAX - cartes.length)
    .forEach(([cle, data]) => cartes.push({
      cle, data, favori: true,
      meta: [actif ? 'Pas encore lu' : (horodatageAjout(data) ? dateAjout(horodatageAjout(data)) : ''), data.source]
        .filter(x => x).join(' · ') || undefined
    }));
  return { cartes, actif };
}

function afficherReprendre() {
  if (document.body.dataset.page !== 'accueil') return;
  document.querySelectorAll('.reprendre').forEach(el => el.remove());
  if (!reprendreActif()) return;
  const { cartes, actif } = articlesAReprendre();
  if (!cartes.length) return;

  const section = document.createElement('section');
  section.className = 'reprendre';
  section.setAttribute('aria-labelledby', 'titre-reprendre');
  const titre = document.createElement('h2');
  titre.className = 'galerie-titre';
  titre.id = 'titre-reprendre';
  titre.textContent = 'Reprendre où tu en étais';
  // Même allure que les galeries de l'accueil (flèches, largeur des cartes, marges), pour que les cartes tombent
  // dans les mêmes colonnes ; les cartes restent celles des favoris (boiteCarte)
  const slider = document.createElement('div');
  slider.className = 'galerie-slider';
  const fleche = (sens, texte, nom) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'galerie-arrow-' + sens;
    b.setAttribute('aria-label', nom);
    b.textContent = texte;
    return b;
  };
  const grille = document.createElement('div');
  grille.className = 'galerie';
  const mythiques = typeof getMythiques === 'function' ? getMythiques() : [];
  cartes.forEach(({ cle, data, meta, favori }) => grille.appendChild(boiteCarte(cle, data, { meta, favori, mythiques })));
  slider.append(fleche('left', '<', 'Défiler vers la gauche'), grille, fleche('right', '>', 'Défiler vers la droite'));
  const liens = document.createElement('p');
  liens.className = 'reprendre-liens';
  const tous = document.createElement('a');
  tous.href = '/menu/favoris/';
  tous.textContent = 'Tous mes favoris';
  liens.appendChild(tous);
  if (!actif) {
    liens.append(' · ');
    const reglage = document.createElement('a');
    reglage.href = '/menu/parametres/';
    reglage.textContent = 'Activer l\'historique';
    liens.append(reglage, ' pour ne garder ici que les favoris pas encore lus');
  }
  section.append(titre, slider, liens);
  // Dernière galerie : après toutes les autres, avant les blocs des catégories
  if (placerSurAccueil(section, 'main.panel > .groupes')) brancherGalerie(slider);   // flèches (galerie.js)
}

// ----- Branchements -----

function noterActivite() {
  if (!nouveautesActives() || document.visibilityState === 'hidden') return;
  const { nouvelle } = noterVisite();
  if (nouvelle) afficherNouveautes();   // onglet resté ouvert plus de 30 min : la nouvelle visite s'affiche
}

document.addEventListener('DOMContentLoaded', () => {
  if (nouveautesActives()) noterVisite();
  afficherBienvenue();   // après noterVisite : c'est lui qui crée la visite d'une première venue
  afficherReprendre();
  afficherNouveautes();
  setInterval(noterActivite, INTERVALLE_ACTIVITE);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') noterActivite();
    else if (nouveautesActives()) noterVisite();   // dernière activité au moment où on quitte la page
  });
  // Étiquette d'une source ouverte : son point s'éteint (clic ou clavier : c'est un bouton)
  document.addEventListener('click', (e) => {
    const tag = e.target.closest && e.target.closest('.nuage .tag-nouveau[data-source-key]');
    if (!tag || !nouveautesActives()) return;
    marquerSourceVue(tag.dataset.sourceKey);
    tag.querySelectorAll(':scope > .point-nouveau, :scope > .point-nouveau-texte').forEach(el => el.remove());
    tag.classList.remove('tag-nouveau');
  });
});
document.addEventListener('kioske-favoris', afficherReprendre);
document.addEventListener('kioske-historique', afficherReprendre);
