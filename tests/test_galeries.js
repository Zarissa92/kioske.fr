// Galeries : celle du panneau d'une catégorie et celle des blocs de catégorie de l'accueil.
// Le build local n'a souvent aucune image : les tests en posent de factices.
const { attendre, charger, clic, panneauOuvert, poserHistorique, surAccueil, suite } = require('./outils');

(async () => {
  // ---------- panneaux ouverts (tuiles, tags, titres) : jamais de galerie ; les galeries restent sur l'accueil
  {
    const t = suite('Panneaux ouverts sans galerie');
    const { w, d, erreurs } = charger('site/index.html', '/site/');
    await attendre(300);
    poserHistorique(w);
    await w.chargerDonneesAccueil();   // articles des panneaux : fichier à part, chargé à la demande
    const cats = Object.keys(w.categoriesData);
    w.categoriesData[cats[0]].forEach((a, i) => { a.image = '/img/veille/factice' + i + '.jpg'; });
    const bouton = (nom) => [...d.querySelectorAll('.titre-panneau[data-category-name]')].find(b => b.getAttribute('data-category-name') === nom);
    clic(w, bouton(cats[0])); await attendre();
    const cont = panneauOuvert(d);
    t.verif('le panneau de catégorie s’ouvre', !!cont);
    t.verif('aucune galerie dans un panneau ouvert', !!cont && !cont.querySelector('.galerie-slider'));
    t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
    w.close();
    t.fin();
  }

  // ---------- galerie d'un bloc de catégorie de l'accueil (écrite par Python : render_galerie_bloc)
  t = suite('Galerie des blocs de catégorie de l\'accueil');
  const factice = (html) => {
    if (html.includes('class="galerie-slider galerie-slider-bloc"')) return html;   // le build a des images : rien à poser
    const adresse = html.match(/"url": "(\/articles\/[^"]+\/)"/)[1];
    const cartes = Array.from({ length: 12 }, (_, i) =>
      '<a href="' + adresse + '" class="galerie-carte" title="Titre ' + i + '"><img src="/img/veille/f' + i + '.jpg" alt="Titre ' + i + '" loading="lazy"></a>').join('');
    const bloc = '<section class="galerie-slider galerie-slider-bloc" aria-label="Derniers articles en images">' +
      '<button class="galerie-arrow-left" type="button" aria-label="Défiler vers la gauche">&lt;</button>' +
      '<div class="galerie galerie-bloc">' + cartes + '</div>' +
      '<button class="galerie-arrow-right" type="button" aria-label="Défiler vers la droite">&gt;</button></section>';
    return html.replace(/(<div class="sous-categorie"><(h[23])[^>]*>.*?<\/\2>)/, '$1' + bloc);
  };
  ({ w, d, erreurs } = charger('site/index.html', '/site/', { html: factice }));
  await attendre(300);
  poserHistorique(w);
  const bloc = d.querySelector('.sous-categorie .galerie-slider-bloc');
  t.verif('galerie entre le titre et les étiquettes',
    bloc && bloc.previousElementSibling.classList.contains('titre-categorie') && bloc.nextElementSibling.classList.contains('nuage'));
  // Cartes d'origine seulement : les copies du défilement infini (.galerie-copie, galerie.js) ne comptent pas.
  // Chaque carte est une enveloppe (.galerie-carte-wrapper) qui porte la classe de copie, avec son lien dedans.
  const vignettes = bloc.querySelectorAll('.galerie-carte-wrapper:not(.galerie-copie) > a.galerie-carte').length;
  t.verif('20 vignettes au plus', vignettes > 0 && vignettes <= 20);
  const gal = bloc.querySelector('.galerie');
  clic(w, bloc.querySelector('.galerie-arrow-right')); clic(w, bloc.querySelector('.galerie-arrow-right'));
  t.verif('la flèche > fait défiler', gal.scrollLeft === 500, '(' + gal.scrollLeft + ')');
  clic(w, bloc.querySelector('.galerie-arrow-left'));
  t.verif('la flèche < revient', gal.scrollLeft === 250, '(' + gal.scrollLeft + ')');
  t.verif('la grande galerie n\'a pas bougé', d.querySelector('main .galerie-principale .galerie').scrollLeft === 0);
  clic(w, bloc.querySelector('a.galerie-carte')); await attendre(300);
  const carte2 = d.querySelector('.carte-ouverte');
  t.verif('un clic sur une vignette ouvre l\'article', carte2 && !carte2.hidden && w.history.state.carte);
  clic(w, carte2.querySelector('.btn-retour')); await attendre();
  t.verif('« ← Retour » ramène à l\'accueil', carte2.hidden && surAccueil(w) && w.location.pathname === '/site/');
  clic(w, d.querySelector('.groupe .titre-panneau[data-category-name]')); await attendre();
  t.verif('le bouton + du bloc ouvre toujours le panneau', !!w.history.state.panneau);
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  // ---------- chargement par paquets : /galeries.json au premier geste (pas le fichier des panneaux), 24 cartes de
  // plus, puis un paquet de plus près du bout (2026-11-30)
  {
    const { w, d, erreurs } = charger('site/index.html', '/site/');
    await attendre(300);
    const gal = d.querySelector('.galerie[data-liste="principale"]');
    const originales = () => gal.querySelectorAll(':scope > .galerie-carte-wrapper:not(.galerie-copie)').length;
    const depart = originales();
    gal.dispatchEvent(new w.Event('pointerdown'));
    await attendre(200);
    const liste = w.galeriesData && w.galeriesData.listes.principale;
    t.verif('premier geste : /galeries.json chargé', Array.isArray(liste) && liste.length > 0);
    t.verif('premier geste : le fichier des panneaux n’est pas téléchargé', w.sourcesData === null);
    t.verif('premier geste : un paquet de 24 cartes de plus', originales() === Math.min(depart + 24, liste.length), depart + ' → ' + originales());
    gal.dispatchEvent(new w.Event('pointerdown'));
    await attendre(100);
    t.verif('geste suivant loin du bout : rien de plus', originales() === Math.min(depart + 24, liste.length), String(originales()));
    // Près du bout : jsdom ne mesure rien (offsetLeft 0), une largeur suffit pour que la fin paraisse proche
    Object.defineProperty(gal, 'clientWidth', { configurable: true, value: 1000 });
    gal.dispatchEvent(new w.Event('scroll'));
    t.verif('près du bout : un paquet de plus', originales() === Math.min(depart + 48, liste.length), String(originales()));
    t.verif('aucune carte en double', new Set([...gal.querySelectorAll(':scope > .galerie-carte-wrapper:not(.galerie-copie)')].map(c => c.dataset.id)).size === originales());
    t.verif('aucune erreur JavaScript (paquets)', erreurs.length === 0, erreurs.join(' | '));
    w.close();
  }

  // ---------- image qui ne charge pas : la carte garde le titre à la place de l'image
  {
    const { w, d } = charger('site/index.html', '/site/');
    await attendre(60);
    d.body.insertAdjacentHTML('beforeend',
      '<section class="galerie-slider galerie-slider-bloc" id="essai-galerie">' +
      '<button class="galerie-arrow-left">&lt;</button><div class="galerie">' +
      '<a class="galerie-carte" id="essai-carte"><img id="essai-img" src="x"></a>' +
      '</div><button class="galerie-arrow-right">&gt;</button></section>');
    const essai = d.getElementById('essai-img');
    essai.setAttribute('data-repli', 'carte');
    essai.dispatchEvent(new w.Event('error'));   // échec de chargement : images_repli.js prend le relais
    const carte = d.getElementById('essai-carte');
    t.verif('galerie : la carte reste', !!carte);
    t.verif('galerie : l’image est remplacée par le titre de l’article', carte && !carte.querySelector('img') && carte.querySelector('.galerie-carte-texte') && carte.classList.contains('galerie-carte-sans-image'));
    w.close();
  }

  // ---------- molette de la souris : elle ne fait plus défiler les galeries (choix de l'utilisatrice, 2026-11-30) ;
  // au-dessus d'une galerie, elle fait défiler la page (aucun écouteur ne l'empêche)
  {
    const { w, d, erreurs } = charger('site/index.html', '/site/');
    await attendre(60);
    d.body.insertAdjacentHTML('beforeend',
      '<section class="galerie-slider" id="essai-molette"><button class="galerie-arrow-left">&lt;</button>' +
      '<div class="galerie">' + '<a class="galerie-carte" href="#"></a>'.repeat(4) + '</div>' +
      '<button class="galerie-arrow-right">&gt;</button></section>');
    const gal = d.querySelector('#essai-molette .galerie');
    w.brancherGalerie(d.getElementById('essai-molette'));
    // jsdom ne calcule pas la mise en page : largeurs posées à la main
    Object.defineProperty(gal, 'clientWidth', { value: 400, configurable: true });
    Object.defineProperty(gal, 'scrollWidth', { value: 2000, configurable: true });
    const molette = (options) => {
      const e = new w.WheelEvent('wheel', { bubbles: true, cancelable: true, ...options });
      gal.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const avant = gal.scrollLeft;
    t.verif('molette vers le bas : laissée à la page (pas de preventDefault)', !molette({ deltaY: 100 }));
    t.verif('molette vers le haut : laissée à la page', !molette({ deltaY: -100 }));
    await attendre(100);
    t.verif('molette : la galerie ne bouge pas', gal.scrollLeft === avant);
    t.verif('galerie non marquée en mouvement (galerie-anime)', !gal.classList.contains('galerie-anime'));
    t.verif('brancherMolette n’existe plus', typeof w.brancherMolette === 'undefined');
    t.verif('molette : aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
    w.close();
  }

  t.fin();
})();
