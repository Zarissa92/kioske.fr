// Carte ouverte depuis « Mes favoris » : Précédent/Suivant parcourent les favoris affichés, dans l'ordre de la
// grille, et non la catégorie de la page statique (carte_ouverte.js : voisinsDansGrille, poserLienVoisin).
const fs = require('fs'), path = require('path');
const { BUILD, attendre, charger, clic, suite } = require('./outils');

(async () => {
  const t = suite('Mes favoris : Précédent/Suivant de la carte ouverte');
  // Trois vrais articles du site, en favoris, du plus récent au plus ancien (tri par défaut : ajout le plus récent)
  const dossiers = fs.readdirSync(path.join(BUILD, 'articles')).filter(n => /^[0-9a-f]{12}-/.test(n)).slice(0, 3);
  const adresses = dossiers.map(n => '/articles/' + n + '/');
  const favoris = {};
  adresses.forEach((url, i) => {
    const lien = 'https://ex.test/' + i;
    favoris[lien] = { titre: 'Favori ' + i, title: 'Favori ' + i, lien, url, date: '27/11/2026', ajoute: 10 - i };
  });
  const { w, d, erreurs } = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris)) });
  await attendre(300);

  const ordre = [...d.querySelectorAll('#fav-grille .carte-fav > a.carte')].map(a => a.getAttribute('href'));
  t.verif('la grille montre les trois favoris', ordre.length === 3, ordre.join(' '));
  const lienDe = (url) => d.querySelector('#fav-grille .carte-fav > a.carte[href="' + url + '"]');
  const barre = () => d.querySelector('.carte-ouverte .article-nav');
  const href = (classe) => barre()?.querySelector('a.' + classe)?.getAttribute('href') || null;

  // Carte du milieu : ses voisins sont les favoris d'à côté
  clic(w, lienDe(ordre[1])); await attendre(300);
  t.verif('milieu : Précédent = favori d\'avant', href('nav-prev') === ordre[0], href('nav-prev'));
  t.verif('milieu : Suivant = favori d\'après', href('nav-next') === ordre[2], href('nav-next'));

  // Suivant : on reste dans les favoris ; dernier favori : pas de Suivant
  clic(w, barre().querySelector('a.nav-next')); await attendre(300);
  t.verif('après Suivant : le dernier favori est ouvert', w.location.pathname === ordre[2], w.location.pathname);
  t.verif('dernier favori : Précédent = favori d\'avant', href('nav-prev') === ordre[1], href('nav-prev'));
  t.verif('dernier favori : pas de Suivant', href('nav-next') === null, href('nav-next'));

  // Premier favori : pas de Précédent, Suivant présent (créé si la page statique n'en avait pas)
  d.querySelector('.carte-ouverte .btn-retour').click(); await attendre(100);
  clic(w, lienDe(ordre[0])); await attendre(300);
  t.verif('premier favori : pas de Précédent', href('nav-prev') === null, href('nav-prev'));
  t.verif('premier favori : Suivant = deuxième favori', href('nav-next') === ordre[1], href('nav-next'));
  t.verif('Précédent avant le ♡, Suivant après', !!barre() && barre().firstElementChild.matches('.fav-heart, a.nav-prev')
    && (href('nav-next') === null || barre().lastElementChild.matches('a.nav-next')));

  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  w.close();
  t.fin();
})();
