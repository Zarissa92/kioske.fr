// Notifications. Désactivées par défaut ; la cloche est toujours là (barre du haut). Trois types, chacun avec sa
// case dans le panneau de la cloche :
//  - les nouveaux flux ajoutés au site (si un flux personnalisé est choisi ; appelé par flux_personnalise.js) ;
//  - les mises à jour du site : nouveaux points de la page Mise à jour (menu/Mise_à_jours.md), le changelog seul ;
//  - la vie du site : nouveaux documents du Menu (kioske_notif_vie, indépendant des mises à jour).
// Le site n'a pas de serveur qui pousse les nouveautés : les notifications arrivent pendant que le site
// est ouvert (dans un onglet ou dans l'app installée). Rien ne passe par un service tiers.
//
// Deux choses distinctes :
//  - la notification système (celle du téléphone ou du bureau), qui demande l'autorisation du navigateur ;
//  - la liste « Mes notifications » du panneau, gardée dans le navigateur, avec le point rouge sur la cloche.
//
// Les notifications d'articles sont gardées dans ce fichier, désactivées : NOTIF_ARTICLES = true les remet en service.

const NOTIF_ARTICLES = false;                        // notifications des nouveaux articles (en pause)

const NOTIF_ACTIVEES_KEY = 'kioske_notifications';   // « 1 » si l'utilisateur veut les nouveaux flux
const NOTIF_SITE_KEY = 'kioske_notif_site';          // « 1 » si l'utilisateur veut les changements du site
const NOTIF_VIE_KEY = 'kioske_notif_vie';            // « 1 » / « 0 » : vie du site (nouveaux documents du Menu). Absente : suit l'ancien interrupteur
const MAJ_URL = '/menu/mise-a-jours/';               // page Mise à jour, construite par le build
const MAJ_VUES_KEY = 'kioske_maj_vues';              // points de la page Mise à jour déjà connus
const MAJ_EFFACEES_KEY = 'kioske_maj_effacees';      // points effacés avec « Tout effacer » : ils ne reviennent pas
const MENU_URL = '/menu/';                           // sommaire de la page Menu (documents et catégories)
const MENU_VUES_KEY = 'kioske_menu_vues';            // documents du Menu déjà connus
const NOTIF_VUES_KEY = 'kioske_notifications_vues';  // adresses des articles déjà vus (articles, en pause)
const NOTIF_INTERVALLE = 30 * 60 * 1000;             // ms entre deux vérifications (articles, en pause)
const NOTIF_MAX_VUES = 5000;                         // au-delà, les plus anciennes sont oubliées
const EFFACEES_MAX = 1000;                           // identifiants et points effacés gardés : les plus anciens sont oubliés
const ICONE_NOTIFICATION = '/icon-192.png';
let notifTimer = null;

// ----- Stockage dans le navigateur ---------------------------------------------------------------------------
// try/catch partout : localStorage peut être interdit (cookies bloqués, certains modes privés). Les notifications
// sont alors simplement désactivées, sans erreur.

// Interrupteur gardé en « 1 » / « 0 »
function lireInterrupteur(cle) {
  try { return localStorage.getItem(cle) === '1'; } catch (e) { return false; }
}
function ecrireInterrupteur(cle, actif) {
  try { localStorage.setItem(cle, actif ? '1' : '0'); } catch (e) {}
}

// Des fonctions classiques plutôt que des « const » : elles existent dès le chargement du bundle, quel que soit
// l'ordre des fichiers
function notificationsActivees() { return lireInterrupteur(NOTIF_ACTIVEES_KEY); }
function setNotificationsActivees(actif) { ecrireInterrupteur(NOTIF_ACTIVEES_KEY, actif); }
function siteNotifActive() { return lireInterrupteur(NOTIF_SITE_KEY); }
function setSiteNotifActive(actif) { ecrireInterrupteur(NOTIF_SITE_KEY, actif); }
function setVieNotifActive(actif) { ecrireInterrupteur(NOTIF_VIE_KEY, actif); }

// Vie du site : si le réglage n'existe pas encore (avant cette case), il suit l'ancien interrupteur « changements
// du site », qui couvrait les deux. Ainsi, rien ne change pour qui l'avait activé.
function vieNotifActive() {
  try {
    const valeur = localStorage.getItem(NOTIF_VIE_KEY);
    return valeur === null ? siteNotifActive() : valeur === '1';
  } catch (e) { return false; }
}

// Tableau JSON gardé dans le navigateur (aussi utilisé par flux_personnalise.js). Illisible : tableau vide.
function lireTableau(cle) {
  try { return JSON.parse(localStorage.getItem(cle) || '[]'); } catch (e) { return []; }
}

function ecrireTableau(cle, valeurs) {
  try { localStorage.setItem(cle, JSON.stringify(valeurs)); } catch (e) {}
}

function lireArticlesVus() {
  return new Set(lireTableau(NOTIF_VUES_KEY));
}

function ecrireArticlesVus(ensemble) {
  ecrireTableau(NOTIF_VUES_KEY, [...ensemble].slice(-NOTIF_MAX_VUES));
}

// Texte d'un élément, espaces et retours à la ligne réduits à une espace. Les points de la page Mise à jour sont
// reconnus par ce texte : il doit être le même d'une lecture à l'autre, quelle que soit la mise en forme du HTML.
const texteNormalise = (element) => element.textContent.replace(/\s+/g, ' ').trim();

// ----- Notifications système ---------------------------------------------------------------------------------

function permissionNotifications() {
  return ('Notification' in window) ? Notification.permission : 'indisponible';
}

// Notification système. `tag` : une nouvelle notification du même tag remplace la précédente au lieu de s'empiler.
// `auClic` : en plus de ramener la page au premier plan.
function notificationSysteme(titre, corps, tag, auClic = () => {}) {
  const options = { body: corps, tag, icon: ICONE_NOTIFICATION };
  try {
    const notification = new Notification(titre, options);
    notification.onclick = () => { window.focus(); notification.close(); auClic(); };
  } catch (e) {
    // Certains navigateurs (téléphones, app installée) n'acceptent que celles du service worker
    if (navigator.serviceWorker) {
      navigator.serviceWorker.getRegistration().then(enregistrement => {
        if (enregistrement) enregistrement.showNotification(titre, options);
      });
    }
  }
}

// Notification système d'articles (en pause tant que NOTIF_ARTICLES est faux).
function afficherNotification(nouveaux) {
  const titre = nouveaux.length === 1 ? 'Nouvel article dans tes flux'
    : nouveaux.length + ' nouveaux articles dans tes flux';
  notificationSysteme(titre, nouveaux.slice(0, 3).map(article => article.title).join('\n'), 'kioske-flux');
}

// Envoie une notification système, si elle est autorisée ; au clic, ouvre le panneau des notifications (où
// s'affiche la mise à jour).
function envoyerNotification(titre, corps, tag) {
  if (permissionNotifications() !== 'granted') return;
  notificationSysteme(titre, corps, tag, ouvrirPanneauNotifications);
}

// Notification système quand une source nouvelle entre dans le site (appelée par flux_personnalise.js).
// Seulement si l'utilisateur a activé les notifications des nouveaux flux ; sinon le bandeau de la page suffit.
function notifierNouvellesSources(noms) {
  if (!notificationsActivees()) return;
  const titre = noms.length === 1 ? 'Nouveau flux ajouté' : noms.length + ' nouveaux flux ajoutés';
  envoyerNotification(titre, noms.slice(0, 3).join('\n'), 'kioske-nouveaux-flux');
}

// ----- Ce qui est vérifié : page Mise à jour, Menu, articles -------------------------------------------------
// Chaque vérification compare ce qu'elle lit à ce qu'elle a gardé la fois d'avant. « baseline » (à l'activation
// d'une case) : tout ce qui existe devient connu sans notification ; sinon, activer une case ferait pleuvoir une
// notification par point déjà publié. Une première lecture sans mémoire ne notifie rien, pour la même raison.

// Page Mise à jour : les points (éléments de liste sans sous-élément) et le contenu HTML de la zone de texte.
// cache 'no-cache' : le navigateur redemande la page au site (sinon il pourrait rendre une copie d'avant le point).
async function chargerMisesAJour() {
  const html = await fetch(MAJ_URL, { cache: 'no-cache' }).then(reponse => reponse.text());
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const zone = doc.querySelector('.menu-texte');
  if (!zone) return null;
  const points = [...zone.querySelectorAll('li')]
    .filter(li => !li.querySelector('li'))   // un élément qui contient une liste est un groupe (une date), pas un point
    .map(texteNormalise)
    .filter(Boolean);
  return { html: zone.innerHTML, points };
}

// Vérifie la page Mise à jour. Un point nouveau : une notification dans la liste (point rouge sur la cloche) et
// une notification système.
async function verifierMisesAJour(baseline = false) {
  if (!siteNotifActive() || permissionNotifications() !== 'granted') return;
  let maj;
  try { maj = await chargerMisesAJour(); } catch (e) { return; }
  if (!maj) return;
  const connus = lireTableau(MAJ_VUES_KEY);
  const nouveaux = (baseline || connus.length === 0) ? [] : maj.points.filter(point => !connus.includes(point));
  ecrireTableau(MAJ_VUES_KEY, maj.points);
  nouveaux.forEach(point => ajouterNotif('maj:' + point, 'maj', 'Mise à jour du site', point, MAJ_URL));
  if (nouveaux.length) {
    envoyerNotification('Mise à jour du site', nouveaux.slice(0, 3).join('\n'), 'kioske-maj');
  }
}

// Affiche la page Mise à jour dans le panneau, sans les points effacés (« Tout effacer »).
async function afficherMisesAJour() {
  const zone = document.getElementById('notif-maj-contenu');
  const bloc = document.getElementById('notif-maj');
  if (!zone || !bloc) return;
  let maj;
  try {
    maj = await chargerMisesAJour();
  } catch (e) {
    bloc.hidden = false;
    zone.textContent = 'Impossible de charger les mises à jour pour le moment.';
    return;
  }
  if (!maj) {
    bloc.hidden = true;   // rien à montrer : le bloc entier (titre compris) disparaît
    zone.textContent = '';
    majBarreNotifs();
    return;
  }
  const effacees = lireTableau(MAJ_EFFACEES_KEY);
  const contenu = document.createElement('div');
  contenu.innerHTML = maj.html;   // HTML de la page Mise à jour du site lui-même, écrit par le build
  // Les groupes (dates) sont repérés avant de retirer les points : après, un groupe vidé ne se distingue plus
  const groupes = [...contenu.querySelectorAll('li')].filter(li => li.querySelector('li'));
  contenu.querySelectorAll('li').forEach(li => {
    if (!li.querySelector('li') && effacees.includes(texteNormalise(li))) li.remove();
  });
  // Un groupe (date) dont tous les points sont effacés disparaît avec eux
  groupes.forEach(li => { if (!li.querySelector('li')) li.remove(); });
  zone.textContent = '';
  // Tout effacé : le bloc entier (titre compris) disparaît, et revient avec le premier point nouveau.
  bloc.hidden = !contenu.querySelector('li');
  zone.append(...contenu.childNodes);
  majBarreNotifs();
}

// Nouveaux documents dans le Menu : une notification (effaçable avec « Tout effacer »). Première lecture
// silencieuse. La page Mise à jour est exclue (ses points sont déjà notifiés).
async function verifierMenu(baseline = false) {
  if (!vieNotifActive()) return;
  let html;
  try { html = await fetch(MENU_URL, { cache: 'no-cache' }).then(reponse => reponse.text()); } catch (e) { return; }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const liens = new Map();   // adresse → titre affiché
  doc.querySelectorAll('a[href^="' + MENU_URL + '"]').forEach(lien => {
    const href = lien.getAttribute('href');
    if (href === MENU_URL || href.startsWith(MAJ_URL) || liens.has(href)) return;
    liens.set(href, texteNormalise(lien));
  });
  // Les catégories sont aussi des liens du sommaire. Une adresse qui sert de début à une autre est une catégorie
  // (/menu/<catégorie>/ devant /menu/<catégorie>/<document>/) : seuls les documents, au bout de l'arborescence, sont gardés.
  const adresses = [...liens.keys()];
  const documents = adresses.filter(adresse => !adresses.some(autre => autre !== adresse && autre.startsWith(adresse)));
  const connus = lireTableau(MENU_VUES_KEY);
  if (!baseline && connus.length > 0) {
    documents.filter(adresse => !connus.includes(adresse))
      .forEach(adresse => ajouterNotif('menu:' + adresse, 'menu', 'Nouveau dans Menu', liens.get(adresse) || adresse, adresse));
  }
  // Réunion avec les connus (pas un remplacement) : un document retiré puis remis ne notifie pas une seconde fois
  ecrireTableau(MENU_VUES_KEY, [...new Set([...connus, ...documents])]);
}

// Noms des sources cochées dans le flux personnalisé (les articles de l'index ne portent que le nom).
function nomsSourcesChoisies() {
  const choix = getCustomFluxSources();
  const noms = new Set();
  Object.keys(choix).forEach(cle => {
    if (choix[cle] && window.sourcesMetadata && window.sourcesMetadata[cle]) {
      noms.add(window.sourcesMetadata[cle].name);
    }
  });
  return noms;
}

// Vérifie l'index des articles (en pause tant que NOTIF_ARTICLES est faux) : les articles nouveaux des sources
// du flux personnalisé.
async function verifierNouveautes(baseline = false) {
  if (!NOTIF_ARTICLES) return;
  if (!notificationsActivees() || permissionNotifications() !== 'granted' || !isFluxPersonnalise()) return;
  let index;
  try {
    index = await fetch('/articles-index.json', { cache: 'no-cache' }).then(reponse => reponse.json());
  } catch (e) { return; }
  const vus = lireArticlesVus();
  const noms = nomsSourcesChoisies();
  const nouveaux = (baseline || vus.size === 0) ? [] : index.filter(article => noms.has(article.source) && !vus.has(article.link));
  index.forEach(article => vus.add(article.link));
  ecrireArticlesVus(vus);
  nouveaux.forEach(article => ajouterNotif('article:' + article.link, 'article', article.title, article.source, article.link));
  if (nouveaux.length) afficherNotification(nouveaux);
}

// Vérification des articles toutes les NOTIF_INTERVALLE, tant que la page reste ouverte (en pause)
function demarrerVerification() {
  if (!NOTIF_ARTICLES) return;
  arreterVerification();   // jamais deux minuteries en même temps
  notifTimer = setInterval(() => verifierNouveautes(), NOTIF_INTERVALLE);
}

function arreterVerification() {
  if (notifTimer !== null) clearInterval(notifTimer);
  notifTimer = null;
}

// ----- Activer et désactiver chaque type ---------------------------------------------------------------------

// Demande l'autorisation. Le navigateur n'accepte la demande que pendant un geste de l'utilisateur (ici, cocher
// une case). Renvoie « granted », « denied », « default » ou « indisponible ».
async function demanderAutorisation() {
  if (!('Notification' in window)) return 'indisponible';
  let autorisation = Notification.permission;
  if (autorisation === 'default') autorisation = await Notification.requestPermission();
  return autorisation;
}

// Activation commune aux trois cases : autorisation, interrupteur, puis première vérification en « baseline »
// (tout ce qui existe devient connu, sans notification). Renvoie « granted » si activé, sinon la réponse du
// navigateur (la case est alors décochée).
async function activerType(ecrireActif, verifierBaseline) {
  const autorisation = await demanderAutorisation();
  if (autorisation !== 'granted') return autorisation;
  ecrireActif(true);
  await verifierBaseline();
  return 'granted';
}

// Case « nouveaux flux ». La vérification des articles est en pause : verifierNouveautes et demarrerVerification
// ne font rien tant que NOTIF_ARTICLES est faux.
async function activerNotifications() {
  const resultat = await activerType(setNotificationsActivees, () => verifierNouveautes(true));
  if (resultat === 'granted') demarrerVerification();
  return resultat;
}

function desactiverNotifications() {
  setNotificationsActivees(false);
  arreterVerification();
}

// Case « mises à jour du site » (changelog seul)
function activerNotifSite() { return activerType(setSiteNotifActive, () => verifierMisesAJour(true)); }
function desactiverNotifSite() { setSiteNotifActive(false); }

// Case « vie du site » (nouveaux documents du Menu)
function activerNotifVie() { return activerType(setVieNotifActive, () => verifierMenu(true)); }
function desactiverNotifVie() { setVieNotifActive(false); }

// ----- Liste « Mes notifications » ---------------------------------------------------------------------------
// Elles restent jusqu'à « Tout effacer ». Fermer le panneau les marque comme lues : le point rouge s'éteint et
// elles quittent la liste affichée (qui ne montre que les non lues), mais restent gardées jusqu'à « Tout effacer ».
// Chaque notification : { id, type ('maj', 'menu', 'flux', 'article'), titre, texte, lien, date, lue }.
const NOTIFS_KEY = 'kioske_notifs';                   // liste des notifications
const NOTIFS_EFFACEES_KEY = 'kioske_notifs_effacees'; // identifiants effacés : ils ne reviennent pas
const NOTIFS_MAX = 100;

function lireNotifs() { return lireTableau(NOTIFS_KEY); }

function ecrireNotifs(liste) { ecrireTableau(NOTIFS_KEY, liste.slice(-NOTIFS_MAX)); }

function notifsNonLues() { return lireNotifs().filter(notif => !notif.lue).length; }

// Ajoute une notification, une seule fois par identifiant (sauf si elle a été effacée). L'identifiant est tiré
// de son sujet (« maj:<texte du point> », « menu:<adresse> »…) : une même nouveauté vue deux fois n'en fait qu'une.
function ajouterNotif(id, type, titre, texte, lien = '') {
  if (lireTableau(NOTIFS_EFFACEES_KEY).includes(id)) return;
  const liste = lireNotifs();
  if (liste.some(notif => notif.id === id)) return;
  liste.push({ id, type, titre, texte, lien, date: new Date().toISOString(), lue: false });
  ecrireNotifs(liste);
  majCloche();
  // Panneau ouvert : la nouvelle notification s'affiche tout de suite
  const panneau = document.getElementById('container-notifications');
  if (panneau && !panneau.hidden) majListeNotifs();
}

// Notifications affichées dans le panneau ouvert : seules celles-ci passent en « lues » à la fermeture
// (une notification arrivée pendant que le panneau est ouvert, et jamais affichée, reste non lue).
let notifsAffichees = [];

function marquerNotifsLues() {
  const affichees = new Set(notifsAffichees);
  ecrireNotifs(lireNotifs().map(notif => affichees.has(notif.id) ? Object.assign({}, notif, { lue: true }) : notif));
  majCloche();
}

// « Tout effacer » : ne touche qu'aux notifications (ni flux, ni réglages, ni page Mise à jour).
function toutEffacerNotifs() {
  annoncerNotifs('Notifications effacées');
  const ids = lireNotifs().map(notif => notif.id);
  ecrireTableau(NOTIFS_EFFACEES_KEY, [...lireTableau(NOTIFS_EFFACEES_KEY), ...ids].slice(-EFFACEES_MAX));
  ecrireNotifs([]);
  majCloche();
  majListeNotifs();
  // La mise à jour affichée est effacée aussi : ses points actuels ne reviennent pas (les nouveaux, si).
  // Page illisible : rien n'est ajouté aux effacés, le bloc est quand même réaffiché.
  chargerMisesAJour()
    .then(maj => {
      const points = maj ? maj.points : [];
      ecrireTableau(MAJ_EFFACEES_KEY, [...lireTableau(MAJ_EFFACEES_KEY), ...points].slice(-EFFACEES_MAX));
    })
    .catch(() => {})
    .then(() => afficherMisesAJour());
}

// Affiche la liste dans le panneau (seulement les notifications non lues, la plus récente en haut).
function majListeNotifs() {
  const zone = document.getElementById('notif-liste');
  if (!zone) return;
  const liste = lireNotifs().filter(notif => !notif.lue).reverse();
  notifsAffichees = liste.map(notif => notif.id);
  zone.textContent = '';
  majBarreNotifs();
  if (liste.length === 0) {
    const vide = document.createElement('p');
    vide.className = 'notif-vide';
    vide.textContent = 'Aucune notification non lue.';
    zone.appendChild(vide);
    return;
  }
  const ul = document.createElement('ul');
  ul.className = 'notif-liste-items';
  liste.forEach(notif => {
    const li = document.createElement('li');
    // Un bloc par notification : son type (petit, au-dessus), son sujet (lien), son moment
    const titre = document.createElement('strong');
    titre.className = 'notif-type';
    titre.textContent = notif.titre;
    let texte;
    if (notif.lien) {
      // Lien vers le sujet de la notification (pas de lien pour les flux). Une adresse hors du site s'ouvre dans
      // un autre onglet, sans lui donner accès à cette page (noopener) ni lui dire d'où vient la visite (noreferrer).
      texte = document.createElement('a');
      texte.href = notif.lien;
      if (/^https?:\/\//.test(notif.lien)) { texte.target = '_blank'; texte.rel = 'noopener noreferrer'; }
    } else {
      texte = document.createElement('span');
    }
    texte.className = 'notif-texte';
    texte.textContent = notif.texte;   // textContent : le texte d'une notification n'est jamais du HTML
    li.append(titre, texte);
    const quand = dateNotif(notif.date);
    if (quand) {
      const date = document.createElement('time');
      date.className = 'notif-date';
      date.dateTime = notif.date;
      date.textContent = quand;
      li.append(date);
    }
    ul.appendChild(li);
  });
  zone.appendChild(ul);
}

// Moment d'une notification, court : « aujourd'hui à 14 h 10 », « hier à 9 h 05 », « le 02/12 à 18 h 30 ».
// '' si la date est absente ou illisible (notification d'une ancienne version).
function dateNotif(iso) {
  const date = new Date(iso || '');
  if (isNaN(date)) return '';
  const deux = (nombre) => String(nombre).padStart(2, '0');
  const heure = `${date.getHours()} h ${deux(date.getMinutes())}`;
  const jour = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const ecart = Math.round((jour(new Date()) - jour(date)) / 86400000);
  if (ecart === 0) return `aujourd'hui à ${heure}`;
  if (ecart === 1) return `hier à ${heure}`;
  return `le ${deux(date.getDate())}/${deux(date.getMonth() + 1)} à ${heure}`;
}

// Barre d'actions du panneau, sous le titre et hors de la zone qui défile : le nombre de notifications non lues et
// « Tout effacer », toujours visibles. Avant (jusqu'au 2026-12-04), le bouton était sous la liste, elle-même sous
// l'explication et les réglages : il fallait défiler pour l'atteindre. Désactivé quand il n'y a rien à effacer
// (ni notification non lue, ni mise à jour affichée). Appelée par la liste et par l'affichage de la mise à jour.
function majBarreNotifs() {
  const compte = document.getElementById('notif-compte');
  const bouton = document.getElementById('notif-tout-effacer');
  if (!compte || !bouton) return;
  const nombre = lireNotifs().filter(notif => !notif.lue).length;
  compte.textContent = nombre ? `${nombre} non lue${nombre > 1 ? 's' : ''}` : 'Rien de nouveau';
  const majVisible = document.getElementById('notif-maj')?.hidden === false;
  bouton.disabled = nombre === 0 && !majVisible;
}

// Annonce aux lecteurs d'écran (zone aria-live du panneau)
function annoncerNotifs(texte) {
  const zone = document.getElementById('notif-annonce');
  if (zone) zone.textContent = texte;
}

// La cloche est toujours visible ; le point rouge (classe a-notif) signale une notification non lue.
function majCloche() {
  const cloche = document.getElementById('btn-notifications');
  if (cloche) {
    cloche.hidden = false;
    const attente = notifsNonLues() > 0;
    cloche.classList.toggle('a-notif', attente);
    cloche.setAttribute('aria-label', attente ? 'Notifications (une notification en attente)' : 'Notifications');
  }
  // Appelée aussi quand le flux personnalisé change (flux_personnalise.js) : sans flux personnalisé, plus rien à
  // surveiller côté articles
  if (!isFluxPersonnalise()) arreterVerification();
}

// ----- Le panneau de la cloche -------------------------------------------------------------------------------

// Une case à cocher du panneau, branchée : cochée, elle demande l'activation ; si le navigateur refuse, elle se
// décoche. Le message d'état est mis à jour dans tous les cas.
function caseNotification(id, texte, activer, desactiver) {
  const ligne = document.createElement('label');
  ligne.className = 'notif-activation';
  const caseACocher = document.createElement('input');
  caseACocher.type = 'checkbox';
  caseACocher.id = id;
  const libelle = document.createElement('span');
  libelle.textContent = texte;
  ligne.append(caseACocher, libelle);
  caseACocher.addEventListener('change', async () => {
    if (caseACocher.checked) {
      const resultat = await activer();
      if (resultat !== 'granted') caseACocher.checked = false;
    } else {
      desactiver();
    }
    majPanneauNotifications();
  });
  return ligne;
}

// Crée le panneau une fois, à la première ouverture (pas au chargement : la plupart des visites ne l'ouvrent pas).
function createNotificationsPanel() {
  if (document.getElementById('container-notifications')) return;

  const container = document.createElement('div');
  container.id = 'container-notifications';
  container.className = 'categorie-container';
  container.hidden = true;
  // Fermer le panneau vaut lecture : les notifications affichées passent en « lues » et disparaissent de la liste.
  // On observe l'attribut hidden plutôt que la croix : ainsi, cela vaut pour la croix, le fond, la touche Échap et
  // le retour arrière, qui ferment tous le panneau par des chemins différents.
  new MutationObserver(() => {
    if (container.hidden) { marquerNotifsLues(); majListeNotifs(); }
  }).observe(container, { attributes: true, attributeFilter: ['hidden'] });

  const backdrop = document.createElement('div');
  backdrop.className = 'categorie-backdrop';
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closePopover(); });

  const panneau = document.createElement('div');
  panneau.id = 'notifications-panneau';
  panneau.className = 'categorie-panneau';

  const header = document.createElement('div');
  header.className = 'panneau-entete panneau-entete-ligne';

  const titre = document.createElement('h2');
  titre.textContent = '🔔 Notifications';

  const fermer = document.createElement('button');
  fermer.type = 'button';
  fermer.className = 'categorie-fermer fermer-entete';
  fermer.setAttribute('aria-label', 'Fermer');
  fermer.textContent = '×';
  fermer.addEventListener('click', () => closePopover());

  header.append(titre, fermer);

  const corps = document.createElement('div');
  corps.className = 'panneau-defilant';

  // Explication générale (texte fixe écrit ici : innerHTML sans risque)
  const explication = document.createElement('div');
  explication.className = 'notif-explication';
  explication.innerHTML =
    '<ul>' +
    '<li><strong>Désactivées par défaut</strong> : rien n\'est envoyé tant que tu ne les actives pas. Ton navigateur demande l\'autorisation la première fois.</li>' +
    '<li><strong>Pas de serveur qui pousse les nouveautés</strong> (aucun service tiers) : les notifications arrivent ' +
    'pendant que le site est ouvert, dans un onglet ou dans l\'app installée. Site fermé, il ne peut rien t\'envoyer.</li>' +
    '</ul>';
  const aide = document.createElement('p');
  aide.appendChild(lienAide('les-notifications'));
  explication.appendChild(aide);

  const ligneSite = caseNotification('notif-site', 'Me prévenir des mises à jour du site (le changelog)',
    activerNotifSite, desactiverNotifSite);
  const ligneVie = caseNotification('notif-vie', 'La vie du site (nouvelles pages du Menu)',
    activerNotifVie, desactiverNotifVie);
  // Utile seulement avec un flux personnalisé
  const ligneFlux = caseNotification('notif-activer', 'Me prévenir des nouvelles sources de Mon KiosKe',
    activerNotifications, desactiverNotifications);

  const etat = document.createElement('p');
  etat.id = 'notif-etat';
  etat.className = 'notif-etat';
  etat.setAttribute('aria-live', 'polite');   // lu par les lecteurs d'écran quand il change

  // Barre d'actions, fixe sous le titre (majBarreNotifs) : compte des non lues et « Tout effacer » (liste et mise à
  // jour affichée ; ni flux, ni réglages)
  const actions = document.createElement('div');
  actions.className = 'notif-actions';
  const compte = document.createElement('p');
  compte.id = 'notif-compte';
  compte.className = 'notif-compte';
  const toutEffacer = document.createElement('button');
  toutEffacer.type = 'button';
  toutEffacer.id = 'notif-tout-effacer';
  toutEffacer.className = 'panneau-bouton';
  toutEffacer.textContent = 'Tout effacer';
  toutEffacer.addEventListener('click', toutEffacerNotifs);
  const annonce = document.createElement('p');
  annonce.id = 'notif-annonce';
  annonce.className = 'sr-only';
  annonce.setAttribute('aria-live', 'polite');
  actions.append(compte, toutEffacer, annonce);

  // Liste des notifications non lues, la plus récente en haut
  const notifs = document.createElement('section');
  notifs.className = 'notif-liste';
  notifs.setAttribute('aria-labelledby', 'notif-liste-titre');
  const titreNotifs = document.createElement('h3');
  titreNotifs.id = 'notif-liste-titre';
  titreNotifs.textContent = 'Mes notifications';
  const liste = document.createElement('div');
  liste.id = 'notif-liste';
  notifs.append(titreNotifs, liste);

  // Mise à jour du site, affichée ici (chargée par le script depuis la page Mise à jour)
  const maj = document.createElement('section');
  maj.className = 'notif-maj';
  maj.id = 'notif-maj';
  const titreMaj = document.createElement('h3');
  titreMaj.textContent = 'Mises à jour du site';
  const contenuMaj = document.createElement('div');
  contenuMaj.id = 'notif-maj-contenu';
  contenuMaj.className = 'menu-texte';
  contenuMaj.textContent = 'Chargement…';
  maj.append(titreMaj, contenuMaj);

  // Réglages : repliés en bas, une fois les notifications activées (on vient voir ce qui est nouveau, pas les
  // réglages) ; ouverts tant que rien n'est activé (majPanneauNotifications), pour qu'on trouve comment faire.
  const reglages = document.createElement('details');
  reglages.className = 'notif-reglages';
  reglages.id = 'notif-reglages';
  const resume = document.createElement('summary');
  resume.textContent = 'Réglages des notifications';
  reglages.append(resume, explication, ligneSite, ligneVie, ligneFlux, etat);

  corps.append(notifs, maj, reglages);
  panneau.append(header, actions, corps);
  container.append(backdrop, panneau);
  document.body.appendChild(container);
}

// Met les cases et le message à jour selon l'état réel. Une case n'est cochée que si l'interrupteur est actif ET
// que le navigateur autorise encore les notifications (l'autorisation peut être retirée dans ses réglages).
function majPanneauNotifications() {
  const caseFlux = document.getElementById('notif-activer');
  const caseSite = document.getElementById('notif-site');
  const caseVie = document.getElementById('notif-vie');
  const etat = document.getElementById('notif-etat');
  if (!caseFlux || !caseSite || !caseVie || !etat) return;
  const permission = permissionNotifications();
  caseFlux.checked = notificationsActivees() && permission === 'granted';
  caseSite.checked = siteNotifActive() && permission === 'granted';
  caseVie.checked = vieNotifActive() && permission === 'granted';
  const unTypeActif = caseFlux.checked || caseSite.checked || caseVie.checked;
  if (permission === 'indisponible') {
    etat.textContent = 'Ce navigateur ne permet pas les notifications.';
  } else if (permission === 'denied') {
    etat.textContent = 'Les notifications sont refusées pour ce site : à autoriser dans les réglages du navigateur.';
  } else if (unTypeActif) {
    etat.textContent = 'Notifications activées.';
  } else {
    etat.textContent = 'Notifications désactivées.';
  }
}

// Ouvre le panneau : la mise à jour s'affiche, le point rouge disparaît à la fermeture.
function ouvrirPanneauNotifications() {
  createNotificationsPanel();
  majPanneauNotifications();
  majListeNotifs();           // les non lues s'affichent ; elles deviennent lues à la fermeture du panneau
  // Réglages ouverts seulement tant que rien n'est activé. Décidé ici, à l'ouverture, et pas à chaque case cochée :
  // sinon le bloc se replierait sous les doigts dès la première case.
  const reglages = document.getElementById('notif-reglages');
  if (reglages) reglages.open = !['notif-activer', 'notif-site', 'notif-vie'].some(id => document.getElementById(id)?.checked);
  showPopover('notifications');
  afficherMisesAJour();
}

// Au chargement : la cloche, et les vérifications des types activés.
(function initNotifications() {
  const cloche = document.getElementById('btn-notifications');
  if (cloche) cloche.addEventListener('click', ouvrirPanneauNotifications);
  majCloche();
  if (siteNotifActive() && permissionNotifications() === 'granted') {
    verifierMisesAJour();
  }
  // Nouveaux documents du Menu : seulement si « vie du site » est activé (désactivé par défaut). Pas besoin de
  // l'autorisation du navigateur : ils ne vont que dans la liste de la cloche, sans notification système.
  if (vieNotifActive()) verifierMenu();
  if (NOTIF_ARTICLES && isFluxPersonnalise() && notificationsActivees() && permissionNotifications() === 'granted') {
    verifierNouveautes();
    demarrerVerification();
  }
})();
