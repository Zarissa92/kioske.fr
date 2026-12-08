// Barre du haut : marque le bouton de la page où l'on se trouve (aria-current). La barre est la même sur toutes les
// pages (rendu.barre_et_panneaux l'écrit une fois) : la page courante ne peut donc être marquée qu'ici, à l'ouverture.
// Le CSS allume ce bouton (style_default.css, « Barre : page courante ») ; les lecteurs d'écran disent « page actuelle ».
//   - maison : l'accueil (/site/, et / qui y renvoie) ;
//   - étoile : « Mon KiosKe », la même page que l'accueil avec ?vue=mon-kioske ;
//   - ♡ : « Mes favoris » et ses onglets (#lus, #collection : le # ne change pas le chemin) ;
//   - Menu : /menu/ (« page ») et ses autres pages (« true » : on est dans cette partie du site, pas sur la page même).
// Vue « Mon KiosKe » (mon_kioske.js). Lue une seule fois, à l'ouverture : l'adresse change ensuite (carte d'article
// ouverte, panneaux), la vue non. ?flux=personnaliser (anciens liens et raccourcis) y mène aussi.
// Ici parce que barre.js est au début du bundle : tout le reste peut s'en servir.
const ADRESSE_MON_KIOSKE = '/site/?vue=mon-kioske';
const VUE_MON_KIOSKE = document.body.dataset.page === 'accueil' && (() => {
  const params = new URLSearchParams(location.search);
  return params.get('vue') === 'mon-kioske' || params.get('flux') === 'personnaliser';
})();

function marquerPageCourante(chemin = location.pathname) {
  const marquer = (selecteur, valeur) => {
    const bouton = document.querySelector(selecteur);
    if (!bouton) return;
    if (valeur) bouton.setAttribute('aria-current', valeur);
    else bouton.removeAttribute('aria-current');
  };
  const dansFavoris = chemin.startsWith('/menu/favoris/');
  const surAccueil = chemin === '/' || chemin === '/site/';
  marquer('.kioske-navbar .btn-accueil', surAccueil && !VUE_MON_KIOSKE ? 'page' : null);
  marquer('.kioske-navbar .btn-mon-kioske', surAccueil && VUE_MON_KIOSKE ? 'page' : null);
  marquer('.kioske-navbar .btn-favs', dansFavoris ? 'page' : null);
  marquer('.kioske-navbar .btn-plus', chemin === '/menu/' ? 'page' : chemin.startsWith('/menu/') && !dansFavoris ? 'true' : null);
}
marquerPageCourante();

// Lien d'aide : mène à une section de la page « Comment ça marche ? » (menu/Fonctionnement.md, /menu/fonctionnement/).
// On ne lit pas une aide d'avance : on la cherche au moment où l'on bloque. D'où ces liens posés à côté des fonctions
// qu'ils expliquent (mythiques, favoris vides, onglet « Lus », notifications, « Depuis ta visite »), plutôt qu'un
// bouton de plus dans la barre. `ancre` : l'identifiant d'un titre « ## » de la page, donné par Markdown (extension
// toc) ; renommer ce titre change l'ancre : le test LiensAide (tests/test_python.py) vérifie qu'elles existent toutes.
// Ici, dans barre.js, parce que ce fichier est présent sur toutes les pages et chargé avant ceux qui s'en servent.
const PAGE_AIDE = '/menu/fonctionnement/';
function lienAide(ancre, texte = 'Comment ça marche ?') {
  const lien = document.createElement('a');
  lien.className = 'lien-aide';
  lien.href = PAGE_AIDE + '#' + ancre;
  lien.textContent = texte;
  return lien;
}
