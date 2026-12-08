// Page Paramètres et personnalisation du flux, depuis la disparition du menu ⚙️ :
// /?flux=personnaliser ouvre le panneau sur l'accueil ; les interrupteurs de galerie de la page Paramètres marchent.
const { attendre, charger, suite } = require('./outils');

(async () => {
  const t = suite('Page Paramètres et personnalisation du flux');

  // 1. Lien « Personnaliser mon flux » : le panneau s'ouvre sur l'accueil, l'adresse redevient /
  let r = charger('site/index.html', '/site/?flux=personnaliser');
  await attendre(300);
  const panneau = r.d.getElementById('container-custom-flux');
  t.verif('?flux=personnaliser : panneau de personnalisation ouvert', !!panneau && !panneau.hidden);
  t.verif('?flux=personnaliser : l\'adresse devient celle de Mon KiosKe', r.w.location.search === '?vue=mon-kioske');
  t.verif('accueil : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  r.w.close();

  // 2. Page Paramètres : lien de personnalisation et interrupteurs des galeries
  r = charger('menu/parametres/index.html', '/menu/parametres/');
  await attendre(200);
  const d = r.d;
  t.verif('lien « Choisir les sources » présent', !!d.querySelector('main a[href="/site/?flux=personnaliser"]'));
  const blocs = d.getElementById('btn-galeries-blocs');
  const grande = d.getElementById('btn-grande-galerie');
  const plusLus = d.getElementById('btn-galerie-plus-lus');
  t.verif('trois interrupteurs de galerie présents', !!blocs && !!grande && !!plusLus);
  t.verif('les plus lus : affichée par défaut', d.documentElement.dataset.galeriePlusLus === 'oui' && plusLus.textContent.includes('affichée'));
  t.verif('grande galerie : affichée par défaut', d.documentElement.dataset.grandeGalerie === 'oui' && grande.textContent.includes('affichée'));
  t.verif('galeries des catégories : masquées par défaut', d.documentElement.dataset.galeriesBlocs === 'non' && blocs.textContent.includes('masquées'));
  blocs.click();
  await attendre(30);
  t.verif('galeries des catégories : affichées après clic', d.documentElement.dataset.galeriesBlocs === 'oui' && blocs.textContent.includes('affichées'));
  t.verif('galeries des catégories : choix mémorisé', r.w.localStorage.getItem('kioske-galeries-blocs') === '1');
  grande.click();
  await attendre(30);
  t.verif('grande galerie : masquée après clic', d.documentElement.dataset.grandeGalerie === 'non' && r.w.localStorage.getItem('kioske-grande-galerie') === '0');
  plusLus.click();
  await attendre(30);
  t.verif('les plus lus : masquée après clic', d.documentElement.dataset.galeriePlusLus === 'non' && r.w.localStorage.getItem('kioske-galerie-plus-lus') === '0');
  const unes = d.getElementById('btn-galerie-unes');
  t.verif('Les Unes du Jour : affichée par défaut', d.documentElement.dataset.galerieUnes === 'oui' && unes.textContent.includes('affichée'));
  unes.click();
  await attendre(30);
  t.verif('Les Unes du Jour : masquée après clic', d.documentElement.dataset.galerieUnes === 'non' && r.w.localStorage.getItem('kioske-galerie-unes') === '0');
  t.verif('Paramètres : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  r.w.close();

  // 3. Une galerie par catégorie : un bouton par catégorie, choix mémorisé et bouton mis à jour
  r = charger('menu/parametres/index.html', '/menu/parametres/');
  await attendre(200);
  const boutonsCat = r.d.querySelectorAll('#galeries-categories button');
  t.verif('une galerie par catégorie : boutons créés', boutonsCat.length > 0);
  const premier = boutonsCat[0];
  t.verif('boutons rangés sous le titre de leur panneau', !!r.d.querySelector('#galeries-categories .galeries-groupe h4'));
  const slug = premier.id.replace('btn-galerie-cat-', '');
  t.verif('catégorie : masquée par défaut', premier.textContent.includes('masquée'));
  premier.click();
  await attendre(30);
  t.verif('catégorie : affichée après clic, choix mémorisé', premier.textContent.includes('affichée') && r.w.localStorage.getItem('kioske-galerie-cat-' + slug) === '1');
  t.verif('catégorie : l\'interrupteur général s\'allume avec elle', r.d.documentElement.dataset.galeriesBlocs === 'oui');
  premier.click();
  await attendre(30);
  t.verif('catégorie : masquée après second clic', premier.textContent.includes('masquée') && r.w.localStorage.getItem('kioske-galerie-cat-' + slug) === '0');
  t.verif('Paramètres (catégories) : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  r.w.close();

  // 5. Taille des cartes des galeries : curseur de 90 à 130, valeur par défaut 100, mémorisée, posée sur <html>
  r = charger('menu/parametres/index.html', '/menu/parametres/');
  await attendre(200);
  const curseurGalerie = r.d.getElementById('reglage-echelle-galeries');
  t.verif('curseur des galeries présent, de 90 à 130', !!curseurGalerie && curseurGalerie.min === '90' && curseurGalerie.max === '130');
  t.verif('curseur des galeries : 100 % par défaut', curseurGalerie.value === '100' && r.d.getElementById('echelle-galeries-valeur').textContent === '100 %');
  curseurGalerie.value = '120';
  curseurGalerie.dispatchEvent(new r.w.Event('input'));
  t.verif('curseur des galeries : variable posée sur <html>', r.d.documentElement.style.getPropertyValue('--echelle-galeries') === '1.2');
  t.verif('curseur des galeries : 120 % mémorisé', r.w.localStorage.getItem('kioske_taille_galeries') === '120' && r.d.getElementById('echelle-galeries-valeur').textContent === '120 %');
  t.verif('Paramètres (galeries) : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  r.w.close();

  // 6. Ancienne taille gardée (clé kioske_echelle_galeries, base 15 % plus petite) : convertie une fois, même taille à
  // l'écran (115 → 100), bornée au minimum (100 → 90), pas de 5 (130 → 115) ; l'ancienne clé est effacée
  for (const [ancienne, nouvelle] of [['115', '100'], ['100', '90'], ['130', '115']]) {
    r = charger('menu/parametres/index.html', '/menu/parametres/', { avant: w => w.localStorage.setItem('kioske_echelle_galeries', ancienne) });
    await attendre(150);
    t.verif(`ancienne taille ${ancienne} % : devient ${nouvelle} %`, r.w.localStorage.getItem('kioske_taille_galeries') === nouvelle
      && r.w.localStorage.getItem('kioske_echelle_galeries') === null && r.d.getElementById('reglage-echelle-galeries').value === nouvelle,
      String(r.w.localStorage.getItem('kioske_taille_galeries')));
    r.w.close();
  }

  t.fin();
})();
