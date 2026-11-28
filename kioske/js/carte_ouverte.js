// Carte d'article ouverte en JavaScript : la page statique de l'article est chargée et sa carte
// affichée par-dessus l'accueil. L'adresse devient celle de la page statique (partage, rechargement).
// La page qui inclut ce script inclut aussi favoris.js (updateHearts) et partage.js, et ferme la carte
// sur la touche Échap.
let carteOuverte = null;
const titreAccueil = document.title;

function articleDuSite(href) {
  let u;
  try { u = new URL(href, location.href); } catch (e) { return null; }
  return (u.origin === location.origin && u.pathname.startsWith('/articles/')) ? u : null;
}

// « ?carte=1 » marque, dans le journal du serveur, une carte réellement ouverte : seules ces requêtes comptent pour
// la galerie « Les + vus » (kioske/plus_lus.py). Pas de requête en plus : c'est celle qui charge la carte.
// nginx sert la même page (les règles regardent l'adresse sans les paramètres).
function chargerCarte(u) {
  return fetch(u.pathname + '?carte=1')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    })
    .then(html => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const carte = doc.querySelector('main.panel-article');
      if (!carte) throw new Error('carte absente de la page');
      // Les images de la page sont relatives à son adresse : les rendre absolues
      carte.querySelectorAll('img[src]').forEach(img => {
        const a = new URL(img.getAttribute('src'), u);
        img.setAttribute('src', a.origin === location.origin ? a.pathname + a.search : a.href);
      });
      return { carte: document.importNode(carte, true), titre: doc.title };
    });
}

function afficherCarte(contenu, u) {
  if (!carteOuverte) {
    carteOuverte = document.createElement('div');
    carteOuverte.className = 'carte-ouverte';
    carteOuverte.setAttribute('role', 'dialog');
    carteOuverte.setAttribute('aria-modal', 'true');
    const fond = document.createElement('div');
    fond.className = 'carte-ouverte-fond';
    fond.addEventListener('click', fermerCarte);
    carteOuverte.appendChild(fond);
    document.body.appendChild(carteOuverte);
  }
  // L'accueil est agrandi (réglage « taille du site ») : l'annuler pour garder la taille de la page d'article
  carteOuverte.style.zoom = 1 / (parseFloat(document.documentElement.style.zoom) || 1);
  const ancienne = carteOuverte.querySelector('.panel-article');
  if (ancienne) ancienne.remove();
  carteOuverte.appendChild(contenu.carte);
  carteOuverte.hidden = false;
  // Identifiant de l'article ouvert : sert à savoir s'il est mythique (top du jour ou récupéré, favoris.js)
  const panneau = contenu.carte.matches('.panel-article') ? contenu.carte : contenu.carte.querySelector('.panel-article');
  if (panneau) panneau.dataset.articleId = idArticleDuLien(u.pathname);
  marquerCarteOuverte();   // effet brillant coupé pour un favori ordinaire (favoris.js)
  if (panneau && typeof preparerArticle === 'function') preparerArticle(panneau);   // « Récupérer » du top du jour (mythiques.js)

  const retour = contenu.carte.querySelector('.btn-retour');
  if (retour) retour.addEventListener('click', fermerCarte);
  // Précédent/Suivant gardent le « from » de la carte en cours
  const from = u.searchParams.get('from');
  if (from) {
    contenu.carte.querySelectorAll('a.nav-prev, a.nav-next').forEach(a => {
      a.setAttribute('href', a.getAttribute('href').split('?')[0] + '?from=' + encodeURIComponent(from));
    });
  }
  // Ouverte depuis une tuile de média : Précédent/Suivant suivent les articles de ce média, pas la catégorie
  const voisins = voisinsDansOrigine(u, from);
  if (voisins) {
    const liens = [[contenu.carte.querySelector('a.nav-prev'), voisins.prev], [contenu.carte.querySelector('a.nav-next'), voisins.next]];
    liens.forEach(([lien, adresse]) => {
      if (!lien) return;
      if (adresse) lien.setAttribute('href', adresse + '?from=' + encodeURIComponent(from));
      else lien.remove();   // premier ou dernier du média : pas de lien, comme sur la page statique
    });
  }
  const voisinsFavoris = voisinsDansGrille(u);
  if (voisinsFavoris) {
    poserLienVoisin(contenu.carte, 'nav-prev', voisinsFavoris.prev);
    poserLienVoisin(contenu.carte, 'nav-next', voisinsFavoris.next);
  }
  document.title = contenu.titre || titreAccueil;
  updateHearts();
  rafraichirEtiquettesArticles();   // « + » des étiquettes en bas à gauche (etiquettes.js)
}

// Articles voisins de la carte dans la liste de son média (sourcesData), quand la carte a été ouverte depuis
// le panneau d'un média (adresse « from » en #source=…). Sens : précédent = plus récent, suivant = plus ancien,
// comme sur la page statique. Null si l'origine n'est pas un média : la page statique reste alors valable.
function voisinsDansOrigine(u, from) {
  if (!from) return null;
  let hash;
  try { hash = new URL(from, location.href).hash; } catch (e) { return null; }
  const cle = new URLSearchParams(hash.slice(1)).get('source');
  if (!cle || !window.sourcesData || !Object.hasOwn(window.sourcesData, cle)) return null;
  const liste = window.sourcesData[cle];
  const id = idArticleDuLien(u.pathname);
  const i = liste.findIndex(a => a.id === id);
  if (i < 0) return null;
  return {
    prev: i > 0 ? liste[i - 1].url : null,
    next: i < liste.length - 1 ? liste[i + 1].url : null,
  };
}

// Ouverte depuis la grille de « Mes favoris » : Précédent/Suivant parcourent les favoris affichés, dans l'ordre de
// la grille (tri, étiquettes, média et recherche compris), et non la catégorie de la page statique. La grille est
// relue à chaque carte : un favori retiré entre-temps n'est plus proposé.
let grilleOrigine = null;
function voisinsDansGrille(u) {
  if (!grilleOrigine || !grilleOrigine.isConnected) return null;
  const adresses = [...grilleOrigine.querySelectorAll('.carte-fav > a.carte')]
    .map(a => articleDuSite(a.getAttribute('href') || ''))
    .filter(x => x)
    .map(x => x.pathname);
  const i = adresses.indexOf(u.pathname);
  if (i < 0) return null;
  return { prev: i > 0 ? adresses[i - 1] : null, next: i < adresses.length - 1 ? adresses[i + 1] : null };
}

// Pose (ou retire) le lien Précédent ou Suivant de la barre d'une carte ouverte. Créé s'il manque (premier ou dernier
// article de sa catégorie) : Précédent en tête de la barre, Suivant à la fin.
function poserLienVoisin(carte, classe, adresse) {
  const nav = carte.querySelector('.article-nav');
  let lien = carte.querySelector('a.' + classe);
  if (!adresse) {
    if (lien) lien.remove();
    return;
  }
  if (!lien && nav) {
    lien = document.createElement('a');
    const prec = classe === 'nav-prev';
    lien.className = 'nav-btn ' + classe;
    lien.textContent = prec ? 'Précédent' : 'Suivant';
    lien.setAttribute('aria-label', prec ? 'Favori précédent' : 'Favori suivant');
    if (prec) nav.prepend(lien);
    else nav.append(lien);
  }
  if (lien) lien.setAttribute('href', adresse);
}

function masquerCarte() {
  if (!carteOuverte) return;
  carteOuverte.hidden = true;
  const carte = carteOuverte.querySelector('.panel-article');
  if (carte) carte.remove();
  document.title = titreAccueil;
}

// mode : 'ajouter' (nouvelle entrée d'historique), 'remplacer' (Précédent/Suivant), 'aucun' (retour/avance du navigateur)
function ouvrirCarte(u, mode) {
  return chargerCarte(u)
    .then(contenu => {
      afficherCarte(contenu, u);
      const adresse = u.pathname + u.search;
      if (mode === 'ajouter') history.pushState({ carte: true }, '', adresse);
      else if (mode === 'remplacer') history.replaceState({ carte: true }, '', adresse);
    })
    .catch(err => {
      // En cas d'échec, la page statique s'ouvre normalement
      console.error('Carte non chargée :', err);
      if (mode !== 'aucun') window.location.href = u.href;
    });
}

function fermerCarte() {
  if (!carteOuverte || carteOuverte.hidden) return;
  // Masquée tout de suite : history.back() n'agit qu'un instant plus tard, et un second appel
  // (double appui) remonterait une entrée de trop
  const empilee = !!(history.state && history.state.carte);
  masquerCarte();
  if (empilee) history.back();
}

window.addEventListener('popstate', (e) => {
  const u = (e.state && e.state.carte) ? articleDuSite(location.href) : null;
  if (u) ouvrirCarte(u, 'aucun');
  else masquerCarte();
});

// Clic simple sur une carte (panneaux, galerie, recherche, favoris) ou sur Précédent/Suivant de la carte ouverte.
// Ctrl/Maj/clic molette gardent le comportement du lien : la page statique.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const lien = e.target.closest('a.carte, a.galerie-carte, .carte-ouverte a.nav-btn');
  if (!lien) return;
  const u = articleDuSite(lien.href);
  if (!u) return;
  e.preventDefault();
  // Une carte cliquée fixe l'origine (grille de « Mes favoris » ou non) ; Précédent/Suivant la gardent
  if (!lien.matches('.carte-ouverte a.nav-btn')) grilleOrigine = lien.closest('#fav-grille');
  const dejaOuverte = carteOuverte && !carteOuverte.hidden;
  ouvrirCarte(u, dejaOuverte ? 'remplacer' : 'ajouter');
});
