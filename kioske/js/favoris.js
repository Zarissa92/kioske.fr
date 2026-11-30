// Favoris : enregistrés dans le navigateur (localStorage), sans serveur. Commun à l'accueil, aux pages
// d'article et aux pages de catégorie.
function getFavorites() {
  try {
    const fav = localStorage.getItem('kioske_favoris');
    return fav ? JSON.parse(fav) : {};
  } catch (e) {
    return {};
  }
}

function saveFavorites(fav) {
  try {
    localStorage.setItem('kioske_favoris', JSON.stringify(fav));
  } catch (e) {
    console.error('Impossible de sauvegarder les favoris');
  }
  updateHearts();
  // Les étiquettes des cartes d'article suivent (etiquettes.js)
  document.dispatchEvent(new Event('kioske-favoris'));
}

// Favori d'un article de l'accueil ou d'un panneau (index des articles : link, url, title, date, host, source…),
// écrit comme le ♡ le fait depuis une page d'article. La clé des favoris est le lien d'origine (a.link).
function favoriDepuisArticle(a) {
  return {
    ajoute: Date.now(),
    titre: a.title || 'Sans titre', title: a.title || 'Sans titre',
    lien: a.link, url: a.url, image: a.image || '',
    date: a.date || '', host: a.host || '', source: a.source || '', summary: a.summary || ''
  };
}

// Animation du ♡ à l'ajout : il pulse et des étoiles jaillissent autour de lui. Désactivée par « réduire les
// animations » du système et par le mode sobre. Rien n'est écrit dans la page : des éléments temporaires,
// retirés à la fin de l'animation.
const ETOILES = 6;
function animerAjout(heart) {
  if (document.documentElement.dataset.sobre === 'oui') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  heart.classList.remove('coeur-anime');
  void heart.offsetWidth;   // relance l'animation si elle était déjà jouée
  heart.classList.add('coeur-anime');
  const r = heart.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const groupe = document.createElement('span');
  groupe.className = 'etoiles';
  groupe.style.left = x + 'px';
  groupe.style.top = y + 'px';
  for (let i = 0; i < ETOILES; i++) {
    const angle = (i / ETOILES) * Math.PI * 2 + Math.random() * 0.4;
    const distance = r.width * (1.1 + Math.random() * 0.6);
    const etoile = document.createElement('span');
    etoile.className = 'etoile';
    etoile.style.setProperty('--dx', (Math.cos(angle) * distance).toFixed(1) + 'px');
    etoile.style.setProperty('--dy', (Math.sin(angle) * distance).toFixed(1) + 'px');
    etoile.style.animationDelay = (i * 25) + 'ms';
    groupe.appendChild(etoile);
  }
  document.body.appendChild(groupe);
  setTimeout(() => { groupe.remove(); heart.classList.remove('coeur-anime'); }, 900);
}

// Données d'un article ouvert (page d'article ou carte ouverte, panneau .panel-article) : ce qu'un favori garde, et
// ce que garde l'historique des lectures (historique.js). articleLink : le lien d'origine, clé des deux.
function donneesArticle(carte, articleLink) {
  const titre = carte?.querySelector('h1')?.textContent || 'Sans titre';
  const meta = (carte?.querySelector('.meta')?.textContent || '').split(' · ');
  // Image : adresse complète lue par le navigateur, ramenée à un chemin du site quand c'en est une
  const img = carte?.querySelector('.article-image img');
  let image = '';
  if (img && img.src) {
    const a = new URL(img.src, location.href);
    image = a.origin === location.origin ? a.pathname + a.search : a.href;
  }
  // Récupère l'extrait (summary) : depuis la carte d'accueil OU depuis l'attribut data-summary de la page d'article
  let summary = carte?.querySelector('.carte-extrait')?.textContent || '';
  if (!summary && location.pathname.startsWith('/articles/')) {
    // Sur la page d'article, utilise l'attribut data-summary du flux RSS
    summary = document.querySelector('main.panel-article')?.getAttribute('data-summary') || '';
  }

  return {
    titre: titre,
    title: titre,
    lien: articleLink,
    url: location.pathname.startsWith('/articles/') ? location.pathname : articleLink,
    image: image,
    date: meta.length > 2 ? meta[0] : '',
    host: meta.length > 2 ? meta[1] : (meta[0] || ''),
    source: meta[meta.length - 1] || '',
    summary: summary,
    timestamp: new Date().toISOString()
  };
}

// Clic sur le ♡ d'un article : l'ajoute aux favoris ou l'en retire. Les données de la carte (titre,
// image, date, site, source) sont lues dans l'article affiché.
function toggleFavorite(event) {
  const heart = event.target.closest('.fav-heart');
  const articleLink = heart ? heart.getAttribute('data-article-link') : null;
  if (!articleLink) return;

  const favorites = getFavorites();
  if (favorites[articleLink]) {
    delete favorites[articleLink];
  } else {
    animerAjout(heart);
    favorites[articleLink] = { ajoute: Date.now(), ...donneesArticle(heart.closest('.panel-article'), articleLink) };   // ajoute : tri « date d'ajout »
  }
  saveFavorites(favorites);
}

// Colore les ♡ des articles en favori, et marque les cartes des favoris (updateCartesFavorites)
function updateHearts() {
  const favorites = getFavorites();
  document.querySelectorAll('.fav-heart').forEach(heart => {
    const articleLink = heart.getAttribute('data-article-link');
    heart.classList.toggle('active', Boolean(articleLink && favorites[articleLink]));
  });
  updateCartesFavorites();
}

// Cartes et vignettes des articles en favori, partout (accueil, panneaux, galeries) : classe carte-favori ou
// galerie-favori, qui porte la bordure et le reflet (style_favoris.css). Les autres n'ont ni l'un ni l'autre.
// Les cartes de « Mes favoris » (#fav-grille) gardent leur classe, posée à leur affichage.
// Carte d'article ouverte : seul un article mythique a son effet brillant (halo, anneau, reflet). Mythique : du top
// du jour (récupéré ou non) ou déjà récupéré (mythiques.js). Classe carte-mythique-ouverte sur le panneau
// (style_favoris.css). L'identifiant de l'article est posé par afficherCarte (carte_ouverte.js).
function marquerCarteOuverte() {
  const article = document.querySelector('.carte-ouverte .panel-article');
  if (!article) return;
  const id = article.dataset.articleId || '';
  const mythique = Boolean(id) && typeof estMythique === 'function' && estMythique(id);
  article.classList.toggle('carte-mythique-ouverte', mythique);
  if (typeof colorerMythique === 'function') colorerMythique(article, mythique ? id : '');   // type de mythique (mythiques.js)
}

function updateCartesFavorites() {
  marquerCarteOuverte();
  const adresses = new Set(Object.values(getFavorites()).map(f => f && f.url).filter(Boolean));
  document.querySelectorAll('a.carte, a.galerie-carte').forEach(a => {
    if (a.closest('#fav-grille')) return;
    let chemin = '';
    try { chemin = new URL(a.getAttribute('href') || '', location.href).pathname; } catch (e) {}
    const favori = adresses.has(chemin);
    a.classList.toggle(a.classList.contains('galerie-carte') ? 'galerie-favori' : 'carte-favori', favori);
  });
}

// Un seul écouteur sur le document : le ♡ d'une carte ouverte après coup est pris en compte
document.addEventListener('click', (e) => {
  if (e.target.closest('.fav-heart')) toggleFavorite(e);
});
updateHearts();

