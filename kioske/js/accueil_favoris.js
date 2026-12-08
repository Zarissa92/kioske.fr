// Page « Mes favoris » (/menu/favoris/) : affichage, étiquettes, pages, recherche, import, export, effacement.
// Le stockage des favoris et le cœur ♡ sont dans favoris.js : getFavorites(), saveFavorites(), toggleFavorite(),
// updateHearts(). Les étiquettes elles-mêmes (stockage, règles, saisie, outils du bandeau) sont dans etiquettes.js ;
// le partage par lien (partage, listePartagee, messagePartage…) dans favoris_partage.js.
//
// Ce fichier fait partie du bundle (javascript.py, ORDRE_BUNDLE) : un seul script pour tout le site, donc chaque
// fonction et variable de haut niveau est visible des autres fichiers. Plusieurs sont lues ou modifiées ailleurs
// (favoris_partage.js, accueil_panneaux.js, historique.js, nouveautes.js, tests/) : chercher avant de renommer.
//
// Principe de l'affichage : on ne retouche jamais une carte ou un bouton à la main. Toute action change l'état
// (les variables plus bas), puis afficherFavoris() refait la barre des étiquettes, le bandeau et la grille. Plus
// simple à suivre qu'une mise à jour au cas par cas, et assez rapide : au plus 100 cartes par page.

// Chemin du site (« /… ») venu d'une source peu sûre (paramètre d'adresse, fichier importé), ou null s'il sortirait
// du site. On compare l'origine de l'adresse résolue par le navigateur, pas les premiers caractères : le navigateur
// retire tabulations et retours à la ligne, si bien que « /<tab>/exemple.org » devient « //exemple.org », une adresse
// d'un autre site, alors qu'un test sur le deuxième caractère la laissait passer (audit du 2026-12-04). « /\exemple.org »
// est refusé de même (la barre inversée vaut « / » pour le navigateur). Rend le chemin nettoyé, chemin + requête + #.
function cheminInterne(adresse) {
  const texte = String(adresse || '');
  if (!texte.startsWith('/')) return null;
  try {
    const url = new URL(texte, location.origin);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : null;
  } catch (e) {
    return null;   // adresse que le navigateur ne sait pas lire
  }
}

// Adresse venue des favoris enregistrés ou d'un fichier importé : gardée seulement si c'est un chemin
// du site (cheminInterne) ou une adresse http(s), pour qu'un fichier trafiqué ne puisse pas glisser « javascript: ».
// « //exemple.org » (adresse sans protocole, qui sortirait du site) est refusé, comme « /\exemple.org ».
function adresseSure(adresse, defaut = '#') {
  const texte = String(adresse || '');
  if (/^https?:\/\//i.test(texte)) return texte;
  return cheminInterne(texte) ?? defaut;
}

// « Mes favoris » est une page : /menu/favoris/ (écrite par render_page_favoris, kioske/rendu.py ; hors du Menu,
// sans sommaire). Son repère <div id="page-favoris"> reçoit le contenu du panneau #favoris (gabarit
// panneaux_communs.html, présent dans toutes les pages), posé dans la page au lieu d'être affiché par-dessus.
// Le ♡ de la barre est un lien vers cette page.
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

// Sur la page « Mes favoris » : le panneau commun devient le contenu de la page (sans sa croix ni son titre)
(function installerPageFavoris() {
  const place = pageFavoris();
  const panneau = document.getElementById('favoris');
  if (!place || !panneau) return;
  panneau.classList.remove('categorie-panneau');
  panneau.classList.add('favoris-page');
  panneau.querySelector(':scope > .categorie-fermer')?.remove();
  panneau.querySelector(':scope > h2')?.remove();       // le titre de la page suffit
  place.appendChild(panneau);
  // Affichage remis à après le chargement de tout le bundle : les constantes déclarées plus bas (et dans les
  // fichiers suivants) ne sont pas encore utilisables à cet instant (const et let n'existent qu'une fois lues)
  const afficher = () => openFavoritesPanel();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', afficher);
  else setTimeout(afficher, 0);
})();

// ----- Réglages de la page, gardés dans le navigateur --------------------------------------------------------
// Tri, taille des cartes et nombre par page sont des réglages (REGLAGES de theme.js) ; filtres et recherche ne
// sont pas gardés : la page se rouvre sur tous les favoris.

// Valeur gardée d'un réglage, seulement si elle fait partie des `permises` (sinon `defaut`) : une valeur
// trafiquée ou laissée par une ancienne version du site ne doit pas casser la page.
// try/catch ici et dans ecrireChoixFavoris : localStorage peut être interdit (cookies bloqués, certains modes
// privés) ; la page marche alors quand même, sans mémoire.
function lireChoixFavoris(cle, permises, defaut) {
  try {
    const valeur = localStorage.getItem(cle);
    return permises.includes(valeur) ? valeur : defaut;
  } catch (e) { return defaut; }
}
function ecrireChoixFavoris(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch (e) {}
}

// Taille des cartes de « Mes favoris » : de 80 % à 120 % de la taille de base (curseur du bandeau)
const CLE_ECHELLE_FAVORIS = 'kioske_echelle_favoris';
const ECHELLE_MIN = 80, ECHELLE_MAX = 120, ECHELLE_DEFAUT = 100;
function lireEchelle() {
  try {
    const pourcent = Number(localStorage.getItem(CLE_ECHELLE_FAVORIS));
    return Number.isFinite(pourcent) && pourcent >= ECHELLE_MIN && pourcent <= ECHELLE_MAX ? pourcent : ECHELLE_DEFAUT;
  } catch (e) { return ECHELLE_DEFAUT; }
}
// Pose la taille (en %) sur la page : la grille lit --echelle-cartes (style_favoris.css)
function appliquerEchelle(pourcent, memoriser = true) {
  document.documentElement.style.setProperty('--echelle-cartes', String(pourcent / 100));
  if (memoriser) ecrireChoixFavoris(CLE_ECHELLE_FAVORIS, String(pourcent));
}
// Curseur du bandeau. Le réglage se pose tout de suite, sans réafficher la page : refaire le bandeau remplacerait
// le curseur pendant qu'on le fait glisser.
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

// Cartes par page : 20 (par défaut), 50 ou 100. La page affichée, elle, n'est pas gardée : elle revient à la
// première quand le tri, un filtre, la recherche ou le nombre par page change.
const CLE_PAR_PAGE_FAVORIS = 'kioske_par_page_favoris';
const PAR_PAGE_FAVORIS = [['20', '20'], ['50', '50'], ['100', '100']];   // [valeur, libellé] pour menuBandeau
const PAR_PAGE_DEFAUT = 20;
function lireParPage() {
  return Number(lireChoixFavoris(CLE_PAR_PAGE_FAVORIS, PAR_PAGE_FAVORIS.map(([valeur]) => valeur), String(PAR_PAGE_DEFAUT)));
}

// Tri des cartes. Tous vont du plus récent au plus ancien (date de l'article, ou date d'ajout aux favoris) ;
// « par média » et « par étiquettes » gardent leur ordre et départagent les égalités par date de l'article ;
// « mythiques » met les cartes mythiques d'abord (mythiques.js).
const CLE_TRI_FAVORIS = 'kioske_tri_favoris';
const TRIS_FAVORIS = [['date', 'date de l\'article'], ['ajout', 'date d\'ajout'], ['media', 'par média'],
  ['etiquettes', 'par étiquettes'], ['mythiques', 'mythiques']];
function lireTriFavoris() {
  return lireChoixFavoris(CLE_TRI_FAVORIS, TRIS_FAVORIS.map(([valeur]) => valeur), 'date');
}

// ----- Ce qu'on lit dans un favori ---------------------------------------------------------------------------
// Les favoris enregistrés ont plusieurs âges (champs ajoutés au fil des versions, fichiers importés) : chaque
// lecture prévoit le champ absent.

// Date de l'article en millisecondes. Deux écritures possibles : « jj/mm/aaaa » (avec l'heure ou non), celle du
// site, et « aaaa-mm-jj », celle d'anciens favoris. -Infinity si elle ne se lit pas (« Sans date ») : ces
// favoris vont à la fin de tout tri par date.
function horodatageArticle(data) {
  const texte = String(data.date || '').trim();
  let morceaux = texte.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (morceaux) {
    const [, jour, mois, annee, heure, minute] = morceaux;
    return Date.UTC(+annee, +mois - 1, +jour, +(heure || 0), +(minute || 0));
  }
  morceaux = texte.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/);
  if (morceaux) {
    const [, annee, mois, jour, heure, minute] = morceaux;
    return Date.UTC(+annee, +mois - 1, +jour, +(heure || 0), +(minute || 0));
  }
  return -Infinity;
}
// Comparaison décroissante (le plus récent d'abord). Pas de « y - x » : -Infinity - -Infinity donne NaN, qui
// dérègle le tri ; les comparaisons, elles, restent justes.
const ordreDesc = (x, y) => (y > x ? 1 : y < x ? -1 : 0);
// Date d'ajout aux favoris (ajoute, en millisecondes) ; 0 pour un favori enregistré avant ce champ
const horodatageAjout = (data) => (typeof data.ajoute === 'number' ? data.ajoute : 0);
const SANS_MEDIA = 'Sans média';
// Média d'un favori : la source (nom affiché sur le site), sinon le site d'origine
function nomMedia(data) {
  return String(data.source || data.host || '').replace(/\s+/g, ' ').trim() || SANS_MEDIA;
}

// Recherche : majuscules et accents ne comptent pas (« ecologie » trouve « Écologie »). normalize('NFD') sépare
// chaque lettre de son accent, puis les accents (plage Unicode U+0300 à U+036F) sont retirés.
const normaliserTexte = (texte) => String(texte || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// title ou titre : les deux noms existent selon l'âge du favori. note : la note de l'article (notes.js), lue sans ses
// signes de Markdown (chercher « important » trouve « **important** »).
const correspondRecherche = (data, aiguille, note = null) =>
  [data.title, data.titre, data.summary, data.source, data.host, note && texteBrutNote(note.texte)]
    .some(texte => normaliserTexte(texte).includes(aiguille));

// ----- État de la page ---------------------------------------------------------------------------------------
// Filtres de la grille. Ils s'additionnent : étiquettes, média et recherche à la fois.
let etiquettesChoisies = [];          // filtre de la grille ([] : tous les favoris)
let sansEtiquette = false;            // filtre : seulement les favoris sans aucune étiquette
let mediaChoisi = '';                 // filtre « Média » ('' : tous les médias)
let texteRecherche = '';              // recherche dans mes favoris (titre, résumé, média, note) : '' : pas de filtre
let filtreNotes = '';                 // filtre « Notes » : '' (tous), 'avec' (avec une note), 'sans' (sans note)
// Pages
let numeroPageFavoris = 0;            // page affichée (0 : la première)
let filtresPage = '';                 // tri, filtres, recherche et nombre par page de la page affichée : s'ils changent, page 1
// Modes du bandeau et sélection
let modeEtiquettes = '';              // '' | 'selection' | 'rangement' | 'modification'
let cartesChoisies = [];              // mode Sélectionner : clés des favoris sélectionnés (leurs cartes)
let cartesVisibles = [];              // clés des favoris retenus par les filtres, toutes pages (« Tout sélectionner » choisit ceux-là)
let edition = null;                   // étiquette ouverte pour modification : { nom, brouillon, couleur, erreur }
// Suppressions en attente de confirmation (null : aucune). Toute suppression demande d'abord « Oui / Non » dans
// la page, jamais par une fenêtre du navigateur (confirm) : elle bloque la page et ne suit pas le thème.
//   aSupprimer       : [nom] de l'étiquette dont on a cliqué le ×, ou « Supprimer » dans l'éditeur. Oui : elle
//                      quitte la liste et tous les favoris (les favoris restent). Non, Échap ou toute autre
//                      action : rien.
//   aSupprimerCartes : clés des favoris choisis en mode Sélectionner, puis « Supprimer ».
let aSupprimerCartes = null;
let aSupprimer = null;

// Champ de recherche du bandeau. Le bandeau est refait à chaque affichage : le champ reprend le texte gardé.
function champRecherche() {
  const champ = document.createElement('input');
  champ.type = 'search';
  champ.className = 'recherche-favoris';
  champ.dataset.role = 'recherche';
  champ.value = texteRecherche;
  champ.placeholder = 'Rechercher dans mes favoris';
  champ.setAttribute('aria-label', 'Rechercher dans mes favoris (titre, résumé, média, note)');
  champ.autocomplete = 'off';
  champ.maxLength = 200;
  return champ;
}

// ----- La grille des cartes ----------------------------------------------------------------------------------

// Boîte d'une carte d'article enregistré dans le navigateur (.carte-fav) : favoris, et onglet « Lus » (historique.js).
// Une seule fabrique, pour que les deux listes aient les mêmes cartes et ce que les autres scripts y ajoutent à leur
// arrivée : bouton « Récupérer » du top du jour et couleurs des mythiques (mythiques.js, preparerCartesFavoris).
//   cle       : clé de l'article (lien d'origine)
//   data      : données enregistrées (donneesArticle, favoris.js), peut-être incomplètes (anciens favoris, fichier importé)
//   meta      : ligne au-dessus du titre (défaut : date de l'article · site)
//   favori    : allure de favori (défaut : oui) ; mythiques : identifiants récupérés (getMythiques, lu une fois par liste)
//   notes     : notes de l'article (lireNotes, notes.js), lues une fois par liste : bouton « Note » et aperçu
function boiteCarte(cle, data, { meta, favori = true, mythiques = getMythiques(), notes = lireNotes() } = {}) {
  const boite = document.createElement('div');
  boite.className = 'carte-fav';
  boite.dataset.cle = cle;
  boite.append(creerCarte({
    adresse: adresseSure(data.url || data.lien),
    image: adresseSure(data.image, ''),
    source: data.source || 'Article',
    meta: meta || [data.date, data.host].filter(morceau => morceau).join(' · ') || 'Sans date',
    titre: data.title || data.titre || 'Sans titre',
    extrait: data.summary || '',
    favori,
    doree: mythiques.includes(idArticleDuLien(data.url))   // article du top du jour récupéré (mythiques.js)
  }));
  // Note : seules les cartes de cette fabrique en ont une (data-notes) ; la liste partagée reçue, non (notes.js)
  boite.dataset.notes = '';
  poserNote(boite, notes);
  return boite;
}

// Médias des favoris, pour le menu « Média » et le tri « par média ».
// Majuscules et accents ne comptent pas (« Basta! » = « basta! ») : la première écriture vue est gardée.
// Renvoie { medias : Map nom → nombre de favoris, mediaDe : Map favori → nom du média tel qu'affiché }.
function mediasDesFavoris(favorites) {
  const medias = new Map();
  const mediaDe = new Map();
  Object.values(favorites).forEach(data => {
    if (!data || typeof data !== 'object') return;
    const nom = [...medias.keys()].find(connu => memeNom(connu, nomMedia(data))) || nomMedia(data);
    mediaDe.set(data, nom);
    medias.set(nom, (medias.get(nom) || 0) + 1);
  });
  return { medias, mediaDe };
}

// Trie sur place les entrées [clé, données, étiquettes] selon le tri choisi (lireTriFavoris).
//   rang      : Map étiquette → place dans la barre ; mediaDe : voir mediasDesFavoris ;
//   mythiques : identifiants des articles récupérés (mythiques.js).
function trierFavoris(entrees, tri, { rang, mediaDe, mythiques }) {
  const parDateArticle = (a, b) => ordreDesc(horodatageArticle(a[1]), horodatageArticle(b[1]));
  const parDateAjout = (a, b) => ordreDesc(horodatageAjout(a[1]), horodatageAjout(b[1]));
  if (tri === 'mythiques') {
    // Les cartes mythiques d'abord (articles du top du jour récupérés), puis les autres ; chaque groupe par date d'article
    const mythique = (entree) => mythiques.includes(idArticleDuLien(entree[1].url)) ? 0 : 1;
    entrees.sort((a, b) => mythique(a) - mythique(b) || parDateArticle(a, b));
  } else if (tri === 'date') {
    entrees.sort((a, b) => parDateArticle(a, b) || parDateAjout(a, b));
  } else if (tri === 'ajout') {
    entrees.sort((a, b) => parDateAjout(a, b) || parDateArticle(a, b));
  } else if (tri === 'media') {
    // « Sans média » à la fin (true - false = 1), puis de A à Z ; à égalité de média, le plus récent d'abord
    entrees.sort((a, b) => (mediaDe.get(a[1]) === SANS_MEDIA) - (mediaDe.get(b[1]) === SANS_MEDIA)
      || comparerNoms(mediaDe.get(a[1]), mediaDe.get(b[1])) || parDateArticle(a, b));
  } else if (tri === 'etiquettes') {
    // Comparaison des rangs des étiquettes, une à une (comme des mots dans un dictionnaire) ; sans étiquette :
    // rang infini, donc à la fin. À égalité : le plus récent d'abord.
    const rangs = (etiquettes) => etiquettes.length ? etiquettes.map(nom => rang.get(nom)) : [Infinity];
    entrees.sort((a, b) => {
      const rangsA = rangs(a[2]), rangsB = rangs(b[2]);
      for (let i = 0; i < Math.min(rangsA.length, rangsB.length); i++) {
        if (rangsA[i] !== rangsB[i]) return rangsA[i] - rangsB[i];
      }
      return rangsA.length - rangsB.length || parDateArticle(a, b);
    });
  }
}

// Les entrées qui passent tous les filtres de la page (étiquettes, « sans étiquette », média, notes, recherche).
// notes : lireNotes() (notes.js), lu une fois par affichage.
function filtrerFavoris(entrees, mediaDe, aiguille, notes) {
  return entrees.filter(([cle, data, etiquettes]) => {
    if (sansEtiquette && etiquettes.length) return false;
    if (!etiquettesChoisies.every(nom => etiquettes.includes(nom))) return false;
    if (mediaChoisi && mediaDe.get(data) !== mediaChoisi) return false;
    const note = noteDe(cle, notes);
    if ((filtreNotes === 'avec' && !note) || (filtreNotes === 'sans' && note)) return false;
    return !aiguille || correspondRecherche(data, aiguille, note);
  });
}

// Refait toute la page : barre des étiquettes, bandeau, grille de la page affichée et navigation entre pages.
function afficherFavoris(favorites) {
  const mythiques = getMythiques();   // articles du top du jour récupérés : cartes mythiques (mythiques.js)
  // Liste partagée ouverte (favoris_partage.js) : sa grille et son bandeau, pas les favoris de la personne
  if (listePartagee) { afficherPagesFavoris(0, 0, 0); afficherListePartagee(); return; }
  synchroniserPartage();   // le pseudo de l'éditeur de partage est gardé à chaque réaffichage
  const favGrille = document.getElementById('fav-grille');
  const { liste, comptes, canonique } = etiquettesRangees(favorites);
  // Étiquettes venues d'un fichier importé : inscrites dans la liste, elles restent après leur dernier favori
  if (liste.length !== lireOrdreEtiquettes().length) ecrireOrdreEtiquettes(liste);
  // Un choix qui n'existe plus (étiquette supprimée, favori retiré ailleurs) est oublié
  etiquettesChoisies = etiquettesChoisies.filter(nom => liste.includes(nom));
  cartesChoisies = cartesChoisies.filter(cle => favorites[cle]);
  cartesVisibles = [];
  const { medias, mediaDe } = mediasDesFavoris(favorites);
  if (mediaChoisi && !medias.has(mediaChoisi)) mediaChoisi = '';
  afficherBarreEtiquettes(liste, comptes, Object.keys(favorites).length, medias);
  const haut = favGrille.scrollTop;   // une étiquette ajoutée ou retirée ne fait pas remonter la grille
  favGrille.replaceChildren();
  favGrille.classList.toggle('selection', modeEtiquettes === 'selection');

  if (Object.keys(favorites).length === 0) {
    // Premier passage sur la page : on dit comment la remplir (le ♡ d'une carte) et où en savoir plus
    const vide = document.createElement('p');
    vide.className = 'grille-vide';
    vide.append('Aucun favori pour le moment. Le cœur ♡ d\'une carte garde l\'article ici. ', lienAide('tes-favoris'));
    favGrille.appendChild(vide);
    afficherPagesFavoris(0, 0, 0);
    return;
  }
  // Entrées [clé, données, étiquettes] ; les étiquettes de chaque favori, écrites comme dans la barre
  // (canonique) et dans l'ordre de la barre. Une donnée qui n'est pas un objet (fichier abîmé) est ignorée.
  const rang = new Map(liste.map((nom, position) => [nom, position]));
  const entrees = Object.entries(favorites)
    .filter(([, data]) => data && typeof data === 'object')
    .map(([cle, data]) => [cle, data, etiquettesDe(data).map(canonique).sort((a, b) => rang.get(a) - rang.get(b))]);
  const tri = lireTriFavoris();
  trierFavoris(entrees, tri, { rang, mediaDe, mythiques });
  const aiguille = normaliserTexte(texteRecherche);
  const notes = lireNotes();
  const retenues = filtrerFavoris(entrees, mediaDe, aiguille, notes);

  // Pages : seulement les cartes de la page affichée. Un autre tri, filtre, recherche ou nombre par page ramène à la
  // première ; un favori retiré garde la page (ou la dernière qui existe encore).
  const parPage = lireParPage();
  const filtres = JSON.stringify([tri, mediaChoisi, etiquettesChoisies, sansEtiquette, filtreNotes, aiguille, parPage]);
  if (filtres !== filtresPage) { numeroPageFavoris = 0; filtresPage = filtres; }
  const nbPages = Math.max(1, Math.ceil(retenues.length / parPage));
  numeroPageFavoris = Math.min(Math.max(0, numeroPageFavoris), nbPages - 1);
  // « Tout sélectionner » : tous les favoris qui correspondent aux filtres, sur toutes les pages
  cartesVisibles = retenues.map(([cle]) => cle);
  retenues.slice(numeroPageFavoris * parPage, (numeroPageFavoris + 1) * parPage).forEach(([cle, data, etiquettes]) => {
    // La carte est un lien : les étiquettes (des boutons) ne peuvent pas être dedans (un bouton dans un lien
    // n'est pas du HTML valide, et le clic ouvrirait l'article). Elles sont posées à côté, dans la même boîte,
    // dans le coin en haut à droite de la carte, une par ligne (style_favoris.css).
    const boite = boiteCarte(cle, data, { mythiques, notes });
    if (cartesChoisies.includes(cle)) boite.classList.add('choisie');
    boite.append(zoneEtiquettes(etiquettes));
    // « + » : en bas au centre de la carte, hors de la colonne des étiquettes. Il ouvre le sélecteur d'étiquettes
    // (etiquettes.js) ; il reste à 12 étiquettes : le sélecteur sert aussi à en retirer et dit la limite.
    const ajout = boutonEtiquette('etiquette-ajout', '+', 'Étiquettes de ce favori', 'saisir');
    ajout.setAttribute('aria-haspopup', 'dialog');
    ajout.setAttribute('aria-expanded', String(selecteurOuvertPour(cle, document.getElementById('favoris'))));
    boite.appendChild(ajout);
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
  // Bouton vers une page ; désactivé (et non retiré) hors des bornes, pour que la navigation ne bouge pas
  const bouton = (texte, libelle, page) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'pagination-btn';
    element.textContent = texte;
    element.setAttribute('aria-label', libelle);
    element.dataset.page = String(page);
    element.disabled = page < 0 || page >= nbPages;
    return element;
  };
  const debut = numeroPageFavoris * parPage + 1, fin = Math.min(total, (numeroPageFavoris + 1) * parPage);
  const info = document.createElement('span');
  info.className = 'pagination-info';
  info.textContent = `Page ${numeroPageFavoris + 1} / ${nbPages} · ${debut}–${fin} sur ${total}`;
  nav.append(bouton('← Page précédente', 'Page précédente des favoris', numeroPageFavoris - 1), info,
    bouton('Page suivante →', 'Page suivante des favoris', numeroPageFavoris + 1));
}

// Changement de page : la grille montre la nouvelle page depuis son haut. Écouteur sur document : la navigation
// est recréée à chaque affichage, un écouteur posé sur ses boutons serait perdu.
document.addEventListener('click', (e) => {
  const bouton = e.target.closest ? e.target.closest('#fav-pages button[data-page]') : null;
  if (!bouton || bouton.disabled) return;
  numeroPageFavoris = Number(bouton.dataset.page) || 0;
  afficherFavoris(getFavorites());
  const favGrille = document.getElementById('fav-grille');
  if (favGrille) {
    favGrille.scrollTop = 0;
    if (typeof favGrille.scrollIntoView === 'function') favGrille.scrollIntoView({ block: 'start' });
  }
  // Le bouton cliqué a été remplacé : le focus va sur son remplaçant (clavier : on peut continuer)
  document.querySelector('#fav-pages button[data-page="' + bouton.dataset.page + '"]:not(:disabled)')?.focus();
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

// ----- Barre des étiquettes et bandeau d'outils --------------------------------------------------------------
// Au-dessus de la grille : la barre des étiquettes (« Tous », puis chacune avec son nombre de favoris ; clic :
// filtre), puis le bandeau d'outils. Ses outils changent avec le mode :
//   (aucun)       : Sélectionner, Créer une étiquette, Modifier une étiquette, recherche, fichiers (Partager,
//                   Télécharger, Charger, Effacer), menus Trier / Média / Étiquette / Cartes par page, taille, Ranger.
//   Sélectionner  : un clic sur une carte la choisit ou la retire. Tout sélectionner, Tout désélectionner,
//                   Appliquer une étiquette, Retirer une étiquette, Supprimer (les favoris choisis, après
//                   confirmation ; les étiquettes restent), Partager, Terminé.
//   Ranger        : ◀ ▶ pour l'ordre, « A → Z », Terminé.
//   Modifier      : un clic sur une étiquette ouvre son éditeur (nom, couleur, Supprimer) dans le bandeau.
// Menus : Média n'affiche que les favoris d'un média ; Étiquette fait le même filtre qu'un clic dans la barre.

// Petit texte du bandeau (compte, aide, question, message). `annonce` : rôle ARIA pour les lecteurs d'écran —
// 'alert' (question à laquelle répondre), 'status' (message), 'polite' (compte qui change au fil des clics).
function messageBandeau(texte, annonce = '') {
  const element = document.createElement('span');
  element.className = 'bandeau-texte';
  if (annonce === 'polite') element.setAttribute('aria-live', 'polite');
  else if (annonce) element.setAttribute('role', annonce);
  element.textContent = texte;
  return element;
}

// Tuile « Supprimer « nom » de tous les favoris ? Oui / Non », à la place de l'étiquette dans la barre
function tuileConfirmation(tuile, nom) {
  tuile.classList.add('confirmation');
  tuile.setAttribute('role', 'alert');
  const question = document.createElement('span');
  question.className = 'etiquette-texte';
  question.textContent = `Supprimer « ${nom} » de tous les favoris ?`;
  tuile.append(question,
    boutonEtiquette('etiquette-confirmer', 'Oui', `Oui, supprimer l'étiquette « ${nom} »`, 'confirmer-suppression', nom),
    boutonEtiquette('etiquette-annuler', 'Non', 'Non, garder l\'étiquette', 'annuler-suppression', nom));
  return tuile;
}

// Tuile d'une étiquette dans la barre, selon le mode : flèches ◀ ▶ (Ranger), × (sauf Sélectionner et Modifier)
function tuileBarreEtiquette(nom, position, liste, comptes, couleurs) {
  const tuile = appliquerCouleur(document.createElement('span'), nom, couleurs);
  tuile.className = 'etiquette';
  if (aSupprimer && aSupprimer.length === 1 && aSupprimer[0] === nom && modeEtiquettes !== 'selection') {
    return tuileConfirmation(tuile, nom);
  }
  const rangement = modeEtiquettes === 'rangement';
  if (rangement) {
    const avant = boutonEtiquette('etiquette-deplacer', '◀', `Déplacer « ${nom} » vers la gauche`, 'gauche', nom);
    avant.disabled = position === 0;
    tuile.appendChild(avant);
  }
  // Mode Modifier : un clic ouvre l'éditeur de cette étiquette (dans le bandeau) au lieu de la filtrer.
  // aria-pressed dit, selon le mode, si l'étiquette est ouverte dans l'éditeur ou choisie comme filtre.
  const modifiable = modeEtiquettes === 'modification';
  const bouton = boutonEtiquette('etiquette-nom', `${nom} (${comptes.get(nom) || 0})`, '', modifiable ? 'editer' : 'filtrer', nom);
  bouton.setAttribute('aria-pressed', String(modifiable ? !!edition && edition.nom === nom : etiquettesChoisies.includes(nom)));
  tuile.appendChild(bouton);
  if (rangement) {
    const apres = boutonEtiquette('etiquette-deplacer', '▶', `Déplacer « ${nom} » vers la droite`, 'droite', nom);
    apres.disabled = position === liste.length - 1;
    tuile.appendChild(apres);
  }
  // × : supprimer l'étiquette (après confirmation). Pas en mode Sélectionner : là, un clic choisit.
  if (modeEtiquettes !== 'selection' && !modifiable) {
    tuile.appendChild(boutonEtiquette('etiquette-retirer', '×', `Supprimer l'étiquette « ${nom} » de tous les favoris`, 'supprimer', nom));
  }
  return tuile;
}

function afficherBarreEtiquettes(liste, comptes, total, medias = new Map()) {
  const barre = document.getElementById('fav-etiquettes');
  const bandeau = document.getElementById('fav-bandeau');
  if (!barre || !bandeau) return;
  // Sans étiquette, pas de mode (sauf la sélection du partage, qui n'a pas besoin d'étiquettes)
  if (liste.length === 0 && modeEtiquettes && !(partage && modeEtiquettes === 'selection')) modeEtiquettes = '';
  barre.replaceChildren();
  barre.hidden = liste.length === 0;
  barre.classList.toggle('rangement', modeEtiquettes === 'rangement');
  barre.classList.toggle('selection', modeEtiquettes === 'selection');
  barre.classList.toggle('modification', modeEtiquettes === 'modification');
  const couleurs = lireCouleurs();
  const tous = boutonEtiquette('etiquette-nom', `Tous (${total})`, '', 'filtrer', '');
  tous.setAttribute('aria-pressed', String(etiquettesChoisies.length === 0 && !sansEtiquette));
  barre.appendChild(tous);
  liste.forEach((nom, position) => barre.appendChild(tuileBarreEtiquette(nom, position, liste, comptes, couleurs)));

  remplirSuggestions(liste);

  bandeau.replaceChildren();
  bandeau.append(...outilsBandeauFavoris(liste, comptes, medias));
  // Le dernier outil (Ranger, ou Terminé de la sélection) est poussé à droite (style_favoris.css)
  bandeau.querySelector('[data-action="ranger"], [data-action="selectionner"]:last-child')?.classList.add('outil-droite');
}

// Les éléments du bandeau, selon le mode (voir le tableau en tête de section)
function outilsBandeauFavoris(liste, comptes, medias) {
  const outil = outilBandeau;
  if (partage) return editeurPartage();   // éditeur du lien de partage (favoris_partage.js)

  if (modeEtiquettes === 'selection' && aSupprimerCartes) {
    const nombre = aSupprimerCartes.length;
    return [messageBandeau(`Supprimer ${nombre > 1 ? nombre + ' favoris' : 'ce favori'} de « Mes favoris » ? Les étiquettes restent.`, 'alert'),
      outil('Oui, supprimer', 'confirmer-suppression-cartes'), outil('Non', 'annuler-suppression-cartes')];
  }

  if (modeEtiquettes === 'selection') {
    const nombre = cartesChoisies.length;
    const pluriel = nombre > 1 ? 's' : '';
    const compte = messageBandeau(nombre ? `${nombre} favori${pluriel} sélectionné${pluriel}` : 'Clique sur des cartes pour les sélectionner', 'polite');
    const toutChoisi = cartesVisibles.length === 0 || cartesVisibles.every(cle => cartesChoisies.includes(cle));
    const tout = outil('Tout sélectionner', 'tout-selectionner', 'Sélectionner toutes les cartes affichées');
    tout.disabled = toutChoisi;
    const vider = outil('Tout désélectionner', 'tout-deselectionner', 'Retirer toutes les cartes de la sélection');
    vider.disabled = nombre === 0;
    const appliquer = outil('Appliquer une étiquette', 'appliquer-etiquette', 'Ajouter une étiquette aux favoris sélectionnés');
    const retirer = outil('Retirer une étiquette', 'retirer-etiquette', 'Retirer une étiquette des favoris sélectionnés');
    const supprimer = outil('Supprimer', 'supprimer-cartes', 'Supprimer les favoris sélectionnés de « Mes favoris »');
    appliquer.disabled = retirer.disabled = supprimer.disabled = nombre === 0;
    // « Terminé » en rouge : il sort le mode Sélectionner, à distinguer des autres boutons (style_favoris.css)
    const termine = outil('Terminé', 'selectionner');
    termine.classList.add('bouton-termine');
    // Partager : les favoris choisis (favoris_partage.js, « les choisis » est proposé par défaut)
    const partager = outil('Partager', 'partager', 'Partager les favoris choisis par un lien');
    return [compte, champRecherche(), tout, vider, appliquer, retirer, supprimer, partager, termine];
  }

  if (modeEtiquettes === 'rangement') {
    return [outil('A → Z', 'alphabetique', 'Trier les étiquettes par ordre alphabétique'), outil('Terminé', 'ranger')];
  }

  if (modeEtiquettes === 'modification') {
    if (edition && liste.includes(edition.nom)) return editeurEtiquette(edition.nom);
    return [messageBandeau(liste.length ? 'Clique sur une étiquette pour la modifier' : 'Aucune étiquette à modifier', 'polite'),
      outil('Terminé', 'modifier')];
  }

  // Aucun mode : les outils de tous les jours
  const selectionner = outil('Sélectionner', 'selectionner');
  const ranger = outil('Ranger', 'ranger');
  const modifier = outil('Modifier une étiquette', 'modifier', 'Modifier le nom, la couleur ou supprimer une étiquette');
  selectionner.disabled = ranger.disabled = modifier.disabled = liste.length === 0;
  const choix = document.createElement('span');
  choix.className = 'bandeau-choix';
  choix.append(choixTri(), choixMedia(medias), choixEtiquette(liste, comptes), choixNotes(), choixParPage(), curseurTaille());
  // Sauvegarde : dans le bandeau aussi (même quand il n'y a encore aucune étiquette, pour pouvoir charger)
  const fichiers = document.createElement('span');
  fichiers.className = 'bandeau-fichiers';
  fichiers.append(outil('Partager', 'partager', 'Partager mes favoris par un lien (valable 30 jours)'),
    outil('Télécharger mes favoris', 'exporter', 'Télécharger mes favoris (fichier JSON)'),
    outil('Charger des favoris', 'charger', 'Charger des favoris depuis un fichier'),
    outil('Effacer tous les favoris', 'effacer', 'Effacer tous les favoris'));
  const elements = [];
  // Message laissé par le partage (liste ajoutée à mes favoris) : affiché jusqu'à la prochaine action
  if (messagePartage) elements.push(messageBandeau(messagePartage, 'status'));
  elements.push(selectionner, outil('+ Créer une étiquette', 'creer'), modifier, champRecherche(), fichiers, choix, ranger);
  return elements;
}

// Éditeur d'une étiquette, dans le bandeau : nouveau nom, couleur (palette ou couleur libre), Enregistrer,
// Supprimer (la confirmation se fait dans la barre, comme pour la suppression), Annuler.
// NOM_PALETTE : le nom lu à voix haute de chaque couleur de PALETTE_ETIQUETTES (etiquettes.js), dans le même ordre.
const NOM_PALETTE = ['bleu', 'rose', 'violet', 'rouge', 'orange', 'vert', 'jaune', 'blanc'];
function editeurEtiquette(nom) {
  const ouvert = edition;
  const titre = messageBandeau(`Modifier « ${nom} »`);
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
  // Pastille d'une couleur ; '' : la couleur du thème (pas de couleur propre). aria-pressed : la couleur choisie.
  const pastille = (couleur, libelle, classe = '') => {
    const bouton = boutonEtiquette('couleur-pastille' + (classe ? ' ' + classe : ''), '', libelle, 'choisir-couleur');
    bouton.dataset.couleur = couleur || '';
    bouton.setAttribute('aria-pressed', String((ouvert.couleur || '') === (couleur || '')));
    if (couleur) bouton.style.setProperty('--pastille', couleur);
    return bouton;
  };
  palette.appendChild(pastille('', 'Couleur du thème', 'couleur-defaut'));
  PALETTE_ETIQUETTES.forEach((couleur, i) => palette.appendChild(pastille(couleur, `Couleur ${NOM_PALETTE[i]}`)));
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
    const erreur = messageBandeau(ouvert.erreur, 'alert');
    erreur.classList.add('erreur');
    elements.push(erreur);
  }
  return elements;
}

// Largeur d'un champ d'après son texte (en caractères), au moins six
const tailleChamp = (texte) => Math.max(6, texte.length + 2);

// Ce que l'utilisateur a tapé dans le champ de l'éditeur est gardé avant tout nouvel affichage (le bandeau refait
// remplace le champ : sans cela, la saisie en cours serait perdue)
function synchroniserEdition() {
  if (!edition) return;
  const champ = document.querySelector('#fav-bandeau [data-role="nom"]');
  if (champ) edition.brouillon = champ.value;
}

// Menus du bandeau : menuBandeau et optionsMedia sont dans etiquettes.js (partagés avec les panneaux).
const rafraichirFavorisMenu = () => afficherFavoris(getFavorites());

function choixTri() {
  return menuBandeau('fav-tri', 'Trier', TRIS_FAVORIS, lireTriFavoris(),
    (valeur) => ecrireChoixFavoris(CLE_TRI_FAVORIS, valeur), rafraichirFavorisMenu);
}

function choixParPage() {
  return menuBandeau('fav-par-page', 'Cartes par page', PAR_PAGE_FAVORIS, String(lireParPage()),
    (valeur) => ecrireChoixFavoris(CLE_PAR_PAGE_FAVORIS, valeur), rafraichirFavorisMenu);
}

function choixMedia(medias) {
  const menu = menuBandeau('fav-media', 'Média', optionsMedia(medias, SANS_MEDIA),
    mediaChoisi, (valeur) => { mediaChoisi = valeur; }, rafraichirFavorisMenu);
  menu.querySelector('select').disabled = medias.size === 0;
  return menu;
}

// Menu Notes : tous les favoris, ceux qui ont une note (notes.js), ceux qui n'en ont pas. Désactivé tant qu'aucun
// favori n'a de note (sauf si un filtre est déjà choisi : on doit pouvoir revenir à « Tous »).
function choixNotes() {
  const favorites = getFavorites(), notes = lireNotes();
  const avecNote = Object.keys(favorites).filter(cle => noteDe(cle, notes)).length;
  const menu = menuBandeau('fav-notes', 'Notes', [['', 'Tous'], ['avec', `Avec une note (${avecNote})`], ['sans', 'Sans note']],
    filtreNotes, (valeur) => { filtreNotes = valeur; }, rafraichirFavorisMenu);
  menu.querySelector('select').disabled = avecNote === 0 && !filtreNotes;
  return menu;
}

// Menu Étiquette. Valeurs : '' (toutes), 'sans' (sans étiquette), un nom, ou '*' quand plusieurs étiquettes sont
// choisies à la fois (le filtre le permet) : cette option, désactivée, l'indique ; en choisir une remplace le tout.
function choixEtiquette(liste, comptes) {
  const nombre = etiquettesChoisies.length;
  const options = [['', 'Toutes les étiquettes'], ['sans', 'Sans étiquette'], ...liste.map(nom => [nom, `${nom} (${comptes.get(nom) || 0})`])];
  if (nombre > 1) options.push(['*', `${nombre} étiquettes sélectionnées`, true]);
  const valeur = sansEtiquette ? 'sans' : nombre > 1 ? '*' : (etiquettesChoisies[0] || '');
  const menu = menuBandeau('fav-etiquette', 'Étiquette', options, valeur, (choisie) => {
    sansEtiquette = choisie === 'sans';
    etiquettesChoisies = choisie && choisie !== 'sans' ? [choisie] : [];
  }, rafraichirFavorisMenu);
  menu.querySelector('select').disabled = liste.length === 0;
  return menu;
}

// Réaffiche la page, puis remet le focus sur le bouton équivalent : le bouton cliqué a été remplacé, et sans cela le
// focus clavier retomberait en haut de la page. `focus` : { action, etiquette?, cle? } décrit le bouton à retrouver ;
// s'il n'existe plus (ou est désactivé), le premier bouton actif du bandeau.
function rafraichirFavoris(focus) {
  afficherFavoris(getFavorites());
  if (!focus) return;
  const panneau = document.getElementById('favoris');
  const cible = [...panneau.querySelectorAll('button[data-action]')].find(bouton =>
    bouton.dataset.action === focus.action && (focus.etiquette === undefined || bouton.dataset.etiquette === focus.etiquette)
    && (focus.cle === undefined || bouton.closest('.carte-fav')?.dataset.cle === focus.cle)) || null;
  (cible && !cible.disabled ? cible : panneau.querySelector('#fav-bandeau button:not(:disabled)'))?.focus();
}

// Échange l'étiquette avec sa voisine (sens : -1 vers la gauche, 1 vers la droite)
function deplacerEtiquette(nom, sens) {
  const liste = etiquettesRangees().liste;
  const position = liste.indexOf(nom), voisine = position + sens;
  if (position < 0 || voisine < 0 || voisine >= liste.length) return;
  [liste[position], liste[voisine]] = [liste[voisine], liste[position]];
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
// liste d'un favori (limitée à ETIQUETTES_PAR_FAVORI). Un favori sans étiquette n'a plus de champ « etiquettes »
// (fichier de sauvegarde plus léger, et même forme qu'un favori qui n'en a jamais eu).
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

// « Appliquer une étiquette » ou « Retirer une étiquette » aux favoris choisis (mode Sélectionner). `texte` : ce
// qui a été tapé, peut-être plusieurs noms séparés par des virgules (nomsSaisis, etiquettes.js).
function etiquettesDesChoisis(action, texte) {
  const noms = nomsSaisis(texte);
  if (action === 'appliquer-etiquette') {
    creerEtiquettes(noms);   // une étiquette nouvelle entre aussi dans la barre
    changerEtiquettesCartes(cartesChoisies, liste => {
      noms.forEach(nom => { if (!liste.some(etiquette => memeNom(etiquette, nom))) liste.push(nom); });
      return liste;
    });
  } else {
    changerEtiquettesCartes(cartesChoisies, liste => liste.filter(etiquette => !noms.some(nom => memeNom(etiquette, nom))));
  }
}

// ----- Écouteurs -----------------------------------------------------------------------------------------------
// Tous posés une fois, sur des éléments qui ne sont jamais refaits (#favoris, #fav-bandeau, document) : les boutons,
// eux, sont recréés à chaque affichage et perdraient leurs écouteurs.

// Favoris modifiés ailleurs pendant que la page est affichée (carte d'article ouverte par-dessus : 🏷, ♡) :
// la page se met à jour tout de suite. saveFavorites (favoris.js) envoie l'évènement à chaque écriture.
// Pas pendant une saisie d'étiquette dans le bandeau : elle serait effacée. Le sélecteur d'étiquettes d'une
// carte, lui, est hors de la grille : la grille suit chacun de ses changements.
document.addEventListener('kioske-favoris', () => {
  if (!favorisVisibles() || document.querySelector('#favoris .etiquette-saisie')) return;
  afficherFavoris(getFavorites());
});
// Note ajoutée, modifiée ou supprimée (notes.js) : le menu « Notes » (son compte), son filtre et la recherche suivent.
// La fenêtre de la note est hors de la grille (dans <body>) : elle reste ouverte et retrouve le bouton de sa carte.
document.addEventListener('kioske-notes', () => {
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
    // Recherche en direct. Le bandeau est refait : le champ est remplacé, on le remet au même endroit du texte
    texteRecherche = e.target.value;
    const curseur = e.target.selectionStart;
    afficherFavoris(getFavorites());
    const champ = document.querySelector('#fav-bandeau [data-role="recherche"]');
    if (champ) { champ.focus(); champ.setSelectionRange(curseur, curseur); }
  }
});
document.getElementById('fav-bandeau')?.addEventListener('change', e => {
  if (!edition || !e.target.matches('[data-role="couleur-libre"]')) return;
  synchroniserEdition();
  edition.couleur = e.target.value.toLowerCase();
  edition.erreur = '';
  rafraichirFavoris({ action: 'choisir-couleur' });
});

// Mode Sélectionner : un clic sur une carte la choisit ou la retire, sans ouvrir l'article. Phase de capture
// (le « true » en fin d'appel) : cet écouteur passe avant le lien, qui ne suit donc pas ; les tuiles (boutons)
// restent à leur usage (filtrer).
document.getElementById('favoris')?.addEventListener('click', e => {
  if (modeEtiquettes !== 'selection' || !e.target.closest('.carte-fav > a.carte')) return;
  e.preventDefault();
  e.stopPropagation();
  const cle = e.target.closest('.carte-fav').dataset.cle;
  aSupprimerCartes = null;
  // Partage en cours (« les choisis ») : le lien est recalculé et une carte qui le ferait dépasser la limite est refusée
  if (partage) { choisirCartePartagee(cle); return; }
  cartesChoisies = cartesChoisies.includes(cle) ? cartesChoisies.filter(choisie => choisie !== cle) : cartesChoisies.concat(cle);
  afficherFavoris(getFavorites());
  const carteChoisie = [...document.querySelectorAll('#fav-grille .carte-fav')].find(carte => carte.dataset.cle === cle);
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

// Un seul écouteur pour la barre, le bandeau et les tuiles des cartes. Chaque bouton porte son action
// (data-action), et selon le cas l'étiquette visée (data-etiquette) ; la carte se retrouve par sa boîte
// (.carte-fav, data-cle). Le focus suivant chaque action est choisi pour qu'on puisse enchaîner au clavier.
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
    // --- Partage (favoris_partage.js)
    case 'ajouter-partage': ajouterListePartagee(); break;
    case 'fermer-partage': fermerListePartagee(); break;
    case 'partager': ouvrirPartage(); break;
    case 'creer-lien': creerLienPartage(); break;
    case 'copier-lien-court': copierLienPartage(true); break;
    case 'fermer-partage-editeur': fermerPartage(); break;

    // --- Mode Sélectionner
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
        valider: (texte) => { etiquettesDesChoisis(action, texte); rafraichirFavoris({ action: 'selectionner' }); },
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
      cles.forEach(cleSupprimee => delete favorites[cleSupprimee]);
      cartesChoisies = cartesChoisies.filter(choisie => !cles.includes(choisie));
      saveFavorites(favorites);
      rafraichirFavoris({ action: 'selectionner' });
      break;
    }
    case 'annuler-suppression-cartes':
      aSupprimerCartes = null;
      rafraichirFavoris({ action: 'selectionner' });
      break;

    // --- Étiquettes d'une carte, et filtre
    case 'filtrer':
      choisirEtiquette(nom);
      // Focus rendu seulement depuis la barre : depuis une carte, la carte peut avoir quitté la grille filtrée
      rafraichirFavoris(cle === undefined ? { action, etiquette: nom } : null);
      document.getElementById('fav-grille').scrollTop = 0;
      break;
    case 'retirer':
      retirerEtiquette(cle, nom);
      rafraichirFavoris({ action: 'saisir', cle });
      break;
    case 'saisir': {
      // Sélecteur d'étiquettes (etiquettes.js), posé dans #favoris et non dans la carte : la grille est refaite à
      // chaque changement (la carte avec elle), le sélecteur doit rester ouvert. Second clic sur « + » : il se ferme.
      const hote = document.getElementById('favoris');
      if (selecteurOuvertPour(cle, hote)) { fermerSelecteurEtiquettes(true); break; }
      const plusDeLaCarte = () => [...document.querySelectorAll('#fav-grille .carte-fav')]
        .find(carte => carte.dataset.cle === cle)?.querySelector(':scope > .etiquette-ajout') || null;
      ouvrirSelecteurEtiquettes(cle, {
        hote,
        ancre: plusDeLaCarte,
        titre: 'Étiquettes du favori',
        apresFermeture: (rendreFocus) => rafraichirFavoris(rendreFocus ? { action: 'saisir', cle } : null),
      });
      rafraichirFavoris(null);   // aria-expanded du « + »
      break;
    }

    // --- Fichiers
    case 'exporter':
      exportFavorites();
      break;
    case 'charger':
      ouvrirChargement();
      break;
    case 'effacer':
      clearFavorites();
      break;

    // --- Mode Modifier : éditeur d'une étiquette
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
      // modifierEtiquette (etiquettes.js) renvoie un message d'erreur (nom vide, déjà pris…), ou rien si tout va bien
      const erreur = modifierEtiquette(ancien, nouveau, edition.couleur);
      if (erreur) {
        edition.brouillon = nouveau;
        edition.erreur = erreur;
        rafraichirFavoris({ action: 'choisir-couleur' });
        document.querySelector('#fav-bandeau [data-role="nom"]')?.focus();
        break;
      }
      // L'étiquette renommée reste choisie comme filtre, sous son nouveau nom
      const propre = nettoyerEtiquette(nouveau);
      etiquettesChoisies = etiquettesChoisies.map(etiquette => memeNom(etiquette, ancien) ? propre : etiquette);
      edition = null;
      rafraichirFavoris({ action: 'modifier' });
      document.querySelector(`#fav-etiquettes [data-etiquette="${propre}"]`)?.focus();
      break;
    }
    case 'fermer-edition':
      edition = null;
      rafraichirFavoris({ action: 'modifier' });
      break;

    // --- Barre des étiquettes : créer, ranger, supprimer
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
      etiquettesChoisies = etiquettesChoisies.filter(etiquette => !noms.includes(etiquette));
      if (edition && noms.some(supprime => memeNom(supprime, edition.nom))) edition = null;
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

    // --- Entrée et sortie des modes Sélectionner et Ranger (le même bouton fait les deux)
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

// ----- Anciens favoris, sauvegarde et chargement -------------------------------------------------------------

// Anciens favoris : seul le lien du site d'origine était enregistré. L'index des articles
// donne la page du KiosKe correspondante (et l'image, la date, le résumé).
// Un favori dont l'article n'est plus dans l'index (sorti de la base) reste tel quel.
function completerFavoris() {
  const favorites = getFavorites();
  const incomplets = Object.entries(favorites)
    .filter(([, data]) => !String(data.url || '').startsWith('/articles/'));
  if (incomplets.length === 0) return;   // cas courant : l'index (lourd) n'est pas téléchargé
  fetch('/articles-index.json')
    .then(reponse => {
      if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
      return reponse.json();
    })
    .then(articles => {
      const parLien = new Map(articles.map(article => [article.link, article]));
      let change = false;
      incomplets.forEach(([cle, data]) => {
        const article = parLien.get(data.lien) || parLien.get(cle);
        if (!article) return;
        // title et titre : les deux noms existent selon l'âge du favori, les deux sont remplis
        favorites[cle] = Object.assign({}, data, {
          title: article.title, titre: article.title, lien: article.link, url: article.url, image: article.image,
          summary: article.summary, date: article.date, host: article.host, source: article.source
        });
        change = true;
      });
      if (!change) return;
      saveFavorites(favorites);
      if (favorisVisibles()) afficherFavoris(favorites);
    })
    .catch(erreur => console.error('Favoris non complétés :', erreur));
}

// Fichier de sauvegarde (version 2) : { kioske: "favoris", version: 2, favoris: {…}, etiquettes: [...], mythiques: [...] }.
// mythiques : identifiants des articles du top du jour récupérés (mythiques.js), optionnel.
// historique : articles lus à la source (historique.js : lien, titre, image…, lu = date de lecture en ms), optionnel.
// favoris : les favoris, chacun avec ses étiquettes ; etiquettes : toutes les étiquettes dans l'ordre choisi,
// y compris celles créées sans favori. Un ancien fichier (les favoris seuls, à plat) se charge toujours.
const VERSION_SAUVEGARDE = 2;

function exportFavorites() {
  const favorites = getFavorites();
  const etiquettes = etiquettesRangees(favorites).liste;
  const mythiques = getMythiques();   // articles du top du jour récupérés (mythiques.js)
  const historique = lireHistorique();   // articles lus à la source (historique.js)
  const notes = lireNotes();   // notes des articles (notes.js)
  if (Object.keys(favorites).length === 0 && etiquettes.length === 0 && mythiques.length === 0 && historique.length === 0
      && Object.keys(notes).length === 0) {
    alert('Aucun favori à exporter');
    return;
  }
  const sauvegarde = { kioske: 'favoris', version: VERSION_SAUVEGARDE, favoris: favorites, etiquettes, couleurs: lireCouleurs(), mythiques, historique, notes };
  // Téléchargement sans serveur : le fichier est fabriqué dans le navigateur (Blob), puis un lien temporaire avec
  // l'attribut download le fait enregistrer. L'adresse temporaire est libérée aussitôt après.
  const blob = new Blob([JSON.stringify(sauvegarde, null, 2)], {type: 'application/json'});
  const adresse = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = adresse;
  lien.download = 'kioske-favoris.json';
  document.body.appendChild(lien);   // posé dans la page le temps du clic : certains navigateurs ignorent un lien détaché
  lien.click();
  document.body.removeChild(lien);
  URL.revokeObjectURL(adresse);
}

// Contenu d'un fichier de sauvegarde, quel que soit son format : { favoris, etiquettes, couleurs, mythiques, historique, notes }.
// Chaque champ absent ou mal formé est remplacé par une valeur vide : un fichier d'une ancienne version, ou
// retouché à la main, se charge quand même. Seul un fichier qui n'est pas un objet est refusé (Error).
function lireSauvegarde(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('format');
  if (data.kioske === 'favoris' && data.favoris && typeof data.favoris === 'object') {
    const couleurs = data.couleurs && typeof data.couleurs === 'object' && !Array.isArray(data.couleurs) ? data.couleurs : {};
    return { favoris: data.favoris, etiquettes: Array.isArray(data.etiquettes) ? data.etiquettes : [], couleurs,
      mythiques: idsMythiques(data.mythiques !== undefined ? data.mythiques : data.dorees),   // absent dans les fichiers d'avant (optionnel) ; « dorees » : ancien nom de la clé
      historique: nettoyerHistorique(data.historique),   // historique des lectures : absent des fichiers d'avant le 2026-11-28
      notes: nettoyerNotes(data.notes) };   // notes des articles (notes.js) : absentes des fichiers d'avant le 2026-12-04
  }
  return { favoris: data, etiquettes: [], couleurs: {}, mythiques: [], historique: [], notes: {} };   // ancien format : les favoris seuls
}

// Charge les favoris d'un fichier sans rien perdre : un favori déjà présent garde ses étiquettes, réunies
// avec celles du fichier ; les étiquettes du fichier qui manquent sont ajoutées à la fin de la liste, dans
// l'ordre du fichier (l'ordre déjà choisi ici reste).
function chargerSauvegarde(data) {
  const { favoris, etiquettes, couleurs, mythiques, historique, notes } = lireSauvegarde(data);
  const favorites = getFavorites();
  // Notes : réunies avec celles d'ici ; un article noté des deux côtés garde la note la plus récemment modifiée
  if (Object.keys(notes).length && ecrireNotes(fusionnerNotes(lireNotes(), notes))) document.dispatchEvent(new Event('kioske-notes'));
  // Historique des lectures : réuni avec celui d'ici ; un article des deux garde sa lecture la plus récente
  if (historique.length) ecrireHistorique([...lireHistorique(), ...historique]);
  saveMythiques([...getMythiques(), ...mythiques]);   // récupérés : réunis avec ceux d'ici, jamais retirés
  Object.entries(favoris).forEach(([cle, importe]) => {
    const local = favorites[cle];
    if (!local || typeof local !== 'object' || !importe || typeof importe !== 'object') return;
    // etiquettesDe sur un objet de passage : il dédoublonne et limite la liste réunie, comme pour un vrai favori
    const union = etiquettesDe({ etiquettes: etiquettesDe(local).concat(etiquettesDe(importe)) });
    if (union.length) importe.etiquettes = union;
  });
  Object.assign(favorites, favoris);
  // Les noms passent par les mêmes règles que la saisie (nettoyés, sans doublon, écriture existante gardée).
  // nomsSaisis découpe aux virgules : celles d'un nom sont d'abord remplacées par une espace.
  creerEtiquettes(nomsSaisis(etiquettes.filter(nom => typeof nom === 'string').map(nom => nom.replace(/,/g, ' ')).join(',')));
  // Couleurs du fichier : seulement pour les étiquettes qui n'en ont pas encore ici (une couleur locale est gardée),
  // et seulement au format #rrggbb (une valeur trafiquée n'entre pas dans le CSS de la page)
  const locales = lireCouleurs();
  Object.entries(couleurs).forEach(([nom, couleur]) => {
    const propre = nettoyerEtiquette(nom);
    if (propre && typeof couleur === 'string' && /^#[0-9a-f]{6}$/i.test(couleur) && !couleurDe(propre, locales)) {
      locales[propre] = couleur.toLowerCase();
    }
  });
  ecrireCouleurs(locales);
  saveFavorites(favorites);
}

// « Charger des favoris » : un fichier de sauvegarde, ou un lien créé par quelqu'un qui partage ses favoris
// (adresse longue #liste=…, ou adresse courte /l/… du même site). Le lien est ouvert comme une liste reçue.
// Un lien d'un autre site est refusé (null) : on n'ouvre que des listes du KiosKe.
function lienVersListe(texte) {
  let url;
  try { url = new URL(String(texte || '').trim(), location.href); } catch (e) { return null; }
  if (url.origin !== location.origin) return null;
  if (url.hash.startsWith('#liste=')) return { code: url.hash.slice('#liste='.length) };
  if (/^\/l\/[a-z0-9-]+\/?$/i.test(url.pathname)) return { court: url.pathname };
  return null;
}

// Petit panneau « Charger des favoris », au-dessus de la grille : un fichier, ou un lien collé. Un second clic sur
// « Charger des favoris » le ferme.
function ouvrirChargement() {
  let panneau = document.getElementById('fav-charger');
  if (panneau) { panneau.remove(); return; }
  panneau = document.createElement('div');
  panneau.id = 'fav-charger';
  panneau.className = 'fav-charger';
  const titre = document.createElement('p');
  titre.textContent = 'Charger des favoris';
  // Le vrai sélecteur de fichier (#fav-file-input, caché) est dans le gabarit : ce bouton l'ouvre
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
    // Lien long : la liste est dans l'adresse, on l'ouvre sur place (replaceState : pas d'entrée d'historique de plus)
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

// Fichier choisi dans #fav-file-input : une sauvegarde de favoris, ou une liste partagée envoyée en fichier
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
    input.value = '';   // le même fichier pourra être rechargé (sinon le navigateur n'envoie pas « change »)
  };
  reader.readAsText(file);
}

// « Effacer tous les favoris » : les favoris, l'ordre des étiquettes et leurs couleurs.
// À noter : passe par confirm() et retire la clé directement, sans saveFavorites (donc sans l'évènement
// « kioske-favoris ») ; mythiques, historique des lectures et notes restent.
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

// Le ♡ de la barre est un lien vers la page « Mes favoris ». Les boutons Télécharger / Charger / Effacer sont
// dans le bandeau (clics traités dans l'écouteur du panneau : 'exporter', 'charger', 'effacer') ; le choix d'un
// fichier, lui, arrive par le sélecteur caché.
document.getElementById('fav-file-input')?.addEventListener('change', importFavorites);
