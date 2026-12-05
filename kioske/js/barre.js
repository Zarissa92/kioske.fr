// Barre du haut : marque le bouton de la page où l'on se trouve (aria-current). La barre est la même sur toutes les
// pages (rendu.barre_et_panneaux l'écrit une fois) : la page courante ne peut donc être marquée qu'ici, à l'ouverture.
// Le CSS allume ce bouton (style_default.css, « Barre : page courante ») ; les lecteurs d'écran disent « page actuelle ».
//   - maison : l'accueil (/site/, et / qui y renvoie) ;
//   - ♡ : « Mes favoris » et ses onglets (#lus, #collection : le # ne change pas le chemin) ;
//   - Menu : /menu/ (« page ») et ses autres pages (« true » : on est dans cette partie du site, pas sur la page même).
function marquerPageCourante(chemin = location.pathname) {
  const marquer = (selecteur, valeur) => {
    const bouton = document.querySelector(selecteur);
    if (!bouton) return;
    if (valeur) bouton.setAttribute('aria-current', valeur);
    else bouton.removeAttribute('aria-current');
  };
  const dansFavoris = chemin.startsWith('/menu/favoris/');
  marquer('.kioske-navbar .btn-accueil', chemin === '/' || chemin === '/site/' ? 'page' : null);
  marquer('.kioske-navbar .btn-favs', dansFavoris ? 'page' : null);
  marquer('.kioske-navbar .btn-plus', chemin === '/menu/' ? 'page' : chemin.startsWith('/menu/') && !dansFavoris ? 'true' : null);
}
marquerPageCourante();
