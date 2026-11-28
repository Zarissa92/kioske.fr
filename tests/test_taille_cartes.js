// Curseur « Taille des cartes » du bandeau de « Mes favoris » : 80 % à 120 %, posé tout de suite sur la page
// (variable --echelle-cartes), mémorisé, et rétabli à la valeur gardée au chargement.
const { attendre, charger, suite } = require('./outils');

(async () => {
  const t = suite('Taille des cartes de Mes favoris');
  const favoris = { 'https://exemple.test/a': { title: 'Premier', url: '/articles/a/', etiquettes: ['Luttes'] } };
  const { w, d, erreurs } = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => {
      f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris));
      f.localStorage.setItem('kioske_echelle_favoris', '110');
    },
  });
  await attendre(300);
  const curseur = d.getElementById('fav-taille');
  t.verif('le curseur est dans le bandeau, de 80 à 120', !!curseur && curseur.min === '80' && curseur.max === '120');
  t.verif('la valeur gardée (110 %) est reprise au chargement', curseur && curseur.value === '110'
    && w.document.documentElement.style.getPropertyValue('--echelle-cartes') === '1.1');

  curseur.value = '80';
  curseur.dispatchEvent(new w.Event('input', { bubbles: true })); await attendre();
  t.verif('glisser à 80 % : la variable de la page suit', w.document.documentElement.style.getPropertyValue('--echelle-cartes') === '0.8');
  t.verif('glisser à 80 % : mémorisé', w.localStorage.getItem('kioske_echelle_favoris') === '80');
  t.verif('le curseur garde sa valeur après le réaffichage', d.getElementById('fav-taille').value === '80');
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();
})();
