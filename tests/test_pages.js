// Favoris, partage, données et recherche, sur les quatre types de page : accueil, article, catégorie, RSS.
const { attendre, charger, clic, touche, panneauOuvert, nbFavoris, premierArticle, premiereCategorie, suite } = require('./outils');

(async () => {
  // ---------- accueil
  let t = suite('Accueil');
  let { w, d, erreurs } = charger('site/index.html', '/site/');
  await attendre(300);
  t.verif('articles des panneaux absents de la page (fichier à part)',
    w.sourcesData === null && w.categoriesData === null && !d.getElementById('kioske-donnees').textContent.includes('"categories"'));
  await w.chargerDonneesAccueil();
  t.verif('articles des panneaux chargés depuis /donnees-accueil.json',
    Object.keys(w.sourcesData).length > 0 && Object.keys(w.categoriesData).length > 0);
  // Le fichier ne recopie pas les articles dans les catégories : des références, remplacées au chargement
  const articlesCat = Object.values(w.categoriesData).flat();
  const articlesSrc = new Set(Object.values(w.sourcesData).flat());
  t.verif('catégories : de vrais articles (références remplacées)',
    articlesCat.length > 0 && articlesCat.every(a => a && typeof a.title === 'string' && !Array.isArray(a)));
  t.verif('catégories : les mêmes objets que dans les sources (rien de dupliqué)',
    articlesCat.every(a => articlesSrc.has(a)));
  const onclicks = [...d.querySelectorAll('[onclick]')];
  t.verif('aucun onclick dans la page', onclicks.length === 0, '(' + onclicks.length + ')');
  t.verif('♡ de la barre : lien vers la page « Mes favoris »', d.querySelector('a.btn-favs')?.getAttribute('href') === '/menu/favoris/');

  clic(w, d.querySelector('.titre-panneau[data-category-name]')); await attendre();
  clic(w, panneauOuvert(d).querySelector('a.carte')); await attendre(300);
  const carte = d.querySelector('.carte-ouverte');
  const coeur = carte.querySelector('.fav-heart');
  clic(w, coeur); await attendre();
  t.verif('♡ de la carte ajoute le favori, une seule fois', nbFavoris(w) === 1 && coeur.classList.contains('active'), '(' + nbFavoris(w) + ')');
  clic(w, coeur); await attendre();
  t.verif('♡ de nouveau le retire', nbFavoris(w) === 0 && !coeur.classList.contains('active'));
  let partages = []; w.navigator.share = (p) => { partages.push(p); return Promise.resolve(); };
  clic(w, carte.querySelector('.share-btn')); await attendre();
  t.verif('📤 de la carte partage, une seule fois', partages.length === 1);
  t.verif('l\'adresse partagée est celle de l\'article, sans « from »', partages[0] && /\/articles\/[^?]+\/$/.test(partages[0].url), partages[0] && partages[0].url);
  t.verif('la carte reste ouverte après ♡ et 📤', !carte.hidden);
  touche(w, 'Escape'); await attendre();
  t.verif('le bouton Menu de la barre mène au Menu', !!d.querySelector('.kioske-navbar a.btn-settings[href="/menu/"]'));
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();

  // ---------- accueil : la recherche
  t = suite('Accueil : recherche');
  ({ w, d, erreurs } = charger('site/index.html', '/site/'));
  await attendre(300);
  await w.chargerDonneesAccueil();   // articles des panneaux : fichier à part, chargé à la demande
  const mot = Object.values(w.categoriesData)[0][0].title.split(/\s+/).find(m => m.length > 4) || 'a';
  const champ = d.getElementById('recherche');
  champ.value = mot;
  champ.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await attendre(300);
  t.verif('Entrée ouvre le panneau des résultats', panneauOuvert(d) && panneauOuvert(d).id === 'container-search-results', '« ' + mot + ' »');
  t.verif('des cartes de résultats', d.querySelectorAll('#search-results-grille a.carte').length > 0);
  const panneauOuvertPrec = panneauOuvert(d);
  clic(w, panneauOuvertPrec.querySelector('.categorie-fermer')); await attendre();
  const mot2 = Object.values(w.categoriesData)[1][0].title.split(/\s+/).find(m => m.length > 4) || 'b';
  champ.value = mot2;
  t.verif('pas de bouton de recherche (la loupe est un dessin dans le champ)', !d.querySelector('#form-recherche button') && !!d.querySelector('#form-recherche .champ-recherche .loupe'));
  t.verif('champ de recherche : type search, touche « Rechercher » du téléphone', champ.type === 'search' && champ.getAttribute('enterkeyhint') === 'search');
  d.getElementById('form-recherche').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await attendre(300);
  t.verif('envoi du formulaire (Entrée du téléphone) : panneau des résultats', panneauOuvert(d) && panneauOuvert(d).id === 'container-search-results', '« ' + mot2 + ' »');
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();

  // ---------- page d'article
  t = suite('Page d\'article');
  const art = premierArticle();
  ({ w, d, erreurs } = charger('articles/' + art + '/index.html', '/articles/' + art + '/?from=%2F%23cat%3Dx%26p%3D1'));
  await attendre(300);
  const coeur2 = d.querySelector('.fav-heart');
  clic(w, coeur2); await attendre();
  t.verif('♡ ajoute le favori, une seule fois', nbFavoris(w) === 1 && coeur2.classList.contains('active'), '(' + nbFavoris(w) + ')');
  const favori = Object.values(JSON.parse(w.localStorage.getItem('kioske_favoris')))[0];
  t.verif('le favori pointe vers la page de l\'article', favori.url === '/articles/' + art + '/', favori.url);
  partages = []; w.navigator.share = (p) => { partages.push(p); return Promise.resolve(); };
  clic(w, d.querySelector('.share-btn')); await attendre();
  t.verif('📤 partage l\'adresse sans « from »', partages.length === 1 && partages[0].url === 'https://kioske.test/articles/' + art + '/');
  t.verif('aucun onclick, aucun script à part', !d.querySelector('[onclick]') && !d.querySelector('script[src="/app.js"]'));
  // cheminInterne (accueil_favoris.js) : seul un chemin du site passe. « /<tab>/exemple.org » devient « //exemple.org »
  // pour le navigateur (redirection vers un autre site par le bouton Retour, audit du 2026-12-04).
  t.verif('cheminInterne : chemin du site gardé', w.cheminInterne('/categories/x/?p=2#a') === '/categories/x/?p=2#a');
  const sorties = ['/\t/exemple.org', '/\n/exemple.org', '//exemple.org', '/\\exemple.org', '/\\\\exemple.org',
    'https://exemple.org/', 'javascript:alert(1)', ' /x', '', null];
  const passees = sorties.filter(a => w.cheminInterne(a) !== null);
  t.verif('cheminInterne : adresses hors du site refusées', passees.length === 0, JSON.stringify(passees));
  t.verif('adresseSure : « /<tab>/exemple.org » refusé, https gardé',
    w.adresseSure('/\t/exemple.org') === '#' && w.adresseSure('https://exemple.org/a') === 'https://exemple.org/a');
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();

  // ---------- page d'article : paramètre « from » vers un autre site
  t = suite('Page d\'article : retour hors du site refusé');
  ({ w, d, erreurs } = charger('articles/' + art + '/index.html', '/articles/' + art + '/?from=%2F%09%2Fexemple.org'));
  await attendre(300);
  const liensNav = [...d.querySelectorAll('.nav-prev, .nav-next')].map(a => a.getAttribute('href') || '');
  // Au moins un lien : sans lui, la vérification suivante passerait sans rien vérifier
  t.verif('la page a un lien Précédent ou Suivant', liensNav.length > 0);
  t.verif('Précédent/Suivant ne recopient pas un « from » hors du site', liensNav.every(h => !h.includes('from=')), liensNav.join(' '));
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();

  // ---------- page de catégorie
  t = suite('Page de catégorie');
  const cat = premiereCategorie();
  ({ w, d, erreurs } = charger('categories/' + cat + '/index.html', '/categories/' + cat + '/'));
  await attendre(300);
  clic(w, d.querySelector('a.carte')); await attendre(300);
  const carte3 = d.querySelector('.carte-ouverte');
  t.verif('un clic sur une carte ouvre l\'article', carte3 && !carte3.hidden);
  clic(w, carte3.querySelector('.fav-heart')); await attendre();
  t.verif('♡ de la carte ajoute le favori, une seule fois', nbFavoris(w) === 1, '(' + nbFavoris(w) + ')');
  touche(w, 'Escape'); await attendre();
  t.verif('Échap ferme la carte', carte3.hidden);
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();

  // ---------- page des flux RSS
  t = suite('Page des flux RSS');
  ({ w, d, erreurs } = charger('rss.html', '/rss.html'));
  await attendre(200);
  t.verif('le flux général est proposé, et pas de flux par catégorie (les autres flux sont à part)', !!d.querySelector('a.rss-lien[href="rss.xml"]') && ![...d.querySelectorAll('a.rss-lien')].some(l => l.getAttribute('href').startsWith('rss/')));
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();
})();
