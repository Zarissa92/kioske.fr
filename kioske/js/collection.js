// Collection des mythiques : ce qu'on a récupéré, et ce qu'il reste à récupérer aujourd'hui.
//  - « Ma collection » : onglet de la page Mes favoris (/menu/favoris/#collection), à côté de « Favoris » et
//    « Lus » (onglets : historique.js, ONGLETS_FAVORIS). Les cartes récupérées (kioske_mythiques, mythiques.js),
//    rangées par type (top-jour.json : « types » et « libelles », recalculés à chaque build ; un article qui n'est
//    plus affiché par le site n'a plus de type : il va dans « Sans type »). Cartes faites par boiteCarte
//    (accueil_favoris.js). Un article récupéré puis retiré des favoris reste dans la collection : ses données
//    viennent alors de l'index des articles (chargé seulement dans ce cas).
//  - « L'article du jour » (accueil) : une pastille « ★ Article du jour » en haut à droite du grand panneau ; un clic montre le n° 1 du top du
//    jour (top-jour.json, « premier ») avec son bouton « Récupérer ». Interrupteur de la page Paramètres : kioske-article-jour (GALERIES, static/theme.js : un réglage).
// Rien n'est écrit ici : la récupération reste dans mythiques.js (une seule fois par article).

const articleDuJourActive = () => document.documentElement.dataset.articleJour !== 'non';

// ----- « Ma collection » (Mes favoris)

// Panneau de l'onglet, posé par installerOngletLus (historique.js) après « Lus »
function creerSectionCollection() {
  if (document.getElementById('collection-mythiques')) return null;
  const section = document.createElement('section');
  section.id = 'collection-mythiques';
  section.className = 'collection-mythiques';
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'onglet-collection');
  section.hidden = true;
  const resume = document.createElement('p');
  resume.className = 'collection-resume';
  const groupes = document.createElement('div');
  groupes.className = 'collection-groupes';
  section.append(resume, groupes);
  return section;
}

function compterCollection() {
  const onglet = document.getElementById('onglet-collection');
  if (onglet) onglet.textContent = `✦ Ma collection (${getMythiques().length})`;
}

// Données de chaque carte récupérée : le favori s'il existe encore, sinon l'index des articles (si besoin)
async function cartesDeLaCollection(ids) {
  const favoris = getFavorites();
  const parId = new Map();
  Object.entries(favoris).forEach(([cle, data]) => {
    if (!data || typeof data !== 'object') return;
    const id = idArticleDuLien(data.url);
    if (id && !parId.has(id)) parId.set(id, { cle, data, favori: true });
  });
  const manquants = ids.filter(id => !parId.has(id));
  if (manquants.length && typeof chargerIndexArticles === 'function') {
    try {
      const index = await chargerIndexArticles();
      const voulus = new Set(manquants);
      index.forEach(a => {
        const id = idArticleDuLien(a.url);
        if (voulus.has(id) && !parId.has(id)) parId.set(id, { cle: a.link, data: favoriDepuisArticle(a), favori: false });
      });
    } catch (e) {}
  }
  return parId;
}

let collectionEnCours = 0;
async function afficherCollection() {
  const section = document.getElementById('collection-mythiques');
  if (!section) return;
  const tour = ++collectionEnCours;
  compterCollection();
  const ids = getMythiques();
  const resume = section.querySelector('.collection-resume');
  const groupes = section.querySelector('.collection-groupes');
  if (!ids.length) {
    resume.textContent = 'Aucune carte mythique pour le moment. Chaque jour, les articles les plus lus du KiosKe '
      + 'portent un bouton « Récupérer » : récupère-les pour remplir ta collection. Un article ne se récupère qu\'une fois. ';
    resume.appendChild(lienAide('le-top-du-jour-et-les-mythiques'));
    groupes.replaceChildren();
    return;
  }
  await chargerTopJour();
  const parId = await cartesDeLaCollection(ids);
  if (tour !== collectionEnCours) return;   // un affichage plus récent a été demandé entre-temps
  // Groupes dans l'ordre de kioske.cfg (libelles), « Sans type » à la fin ; dans un groupe, la plus récente d'abord
  const ordre = [...libellesMythiques.keys()].filter(n => n !== '');
  const parType = new Map();
  let absentes = 0;
  [...ids].reverse().forEach(id => {
    const carte = parId.get(id);
    if (!carte) { absentes++; return; }
    const nom = typeMythique(id);
    if (!parType.has(nom)) parType.set(nom, []);
    parType.get(nom).push(carte);
  });
  const noms = [...parType.keys()].sort((a, b) => {
    const rang = (n) => (n === '' ? Infinity : (ordre.indexOf(n) === -1 ? ordre.length : ordre.indexOf(n)));
    return rang(a) - rang(b) || a.localeCompare(b);
  });
  const total = ids.length;
  resume.textContent = `${total} carte${total > 1 ? 's' : ''} mythique${total > 1 ? 's' : ''} récupérée${total > 1 ? 's' : ''}`
    + (noms.length > 1 ? `, ${noms.length} types.` : '.')
    + (absentes ? ` ${absentes} n'${absentes > 1 ? 'ont' : 'a'} plus d'article sur le site.` : '');
  const mythiques = ids;
  const blocs = noms.map(nom => {
    const bloc = document.createElement('section');
    bloc.className = 'collection-groupe';
    if (nom) bloc.dataset.mythique = nom;   // couleurs du type (règles générées depuis kioske.cfg)
    const titre = document.createElement('h2');
    titre.className = 'collection-titre';
    const cartes = parType.get(nom);
    titre.textContent = (libellesMythiques.get(nom) || (nom ? nom.charAt(0).toUpperCase() + nom.slice(1) : 'Sans type'))
      + ` (${cartes.length})`;
    const grille = document.createElement('div');
    grille.className = 'grille';
    // favori : true pour toutes, la carte garde l'allure mythique même si le favori a été retiré
    cartes.forEach(({ cle, data }) => grille.appendChild(boiteCarte(cle, data, { favori: true, mythiques })));
    bloc.append(titre, grille);
    return bloc;
  });
  groupes.replaceChildren(...blocs);
}

// ----- « L'article du jour » (accueil)
// Une pastille (button.etoile-du-jour : ★, le libellé « Article du jour » et un point) ; un clic ouvre une petite
// fenêtre (section#article-du-jour) avec la carte du n° 1 et son bouton « Récupérer ». Elle se ferme par la
// pastille, la ×, Échap ou un clic ailleurs.
// Pourquoi une pastille et pas une étoile seule (2026-12-01) : une étoile seule se lit « ajouter aux favoris »,
// son nom n'était visible qu'au survol (jamais sur téléphone), et posée dans le coin elle semblait appartenir à
// « Depuis ta visite ». La pastille et sa fenêtre sont donc dans une ligne à part (div.article-du-jour-coin), la
// première du panneau, qui sert aussi de repère à la fenêtre (posée juste dessous, quelle que soit la largeur).
// Tant que l'article n'est pas récupéré : libellé visible et point plein (lisibles même en mode sobre ou avec
// « réduire les animations », où l'étoile ne brille plus). Récupéré : l'étoile seule, plus discrète.

function fermerArticleDuJour(rendreFocus = false) {
  const fenetre = document.getElementById('article-du-jour');
  const etoile = document.querySelector('.etoile-du-jour');
  if (!fenetre || fenetre.hidden) return;
  fenetre.hidden = true;
  if (etoile) {
    etoile.setAttribute('aria-expanded', 'false');
    if (rendreFocus) etoile.focus();
  }
}

function ouvrirArticleDuJour() {
  const fenetre = document.getElementById('article-du-jour');
  const etoile = document.querySelector('.etoile-du-jour');
  if (!fenetre || !etoile) return;
  fenetre.hidden = false;
  etoile.setAttribute('aria-expanded', 'true');
  const bouton = fenetre.querySelector('.bouton-recuperer, a.galerie-carte');
  if (bouton) bouton.focus();
}

// Contenu de la fenêtre (refait après une récupération : la phrase change, le bouton part)
function remplirArticleDuJour(fenetre, recuperee) {
  const titre = document.createElement('h2');
  titre.className = 'galerie-titre';
  titre.id = 'titre-article-jour';
  titre.textContent = 'L\'article du jour';
  const fermer = document.createElement('button');
  fermer.type = 'button';
  fermer.className = 'article-du-jour-fermer';
  fermer.setAttribute('aria-label', 'Fermer l\'article du jour');
  fermer.textContent = '×';
  fermer.addEventListener('click', () => fermerArticleDuJour(true));
  const galerie = document.createElement('div');
  galerie.className = 'galerie';
  galerie.dataset.cartes = 'enveloppe';
  galerie.dataset.repli = 'carte';
  const enveloppe = creerCarteGalerie(galerie, carteDuJour);
  enveloppe.dataset.top = '1';
  galerie.appendChild(enveloppe);
  const texte = document.createElement('p');
  texte.className = 'article-du-jour-texte';
  texte.append(recuperee
    ? 'L\'article le plus lu aujourd\'hui est dans ta collection. '
    : 'L\'article le plus lu aujourd\'hui sur le KiosKe. Récupère-le : il rejoint ta collection. ');
  const lien = document.createElement('a');
  lien.href = '/menu/favoris/#collection';
  lien.textContent = 'Ma collection';
  texte.append(lien, ' · ', lienAide('le-top-du-jour-et-les-mythiques'));
  fenetre.replaceChildren(titre, fermer, galerie, texte);
  decorerCarte(enveloppe);   // bouton « Récupérer », ou carte mythique si elle est déjà récupérée
  if (typeof updateCartesFavorites === 'function') updateCartesFavorites();
}

// Contenu de la pastille : l'étoile et le point sont décoratifs (aria-hidden), le nom complet est dans aria-label,
// qui commence par le libellé visible (une commande vocale « Article du jour » doit trouver le bouton).
function remplirPastilleDuJour(etoile) {
  const icone = document.createElement('span');
  icone.className = 'etoile-du-jour-icone';
  icone.setAttribute('aria-hidden', 'true');
  icone.textContent = '★';
  const libelle = document.createElement('span');
  libelle.className = 'etoile-du-jour-libelle';
  libelle.textContent = 'Article du jour';
  const point = document.createElement('span');
  point.className = 'etoile-du-jour-point';
  point.setAttribute('aria-hidden', 'true');
  etoile.replaceChildren(icone, libelle, point);
}

function afficherArticleDuJour() {
  if (document.body.dataset.page !== 'accueil') return;
  let etoile = document.querySelector('.etoile-du-jour');
  if (!articleDuJourActive() || !carteDuJour) {
    document.querySelector('.article-du-jour-coin')?.remove();
    return;
  }
  const recuperee = getMythiques().includes(carteDuJour[0]);
  if (!etoile) {
    etoile = document.createElement('button');
    etoile.type = 'button';
    etoile.className = 'etoile-du-jour';
    etoile.setAttribute('aria-controls', 'article-du-jour');
    etoile.setAttribute('aria-expanded', 'false');
    etoile.addEventListener('click', () => {
      if (document.getElementById('article-du-jour')?.hidden === false) fermerArticleDuJour();
      else ouvrirArticleDuJour();
    });
    remplirPastilleDuJour(etoile);
    const fenetre = document.createElement('section');
    fenetre.id = 'article-du-jour';
    fenetre.className = 'article-du-jour';
    fenetre.setAttribute('aria-labelledby', 'titre-article-jour');
    fenetre.hidden = true;
    const coin = document.createElement('div');
    coin.className = 'article-du-jour-coin';
    coin.append(etoile, fenetre);   // la pastille d'abord : c'est l'ordre du clavier
    // Juste après le h1 (placerSurAccueil sans repère) : « Depuis ta visite » se place avant « Les derniers
    // articles », donc toujours après cette ligne.
    if (!placerSurAccueil(coin, null)) return;
  }
  const fenetre = document.getElementById('article-du-jour');
  etoile.classList.toggle('etoile-a-recuperer', !recuperee);
  const libelle = 'Article du jour' + (recuperee ? ' (dans ta collection)' : ' : à récupérer');
  etoile.setAttribute('aria-label', libelle);
  etoile.title = libelle;
  remplirArticleDuJour(fenetre, recuperee);
}

document.addEventListener('DOMContentLoaded', () => {
  chargerTopJour().then(afficherArticleDuJour);
});
// Échap ou clic hors de la fenêtre : elle se ferme
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('article-du-jour')?.hidden === false) fermerArticleDuJour(true);
});
document.addEventListener('click', (e) => {
  if (!e.target.closest || e.target.closest('#article-du-jour, .etoile-du-jour')) return;
  fermerArticleDuJour();
});
// Récupération (saveFavorites, mythiques.js) ou favori retiré : la collection et l'article du jour suivent
document.addEventListener('kioske-favoris', () => {
  compterCollection();
  if (document.getElementById('collection-mythiques')?.hidden === false) afficherCollection();
  if (document.querySelector('.etoile-du-jour')) afficherArticleDuJour();
});
