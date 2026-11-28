// « Mes favoris » : 20 (par défaut), 50 ou 100 cartes par page, navigation entre les pages sous la grille
// (accueil_favoris.js : lireParPage, choixParPage, afficherPagesFavoris).
const { attendre, charger, clic, suite } = require('./outils');

(async () => {
  const t = suite('Mes favoris : cartes par page');
  // 45 favoris, ajoutés du plus récent (0) au plus ancien (44)
  const favoris = {};
  for (let i = 0; i < 45; i++) {
    const lien = 'https://ex.test/' + i;
    const id = String(i).padStart(12, '0');
    favoris[lien] = { titre: 'Favori ' + i, title: 'Favori ' + i, lien, url: '/articles/' + id + '-favori-' + i + '/',
      date: '27/11/2026', ajoute: 1000 - i };
  }
  const { w, d, erreurs } = charger('menu/favoris/index.html', '/menu/favoris/', { avant: (f) => {
    f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris));
    f.localStorage.setItem('kioske_tri_favoris', 'ajout');
  } });
  await attendre(300);
  const cartes = () => d.querySelectorAll('#fav-grille .carte-fav');
  const titres = () => [...d.querySelectorAll('#fav-grille .carte-fav a.carte')].map(a => a.textContent);
  const nav = () => d.getElementById('fav-pages');
  const info = () => nav()?.querySelector('.pagination-info')?.textContent || '';
  const suivante = () => nav().querySelector('button[data-page]:last-of-type');
  const precedente = () => nav().querySelector('button[data-page]');
  const menu = () => d.getElementById('fav-par-page');

  t.verif('menu « Cartes par page » : 20, 50, 100, 20 par défaut', !!menu()
    && [...menu().options].map(o => o.value).join(',') === '20,50,100' && menu().value === '20');
  t.verif('par défaut : 20 cartes', cartes().length === 20, String(cartes().length));
  t.verif('pages : visibles, sous la grille', !!nav() && !nav().hidden && d.getElementById('fav-grille').nextElementSibling === nav());
  t.verif('page 1 / 3', info().startsWith('Page 1 / 3'), info());
  t.verif('page 1 : pas de page précédente', precedente().disabled);
  t.verif('page 1 : du favori 0 au favori 19', titres()[0].includes('Favori 0') && titres()[19].includes('Favori 19'));

  clic(w, suivante()); await attendre(50);
  t.verif('page 2 : 20 cartes, du favori 20 au 39', cartes().length === 20 && titres()[0].includes('Favori 20'), info());
  clic(w, suivante()); await attendre(50);
  t.verif('page 3 : les 5 derniers', cartes().length === 5 && info().startsWith('Page 3 / 3'), info());
  t.verif('dernière page : pas de page suivante', suivante().disabled);

  // Un favori retiré garde la page
  const favs = JSON.parse(w.localStorage.getItem('kioske_favoris'));
  delete favs['https://ex.test/44'];
  w.saveFavorites(favs); await attendre(50);
  t.verif('favori retiré : on reste sur la page 3', info().startsWith('Page 3 / 3') && cartes().length === 4, info());

  // 50 par page : tout tient sur une page, plus de navigation ; le réglage est gardé
  menu().value = '50';
  menu().dispatchEvent(new w.Event('change', { bubbles: true })); await attendre(50);
  t.verif('50 par page : les 44 favoris', cartes().length === 44, String(cartes().length));
  t.verif('50 par page : navigation cachée', nav().hidden);
  t.verif('50 par page : réglage gardé', w.localStorage.getItem('kioske_par_page_favoris') === '50');

  // Retour à 20 : page 1 ; un filtre (recherche) ramène aussi à la page 1
  menu().value = '20';
  menu().dispatchEvent(new w.Event('change', { bubbles: true })); await attendre(50);
  clic(w, suivante()); await attendre(50);
  t.verif('20 par page : page 2 après « suivante »', info().startsWith('Page 2'), info());
  const recherche = d.querySelector('#fav-bandeau input[type="search"], #fav-recherche');
  if (recherche) {
    recherche.value = 'Favori';
    recherche.dispatchEvent(new w.Event('input', { bubbles: true })); await attendre(400);
    t.verif('recherche : retour à la page 1', info().startsWith('Page 1'), info());
  }

  // Valeur invalide dans le stockage : 20
  w.localStorage.setItem('kioske_par_page_favoris', '7');
  w.afficherFavoris(w.getFavorites());
  t.verif('valeur invalide : 20 par page', cartes().length === 20, String(cartes().length));

  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  w.close();
  t.fin();
})();
