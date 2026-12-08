// Historique des lectures (historique.js) : « Lire sur … » noté seulement si l'interrupteur est activé, 200 articles
// au plus, un article relu remonte en tête ; interrupteur de la page Paramètres ; onglet « Lus » de Mes favoris
// (cartes, ×, « Effacer l'historique » en deux clics) ; historique dans la sauvegarde des favoris.
const { attendre, charger, clic, premierArticle, suite } = require('./outils');

const CLE = 'kioske_historique', ACTIF = 'kioske_historique_actif';
const lire = (w) => JSON.parse(w.localStorage.getItem(CLE) || '[]');
const entree = (i, lu) => ({ lien: `https://exemple.test/a${i}`, url: `/articles/a${i}/`, title: `Article ${i}`, source: 'Exemple', lu });

// Page d'article : le lien « Lire sur … » ne quitte pas la page (jsdom ne navigue pas)
function pageArticle(avant) {
  const nom = premierArticle();
  const r = charger(`articles/${nom}/index.html`, `/articles/${nom}/`, { avant });
  r.w.addEventListener('click', e => e.preventDefault());
  r.w.addEventListener('auxclick', e => e.preventDefault());
  return { ...r, nom };
}
const auxclic = (w, el, button) => el.dispatchEvent(new w.MouseEvent('auxclick', { bubbles: true, cancelable: true, button }));

(async () => {
  const t = suite('Historique des lectures');

  // ----- Désactivé par défaut : rien n'est noté
  let r = pageArticle();
  await attendre(100);
  let lien = r.d.querySelector('.panel-article .article-lien');
  t.verif('page d\'article : lien « Lire sur … » présent', !!lien);
  clic(r.w, lien);
  t.verif('désactivé par défaut : rien n\'est noté', r.w.localStorage.getItem(CLE) === null);

  // ----- Activé : noté, sans doublon, clic du milieu compté, clic droit ignoré
  r = pageArticle(w => w.localStorage.setItem(ACTIF, '1'));
  await attendre(100);
  lien = r.d.querySelector('.panel-article .article-lien');
  clic(r.w, lien);
  let h = lire(r.w);
  const titre = r.d.querySelector('.panel-article h1').textContent;
  t.verif('activé : l\'article est noté', h.length === 1 && h[0].lien === lien.getAttribute('href'), JSON.stringify(h[0] || {}).slice(0, 200));
  t.verif('titre, adresse du site et date de lecture gardés',
    h[0].title === titre && h[0].url === `/articles/${r.nom}/` && typeof h[0].lu === 'number');
  const premiereLecture = h[0].lu;
  await attendre(5);
  auxclic(r.w, lien, 1);
  h = lire(r.w);
  t.verif('relu (clic du milieu) : une seule entrée, date mise à jour', h.length === 1 && h[0].lu > premiereLecture);
  auxclic(r.w, lien, 2);
  t.verif('clic droit : rien de plus', lire(r.w).length === 1 && lire(r.w)[0].lu === h[0].lu);
  t.verif('aucune erreur JavaScript (article)', r.erreurs.length === 0, r.erreurs.join(' | '));

  // ----- 200 au plus : le plus ancien part, le nouveau arrive en tête
  const plein = Array.from({ length: 200 }, (_, i) => entree(i, 1000 + i));
  r = pageArticle(w => { w.localStorage.setItem(ACTIF, '1'); w.localStorage.setItem(CLE, JSON.stringify(plein)); });
  await attendre(100);
  clic(r.w, r.d.querySelector('.panel-article .article-lien'));
  h = lire(r.w);
  t.verif('200 au plus, le nouveau en tête, le plus ancien retiré',
    h.length === 200 && h[0].url === `/articles/${r.nom}/` && !h.some(e => e.lien === 'https://exemple.test/a0'));

  // ----- Page Paramètres : l'interrupteur
  r = charger('menu/parametres/index.html', '/menu/parametres/');
  await attendre(150);
  const bouton = r.d.querySelector('[data-reglage="historique"]');
  t.verif('Paramètres : bouton présent, désactivé', !!bouton && bouton.getAttribute('aria-pressed') === 'false');
  clic(r.w, bouton);
  t.verif('un clic : activé et mémorisé', r.w.localStorage.getItem(ACTIF) === '1'
    && bouton.getAttribute('aria-pressed') === 'true' && /activé/.test(bouton.textContent));
  clic(r.w, bouton);
  t.verif('second clic : désactivé', r.w.localStorage.getItem(ACTIF) === null && bouton.getAttribute('aria-pressed') === 'false');
  t.verif('aucune erreur JavaScript (Paramètres)', r.erreurs.length === 0, r.erreurs.join(' | '));

  // ----- Page Mes favoris : onglets et onglet « Lus »
  const trois = [entree(1, 3000), entree(2, 2000), entree(3, 1000)];
  const favori = { [trois[1].lien]: { ...trois[1], ajoute: 1 } };
  r = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: w => { w.localStorage.setItem(CLE, JSON.stringify(trois)); w.localStorage.setItem('kioske_favoris', JSON.stringify(favori)); },
  });
  await attendre(200);
  const ongletFav = r.d.getElementById('onglet-favoris'), ongletLus = r.d.getElementById('onglet-lus');
  const section = r.d.getElementById('historique-lus');
  t.verif('deux onglets, « Favoris » choisi au départ', !!ongletFav && !!ongletLus
    && ongletFav.getAttribute('aria-selected') === 'true' && section.hidden && !r.d.getElementById('favoris').hidden);
  t.verif('l\'onglet compte les articles lus', ongletLus.textContent === 'Lus (3)', ongletLus.textContent);
  clic(r.w, ongletLus);
  let cartes = [...section.querySelectorAll('.carte-lue')];
  t.verif('« Lus » : favoris cachés, une carte par article, du plus récent au plus ancien',
    r.d.getElementById('favoris').hidden && !section.hidden && cartes.map(c => c.dataset.cle).join() === trois.map(e => e.lien).join());
  t.verif('adresse : #lus', r.w.location.hash === '#lus');
  const entete = () => [r.d.querySelector('h1').textContent, r.d.querySelector('#page-favoris').previousElementSibling.textContent, r.d.title];
  t.verif('« Lus » : titre « Mon historique » et phrase de l\'historique, pas celle des favoris',
    entete()[0] === 'Mon historique' && /ouverts à la source/.test(entete()[1]) && !/Tes favoris/.test(entete()[1])
    && /^Mon historique —/.test(entete()[2]) && !section.querySelector('.menu-description'), entete().join(' | '));
  t.verif('carte : lien vers la page du site, date de lecture', cartes[0].querySelector('a.carte').getAttribute('href') === '/articles/a1/'
    && /^Lu le \d\d\/\d\d\/\d{4} à \d\d:\d\d/.test(cartes[0].querySelector('.meta').textContent));
  t.verif('un article lu aussi en favori garde l\'allure de favori',
    cartes[1].querySelector('.carte').classList.contains('carte-favori') && !cartes[0].querySelector('.carte').classList.contains('carte-favori'));
  clic(r.w, cartes[0].querySelector('.historique-retirer'));
  t.verif('× : l\'article est retiré', lire(r.w).length === 2 && section.querySelectorAll('.carte-lue').length === 2
    && ongletLus.textContent === 'Lus (2)');
  const effacer = section.querySelector('[data-historique="effacer"]');
  clic(r.w, effacer);
  t.verif('« Effacer » : premier clic, confirmation demandée, rien d\'effacé', /Confirmer/.test(effacer.textContent) && lire(r.w).length === 2);
  clic(r.w, effacer);
  t.verif('second clic : tout est effacé', r.w.localStorage.getItem(CLE) === null && !!section.querySelector('.grille-vide'));
  clic(r.w, ongletFav);
  t.verif('« Favoris » : titre et phrase des favoris remis', entete()[0] === 'Mes favoris'
    && /^Tes favoris restent/.test(entete()[1]) && /^Mes favoris —/.test(entete()[2]), entete().join(' | '));
  t.verif('retour à « Favoris »', !r.d.getElementById('favoris').hidden && section.hidden && r.w.location.hash === '');

  // ----- Sauvegarde des favoris : l'historique part dans le fichier et revient réuni avec celui d'ici
  const fichier = { kioske: 'favoris', version: 2, favoris: {}, etiquettes: [], historique: [entree(1, 9000), entree(4, 500), { lien: 5 }] };
  r.w.localStorage.setItem(CLE, JSON.stringify([entree(1, 100), entree(2, 200)]));
  const lu = r.w.lireSauvegarde(fichier);
  t.verif('lireSauvegarde : entrées abîmées ignorées', lu.historique.length === 2);
  t.verif('ancien fichier (sans historique) : liste vide', r.w.lireSauvegarde({ kioske: 'favoris', version: 2, favoris: {} }).historique.length === 0);
  r.w.chargerSauvegarde(fichier);
  h = lire(r.w);
  t.verif('chargement : réuni, la lecture la plus récente gardée',
    h.map(e => e.lien.slice(-2)).join() === 'a1,a4,a2' && h[0].lu === 9000, h.map(e => e.lien + ':' + e.lu).join());
  t.verif('aucune erreur JavaScript (Mes favoris)', r.erreurs.length === 0, r.erreurs.join(' | '));

  // ----- Adresse directe /menu/favoris/#lus : l'onglet « Lus » s'ouvre
  r = charger('menu/favoris/index.html', '/menu/favoris/#lus');
  await attendre(200);
  t.verif('/menu/favoris/#lus ouvre « Lus » (désactivé : message)', r.d.getElementById('onglet-lus')?.getAttribute('aria-selected') === 'true'
    && /désactivé/.test(r.d.querySelector('#historique-lus .grille-vide')?.textContent || ''));
  t.verif('« Lus » vide : lien d\'aide vers la section « Tes lectures »',
    r.d.querySelector('#historique-lus .grille-vide a.lien-aide')?.getAttribute('href') === '/menu/fonctionnement/#tes-lectures');
  t.verif('Mes favoris vide : lien d\'aide vers la section « Tes favoris »',
    r.d.querySelector('#fav-grille .grille-vide a.lien-aide')?.getAttribute('href') === '/menu/fonctionnement/#tes-favoris');
  t.verif('pied de page : lien « Comment ça marche ? »', !!r.d.querySelector('.pied-page a[href="/menu/fonctionnement/"]'));

  // ----- Mêmes cartes que les favoris (boiteCarte) : « Récupérer » pour un article du top du jour, carte mythique
  // une fois récupéré. Le site construit en local n'a pas de top du jour : le test le pose (comme test_mythiques.js).
  const ID = 'abcdef012345';
  const duJour = { lien: 'https://exemple.test/du-jour', url: `/articles/${ID}-du-jour/`, title: 'Article du jour', source: 'Exemple', lu: 5000 };
  r = charger('menu/favoris/index.html', '/menu/favoris/#lus', {
    avant: w => w.localStorage.setItem(CLE, JSON.stringify([duJour, entree(1, 100)])),
    // « Récupérer » prend l'article dans l'index du site : il y figure, comme dans test_mythiques.js
    index: (donnees) => donnees.concat([{ title: duJour.title, link: duJour.lien, url: duJour.url, date: '28/11/2026',
      host: 'exemple.test', source: 'Exemple', image: '', summary: '' }]),
  });
  await attendre(200);
  r.w.lireTopJour({ top: [ID] });
  r.w.afficherHistorique();
  await attendre(30);
  cartes = [...r.d.querySelectorAll('#historique-lus .carte-lue')];
  const recuperer = cartes[0].querySelector(':scope > .bouton-recuperer-fav');
  t.verif('« Lus » : bouton « Récupérer » sur l\'article du top du jour, hors du lien', !!recuperer
    && recuperer.dataset.id === ID && !cartes[0].querySelector('a.carte .bouton-recuperer'));
  t.verif('pas de « Récupérer » hors du top du jour', !cartes[1].querySelector('.bouton-recuperer'));
  clic(r.w, recuperer);
  await attendre(1500);
  const carte = r.d.querySelector(`#historique-lus .carte-lue[data-cle="${duJour.lien}"] a.carte`);
  t.verif('récupéré : en favori, carte mythique dans « Lus »', JSON.parse(r.w.localStorage.getItem('kioske_mythiques') || '[]').includes(ID)
    && !!JSON.parse(r.w.localStorage.getItem('kioske_favoris') || '{}')[duJour.lien]
    && carte?.classList.contains('carte-mythique') && !r.d.querySelector('#historique-lus .bouton-recuperer-fav'));
  t.verif('aucune erreur JavaScript (Récupérer)', r.erreurs.length === 0, r.erreurs.join(' | '));
  t.fin();
})();
