// Page « Mes favoris » (/menu/favoris/) : affichage, étiquettes, anciens favoris complétés, import, export, effacement.
// Le stockage et le cœur ♡ sont dans favoris.js.
// Favoris : getFavorites(), saveFavorites(), toggleFavorite() et updateHearts() sont dans favoris.js.

// Adresse venue des favoris enregistrés ou d'un fichier importé : gardée seulement si c'est un chemin
// du site ou une adresse http(s), pour qu'un fichier trafiqué ne puisse pas glisser « javascript: ».
function adresseSure(adresse, defaut = '#') {
  const a = String(adresse || '');
  if (/^\/(?![\/\\])/.test(a) || /^https?:\/\//i.test(a)) return a;
  return defaut;
}

// « Mes favoris » est une page : /menu/favoris/ (écrite par render_page_favoris, kioske/rendu.py ; hors du Menu, sans sommaire). Son repère <div id="page-favoris">
// reçoit le contenu du panneau #favoris (gabarit panneaux_communs.html, présent dans toutes les pages), posé
// dans la page au lieu d'être affiché par-dessus. Le ♡ de la barre est un lien vers cette page.
const PAGE_FAVORIS = '/menu/favoris/';
const pageFavoris = () => document.getElementById('page-favoris');

// Affiche les favoris : sur la page, tout de suite ; ailleurs, en allant sur la page
function openFavoritesPanel() {
  if (!pageFavoris()) { location.href = PAGE_FAVORIS; return; }
  // Lien partagé (#liste=…, favoris_partage.js) : la liste de l'autre remplace l'affichage
  if (location.hash.startsWith('#liste=')) ouvrirListePartagee();
  else afficherFavoris(getFavorites());
  completerFavoris();
}

// La page est-elle affichée (page « Mes favoris », ou ancien panneau ouvert) ?
function favorisVisibles() {
  if (pageFavoris()) return true;
  const conteneur = document.getElementById('container-favoris');
  return !!conteneur && !conteneur.hidden;
}

(function installerPageFavoris() {
  const place = pageFavoris();
  const panneau = document.getElementById('favoris');
  if (!place || !panneau) return;
  panneau.classList.remove('categorie-panneau');
  panneau.classList.add('favoris-page');
  panneau.querySelector(':scope > .categorie-fermer')?.remove();
  panneau.querySelector(':scope > h2')?.remove();       // le titre de la page suffit
  place.appendChild(panneau);
  // Après le chargement de tout le bundle (fonctions et constantes des étiquettes déclarées plus bas)
  const afficher = () => openFavoritesPanel();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', afficher);
  else setTimeout(afficher, 0);
})();

// ----- Étiquettes dans « Mes favoris ». Stockage, règles et saisie : etiquettes.js.
// Au-dessus de la grille : la barre des étiquettes (« Tous », puis chacune avec son nombre de favoris ; clic :
// filtre), puis le bandeau d'outils : « Sélectionner », « Créer une étiquette », « Ranger ».
//   Sélectionner : un clic sur une carte la choisit ou la retire. Le bandeau propose Tout sélectionner, Tout
//                  désélectionner, Appliquer une étiquette, Retirer une étiquette, Supprimer (les favoris choisis,
//                  après confirmation ; les étiquettes restent).
//   Ranger       : ◀ ▶ pour l'ordre, × pour supprimer une étiquette, « A → Z ».
// Trois sélecteurs côte à côte dans le bandeau :
//   Trier     : ordre des cartes. « date de l'article » (par défaut), « date d'ajout » (du plus récent au plus ancien), « mythiques » (les cartes mythiques d'abord, mythiques.js), « par média » (nom du média,
//               de A à Z ; à égalité, le plus récent d'abord) ou « par étiquettes » (les favoris suivent l'ordre des
//               étiquettes de la barre, ceux sans étiquette à la fin). Gardé dans kioske_tri_favoris (réglage :
//               REGLAGES de theme.js).
//   Média     : n'afficher que les favoris d'un média (« Tous les médias » : pas de filtre).
//   Étiquette : n'afficher que les favoris d'une étiquette (même filtre qu'un clic dans la barre).
// Les filtres s'additionnent : média et étiquettes à la fois.
const CLE_TRI_FAVORIS = 'kioske_tri_favoris';
// Taille des cartes de « Mes favoris » : de 80 % à 120 % de la taille de base (curseur du bandeau)
const CLE_ECHELLE_FAVORIS = 'kioske_echelle_favoris';
const ECHELLE_MIN = 80, ECHELLE_MAX = 120, ECHELLE_DEFAUT = 100;
function lireEchelle() {
  try {
    const v = Number(localStorage.getItem(CLE_ECHELLE_FAVORIS));
    return Number.isFinite(v) && v >= ECHELLE_MIN && v <= ECHELLE_MAX ? v : ECHELLE_DEFAUT;
  } catch (e) { return ECHELLE_DEFAUT; }
}
// Pose la taille (en %) sur la page : la grille lit --echelle-cartes (style_favoris.css)
function appliquerEchelle(pourcent, memoriser = true) {
  document.documentElement.style.setProperty('--echelle-cartes', String(pourcent / 100));
  if (memoriser) { try { localStorage.setItem(CLE_ECHELLE_FAVORIS, String(pourcent)); } catch (e) {} }
}
// Curseur du bandeau. Le réglage se pose tout de suite, sans réafficher le panneau (le curseur garde son glissement)
function curseurTaille() {
  const etiquette = document.createElement('label');
  etiquette.className = 'bandeau-tri bandeau-taille';
  etiquette.append('Taille des cartes : ');
  const curseur = document.createElement('input');
  curseur.type = 'range';
  curseur.id = 'fav-taille';
  curseur.min = String(ECHELLE_MIN);
  curseur.max = String(ECHELLE_MAX);
  curseur.step = '5';
  curseur.value = String(lireEchelle());
  curseur.setAttribute('aria-label', 'Taille des cartes de Mes favoris, en pourcentage');
  const valeur = document.createElement('span');
  valeur.className = 'bandeau-texte';
  valeur.textContent = curseur.value + ' %';
  curseur.addEventListener('input', () => {
    appliquerEchelle(Number(curseur.value));
    valeur.textContent = curseur.value + ' %';
  });
  etiquette.append(curseur, valeur);
  return etiquette;
}
// Cartes par page de « Mes favoris » : 20 (par défaut), 50 ou 100. Gardé dans kioske_par_page_favoris (réglage :
// REGLAGES de theme.js). La page affichée n'est pas gardée : elle revient à la première quand le tri, un filtre, la
// recherche ou le nombre par page change.
const CLE_PAR_PAGE_FAVORIS = 'kioske_par_page_favoris';
const PAR_PAGE_FAVORIS = [['20', '20'], ['50', '50'], ['100', '100']];
const PAR_PAGE_DEFAUT = 20;
function lireParPage() {
  try {
    const v = localStorage.getItem(CLE_PAR_PAGE_FAVORIS);
    return PAR_PAGE_FAVORIS.some(([x]) => x === v) ? Number(v) : PAR_PAGE_DEFAUT;
  } catch (e) { return PAR_PAGE_DEFAUT; }
}
let numeroPageFavoris = 0;     // page affichée (0 : la première)
let filtresPage = '';    // tri, filtres, recherche et nombre par page de la page affichée : s'ils changent, page 1

// Tous les tris vont du plus récent au plus ancien (date de l'article, ou date d'ajout aux favoris) ; « par
// média » et « par étiquettes » gardent leur ordre et départagent les égalités par date de l'article.
const TRIS_FAVORIS = [['date', 'date de l\'article'], ['ajout', 'date d\'ajout'], ['media', 'par média'], ['etiquettes', 'par étiquettes'], ['mythiques', 'mythiques']];
function lireTriFavoris() {
  try {
    const tri = localStorage.getItem(CLE_TRI_FAVORIS);
    return TRIS_FAVORIS.some(([v]) => v === tri) ? tri : 'date';
  } catch (e) { return 'date'; }
}
// Date de l'article (jj/mm/aaaa, éventuellement suivi de l'heure, ou aaaa-mm-jj) en millisecondes ; -Infinity
// si elle ne se lit pas (« Sans date », ancien favori) : ces favoris vont à la fin.
function horodatageArticle(data) {
  const texte = String(data.date || '').trim();
  let m = texte.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
  m = texte.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return -Infinity;
}
// Comparaison décroissante (le plus récent d'abord), sûre avec -Infinity
const ordreDesc = (x, y) => (y > x ? 1 : y < x ? -1 : 0);
// Date d'ajout aux favoris (ajoute, en millisecondes) ; 0 pour un favori enregistré avant ce champ
const horodatageAjout = (data) => (typeof data.ajoute === 'number' ? data.ajoute : 0);
const SANS_MEDIA = 'Sans média';
// Média d'un favori : la source (nom affiché sur le site), sinon le site d'origine
function nomMedia(data) {
  return String(data.source || data.host || '').replace(/\s+/g, ' ').trim() || SANS_MEDIA;
}
let etiquettesChoisies = [];          // filtre de la grille ([] : tous les favoris)
let sansEtiquette = false;            // filtre : seulement les favoris sans aucune étiquette
let mediaChoisi = '';                 // filtre « Média » ('' : tous les médias)
let texteRecherche = '';              // recherche dans mes favoris (titre, résumé, média) : '' : pas de filtre

// Recherche : majuscules et accents ne comptent pas (« ecologie » trouve « Écologie »)
const normaliserTexte = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const correspondRecherche = (data, aiguille) =>
  [data.title, data.titre, data.summary, data.source, data.host].some(t => normaliserTexte(t).includes(aiguille));

// Champ de recherche du bandeau. Le bandeau est refait à chaque affichage : le champ reprend le texte gardé.
function champRecherche() {
  const champ = document.createElement('input');
  champ.type = 'search';
  champ.className = 'recherche-favoris';
  champ.dataset.role = 'recherche';
  champ.value = texteRecherche;
  champ.placeholder = 'Rechercher dans mes favoris';
  champ.setAttribute('aria-label', 'Rechercher dans mes favoris (titre, résumé, média)');
  champ.autocomplete = 'off';
  champ.maxLength = 200;
  return champ;
}
let modeEtiquettes = '';              // '' | 'selection' | 'rangement' | 'modification'
let cartesChoisies = [];              // mode Sélectionner : clés des favoris sélectionnés (leurs cartes)
let cartesVisibles = [];              // clés des favoris retenus par les filtres, toutes pages (« Tout sélectionner » choisit ceux-là)
let aSupprimerCartes = null;          // favoris en attente de confirmation (mode Sélectionner) : null si aucun
let edition = null;                   // étiquette ouverte pour modification : { nom, brouillon, couleur, erreur }
// Suppression en attente de confirmation (null : aucune). Le × d'une étiquette de la barre, ou « Supprimer »
// demande d'abord « Supprimer … ? Oui / Non » dans la page (pas de fenêtre du navigateur). Les favoris choisis en
// mode Sélectionner ont leur propre confirmation (aSupprimerCartes).
// Oui : l'étiquette quitte la liste et tous les favoris (les favoris restent). Non, Échap ou toute autre action : rien.
let aSupprimer = null;

function afficherFavoris(favorites) {
  const mythiques = getMythiques();   // articles du top du jour récupérés : cartes mythiques (mythiques.js)
  // Liste partagée ouverte (favoris_partage.js) : sa grille et son bandeau, pas les favoris de la personne
  if (listePartagee) { afficherPagesFavoris(0, 0, 0); afficherListePartagee(); return; }
  synchroniserPartage();   // le pseudo de l'éditeur de partage est gardé à chaque réaffichage
  const favGrille = document.getElementById('fav-grille');
  const { liste, comptes, canonique } = etiquettesRangees(favorites);
  // Étiquettes venues d'un fichier importé : inscrites dans la liste, elles restent après leur dernier favori
  if (liste.length !== lireOrdreEtiquettes().length) ecrireOrdreEtiquettes(liste);
  etiquettesChoisies = etiquettesChoisies.filter(nom => liste.includes(nom));
  cartesChoisies = cartesChoisies.filter(cle => favorites[cle]);
  cartesVisibles = [];
  // Médias des favoris, avec leur nombre, de A à Z (« Sans média » à la fin)
  // Majuscules et accents ne comptent pas (« Basta! » = « basta! ») : la première écriture vue est gardée
  const medias = new Map();
  const mediaDe = new Map();          // favori → nom du média tel qu'affiché
  Object.values(favorites).forEach(data => {
    if (!data || typeof data !== 'object') return;
    const nom = [...medias.keys()].find(m => memeNom(m, nomMedia(data))) || nomMedia(data);
    mediaDe.set(data, nom);
    medias.set(nom, (medias.get(nom) || 0) + 1);
  });
  if (mediaChoisi && !medias.has(mediaChoisi)) mediaChoisi = '';
  afficherBarreEtiquettes(liste, comptes, Object.keys(favorites).length, medias);
  const haut = favGrille.scrollTop;   // une étiquette ajoutée ou retirée ne fait pas remonter la grille
  favGrille.replaceChildren();
  favGrille.classList.toggle('selection', modeEtiquettes === 'selection');

  if (Object.keys(favorites).length === 0) {
    favGrille.innerHTML = '<p class="grille-vide">Aucun favori pour le moment</p>';
    afficherPagesFavoris(0, 0, 0);
    return;
  }
  const rang = new Map(liste.map((nom, i) => [nom, i]));
  const entrees = Object.entries(favorites)
    .filter(([, data]) => data && typeof data === 'object')
    .map(([favKey, data]) => [favKey, data, etiquettesDe(data).map(canonique).sort((a, b) => rang.get(a) - rang.get(b))]);
  const tri = lireTriFavoris();
  const parDateArticle = (a, b) => ordreDesc(horodatageArticle(a[1]), horodatageArticle(b[1]));
  const parDateAjout = (a, b) => ordreDesc(horodatageAjout(a[1]), horodatageAjout(b[1]));
  if (tri === 'mythiques') {
    // Les cartes mythiques d'abord (articles du top du jour récupérés), puis les autres ; chaque groupe par date d'article
    const mythique = (e) => mythiques.includes(idArticleDuLien(e[1].url)) ? 0 : 1;
    entrees.sort((a, b) => mythique(a) - mythique(b) || parDateArticle(a, b));
  } else if (tri === 'date') {
    entrees.sort((a, b) => parDateArticle(a, b) || parDateAjout(a, b));
  } else if (tri === 'ajout') {
    entrees.sort((a, b) => parDateAjout(a, b) || parDateArticle(a, b));
  } else if (tri === 'media') {
    // À égalité de média : le plus récent d'abord
    entrees.sort((a, b) => (mediaDe.get(a[1]) === SANS_MEDIA) - (mediaDe.get(b[1]) === SANS_MEDIA)
      || comparerNoms(mediaDe.get(a[1]), mediaDe.get(b[1])) || parDateArticle(a, b));
  } else if (tri === 'etiquettes') {
    // Comparaison des rangs des étiquettes, une à une ; sans étiquette : à la fin. À égalité : le plus récent d'abord.
    const rangs = (e) => e.length ? e.map(nom => rang.get(nom)) : [Infinity];
    entrees.sort((a, b) => {
      const ra = rangs(a[2]), rb = rangs(b[2]);
      for (let i = 0; i < Math.min(ra.length, rb.length); i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
      return ra.length - rb.length || parDateArticle(a, b);
    });
  }
  const aiguille = normaliserTexte(texteRecherche);
  const retenues = entrees.filter(([, data, etiquettes]) => {
    if (sansEtiquette && etiquettes.length) return false;
    if (!etiquettesChoisies.every(nom => etiquettes.includes(nom))) return false;
    if (mediaChoisi && mediaDe.get(data) !== mediaChoisi) return false;
    return !(aiguille && !correspondRecherche(data, aiguille));
  });
  // Pages : seulement les cartes de la page affichée. Un autre tri, filtre, recherche ou nombre par page ramène à la
  // première ; un favori retiré garde la page (ou la dernière qui existe encore).
  const parPage = lireParPage();
  const filtres = JSON.stringify([tri, mediaChoisi, etiquettesChoisies, sansEtiquette, aiguille, parPage]);
  if (filtres !== filtresPage) { numeroPageFavoris = 0; filtresPage = filtres; }
  const nbPages = Math.max(1, Math.ceil(retenues.length / parPage));
  numeroPageFavoris = Math.min(Math.max(0, numeroPageFavoris), nbPages - 1);
  // « Tout sélectionner » : tous les favoris qui correspondent aux filtres, sur toutes les pages
  cartesVisibles = retenues.map(([favKey]) => favKey);
  retenues.slice(numeroPageFavoris * parPage, (numeroPageFavoris + 1) * parPage).forEach(([favKey, data, etiquettes]) => {
    // Carte faite des données enregistrées, qui peuvent être incomplètes (anciens favoris) ou venir
    // d'un fichier importé : l'adresse n'est suivie que si c'est une page du site ou une adresse web.
    // La carte est un lien : les étiquettes (des boutons) ne peuvent pas être dedans. Elles sont posées
    // à côté, dans la même boîte, dans le coin en haut à droite de la carte, une par ligne (style_favoris.css).
    const boite = document.createElement('div');
    boite.className = 'carte-fav';
    boite.dataset.cle = favKey;
    if (cartesChoisies.includes(favKey)) boite.classList.add('choisie');
    boite.append(creerCarte({
      adresse: adresseSure(data.url || data.lien),
      image: adresseSure(data.image, ''),
      source: data.source || 'Article',
      meta: [data.date, data.host].filter(x => x).join(' · ') || 'Sans date',
      titre: data.title || data.titre || 'Sans titre',
      extrait: data.summary || '',
      favori: true,
      doree: mythiques.includes(idArticleDuLien(data.url))   // article du top du jour récupéré (mythiques.js)
    }), zoneEtiquettes(etiquettes));
    // « + » : en bas au centre de la carte, hors de la colonne des étiquettes
    if (etiquettes.length < ETIQUETTES_PAR_FAVORI) {
      boite.appendChild(boutonEtiquette('etiquette-ajout', '+', 'Ajouter une étiquette à ce favori', 'saisir'));
    }
    favGrille.appendChild(boite);
  });
  if (!favGrille.children.length) {
    favGrille.innerHTML = `<p class="grille-vide">${aiguille ? 'Aucun favori ne correspond à cette recherche' : 'Aucun favori pour ces choix'}</p>`;
  }
  favGrille.scrollTop = haut;
  afficherPagesFavoris(nbPages, retenues.length, parPage);
}

// Navigation entre les pages, sous la grille (même allure que celle des panneaux : .pagination). Cachée s'il n'y a
// qu'une page. Créée à la première page à afficher.
function afficherPagesFavoris(nbPages, total, parPage) {
  const favGrille = document.getElementById('fav-grille');
  let nav = document.getElementById('fav-pages');
  if (!nav && favGrille && nbPages > 1) {
    nav = document.createElement('nav');
    nav.id = 'fav-pages';
    nav.className = 'pagination fav-pages';
    nav.setAttribute('aria-label', 'Pages de Mes favoris');
    favGrille.after(nav);
  }
  if (!nav) return;
  nav.replaceChildren();
  nav.hidden = nbPages <= 1;
  if (nbPages <= 1) return;
  const bouton = (texte, label, page) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pagination-btn';
    b.textContent = texte;
    b.setAttribute('aria-label', label);
    b.dataset.page = String(page);
    b.disabled = page < 0 || page >= nbPages;
    return b;
  };
  const debut = numeroPageFavoris * parPage + 1, fin = Math.min(total, (numeroPageFavoris + 1) * parPage);
  const info = document.createElement('span');
  info.className = 'pagination-info';
  info.textContent = `Page ${numeroPageFavoris + 1} / ${nbPages} · ${debut}–${fin} sur ${total}`;
  nav.append(bouton('← Page précédente', 'Page précédente des favoris', numeroPageFavoris - 1), info,
    bouton('Page suivante →', 'Page suivante des favoris', numeroPageFavoris + 1));
}

// Changement de page : la grille montre la nouvelle page depuis son haut
document.addEventListener('click', (e) => {
  const b = e.target.closest ? e.target.closest('#fav-pages button[data-page]') : null;
  if (!b || b.disabled) return;
  numeroPageFavoris = Number(b.dataset.page) || 0;
  afficherFavoris(getFavorites());
  const favGrille = document.getElementById('fav-grille');
  if (favGrille) {
    favGrille.scrollTop = 0;
    if (typeof favGrille.scrollIntoView === 'function') favGrille.scrollIntoView({ block: 'start' });
  }
  document.querySelector('#fav-pages button[data-page="' + b.dataset.page + '"]:not(:disabled)')?.focus();
});

// Tuiles d'une carte, une par étiquette (clic : filtre ; × : la retirer de ce favori). Le « + » est à part,
// en bas au centre de la carte (afficherFavoris).
function zoneEtiquettes(etiquettes) {
  const zone = document.createElement('div');
  zone.className = 'etiquettes';
  const couleurs = lireCouleurs();
  etiquettes.forEach(nom => {
    const tuile = appliquerCouleur(document.createElement('span'), nom, couleurs);
    tuile.className = etiquettesChoisies.includes(nom) ? 'etiquette choisie' : 'etiquette';
    tuile.append(
      boutonEtiquette('etiquette-nom', nom, '', 'filtrer', nom),
      boutonEtiquette('etiquette-retirer', '×', `Retirer l'étiquette « ${nom} » de ce favori`, 'retirer', nom));
    zone.appendChild(tuile);
  });
  return zone;
}

function afficherBarreEtiquettes(liste, comptes, total, medias = new Map()) {
  const barre = document.getElementById('fav-etiquettes');
  const bandeau = document.getElementById('fav-bandeau');
  if (!barre || !bandeau) return;
  // Sans étiquette, pas de mode (sauf la sélection du partage, qui n'a pas besoin d'étiquettes)
  if (liste.length === 0 && modeEtiquettes && !(partage && modeEtiquettes === 'selection')) modeEtiquettes = '';
  const rangement = modeEtiquettes === 'rangement';
  barre.replaceChildren();
  barre.hidden = liste.length === 0;
  barre.classList.toggle('rangement', rangement);
  barre.classList.toggle('selection', modeEtiquettes === 'selection');
  barre.classList.toggle('modification', modeEtiquettes === 'modification');
  const couleurs = lireCouleurs();
  const tous = boutonEtiquette('etiquette-nom', `Tous (${total})`, '', 'filtrer', '');
  tous.setAttribute('aria-pressed', String(etiquettesChoisies.length === 0 && !sansEtiquette));
  barre.appendChild(tous);
  liste.forEach((nom, i) => {
    const tuile = appliquerCouleur(document.createElement('span'), nom, couleurs);
    tuile.className = 'etiquette';
    // Confirmation de suppression de cette étiquette, à la place de sa tuile
    if (aSupprimer && aSupprimer.length === 1 && aSupprimer[0] === nom && modeEtiquettes !== 'selection') {
      tuile.classList.add('confirmation');
      tuile.setAttribute('role', 'alert');
      const question = document.createElement('span');
      question.className = 'etiquette-texte';
      question.textContent = `Supprimer « ${nom} » de tous les favoris ?`;
      tuile.append(question,
        boutonEtiquette('etiquette-confirmer', 'Oui', `Oui, supprimer l'étiquette « ${nom} »`, 'confirmer-suppression', nom),
        boutonEtiquette('etiquette-annuler', 'Non', 'Non, garder l\'étiquette', 'annuler-suppression', nom));
      barre.appendChild(tuile);
      return;
    }
    if (rangement) {
      const avant = boutonEtiquette('etiquette-deplacer', '◀', `Déplacer « ${nom} » vers la gauche`, 'gauche', nom);
      avant.disabled = i === 0;
      tuile.appendChild(avant);
    }
    // Mode Modifier : un clic ouvre l'éditeur de cette étiquette (dans le bandeau) au lieu de la filtrer
    const modifiable = modeEtiquettes === 'modification';
    const b = boutonEtiquette('etiquette-nom', `${nom} (${comptes.get(nom) || 0})`, '', modifiable ? 'editer' : 'filtrer', nom);
    b.setAttribute('aria-pressed', String(modifiable ? !!edition && edition.nom === nom : etiquettesChoisies.includes(nom)));
    tuile.appendChild(b);
    if (rangement) {
      const apres = boutonEtiquette('etiquette-deplacer', '▶', `Déplacer « ${nom} » vers la droite`, 'droite', nom);
      apres.disabled = i === liste.length - 1;
      tuile.appendChild(apres);
    }
    // × : supprimer l'étiquette (après confirmation). Pas en mode Sélectionner : là, un clic choisit.
    if (modeEtiquettes !== 'selection' && !modifiable) {
      tuile.appendChild(boutonEtiquette('etiquette-retirer', '×', `Supprimer l'étiquette « ${nom} » de tous les favoris`, 'supprimer', nom));
    }
    barre.appendChild(tuile);
  });

  remplirSuggestions(liste);

  // Bandeau : les outils changent avec le mode
  bandeau.replaceChildren();
  const outil = outilBandeau;
  if (partage) {
    bandeau.append(...editeurPartage());
  } else if (modeEtiquettes === 'selection' && aSupprimerCartes) {
    const n = aSupprimerCartes.length;
    const question = document.createElement('span');
    question.className = 'bandeau-texte';
    question.setAttribute('role', 'alert');
    question.textContent = `Supprimer ${n > 1 ? n + ' favoris' : 'ce favori'} de « Mes favoris » ? Les étiquettes restent.`;
    bandeau.append(question, outil('Oui, supprimer', 'confirmer-suppression-cartes'), outil('Non', 'annuler-suppression-cartes'));
  } else if (modeEtiquettes === 'selection') {
    const n = cartesChoisies.length;
    const compte = document.createElement('span');
    compte.className = 'bandeau-texte';
    compte.setAttribute('aria-live', 'polite');
    compte.textContent = n ? `${n} favori${n > 1 ? 's' : ''} sélectionné${n > 1 ? 's' : ''}` : 'Clique sur des cartes pour les sélectionner';
    const toutChoisi = cartesVisibles.length === 0 || cartesVisibles.every(cle => cartesChoisies.includes(cle));
    const tout = outil('Tout sélectionner', 'tout-selectionner', 'Sélectionner toutes les cartes affichées');
    tout.disabled = toutChoisi;
    const vider = outil('Tout désélectionner', 'tout-deselectionner', 'Retirer toutes les cartes de la sélection');
    vider.disabled = n === 0;
    const appliquer = outil('Appliquer une étiquette', 'appliquer-etiquette', 'Ajouter une étiquette aux favoris sélectionnés');
    const retirer = outil('Retirer une étiquette', 'retirer-etiquette', 'Retirer une étiquette des favoris sélectionnés');
    const supprimer = outil('Supprimer', 'supprimer-cartes', 'Supprimer les favoris sélectionnés de « Mes favoris »');
    appliquer.disabled = retirer.disabled = supprimer.disabled = n === 0;
    // « Terminé » en rouge : il sort le mode Sélectionner, à distinguer des autres boutons (style_favoris.css)
    const termine = outil('Terminé', 'selectionner');
    termine.classList.add('bouton-termine');
    // Partager : les favoris choisis (favoris_partage.js, « les choisis » est proposé par défaut)
    const partager = outil('Partager', 'partager', 'Partager les favoris choisis par un lien');
    bandeau.append(compte, champRecherche(), tout, vider, appliquer, retirer, supprimer, partager, termine);
  } else if (rangement) {
    bandeau.append(outil('A → Z', 'alphabetique', 'Trier les étiquettes par ordre alphabétique'), outil('Terminé', 'ranger'));
  } else if (modeEtiquettes === 'modification') {
    if (edition && liste.includes(edition.nom)) {
      bandeau.append(...editeurEtiquette(edition.nom));
    } else {
      const aide = document.createElement('span');
      aide.className = 'bandeau-texte';
      aide.setAttribute('aria-live', 'polite');
      aide.textContent = liste.length ? 'Clique sur une étiquette pour la modifier' : 'Aucune étiquette à modifier';
      bandeau.append(aide, outil('Terminé', 'modifier'));
    }
  } else {
    const selectionner = outil('Sélectionner', 'selectionner');
    const ranger = outil('Ranger', 'ranger');
    const modifier = outil('Modifier une étiquette', 'modifier', 'Modifier le nom, la couleur ou supprimer une étiquette');
    selectionner.disabled = ranger.disabled = modifier.disabled = liste.length === 0;
    const choix = document.createElement('span');
    choix.className = 'bandeau-choix';
    choix.append(choixTri(), choixMedia(medias), choixEtiquette(liste, comptes), choixParPage(), curseurTaille());
    // Sauvegarde : dans le bandeau aussi (même quand il n'y a encore aucune étiquette, pour pouvoir charger)
    const fichiers = document.createElement('span');
    fichiers.className = 'bandeau-fichiers';
    fichiers.append(outil('Partager', 'partager', 'Partager mes favoris par un lien (valable 30 jours)'),
      outil('Télécharger mes favoris', 'exporter', 'Télécharger mes favoris (fichier JSON)'),
      outil('Charger des favoris', 'charger', 'Charger des favoris depuis un fichier'),
      outil('Effacer tous les favoris', 'effacer', 'Effacer tous les favoris'));
    if (messagePartage) {
      const message = document.createElement('span');
      message.className = 'bandeau-texte';
      message.setAttribute('role', 'status');
      message.textContent = messagePartage;
      bandeau.append(message);
    }
    bandeau.append(selectionner, outil('+ Créer une étiquette', 'creer'), modifier, champRecherche(), fichiers, choix, ranger);
  }
  bandeau.querySelector('[data-action="ranger"], [data-action="selectionner"]:last-child')?.classList.add('outil-droite');
}

// Éditeur d'une étiquette, dans le bandeau : nouveau nom, couleur (palette ou couleur libre), Enregistrer,
// Supprimer (la confirmation se fait dans la barre, comme pour la suppression), Annuler.
const NOM_PALETTE = ['bleu', 'rose', 'violet', 'rouge', 'orange', 'vert', 'jaune', 'blanc'];
function editeurEtiquette(nom) {
  const ouvert = edition;
  const titre = document.createElement('span');
  titre.className = 'bandeau-texte';
  titre.textContent = `Modifier « ${nom} »`;
  const champ = document.createElement('input');
  champ.type = 'text';
  champ.className = 'etiquette-saisie';
  champ.dataset.role = 'nom';
  champ.maxLength = ETIQUETTE_MAX;
  champ.value = ouvert.brouillon;
  champ.size = tailleChamp(champ.value);   // le champ prend la place du nom, sans vide à droite
  champ.setAttribute('aria-label', "Nouveau nom de l'étiquette");
  champ.autocomplete = 'off';
  const palette = document.createElement('span');
  palette.className = 'couleurs';
  palette.setAttribute('role', 'group');
  palette.setAttribute('aria-label', "Couleur de l'étiquette");
  const pastille = (couleur, libelle, classe = '') => {
    const b = boutonEtiquette('couleur-pastille' + (classe ? ' ' + classe : ''), '', libelle, 'choisir-couleur');
    b.dataset.couleur = couleur || '';
    b.setAttribute('aria-pressed', String((ouvert.couleur || '') === (couleur || '')));
    if (couleur) b.style.setProperty('--pastille', couleur);
    return b;
  };
  palette.appendChild(pastille('', 'Couleur du thème', 'couleur-defaut'));
  PALETTE_ETIQUETTES.forEach((c, i) => palette.appendChild(pastille(c, `Couleur ${NOM_PALETTE[i]}`)));
  const libre = document.createElement('input');
  libre.type = 'color';
  libre.className = 'couleur-libre';
  libre.dataset.role = 'couleur-libre';
  libre.value = ouvert.couleur || PALETTE_ETIQUETTES[0];
  libre.setAttribute('aria-label', 'Autre couleur');
  palette.appendChild(libre);
  const enregistrer = boutonEtiquette('etiquette-confirmer', 'Enregistrer', '', 'enregistrer-edition');
  const supprimer = boutonEtiquette('etiquette-retirer-texte', 'Supprimer', `Supprimer l'étiquette « ${nom} » de tous les favoris`, 'supprimer', nom);
  const annuler = boutonEtiquette('etiquette-annuler', 'Annuler', '', 'fermer-edition');
  const elements = [titre, champ, palette, enregistrer, supprimer, annuler];
  if (ouvert.erreur) {
    const erreur = document.createElement('span');
    erreur.className = 'bandeau-texte erreur';
    erreur.setAttribute('role', 'alert');
    erreur.textContent = ouvert.erreur;
    elements.push(erreur);
  }
  return elements;
}

// Largeur d'un champ d'après son texte (en caractères), au moins six
const tailleChamp = (texte) => Math.max(6, texte.length + 2);

// Ce que l'utilisateur a tapé dans le champ de l'éditeur est gardé avant tout nouvel affichage
function synchroniserEdition() {
  if (!edition) return;
  const champ = document.querySelector('#fav-bandeau [data-role="nom"]');
  if (champ) edition.brouillon = champ.value;
}

// Menus du bandeau : menuBandeau et optionsMedia sont dans etiquettes.js (partagés avec les panneaux).
const rafraichirFavorisMenu = () => afficherFavoris(getFavorites());

function choixTri() {
  return menuBandeau('fav-tri', 'Trier', TRIS_FAVORIS, lireTriFavoris(), (v) => {
    try { localStorage.setItem(CLE_TRI_FAVORIS, v); } catch (e) {}
  }, rafraichirFavorisMenu);
}

function choixParPage() {
  return menuBandeau('fav-par-page', 'Cartes par page', PAR_PAGE_FAVORIS, String(lireParPage()), (v) => {
    try { localStorage.setItem(CLE_PAR_PAGE_FAVORIS, v); } catch (e) {}
  }, rafraichirFavorisMenu);
}

function choixMedia(medias) {
  const menu = menuBandeau('fav-media', 'Média', optionsMedia(medias, SANS_MEDIA),
    mediaChoisi, (v) => { mediaChoisi = v; }, rafraichirFavorisMenu);
  menu.querySelector('select').disabled = medias.size === 0;
  return menu;
}

// Plusieurs étiquettes choisies (mode Sélectionner) : le menu l'indique ; en choisir une remplace la sélection
function choixEtiquette(liste, comptes) {
  const n = etiquettesChoisies.length;
  const options = [['', 'Toutes les étiquettes'], ['sans', 'Sans étiquette'], ...liste.map(nom => [nom, `${nom} (${comptes.get(nom) || 0})`])];
  if (n > 1) options.push(['*', `${n} étiquettes sélectionnées`, true]);
  const valeur = sansEtiquette ? 'sans' : n > 1 ? '*' : (etiquettesChoisies[0] || '');
  const menu = menuBandeau('fav-etiquette', 'Étiquette', options, valeur, (v) => {
    sansEtiquette = v === 'sans';
    etiquettesChoisies = v && v !== 'sans' ? [v] : [];
  }, rafraichirFavorisMenu);
  menu.querySelector('select').disabled = liste.length === 0;
  return menu;
}

// Réaffiche le panneau, puis remet le focus sur le bouton équivalent (clavier : on peut continuer)
function rafraichirFavoris(focus) {
  afficherFavoris(getFavorites());
  if (!focus) return;
  const panneau = document.getElementById('favoris');
  const cible = [...panneau.querySelectorAll('button[data-action]')].find(b =>
    b.dataset.action === focus.action && (focus.etiquette === undefined || b.dataset.etiquette === focus.etiquette)
    && (focus.cle === undefined || b.closest('.carte-fav')?.dataset.cle === focus.cle)) || null;
  (cible && !cible.disabled ? cible : panneau.querySelector('#fav-bandeau button:not(:disabled)'))?.focus();
}

function deplacerEtiquette(nom, sens) {
  const liste = etiquettesRangees().liste;
  const i = liste.indexOf(nom), j = i + sens;
  if (i < 0 || j < 0 || j >= liste.length) return;
  [liste[i], liste[j]] = [liste[j], liste[i]];
  ecrireOrdreEtiquettes(liste);
}

// Clic sur une étiquette (barre ou carte) : n'affiche que ses favoris (un second clic revient à tous).
// '' : tous les favoris.
function choisirEtiquette(nom) {
  sansEtiquette = false;
  if (!nom) etiquettesChoisies = [];
  else etiquettesChoisies = (etiquettesChoisies.length === 1 && etiquettesChoisies[0] === nom) ? [] : [nom];
}

// Ajoute ou retire des étiquettes à plusieurs favoris, en une seule écriture. modifier(liste) donne la nouvelle
// liste d'un favori (limitée à ETIQUETTES_PAR_FAVORI).
function changerEtiquettesCartes(cles, modifier) {
  const favorites = getFavorites();
  cles.forEach(cle => {
    const data = favorites[cle];
    if (!data || typeof data !== 'object') return;
    const etiquettes = modifier(etiquettesDe(data)).slice(0, ETIQUETTES_PAR_FAVORI);
    if (etiquettes.length) data.etiquettes = etiquettes;
    else delete data.etiquettes;
  });
  saveFavorites(favorites);
}

// Favoris modifiés ailleurs pendant que le panneau est ouvert (carte d'article ouverte par-dessus : 🏷, ♡) :
// le panneau se met à jour tout de suite, sans devoir le fermer et le rouvrir. saveFavorites (favoris.js)
// envoie l'évènement à chaque écriture. Pas pendant une saisie dans le panneau : elle serait effacée.
document.addEventListener('kioske-favoris', () => {
  if (!favorisVisibles() || document.querySelector('#favoris .etiquette-saisie')) return;
  afficherFavoris(getFavorites());
});

// Dans l'éditeur : Entrée enregistre, Échap annule (sans fermer le panneau). La couleur libre se prend au changement.
document.getElementById('fav-bandeau')?.addEventListener('keydown', e => {
  if (!edition || !e.target.matches('[data-role="nom"]')) return;
  if (e.key === 'Enter') { e.preventDefault(); document.querySelector('#fav-bandeau [data-action="enregistrer-edition"]')?.click(); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); document.querySelector('#fav-bandeau [data-action="fermer-edition"]')?.click(); }
});
document.getElementById('fav-bandeau')?.addEventListener('input', e => {
  if (edition && e.target.matches('[data-role="nom"]')) e.target.size = tailleChamp(e.target.value);
  if (e.target.matches('[data-role="recherche"]')) {
    // Le bandeau est refait : le champ est remplacé, on le remet au même endroit du texte
    texteRecherche = e.target.value;
    const pos = e.target.selectionStart;
    afficherFavoris(getFavorites());
    const champ = document.querySelector('#fav-bandeau [data-role="recherche"]');
    if (champ) { champ.focus(); champ.setSelectionRange(pos, pos); }
  }
});
document.getElementById('fav-bandeau')?.addEventListener('change', e => {
  if (!edition || !e.target.matches('[data-role="couleur-libre"]')) return;
  synchroniserEdition();
  edition.couleur = e.target.value.toLowerCase();
  edition.erreur = '';
  rafraichirFavoris({ action: 'choisir-couleur' });
});

// Mode Sélectionner : un clic sur une carte la choisit ou la retire, sans ouvrir l'article. Phase de capture :
// le lien ne suit pas, et les tuiles (boutons) restent à leur usage (filtrer).
document.getElementById('favoris')?.addEventListener('click', e => {
  if (modeEtiquettes !== 'selection' || !e.target.closest('.carte-fav > a.carte')) return;
  e.preventDefault();
  e.stopPropagation();
  const cle = e.target.closest('.carte-fav').dataset.cle;
  aSupprimerCartes = null;
  // Partage en cours (« les choisis ») : le lien est recalculé et une carte qui le ferait dépasser la limite est refusée
  if (partage) { choisirCartePartagee(cle); return; }
  cartesChoisies = cartesChoisies.includes(cle) ? cartesChoisies.filter(c => c !== cle) : cartesChoisies.concat(cle);
  afficherFavoris(getFavorites());
  const carteChoisie = [...document.querySelectorAll('#fav-grille .carte-fav')].find(c => c.dataset.cle === cle);
  carteChoisie?.querySelector(':scope > a.carte')?.focus();
}, true);

// Échap pendant une confirmation de suppression : annule (sans fermer le panneau)
document.getElementById('favoris')?.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || (!aSupprimer && !aSupprimerCartes)) return;
  e.stopPropagation();
  if (aSupprimerCartes) {
    aSupprimerCartes = null;
    rafraichirFavoris({ action: 'selectionner' });
    return;
  }
  const nom = aSupprimer[0];
  aSupprimer = null;
  rafraichirFavoris({ action: 'supprimer', etiquette: nom });
});

// Un seul écouteur pour la barre, le bandeau et les tuiles des cartes (recréés à chaque affichage)
document.getElementById('favoris')?.addEventListener('click', e => {
  const bouton = e.target.closest('button[data-action]');
  if (!bouton || !bouton.closest('#fav-etiquettes, #fav-bandeau, .carte-fav')) return;
  const nom = bouton.dataset.etiquette;
  const cle = bouton.closest('.carte-fav')?.dataset.cle;
  const action = bouton.dataset.action;
  // Toute autre action abandonne une suppression en attente de confirmation
  if (action !== 'confirmer-suppression') aSupprimer = null;
  // Le message d'ajout ne reste pas au-delà de la prochaine action
  if (action !== 'ajouter-partage') messagePartage = '';
  if (!action.endsWith('-cartes') && action !== 'selectionner') aSupprimerCartes = null;
  switch (action) {
    // Partage (favoris_partage.js)
    case 'ajouter-partage': ajouterListePartagee(); break;
    case 'fermer-partage': fermerListePartagee(); break;
    case 'partager': ouvrirPartage(); break;
    case 'creer-lien': creerLienPartage(); break;
    case 'copier-lien-court': copierLienPartage(true); break;
    case 'fermer-partage-editeur': fermerPartage(); break;
    case 'tout-selectionner':
      // Partage en cours : même règle que pour une carte (menu sur « les choisis », limite de 200 caractères)
      if (partage) { toutSelectionnerPartage(); break; }
      cartesChoisies = cartesVisibles.slice();
      rafraichirFavoris({ action });
      break;
    case 'tout-deselectionner':
      cartesChoisies = [];
      aSupprimerCartes = null;
      rafraichirFavoris({ action });
      break;
    case 'appliquer-etiquette':
    case 'retirer-etiquette':
      saisirEtiquette(bouton, {
        libelle: action === 'appliquer-etiquette' ? 'Étiquette à ajouter aux favoris sélectionnés' : 'Étiquette à retirer des favoris sélectionnés',
        ancre: document.getElementById('fav-bandeau'),
        valider: (texte) => {
          const noms = nomsSaisis(texte);
          if (action === 'appliquer-etiquette') {
            creerEtiquettes(noms);
            changerEtiquettesCartes(cartesChoisies, liste => {
              noms.forEach(nom => { if (!liste.some(e => memeNom(e, nom))) liste.push(nom); });
              return liste;
            });
          } else {
            changerEtiquettesCartes(cartesChoisies, liste => liste.filter(e => !noms.some(n => memeNom(e, n))));
          }
          rafraichirFavoris({ action: 'selectionner' });
        },
        annuler: () => rafraichirFavoris({ action: 'selectionner' }),
      });
      break;
    case 'supprimer-cartes':
      aSupprimerCartes = cartesChoisies.slice();
      rafraichirFavoris({ action: 'selectionner' });
      break;
    case 'confirmer-suppression-cartes': {
      const cles = aSupprimerCartes || [];
      aSupprimerCartes = null;
      const favorites = getFavorites();
      cles.forEach(cle => delete favorites[cle]);
      cartesChoisies = cartesChoisies.filter(cle => !cles.includes(cle));
      saveFavorites(favorites);
      rafraichirFavoris({ action: 'selectionner' });
      break;
    }
    case 'annuler-suppression-cartes':
      aSupprimerCartes = null;
      rafraichirFavoris({ action: 'selectionner' });
      break;
    case 'filtrer':
      choisirEtiquette(nom);
      rafraichirFavoris(cle === undefined ? { action, etiquette: nom } : null);
      document.getElementById('fav-grille').scrollTop = 0;
      break;
    case 'retirer':
      retirerEtiquette(cle, nom);
      rafraichirFavoris({ action: 'saisir', cle });
      break;
    case 'saisir':
      saisirEtiquette(bouton, {
        libelle: 'Nouvelle étiquette pour ce favori',
        ancre: bouton.closest('.carte-fav'),
        exclure: etiquettesDe(getFavorites()[cle]),
        valider: (texte) => { ajouterEtiquettes(cle, texte); rafraichirFavoris({ action: 'saisir', cle }); },
        annuler: () => rafraichirFavoris({ action: 'saisir', cle }),
      });
      break;
    case 'exporter':
      exportFavorites();
      break;
    case 'charger':
      ouvrirChargement();
      break;
    case 'effacer':
      clearFavorites();
      break;
    case 'modifier':
      modeEtiquettes = modeEtiquettes === 'modification' ? '' : 'modification';
      edition = null;
      rafraichirFavoris({ action });
      break;
    case 'editer':
      synchroniserEdition();
      edition = { nom, brouillon: nom, couleur: couleurDe(nom), erreur: '' };
      rafraichirFavoris({ action: 'modifier' });
      document.querySelector('#fav-bandeau [data-role="nom"]')?.select();
      break;
    case 'choisir-couleur':
      synchroniserEdition();
      edition.couleur = bouton.dataset.couleur || null;
      edition.erreur = '';
      rafraichirFavoris({ action: 'choisir-couleur' });
      document.querySelector(`#fav-bandeau .couleur-pastille[data-couleur="${edition.couleur || ''}"]`)?.focus();
      break;
    case 'enregistrer-edition': {
      if (!edition) break;
      const ancien = edition.nom;
      const nouveau = document.querySelector('#fav-bandeau [data-role="nom"]')?.value ?? edition.brouillon;
      const erreur = modifierEtiquette(ancien, nouveau, edition.couleur);
      if (erreur) {
        edition.brouillon = nouveau;
        edition.erreur = erreur;
        rafraichirFavoris({ action: 'choisir-couleur' });
        document.querySelector('#fav-bandeau [data-role="nom"]')?.focus();
        break;
      }
      const propre = nettoyerEtiquette(nouveau);
      etiquettesChoisies = etiquettesChoisies.map(e => memeNom(e, ancien) ? propre : e);
      edition = null;
      rafraichirFavoris({ action: 'modifier' });
      document.querySelector(`#fav-etiquettes [data-etiquette="${propre}"]`)?.focus();
      break;
    }
    case 'fermer-edition':
      edition = null;
      rafraichirFavoris({ action: 'modifier' });
      break;
    case 'creer':
      saisirEtiquette(bouton, {
        libelle: 'Nom de la nouvelle étiquette',
        valider: (texte) => { creerEtiquettes(nomsSaisis(texte)); rafraichirFavoris({ action: 'creer' }); },
        annuler: () => rafraichirFavoris({ action: 'creer' }),
      });
      break;
    case 'gauche':
    case 'droite':
      deplacerEtiquette(nom, action === 'gauche' ? -1 : 1);
      rafraichirFavoris({ action, etiquette: nom });
      break;
    case 'supprimer':
      edition = null;
      aSupprimer = [nom];
      rafraichirFavoris({ action: 'annuler-suppression' });   // focus sur « Non » : rien ne se perd par erreur
      break;
    case 'confirmer-suppression': {
      const noms = aSupprimer || [];
      aSupprimer = null;
      supprimerEtiquettes(noms);
      etiquettesChoisies = etiquettesChoisies.filter(e => !noms.includes(e));
      if (edition && noms.some(n => memeNom(n, edition.nom))) edition = null;
      rafraichirFavoris({ action: modeEtiquettes === 'modification' ? 'modifier' : 'creer' });
      break;
    }
    case 'annuler-suppression':
      rafraichirFavoris({ action: 'supprimer', etiquette: nom });
      break;
    case 'alphabetique':
      ecrireOrdreEtiquettes(etiquettesRangees().liste.sort(comparerNoms));
      rafraichirFavoris({ action });
      break;
    case 'selectionner':
    case 'ranger': {
      const mode = action === 'selectionner' ? 'selection' : 'rangement';
      modeEtiquettes = modeEtiquettes === mode ? '' : mode;
      edition = null;
      if (modeEtiquettes !== 'selection') { cartesChoisies = []; aSupprimerCartes = null; }   // on sort : rien de choisi
      rafraichirFavoris({ action });
      break;
    }
  }
});

// Anciens favoris : seul le lien du site d'origine était enregistré. L'index des articles
// donne la page du KiosKe correspondante (et l'image, la date, le résumé).
function completerFavoris() {
  const favorites = getFavorites();
  const incomplets = Object.entries(favorites)
    .filter(([cle, data]) => !String(data.url || '').startsWith('/articles/'));
  if (incomplets.length === 0) return;
  fetch('/articles-index.json')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(articles => {
      const parLien = new Map(articles.map(a => [a.link, a]));
      let change = false;
      incomplets.forEach(([cle, data]) => {
        const a = parLien.get(data.lien) || parLien.get(cle);
        if (!a) return;
        favorites[cle] = Object.assign({}, data, {
          title: a.title, titre: a.title, lien: a.link, url: a.url, image: a.image,
          summary: a.summary, date: a.date, host: a.host, source: a.source
        });
        change = true;
      });
      if (!change) return;
      saveFavorites(favorites);
      if (favorisVisibles()) afficherFavoris(favorites);
    })
    .catch(err => console.error('Favoris non complétés :', err));
}

// Fichier de sauvegarde (version 2) : { kioske: "favoris", version: 2, favoris: {…}, etiquettes: [...], mythiques: [...] }.
// mythiques : identifiants des articles du top du jour récupérés (mythiques.js), optionnel.
// favoris : les favoris, chacun avec ses étiquettes ; etiquettes : toutes les étiquettes dans l'ordre choisi,
// y compris celles créées sans favori. Un ancien fichier (les favoris seuls, à plat) se charge toujours.
const VERSION_SAUVEGARDE = 2;

function exportFavorites() {
  const favorites = getFavorites();
  const etiquettes = etiquettesRangees(favorites).liste;
  const mythiques = getMythiques();   // articles du top du jour récupérés (mythiques.js)
  if (Object.keys(favorites).length === 0 && etiquettes.length === 0 && mythiques.length === 0) {
    alert('Aucun favori à exporter');
    return;
  }
  const sauvegarde = { kioske: 'favoris', version: VERSION_SAUVEGARDE, favoris: favorites, etiquettes, couleurs: lireCouleurs(), mythiques };
  const data = JSON.stringify(sauvegarde, null, 2);
  const blob = new Blob([data], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kioske-favoris.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Contenu d'un fichier de sauvegarde, quel que soit son format : { favoris, etiquettes }
function lireSauvegarde(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('format');
  if (data.kioske === 'favoris' && data.favoris && typeof data.favoris === 'object') {
    const couleurs = data.couleurs && typeof data.couleurs === 'object' && !Array.isArray(data.couleurs) ? data.couleurs : {};
    return { favoris: data.favoris, etiquettes: Array.isArray(data.etiquettes) ? data.etiquettes : [], couleurs,
      mythiques: idsMythiques(data.mythiques !== undefined ? data.mythiques : data.dorees) };   // absent dans les fichiers d'avant (optionnel) ; « dorees » : ancien nom de la clé
  }
  return { favoris: data, etiquettes: [], couleurs: {}, mythiques: [] };   // ancien format : les favoris seuls
}

// Charge les favoris d'un fichier sans rien perdre : un favori déjà présent garde ses étiquettes, réunies
// avec celles du fichier ; les étiquettes du fichier qui manquent sont ajoutées à la fin de la liste, dans
// l'ordre du fichier (l'ordre déjà choisi ici reste).
function chargerSauvegarde(data) {
  const { favoris, etiquettes, couleurs, mythiques } = lireSauvegarde(data);
  const favorites = getFavorites();
  saveMythiques([...getMythiques(), ...mythiques]);   // récupérés : réunis avec ceux d'ici, jamais retirés
  Object.entries(favoris).forEach(([cle, importe]) => {
    const local = favorites[cle];
    if (!local || typeof local !== 'object' || !importe || typeof importe !== 'object') return;
    const union = etiquettesDe({ etiquettes: etiquettesDe(local).concat(etiquettesDe(importe)) });
    if (union.length) importe.etiquettes = union;
  });
  Object.assign(favorites, favoris);
  // Les noms passent par les mêmes règles que la saisie (nettoyés, sans doublon, écriture existante gardée)
  creerEtiquettes(nomsSaisis(etiquettes.filter(e => typeof e === 'string').map(e => e.replace(/,/g, ' ')).join(',')));
  // Couleurs du fichier : seulement pour les étiquettes qui n'en ont pas encore ici (une couleur locale est gardée)
  const locales = lireCouleurs();
  Object.entries(couleurs).forEach(([nom, c]) => {
    const propre = nettoyerEtiquette(nom);
    if (propre && typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) && !couleurDe(propre, locales)) locales[propre] = c.toLowerCase();
  });
  ecrireCouleurs(locales);
  saveFavorites(favorites);
}

// « Charger des favoris » : un fichier de sauvegarde, ou un lien créé par quelqu'un qui partage ses favoris
// (adresse longue #liste=…, ou adresse courte /l/… du même site). Le lien est ouvert comme une liste reçue.
function lienVersListe(texte) {
  let url;
  try { url = new URL(String(texte || '').trim(), location.href); } catch (e) { return null; }
  if (url.origin !== location.origin) return null;
  if (url.hash.startsWith('#liste=')) return { code: url.hash.slice('#liste='.length) };
  if (/^\/l\/[a-z0-9-]+\/?$/i.test(url.pathname)) return { court: url.pathname };
  return null;
}

function ouvrirChargement() {
  let panneau = document.getElementById('fav-charger');
  if (panneau) { panneau.remove(); return; }
  panneau = document.createElement('div');
  panneau.id = 'fav-charger';
  panneau.className = 'fav-charger';
  const titre = document.createElement('p');
  titre.textContent = 'Charger des favoris';
  const fichier = document.createElement('button');
  fichier.type = 'button';
  fichier.className = 'menu-button';
  fichier.textContent = 'Choisir un fichier de sauvegarde';
  fichier.addEventListener('click', () => document.getElementById('fav-file-input')?.click());
  const ligne = document.createElement('div');
  ligne.className = 'fav-charger-ligne';
  const champ = document.createElement('input');
  champ.type = 'url';
  champ.placeholder = 'Colle ici le lien partagé par quelqu\'un';
  champ.setAttribute('aria-label', 'Lien partagé à ouvrir');
  const ouvrir = document.createElement('button');
  ouvrir.type = 'button';
  ouvrir.className = 'menu-button';
  ouvrir.textContent = 'Ouvrir le lien';
  const erreur = document.createElement('p');
  erreur.className = 'fav-charger-erreur';
  erreur.setAttribute('role', 'alert');
  const ouvrirLien = () => {
    const lien = lienVersListe(champ.value);
    if (!lien) { erreur.textContent = 'Ce n\'est pas un lien de partage du KiosKe.'; return; }
    if (lien.court) { location.href = location.origin + lien.court; return; }   // le serveur redirige vers la liste
    history.replaceState(null, '', location.pathname + '#liste=' + lien.code);
    panneau.remove();
    ouvrirListePartagee();
  };
  ouvrir.addEventListener('click', ouvrirLien);
  champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ouvrirLien(); } });
  ligne.append(champ, ouvrir);
  panneau.append(titre, fichier, ligne, erreur);
  document.getElementById('fav-grille')?.before(panneau);
  champ.focus();
}

function importFavorites() {
  const input = document.getElementById('fav-file-input');
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const donnees = JSON.parse(e.target.result);
      if (donnees && donnees.kioske === 'liste-partagee') {
        // Liste envoyée en fichier : affichée comme une liste reçue par lien (favoris_partage.js)
        ouvrirListeDepuisFichier(donnees);
      } else {
        chargerSauvegarde(donnees);
        openFavoritesPanel();
        alert('Favoris importés avec succès !');
      }
    } catch (err) {
      alert('Erreur lors de l\'import : format JSON invalide');
    }
    input.value = '';   // le même fichier pourra être rechargé
  };
  reader.readAsText(file);
}

function clearFavorites() {
  if (confirm('Êtes-vous sûr de vouloir effacer tous vos favoris ?')) {
    try {
      localStorage.removeItem('kioske_favoris');
      localStorage.removeItem(CLE_ORDRE_ETIQUETTES);
      localStorage.removeItem(CLE_COULEURS_ETIQUETTES);
    } catch (e) {}
    etiquettesChoisies = [];
    sansEtiquette = false;
    updateHearts();
    openFavoritesPanel();
  }
}

// Taille des cartes gardée : appliquée dès le chargement
appliquerEchelle(lireEchelle(), false);

// Boutons
document.getElementById('fav-file-input')?.addEventListener('change', importFavorites);
// Le ♡ de la barre est un lien vers la page « Mes favoris ». Les boutons Télécharger / Charger / Effacer sont
// dans le bandeau (clics traités dans le gestionnaire du panneau, case 'exporter', 'charger', 'effacer').
