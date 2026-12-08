// Accueil : panneaux d'articles (source, catégorie, résultats de recherche), avec pagination et galerie ;
// clics sur les tags de source et les titres de panneau.
function creerPanneauArticles({ id, titre: texteTitre, cle, articles, ancre, galerie: avecGalerie }) {
  const containerId = 'container-' + id;
  if (document.getElementById(containerId)) return;
  const container = document.createElement('div');
  container.id = containerId;
  container.className = 'categorie-container';
  container.hidden = true;

  const backdrop = document.createElement('div');
  backdrop.className = 'categorie-backdrop';
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closePopover(); });

  const panneau = document.createElement('div');
  panneau.id = id + '-panneau';
  panneau.className = 'categorie-panneau';

  const header = document.createElement('div');
  header.className = 'panneau-entete';

  const titre = document.createElement('h2');
  titre.textContent = texteTitre;
  titre.className = 'panneau-titre';

  const fermer = document.createElement('button');
  fermer.type = 'button';
  fermer.className = 'categorie-fermer fermer-entete';
  fermer.setAttribute('data-article-id', id);
  fermer.setAttribute('aria-label', 'Fermer');
  fermer.textContent = '×';
  fermer.addEventListener('click', () => closePopover());

  const grille = document.createElement('div');
  grille.className = 'grille';
  grille.id = id + '-grille';

  // Seule la zone des cartes défile ; l'en-tête et la pagination restent en place
  const grilleContainer = document.createElement('div');
  grilleContainer.className = 'panneau-defilant';
  grilleContainer.appendChild(grille);

  // Bandeau des outils, comme dans « Mes favoris » (rempli par afficherBandeau)
  const bandeau = document.createElement('div');
  bandeau.className = 'fav-bandeau panneau-bandeau';
  bandeau.setAttribute('role', 'toolbar');
  bandeau.setAttribute('aria-label', 'Outils des favoris');

  header.appendChild(titre);
  header.appendChild(fermer);
  panneau.appendChild(header);
  panneau.appendChild(bandeau);
  panneau.appendChild(grilleContainer);
  container.appendChild(backdrop);
  container.appendChild(panneau);
  document.body.appendChild(container);

  const articlesPerPage = 30;
  let currentPage = 1;
  let totalPages = Math.max(1, Math.ceil(articles.length / articlesPerPage));
  // Bandeau : Sélectionner (articles du panneau), Trier et Média (sur les articles du panneau)
  let selection = false;
  let trier = 'date';            // 'date' (plus récent d'abord) | 'media' (A → Z)
  let mediaChoisi = '';          // '' : tous les médias
  const choisis = new Set();     // adresses du site des articles sélectionnés
  container.ancre = () => ancre(currentPage);

  // Mode Sélectionner : un clic sur un article le choisit ou le retire, sans l'ouvrir (phase de capture)
  grilleContainer.addEventListener('click', (e) => {
    if (!selection) return;
    const carte = e.target.closest('a.carte');
    if (!carte || !grille.contains(carte)) return;
    e.preventDefault();
    e.stopPropagation();
    const url = carte.dataset.url;
    if (choisis.has(url)) choisis.delete(url); else choisis.add(url);
    afficherPage(currentPage);
    [...grille.querySelectorAll('a.carte')].find(c => c.dataset.url === url)?.focus();
  }, true);
  // Adresse d'un article, avec le retour vers la page affichée du panneau
  const adresseArticle = (article) => article.url + '?from=' + encodeURIComponent((VUE_MON_KIOSKE ? ADRESSE_MON_KIOSKE : '/site/') + '#' + container.ancre());

  // Galerie : les articles de la semaine ayant une image, au-dessus de la grille (elle défile avec elle).
  // Même balisage que les galeries de l'accueil. Les PREMIERES_CARTES sont affichées tout de suite ; les autres au
  // premier geste sur la galerie (resteACharger, completerGalerie dans galerie.js).
  let majGalerie = () => {};
  const avecImage = avecGalerie ? articles.filter(a => a.image && dansLaSemaine(a.date)) : [];
  if (avecImage.length) {
    const slider = document.createElement('section');
    slider.className = 'galerie-slider galerie-panneau';
    slider.setAttribute('aria-label', 'Derniers articles en images : ' + texteTitre);
    const fleche = (classe, texte, label) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = classe;
      b.setAttribute('aria-label', label);
      b.textContent = texte;
      return b;
    };
    const galerie = document.createElement('div');
    galerie.className = 'galerie';
    // Une carte garde son article : son lien suit la page affichée du panneau (majGalerie)
    const creerCarte = (article) => {
      const enveloppe = document.createElement('div');   // enveloppe : le bouton « Récupérer » est à côté du lien
      enveloppe.className = 'galerie-carte-wrapper';
      enveloppe.dataset.id = article.id || '';
      if (Array.isArray(window.topJour) && window.topJour.includes(article.id)) enveloppe.dataset.top = '1';
      const lien = document.createElement('a');
      lien.className = 'galerie-carte';
      lien.title = article.title;
      lien.article = article;
      lien.href = adresseArticle(article);
      const img = document.createElement('img');
      img.src = adresseImage(article.image);
      img.alt = article.title;
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      // Image en échec : la carte disparaît, et les copies du défilement infini sont refaites (galerie.js)
      img.addEventListener('error', () => {
        enveloppe.remove();
        if (galerie.dataset.boucle === '1' && typeof construireBoucle === 'function') construireBoucle(galerie);
      }, { once: true });
      const legende = document.createElement('div');
      legende.className = 'galerie-carte-titre';
      legende.textContent = article.title;
      lien.append(img, legende);
      enveloppe.appendChild(lien);
      decorerCarte(enveloppe);   // bouton « Récupérer » ou carte mythique (mythiques.js)
      return enveloppe;
    };
    avecImage.slice(0, PREMIERES_CARTES).forEach(article => galerie.appendChild(creerCarte(article)));
    galerie.resteACharger = avecImage.slice(PREMIERES_CARTES);
    galerie.creerCarte = creerCarte;
    // L'adresse de retour suit la page affichée dans le panneau
    // Seulement les cartes d'origine (pas les copies du défilement infini), puis les copies sont refaites
    majGalerie = () => {
      galerie.querySelectorAll(':scope > .galerie-carte-wrapper:not(.galerie-copie) > a.galerie-carte').forEach(lien => {
        if (lien.article) lien.href = adresseArticle(lien.article);
      });
      if (galerie.dataset.boucle === '1' && typeof construireBoucle === 'function') construireBoucle(galerie);
    };
    galerie.apresChargement = majGalerie;   // cartes ajoutées au défilement : même lien de retour
    slider.appendChild(fleche('galerie-arrow-left', '<', 'Défiler vers la gauche'));
    slider.appendChild(galerie);
    slider.appendChild(fleche('galerie-arrow-right', '>', 'Défiler vers la droite'));
    grilleContainer.insertBefore(slider, grille);
    if (typeof brancherGalerie === 'function') brancherGalerie(slider);
    if (typeof brancherBoucle === 'function') brancherBoucle(galerie);   // défilement infini (galerie.js)
  }

  // Pagination
  const paginationContainer = document.createElement('div');
  paginationContainer.className = 'pagination';

  const btnPrecedentes = document.createElement('button');
  btnPrecedentes.type = 'button';
  btnPrecedentes.className = 'pagination-btn';
  btnPrecedentes.textContent = '← Pages précédentes';

  const pageInfo = document.createElement('span');
  pageInfo.className = 'pagination-info';

  const btnSuivantes = document.createElement('button');
  btnSuivantes.type = 'button';
  btnSuivantes.className = 'pagination-btn';
  btnSuivantes.textContent = 'Pages suivantes →';

  // Articles affichés : ceux du média choisi, dans l'ordre du tri (date de l'article, ou média A → Z)
  function articlesAffiches() {
    let liste = mediaChoisi ? articles.filter(a => nomMedia(a) === mediaChoisi) : articles.slice();
    if (trier === 'media') {
      liste = liste.sort((a, b) => (nomMedia(a) === SANS_MEDIA) - (nomMedia(b) === SANS_MEDIA)
        || comparerNoms(nomMedia(a), nomMedia(b)));
    }
    return liste;
  }

  // Médias des articles du panneau, avec leur nombre (pour le menu Média)
  function mediasDuPanneau() {
    const medias = new Map();
    articles.forEach(a => { const nom = nomMedia(a); medias.set(nom, (medias.get(nom) || 0) + 1); });
    return medias;
  }

  function afficherPage(page) {
    const affiches = articlesAffiches();
    totalPages = Math.max(1, Math.ceil(affiches.length / articlesPerPage));
    currentPage = Math.max(1, Math.min(page, totalPages));
    grille.replaceChildren();
    const start = (currentPage - 1) * articlesPerPage;
    affiches.slice(start, start + articlesPerPage).forEach(article => {
      const carte = carteArticle(article, adresseArticle(article));
      carte.dataset.url = article.url;
      carte.classList.toggle('choisie', choisis.has(article.url));
      grille.appendChild(carte);
    });

    pageInfo.textContent = `Page ${currentPage} / ${totalPages}`;
    btnPrecedentes.disabled = currentPage === 1;
    btnSuivantes.disabled = currentPage === totalPages;
    majGalerie();
    updateCartesFavorites();   // bordure et reflet des cartes déjà en favori
    afficherBandeau();
    if (openPopover === container) majAdresse(container.ancre());
  }
  container.afficherPage = afficherPage;

  // Fermeture du panneau (masquerPanneau) : le mode Sélectionner, la sélection et la saisie en cours s'arrêtent.
  // Pas d'afficherPage ici : le panneau n'est plus affiché, et l'adresse ne doit pas changer.
  container.reinitialiser = () => {
    selection = false;
    choisis.clear();
    grille.querySelectorAll('a.carte.choisie').forEach(c => c.classList.remove('choisie'));
    afficherBandeau();
  };

  // Ajoute (ou retire) des étiquettes aux articles sélectionnés. Un article sans favori en reçoit un (même forme
  // que le ♡) ; sa clé est son lien d'origine, absent des données du panneau : il se lit dans l'index des articles.
  function appliquerEtiquettes(texte, retirer) {
    const noms = nomsSaisis(texte);
    if (!noms.length || choisis.size === 0) return Promise.resolve();
    if (!retirer) creerEtiquettes(noms);
    const urls = [...choisis];
    // Index des articles (chargé une fois par la recherche, accueil_recherche.js) : il donne le lien d'origine
    return chargerIndexArticles().then(liste => {
      const index = new Map(liste.map(a => [a.url, a]));
      const favorites = getFavorites();
      urls.forEach(url => {
        const a = index.get(url);
        if (!a || !a.link) return;
        let data = favorites[a.link];
        if (!retirer) {
          if (!data) data = favorites[a.link] = favoriDepuisArticle(a);
          const liste = etiquettesDe(data);
          noms.forEach(nom => { if (!liste.some(e => memeNom(e, nom))) liste.push(nom); });
          data.etiquettes = liste.slice(0, ETIQUETTES_PAR_FAVORI);
        } else if (data) {
          const liste = etiquettesDe(data).filter(e => !noms.some(n => memeNom(e, n)));
          if (liste.length) data.etiquettes = liste; else delete data.etiquettes;
        }
      });
      saveFavorites(favorites);
    }).catch(err => console.error('Étiquettes non appliquées :', err));
  }

  // Bandeau : Sélectionner, puis (en mode sélection) Tout sélectionner, Appliquer / Retirer une étiquette, Terminé.
  // Hors mode : + Créer une étiquette, Trier, Média, puis les outils qui agissent sur toute la liste des favoris :
  // ils renvoient à la page « Mes favoris » (PAGE_FAVORIS).
  function afficherBandeau() {
    bandeau.replaceChildren();
    panneau.classList.toggle('selection-articles', selection);
    const affiches = articlesAffiches();
    const bouton = (texte, action, libelle, quand) => {
      const b = outilBandeau(texte, action, libelle);
      b.dataset.action = action;
      b.addEventListener('click', quand);
      return b;
    };
    if (selection) {
      const n = choisis.size;
      const compte = document.createElement('span');
      compte.className = 'bandeau-texte';
      compte.setAttribute('aria-live', 'polite');
      compte.textContent = n ? `${n} article${n > 1 ? 's' : ''} sélectionné${n > 1 ? 's' : ''}` : 'Clique sur des articles pour les sélectionner';
      const tout = bouton('Tout sélectionner', 'tout-selectionner', 'Sélectionner tous les articles affichés', () => {
        affiches.forEach(a => choisis.add(a.url));
        afficherPage(currentPage);
      });
      tout.disabled = affiches.length === 0 || affiches.every(a => choisis.has(a.url));
      const vider = bouton('Tout désélectionner', 'tout-deselectionner', 'Retirer tous les articles de la sélection', () => {
        choisis.clear();
        afficherPage(currentPage);
      });
      vider.disabled = n === 0;
      const saisie = (texte, action, retirer) => bouton(texte, action, '', (e) => {
        saisirEtiquette(e.currentTarget, {
          libelle: retirer ? 'Étiquette à retirer des articles sélectionnés' : 'Étiquette à ajouter aux articles sélectionnés',
          ancre: bandeau,
          valider: (t) => appliquerEtiquettes(t, retirer).then(() => afficherBandeau()),
          annuler: () => afficherBandeau(),
        });
      });
      const appliquer = saisie('Appliquer une étiquette', 'appliquer-etiquette', false);
      const retirerEtiq = saisie('Retirer une étiquette', 'retirer-etiquette', true);
      appliquer.disabled = retirerEtiq.disabled = n === 0;
      const terminer = bouton('Terminé', 'selectionner', '', () => {
        selection = false;
        choisis.clear();
        afficherPage(currentPage);
      });
      bandeau.append(compte, tout, vider, appliquer, retirerEtiq, terminer);
      return;
    }
    const selectionner = bouton('Sélectionner', 'selectionner', 'Choisir des articles pour leur appliquer une étiquette', () => {
      selection = true;
      afficherPage(currentPage);
    });
    selectionner.disabled = articles.length === 0;
    const creer = bouton('+ Créer une étiquette', 'creer', '', (e) => {
      saisirEtiquette(e.currentTarget, {
        libelle: 'Nom de la nouvelle étiquette',
        valider: (t) => { creerEtiquettes(nomsSaisis(t)); afficherBandeau(); },
        annuler: () => afficherBandeau(),
      });
    });
    const medias = mediasDuPanneau();
    const choixTriPanneau = menuBandeau(panneau.id + '-tri', 'Trier',
      [['date', 'date de l\'article'], ['media', 'par média']], trier,
      (v) => { trier = v; }, () => afficherPage(1));
    const choixMediaPanneau = menuBandeau(panneau.id + '-media', 'Média', optionsMedia(medias, SANS_MEDIA),
      mediaChoisi, (v) => { mediaChoisi = v; }, () => afficherPage(1));
    choixMediaPanneau.querySelector('select').disabled = medias.size === 0;
    const versFavoris = (texte, libelle) => {
      const a = document.createElement('a');
      a.className = 'etiquette-outil';
      a.href = PAGE_FAVORIS;
      a.textContent = texte;
      a.title = libelle;
      return a;
    };
    const outilsFavoris = [
      versFavoris('Ranger', 'Ranger les étiquettes (sur la page Mes favoris)'),
      versFavoris('✎ Modifier une étiquette', 'Modifier le nom, la couleur ou supprimer une étiquette (sur la page Mes favoris)'),
      versFavoris('Télécharger mes favoris', 'Télécharger mes favoris (sur la page Mes favoris)'),
      versFavoris('Charger des favoris', 'Charger des favoris (sur la page Mes favoris)'),
      versFavoris('Effacer tous les favoris', 'Effacer tous les favoris (sur la page Mes favoris)'),
    ];
    // Télécharger, Charger, Effacer : un groupe aligné à droite (comme dans « Mes favoris », .bandeau-fichiers)
    const fichiers = document.createElement('span');
    fichiers.className = 'bandeau-fichiers';
    fichiers.append(...outilsFavoris.slice(2));
    bandeau.append(selectionner, creer, choixTriPanneau, choixMediaPanneau, ...outilsFavoris.slice(0, 2), fichiers);
  }

  btnPrecedentes.addEventListener('click', () => afficherPage(currentPage - 1));
  btnSuivantes.addEventListener('click', () => afficherPage(currentPage + 1));

  paginationContainer.appendChild(btnPrecedentes);
  paginationContainer.appendChild(pageInfo);
  paginationContainer.appendChild(btnSuivantes);
  panneau.appendChild(paginationContainer);

  afficherPage(1);
}

// Panneau des articles d'une source
function createSourcePanel(sourceKey, sourceName) {
  creerPanneauArticles({
    id: idPanneau('source-', sourceKey), titre: sourceName, cle: sourceKey,
    articles: window.sourcesData[sourceKey] || [],
    ancre: page => 'source=' + encodeURIComponent(sourceKey) + '&p=' + page,
    galerie: false
  });
  poserBoutonSource(sourceKey, sourceName);   // « ＋ Mon KiosKe » (mon_kioske.js)
}

// Panneau des articles d'une catégorie, toutes sources mélangées, avec sa galerie
function createCategoryPanel(categoryName) {
  creerPanneauArticles({
    id: idPanneau('cat-', categoryName), titre: categoryName, cle: categoryName,
    articles: (window.categoriesData[categoryName] || []).filter(article => sourceDansMonKioske(article.source)),
    ancre: page => 'cat=' + encodeURIComponent(categoryName) + '&p=' + page,
    galerie: !!window.galeriePanneau
  });
}

// Crée un panneau de résultats de recherche
function createSearchResultsPanel() {
  if (document.getElementById('container-search-results')) return;
  const container = document.createElement('div');
  container.id = 'container-search-results';
  container.className = 'categorie-container';
  container.hidden = true;
  const backdrop = document.createElement('div');
  backdrop.className = 'categorie-backdrop';
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closePopover(); });
  const panneau = document.createElement('div');
  panneau.id = 'search-results-panneau';
  panneau.className = 'categorie-panneau';
  const fermer = document.createElement('button');
  fermer.type = 'button';
  fermer.className = 'categorie-fermer';
  fermer.setAttribute('data-article-id', 'search-results');
  fermer.setAttribute('aria-label', 'Fermer');
  fermer.textContent = '×';
  const titre = document.createElement('h2');
  titre.innerHTML = 'Résultats <span class="compte">(0)</span>';
  const grille = document.createElement('div');
  grille.className = 'grille';
  grille.id = 'search-results-grille';
  panneau.appendChild(fermer);
  panneau.appendChild(titre);
  panneau.appendChild(grille);
  container.appendChild(backdrop);
  container.appendChild(panneau);
  document.body.appendChild(container);
  // Attacher le listener au bouton fermer
  fermer.addEventListener('click', () => closePopover());
}

// Gestion des tags cliquables (sources)
document.querySelectorAll('.nuage .tag').forEach(tag => {
  tag.addEventListener('click', (e) => {
    const sourceKey = tag.getAttribute('data-source-key');
    const sourceName = tag.getAttribute('data-source-name');
    if (sourceKey && sourceName) {
      avecDonneesAccueil(() => {   // donnees_accueil.js : articles chargés au premier panneau ouvert
        createSourcePanel(sourceKey, sourceName);
        showPopover(idPanneau('source-', sourceKey));
      });
    }
  });
});

// Gestion des titres cliquables (panneaux et catégories) pour ouvrir les panneaux
document.querySelectorAll('.titre-panneau').forEach(titre => {
  titre.addEventListener('click', (e) => {
    e.preventDefault();
    const categoryName = titre.getAttribute('data-category-name');
    if (categoryName) {
      avecDonneesAccueil(() => {
        createCategoryPanel(categoryName);
        showPopover(idPanneau('cat-', categoryName));
      });
    }
  });
});

