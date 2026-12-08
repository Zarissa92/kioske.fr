// Barre du haut (2026-12-01) : en-tête qui défile et navigation collante, lien d'évitement, page courante
// (aria-current, barre.js), invite de recherche avec le nombre d'articles, raccourci « / » et Échap.
const { attendre, charger, clic, suite } = require('./outils');

const touche = (w, cible, key, options = {}) =>
  cible.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
const courant = (d, classe) => d.querySelector(`.kioske-navbar .${classe}`)?.getAttribute('aria-current') ?? null;

(async () => {
  const t = suite('Barre du haut');

  // ---------- structure (accueil)
  const { w, d, erreurs } = charger('site/index.html', '/site/');
  await attendre(200);
  const entete = d.querySelector('header.kioske-entete'), nav = d.querySelector('nav.kioske-navbar');
  t.verif('un <header> puis une <nav>, frères, avant le <main>', !!entete && !!nav && entete.nextElementSibling === nav
    && !!(nav.compareDocumentPosition(d.querySelector('main')) & w.Node.DOCUMENT_POSITION_FOLLOWING));
  t.verif('en-tête : marque, phrase et réseaux, sans les boutons', !!entete.querySelector('.navbar-brand') && !!entete.querySelector('.navbar-accroche')
    && !!entete.querySelector('.navbar-reseaux') && !entete.querySelector('#form-recherche, .btn-favs'));
  t.verif('navigation : nommée, avec maison, recherche, ♡ et Menu', nav.getAttribute('aria-label') === 'Navigation principale'
    && ['.btn-accueil', '#form-recherche', '.btn-favs', '.btn-plus'].every(s => nav.querySelector(s)));
  const onglets = [...nav.querySelectorAll('.navbar-controls :is(a, button)')];
  t.verif('onglets (téléphone) : maison, Mon KiosKe, ♡, cloche, Menu, dans cet ordre', onglets.map(o => o.classList.contains('btn-accueil') ? 'maison' : o.classList.contains('btn-mon-kioske') ? 'mon-kioske'
    : o.classList.contains('btn-favs') ? 'favoris' : o.classList.contains('btn-notifications') ? 'cloche' : o.classList.contains('btn-plus') ? 'menu' : '?').join(',') === 'maison,mon-kioske,favoris,cloche,menu');
  t.verif('onglets : un libellé caché aux lecteurs d\'écran (le nom lu reste l\'aria-label)', onglets.every(o =>
    o.querySelector('.btn-libelle')?.getAttribute('aria-hidden') === 'true' && o.getAttribute('aria-label')));
  t.verif('♡, cloche et Menu groupés (.navbar-actions), la maison et Mon KiosKe aussi (.navbar-pages)', nav.querySelectorAll('.navbar-controls > .navbar-pages > a').length === 2
    && nav.querySelectorAll('.navbar-controls > .navbar-actions > :is(a, button)').length === 3);
  t.verif('le formulaire ne contient que le champ (la maison est dans les onglets)', !d.querySelector('#form-recherche .btn-accueil'));
  t.verif('recherche : role="search"', d.getElementById('form-recherche').getAttribute('role') === 'search');
  t.verif('la phrase d\'accroche n\'est plus un lien', !d.querySelector('.navbar-accroche a'));
  t.verif('plus de compteur sous le nom du site', !d.querySelector('.navbar-stats'));
  const invite = d.getElementById('recherche').placeholder;
  t.verif('invite de recherche avec le nombre d\'articles (espace fine)', /^Chercher dans \d{1,3}( \d{3})* articles?…$/.test(invite), invite);

  // ---------- lien d'évitement
  const evitement = d.body.firstElementChild;
  t.verif('lien d\'évitement : premier élément de la page, vers #contenu', evitement?.matches('a.lien-evitement') && evitement.getAttribute('href') === '#contenu');
  const contenu = d.getElementById('contenu');
  t.verif('#contenu : le <main>, focalisable par le lien', contenu?.tagName === 'MAIN' && contenu.getAttribute('tabindex') === '-1');

  // ---------- page courante
  t.verif('accueil : la maison est la page courante, ni ♡ ni Menu', courant(d, 'btn-accueil') === 'page' && courant(d, 'btn-favs') === null && courant(d, 'btn-plus') === null);
  w.marquerPageCourante('/menu/favoris/');
  t.verif('Mes favoris : ♡ courant, pas Menu', courant(d, 'btn-favs') === 'page' && courant(d, 'btn-plus') === null && courant(d, 'btn-accueil') === null);
  w.marquerPageCourante('/menu/');
  t.verif('/menu/ : Menu courant (page)', courant(d, 'btn-plus') === 'page' && courant(d, 'btn-favs') === null);
  w.marquerPageCourante('/menu/parametres/');
  t.verif('autre page du Menu : Menu dans sa partie (true)', courant(d, 'btn-plus') === 'true');
  w.marquerPageCourante('/articles/x/');
  t.verif('page d\'article : aucun bouton courant', d.querySelectorAll('.kioske-navbar [aria-current]').length === 0);

  // ---------- raccourci « / » et Échap
  const champ = d.getElementById('recherche');
  const evt = touche(w, d.body, '/');
  t.verif('« / » : le curseur va dans la recherche', d.activeElement === champ && !evt);
  champ.value = 'luttes';
  touche(w, champ, '/');
  t.verif('« / » dans un champ : rien de détourné (le / s\'écrit)', d.activeElement === champ);
  champ.blur();
  touche(w, d.body, '/', { ctrlKey: true });
  t.verif('Ctrl + / : laissé au navigateur', d.activeElement !== champ);
  touche(w, champ, 'Escape');
  t.verif('Échap dans le champ : il se vide', champ.value === '');
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  w.close();

  // ---------- page « Mes favoris » : ♡ courant ; page statique : même barre
  const f = charger('menu/favoris/index.html', '/menu/favoris/');
  await attendre(200);
  t.verif('page Mes favoris : ♡ courant', courant(f.d, 'btn-favs') === 'page' && courant(f.d, 'btn-accueil') === null);
  t.verif('page Mes favoris : lien d\'évitement et #contenu', !!f.d.querySelector('a.lien-evitement') && f.d.getElementById('contenu')?.tagName === 'MAIN');
  t.verif('page Mes favoris : aucune erreur JavaScript', f.erreurs.length === 0, f.erreurs.join(' | '));
  f.w.close();
  t.fin();
})();
