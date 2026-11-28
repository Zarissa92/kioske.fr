// Top du jour : bouton « Récupérer » à la place du titre, carte mythique, une seule récupération par article
// (kioske/js/mythiques.js). Les articles du top sont marqués data-top="1" (rendu.py) : le test les pose lui-même,
// le site construit en local n'a pas de journal d'accès.
const { attendre, charger, suite } = require('./outils');

(async () => {
  const t = suite('Top du jour : Récupérer et carte mythique');
  const ID = 'abcdef012345';
  const LIEN = 'https://exemple.test/article-du-jour';
  const adresse = '/articles/' + ID + '-article-du-jour/';

  // Index des articles : l'article du top y figure (le « Récupérer » le prend pour le favori)
  const index = (donnees) => donnees.concat([{ title: 'Article du jour', link: LIEN, url: adresse, date: '23/11/2026',
    host: 'exemple.test', source: 'Exemple', image: '', summary: 'Résumé' }]);
  let r = charger('site/index.html', '/site/', { index });
  await attendre(300);
  const w = r.w, d = r.d;

  // Carte du top, dans la grande galerie, comme la produit rendu.py
  const galerie = d.querySelector('.galerie[data-liste="principale"]');
  const enveloppe = d.createElement('div');
  enveloppe.className = 'galerie-carte-wrapper';
  enveloppe.dataset.id = ID;
  enveloppe.dataset.top = '1';
  enveloppe.innerHTML = '<a class="galerie-carte" href="' + adresse + '" title="Article du jour">' +
    '<div class="galerie-carte-titre">Article du jour</div></a>';
  galerie.insertBefore(enveloppe, galerie.firstChild);
  w.decorerCarte(enveloppe);

  // 1. Sans récupération : le bouton remplace le titre
  const bouton = enveloppe.querySelector(':scope > .bouton-recuperer');
  t.verif('carte du top : bouton « Récupérer » présent', !!bouton && bouton.textContent === 'Récupérer');
  t.verif('carte du top : le titre est caché (le bouton le remplace)', enveloppe.classList.contains('recuperable'));
  t.verif('carte du top : le bouton est hors du lien', bouton && !bouton.closest('a'));
  t.verif('carte du top : pas mythique avant récupération', !enveloppe.querySelector('a.galerie-carte').classList.contains('galerie-mythique'));

  // 2. Une carte qui n'est pas du top ne reçoit rien
  const autre = d.createElement('div');
  autre.className = 'galerie-carte-wrapper';
  autre.dataset.id = '111111111111';
  autre.innerHTML = '<a class="galerie-carte" href="/x/">x</a>';
  galerie.appendChild(autre);
  w.decorerCarte(autre);
  t.verif('carte hors du top : aucun bouton', !autre.querySelector('.bouton-recuperer'));

  // 3. Clic sur « Récupérer » : favori ajouté, carte mythique, bouton retiré
  bouton.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await attendre(900);   // le bouton reste pendant la fête (DUREE_ANIMATION, mythiques.js) puis part
  const favoris = JSON.parse(w.localStorage.getItem('kioske_favoris') || '{}');
  t.verif('récupérer : l\'article entre dans les favoris', !!favoris[LIEN]);
  t.verif('récupérer : identifiant gardé dans kioske_mythiques', JSON.parse(w.localStorage.getItem('kioske_mythiques') || '[]').includes(ID));
  t.verif('récupérer : carte mythique', enveloppe.querySelector('a.galerie-carte').classList.contains('galerie-mythique'));
  t.verif('récupérer : bouton retiré', !enveloppe.querySelector('.bouton-recuperer'));
  t.verif('récupérer : plus à récupérer (classe retirée)', !enveloppe.classList.contains('recuperable'));

  // 4. Une seule fois : retirer le favori ne redonne pas le bouton
  const sans = JSON.parse(w.localStorage.getItem('kioske_favoris'));
  delete sans[LIEN];
  w.localStorage.setItem('kioske_favoris', JSON.stringify(sans));
  w.decorerCarte(enveloppe);
  t.verif('favori retiré : pas de nouveau bouton (une seule fois)', !enveloppe.querySelector('.bouton-recuperer'));

  // 5. Identifiants invalides écartés (donnée reçue d'une sauvegarde)
  w.saveMythiques(['x', ID.toUpperCase(), 12, ID, ID]);
  t.verif('identifiants invalides écartés, doublons retirés', JSON.stringify(w.getMythiques()) === JSON.stringify([ID]));

  // 6. Sauvegarde : les récupérés sont lus, et un fichier d'avant (sans mythiques) reste valable
  const lu = w.lireSauvegarde({ kioske: 'favoris', version: 2, favoris: {}, etiquettes: [], mythiques: [ID, 'zz'] });
  t.verif('sauvegarde : mythiques relus, valides seulement', JSON.stringify(lu.mythiques) === JSON.stringify([ID]));
  const ancien = w.lireSauvegarde({ 'https://a.test/x': { titre: 'a' } });
  t.verif('ancien fichier : mythiques vides', Array.isArray(ancien.mythiques) && ancien.mythiques.length === 0);

  // 7. Le statut mythique n'est pas un champ des favoris : un lien partagé (qui ne prend que certains champs) ne la porte pas
  const sauvegarde = JSON.stringify(w.getFavorites());
  t.verif('favoris : aucun champ « mythique » dans les objets favoris', !/doree|mythique/i.test(sauvegarde));

  // 7b. Une carte récupérée reste mythique hors du top du jour : pas de bouton, carte dorée
  const hors = d.createElement('div');
  hors.className = 'galerie-carte-wrapper';
  hors.dataset.id = 'cafecafecafe';
  hors.innerHTML = '<a class="galerie-carte" href="/articles/cafecafecafe-x/" title="Hors top"><div class="galerie-carte-titre">x</div></a>';
  galerie.appendChild(hors);
  w.saveMythiques([ID, 'cafecafecafe']);
  w.decorerCarte(hors);
  t.verif('récupérée hors du top : carte mythique', hors.querySelector('a.galerie-carte').classList.contains('galerie-mythique'));
  t.verif('récupérée hors du top : pas de bouton', !hors.querySelector('.bouton-recuperer'));
  w.saveMythiques([ID]);

  // 7b-bis. Types de mythiques (top-jour.json : {top, types}) : la carte mythique d'un type porte data-mythique,
  // une carte sans type ou non mythique n'en a pas ; un nom de type invalide est écarté ; l'ancien format (liste) reste lu
  w.lireTopJour({ top: [ID], types: { [ID]: 'palestine', cafecafecafe: 'Mauvais nom"', zz: 'palestine' } });
  w.saveMythiques([ID, 'cafecafecafe']);
  w.decorerCarte(enveloppe);
  w.decorerCarte(hors);
  t.verif('type : la carte mythique porte son type', enveloppe.querySelector('a.galerie-carte').dataset.mythique === 'palestine');
  t.verif('type : nom invalide écarté (couleurs du thème)', hors.querySelector('a.galerie-carte').dataset.mythique === undefined);
  t.verif('type : le top du jour est lu dans le nouveau format', w.estMythique(ID));
  w.saveMythiques([]);
  w.lireTopJour({ top: [], types: { [ID]: 'palestine' } });
  w.decorerCarte(enveloppe);
  t.verif('type : une carte non mythique ne porte pas de type', enveloppe.querySelector('a.galerie-carte').dataset.mythique === undefined);
  // Le lendemain : la carte n'est plus du top (data-top retiré par le build) → plus de type, plus de bouton
  delete enveloppe.dataset.top;
  w.decorerCarte(enveloppe);
  t.verif('plus récupérable : l\'enveloppe perd son type', enveloppe.dataset.mythique === undefined && !enveloppe.classList.contains('recuperable'));
  // Le jour même : carte du top pas encore récupérée, avec un type → l'enveloppe porte le type (bordure et bouton)
  enveloppe.dataset.top = '1';
  w.lireTopJour({ top: [ID], types: { [ID]: 'palestine' } });
  w.decorerCarte(enveloppe);
  t.verif('le jour même : le top non récupéré porte son type (enveloppe)', enveloppe.classList.contains('recuperable') && enveloppe.dataset.mythique === 'palestine');
  t.verif('le jour même : le lien n\'est pas mythique', enveloppe.querySelector('a.galerie-carte').dataset.mythique === undefined && !enveloppe.querySelector('a.galerie-carte').classList.contains('galerie-mythique'));
  w.saveMythiques([ID]);
  w.decorerCarte(enveloppe);
  t.verif('récupérée : le type passe de l\'enveloppe à la carte', enveloppe.dataset.mythique === undefined && enveloppe.querySelector('a.galerie-carte').dataset.mythique === 'palestine');
  w.saveMythiques([]);
  w.lireTopJour([ID]);
  t.verif('ancien format (liste) : top du jour lu, sans type', w.estMythique(ID) && w.typeMythique(ID) === '');
  w.saveMythiques([ID]);
  w.decorerCarte(enveloppe);
  w.decorerCarte(hors);

  // 7c. Migration : l'ancienne clé kioske_dorees est reprise une fois, puis effacée
  w.localStorage.removeItem('kioske_mythiques');
  w.localStorage.setItem('kioske_dorees', JSON.stringify([ID]));
  t.verif('migration : la mythique de l\'ancienne clé est lue', w.getMythiques().includes(ID));
  t.verif('migration : copiée dans la nouvelle clé', JSON.parse(w.localStorage.getItem('kioske_mythiques') || '[]').includes(ID));
  t.verif('migration : ancienne clé effacée', w.localStorage.getItem('kioske_dorees') === null);

  // 8. Tri « mythiques » de « Mes favoris » : la carte mythique passe devant, même si elle est plus ancienne
  const a1 = index[0];
  const deux = {
    'https://ex.test/recent': { titre: 'Récent', title: 'Récent', lien: 'https://ex.test/recent', url: '/articles/111111111111-recent/', date: '23/11/2026', ajoute: 2 },
    [LIEN]: { titre: 'Mythique', title: 'Mythique', lien: LIEN, url: adresse, date: '01/11/2026', ajoute: 1 },
  };
  const rf = charger('menu/favoris/index.html', '/menu/favoris/', { avant: (win) => {
    win.localStorage.setItem('kioske_favoris', JSON.stringify(deux));
    win.localStorage.setItem('kioske_mythiques', JSON.stringify([ID]));
    win.localStorage.setItem('kioske_tri_favoris', 'mythiques');
  } });
  await attendre(300);
  const premiere = rf.d.querySelector('#fav-grille .carte-fav a.carte');
  t.verif('tri mythiques : la carte mythique est la première', !!premiere && premiere.getAttribute('href') === adresse);
  t.verif('tri mythiques : la carte mythique a sa classe', !!premiere && premiere.classList.contains('carte-mythique'));
  // « Mes favoris » : la carte mythique reçoit son type à l'arrivée des types (colorerMythiques)
  rf.w.lireTopJour({ top: [], types: { [ID]: 'palestine' } });
  rf.w.colorerMythiques(rf.d);
  t.verif('Mes favoris : la carte mythique porte son type', !!premiere && premiere.dataset.mythique === 'palestine');
  t.verif('Mes favoris : la carte non mythique n\'a pas de type', !rf.d.querySelector('#fav-grille a.carte:not(.carte-mythique)[data-mythique]'));
  t.verif('tri mythiques : la page n\'a pas d\'erreur JavaScript', rf.erreurs.length === 0, rf.erreurs.join(' | '));
  rf.w.close();

  // 8-bis. « Mes favoris » : un favori du top du jour pas encore récupéré a son bouton « Récupérer », hors du lien
  const ID2 = '222222222222', LIEN2 = 'https://ex.test/top';
  const rt = charger('menu/favoris/index.html', '/menu/favoris/', { avant: (win) => {
    win.localStorage.setItem('kioske_favoris', JSON.stringify({
      [LIEN2]: { titre: 'Top', title: 'Top', lien: LIEN2, url: '/articles/' + ID2 + '-top/', date: '27/11/2026', ajoute: 2 },
      'https://ex.test/autre': { titre: 'Autre', title: 'Autre', lien: 'https://ex.test/autre', url: '/articles/333333333333-autre/', date: '27/11/2026', ajoute: 1 },
    }));
  } });
  await attendre(300);
  rt.w.lireTopJour({ top: [ID2], types: { [ID2]: 'lgbtqia' } });
  rt.w.preparerCartesFavoris(rt.d);
  const boutonsFav = rt.d.querySelectorAll('#fav-grille .bouton-recuperer-fav');
  t.verif('Mes favoris : un bouton, seulement pour le favori du top', boutonsFav.length === 1 && boutonsFav[0].dataset.id === ID2);
  t.verif('Mes favoris : le bouton est hors du lien', boutonsFav.length === 1 && !boutonsFav[0].closest('a'));
  t.verif('Mes favoris : couleurs du type', boutonsFav.length === 1 && boutonsFav[0].dataset.mythique === 'lgbtqia');
  rt.w.preparerCartesFavoris(rt.d);
  t.verif('Mes favoris : pas de doublon', rt.d.querySelectorAll('#fav-grille .bouton-recuperer-fav').length === 1);
  rt.w.localStorage.setItem('kioske_mythiques', JSON.stringify([ID2]));
  rt.w.preparerCartesFavoris(rt.d);
  t.verif('Mes favoris : plus de bouton une fois récupéré', !rt.d.querySelector('#fav-grille .bouton-recuperer-fav'));
  t.verif('Mes favoris (Récupérer) : aucune erreur JavaScript', rt.erreurs.length === 0, rt.erreurs.join(' | '));
  rt.w.close();

  // 9. Page d'article du top : « Récupérer » sur toute la largeur, juste au-dessus du lien « Lire sur … »
  const fs = require('fs'), path = require('path'), { BUILD } = require('./outils');
  const dossier = fs.readdirSync(path.join(BUILD, 'articles')).find(n => /^[0-9a-f]{12}-/.test(n));
  const idPage = dossier.slice(0, 12);
  const ra = charger('articles/' + dossier + '/index.html', '/articles/' + dossier + '/');
  await attendre(300);
  ra.w.lireTopJour({ top: [idPage], types: { [idPage]: 'lgbtqia' } });
  ra.w.preparerArticle();
  const boutonArticle = ra.d.querySelector('.panel-article .bouton-recuperer-article');
  const blocLien = ra.d.querySelector('.panel-article .article-lien')?.closest('p');
  t.verif('page d\'article : bouton « Récupérer » présent', !!boutonArticle);
  t.verif('page d\'article : juste au-dessus du lien « Lire sur … »', !!boutonArticle && boutonArticle.nextElementSibling === blocLien);
  t.verif('page d\'article : plus dans la barre du ♡', !ra.d.querySelector('nav .bouton-recuperer-article'));
  t.verif('page d\'article : couleurs du type', !!boutonArticle && boutonArticle.dataset.mythique === 'lgbtqia');
  ra.w.preparerArticle();
  t.verif('page d\'article : un seul bouton', ra.d.querySelectorAll('.bouton-recuperer-article').length === 1);
  t.verif('page d\'article : aucune erreur JavaScript', ra.erreurs.length === 0, ra.erreurs.join(' | '));
  ra.w.close();

  // 9-bis. Carte ouverte (identifiant dans data-article-id, carte_ouverte.js) : même bouton, même place
  const panneauOuvert = d.createElement('main');
  panneauOuvert.className = 'panel panel-article';
  panneauOuvert.dataset.articleId = ID2;
  panneauOuvert.innerHTML = '<article><p class="article-texte"></p><p><a class="article-lien" href="https://ex.test/top">Lire</a></p></article>';
  const boite = d.createElement('div');
  boite.className = 'carte-ouverte';
  boite.appendChild(panneauOuvert);
  d.body.appendChild(boite);
  w.lireTopJour({ top: [ID2], types: {} });
  w.preparerArticle(panneauOuvert);
  const boutonOuvert = panneauOuvert.querySelector('.bouton-recuperer-article');
  t.verif('carte ouverte : bouton au-dessus du lien « Lire sur … »', !!boutonOuvert && boutonOuvert.dataset.id === ID2
    && boutonOuvert.nextElementSibling === panneauOuvert.querySelector('.article-lien').closest('p'));
  boite.remove();

  t.verif('aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  w.close();
  t.fin();
})();
