// Flux personnalisé : la personne choisit les sources qu'elle veut voir dans « Mon KiosKe » (panneau « Choisir mes
// sources »). Le choix reste dans le navigateur. Sans choix enregistré, tout est affiché. L'Accueil n'est pas filtré
// (VUE_MON_KIOSKE, barre.js). Ce fichier filtre aussi Mon KiosKe d'après ce choix, et annonce les sources ajoutées au site depuis la dernière
// visite (bandeau, cloche, notification système : notifications.js).
//
// Données gardées (localStorage) :
//   kioske_flux_personnalise   { clé de source: true } : les sources cochées
//   kioske_flux_connus         [clés] : les sources présentes au dernier enregistrement du choix
//   kioske_flux_annonces       [clés] : sources nouvelles dont le bandeau a été fermé
//   kioske_flux_notifiees      [clés] : sources nouvelles qui ont déjà eu leur notification système
//   kioske_flux_activees_auto  [clés] : sources nouvelles déjà cochées d'office (une seule fois)
// Outils du même bundle : lireJsonLocal (accueil_personnalisation.js), lireTableau et ecrireTableau (notifications.js).

const CUSTOM_FLUX_KEY = 'kioske_flux_personnalise';

// Le choix enregistré. Stockage bloqué ou JSON abîmé : aucun choix (tout est affiché).
function getCustomFluxSources() {
  const choix = lireJsonLocal(CUSTOM_FLUX_KEY, {});
  return choix && typeof choix === 'object' ? choix : {};
}

// Y a-t-il un choix enregistré ? (Au moins une source cochée.)
function isFluxPersonnalise() {
  return Object.keys(getCustomFluxSources()).length > 0;
}

// Clés des sources affichées sur l'accueil (un bouton par source dans les nuages des catégories), sans doublon
function clesDesSourcesAffichees() {
  return [...new Set([...document.querySelectorAll('.nuage .tag')].map(tag => tag.getAttribute('data-source-key')))];
}

// Coche ou décoche une source dans le choix `choix` (modifié sur place). Une source décochée est retirée plutôt
// que gardée à false : le choix ne garde que les sources voulues.
function cocherSource(choix, cle, cochee) {
  if (cochee) choix[cle] = true;
  else delete choix[cle];
}

// Enregistre le choix, avec la liste des sources présentes à ce moment (kioske_flux_connus : voir sourceVisible),
// puis filtre l'accueil.
function saveCustomFluxSources(sources) {
  try {
    localStorage.setItem(CUSTOM_FLUX_KEY, JSON.stringify(sources));
    localStorage.setItem(SOURCES_CONNUES_KEY, JSON.stringify(clesDesSourcesAffichees()));
  } catch (e) {}
  avantFiltrageMonKioske();   // mon_kioske.js
  appliquerFiltreAccueil();
  remplirGaleriesMonKioske();
  if (typeof majCloche === 'function') majCloche();   // cloche des notifications (notifications.js)
}

// ----- Sources nouvelles -----------------------------------------------------------------------------------------

// Sources présentes au moment où le choix a été enregistré. Une source absente de cette liste est nouvelle :
// elle reste visible, au lieu d'être masquée comme une source décochée. Null si rien n'a été enregistré.
const SOURCES_CONNUES_KEY = 'kioske_flux_connus';

function getSourcesConnues() {
  const connues = lireJsonLocal(SOURCES_CONNUES_KEY, null);
  return Array.isArray(connues) ? connues : null;
}

// Visible si la source est cochée, ou si elle est nouvelle (absente du choix enregistré). Sans cette seconde
// règle, une source ajoutée au site après le choix serait masquée sans que la personne l'ait jamais vue.
function sourceVisible(customSources, sourceKey, connues) {
  return !!customSources[sourceKey] || (connues !== null && !connues.includes(sourceKey));
}

// Sources « nouvelles » dont le bandeau a été fermé par l'utilisateur (« Gérer » ou « OK »). Tant que le bandeau
// n'a pas été fermé, il revient à chaque visite : une personne qui quitte la page avant de le lire est prévenue
// au retour. Séparé de SOURCES_CONNUES_KEY : une source annoncée reste visible tant qu'elle n'est pas dans le choix.
const SOURCES_ANNONCEES_KEY = 'kioske_flux_annonces';
// Sources pour lesquelles la notification système a déjà été envoyée (une seule fois par source).
const SOURCES_NOTIFIEES_KEY = 'kioske_flux_notifiees';
// Sources nouvelles déjà cochées d'office : une source nouvelle est cochée une seule fois ; si la personne la
// décoche ensuite, elle reste décochée.
const SOURCES_ACTIVEES_AUTO_KEY = 'kioske_flux_activees_auto';

function getSourcesAnnoncees() {
  return lireTableau(SOURCES_ANNONCEES_KEY);
}

// Ajoute des clés à une liste gardée, sans doublon
function ajouterAuTableau(cleStockage, cles) {
  ecrireTableau(cleStockage, [...new Set([...lireTableau(cleStockage), ...cles])]);
}

// Sources présentes sur le site, absentes du choix enregistré et pas encore signalées : { cle, nom }.
// Rien sans choix enregistré : sans flux personnalisé, tout est déjà affiché, il n'y a rien à annoncer.
function nouvellesSources() {
  const connues = getSourcesConnues();
  if (connues === null || !isFluxPersonnalise()) return [];
  const dejaVues = new Set([...connues, ...getSourcesAnnoncees()]);
  const nouvelles = new Map();
  document.querySelectorAll('.nuage .tag').forEach(tag => {
    const cle = tag.getAttribute('data-source-key');
    if (!dejaVues.has(cle) && !nouvelles.has(cle)) {
      nouvelles.set(cle, { cle, nom: tag.getAttribute('data-source-name') || cle });
    }
  });
  return [...nouvelles.values()];
}

// Bandeau « nouveau flux ajouté » ; le bouton ouvre le panneau de personnalisation.
function afficherBandeauNouvellesSources(nouvelles) {
  if (document.getElementById('flux-nouveau')) return;
  const noms = nouvelles.map(source => source.nom);
  // Fermer le bandeau (« Gérer » ou « OK ») vaut lecture : ces sources ne seront plus annoncées.
  const fermer = () => {
    ajouterAuTableau(SOURCES_ANNONCEES_KEY, nouvelles.map(source => source.cle));
    bandeau.remove();
  };
  const bandeau = document.createElement('div');
  bandeau.id = 'flux-nouveau';
  bandeau.className = 'flux-nouveau';
  bandeau.setAttribute('role', 'status');   // annoncé par les lecteurs d'écran à son arrivée

  const texte = document.createElement('p');
  const pluriel = noms.length > 1;
  texte.textContent = (pluriel ? 'Nouveaux flux ajoutés : ' : 'Nouveau flux ajouté : ') + noms.join(', ')
    + (pluriel ? '. Ils sont activés' : '. Il est activé') + ' dans Mon KiosKe.';

  const actions = document.createElement('div');
  actions.className = 'flux-nouveau-actions';

  const gerer = document.createElement('button');
  gerer.type = 'button';
  gerer.className = 'panneau-bouton';
  gerer.textContent = '⚙️ Choisir mes sources';
  gerer.addEventListener('click', () => { fermer(); ouvrirPersonnalisation(); });

  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'panneau-bouton';
  ok.textContent = 'OK';
  ok.addEventListener('click', fermer);

  actions.append(gerer, ok);
  bandeau.append(texte, actions);
  document.body.appendChild(bandeau);
}

// Coche d'office les sources nouvelles qui ne l'ont jamais été (voir SOURCES_ACTIVEES_AUTO_KEY).
// Écrit le choix directement, sans saveCustomFluxSources : la liste des sources connues ne doit pas changer ici,
// sinon ces sources cesseraient d'être « nouvelles » avant que leur bandeau ait été fermé.
function activerNouvellesSourcesParDefaut(nouvelles) {
  const dejaActivees = lireTableau(SOURCES_ACTIVEES_AUTO_KEY);
  const aActiver = nouvelles.filter(source => !dejaActivees.includes(source.cle));
  if (aActiver.length === 0) return;
  const choix = getCustomFluxSources();
  aActiver.forEach(source => { choix[source.cle] = true; });
  try { localStorage.setItem(CUSTOM_FLUX_KEY, JSON.stringify(choix)); } catch (e) {}
  ajouterAuTableau(SOURCES_ACTIVEES_AUTO_KEY, aActiver.map(source => source.cle));
  appliquerFiltreAccueil();
}

// À chaque ouverture de l'accueil : sources nouvelles cochées d'office, bandeau pour celles pas encore fermées,
// notification dans la liste de la cloche, et notification système seulement pour celles qui n'en ont pas encore
// eu une.
function annoncerNouvellesSources() {
  const nouvelles = nouvellesSources();
  if (nouvelles.length === 0) return;
  activerNouvellesSourcesParDefaut(nouvelles);
  afficherBandeauNouvellesSources(nouvelles);
  // typeof : notifications.js peut manquer (page de test) ; le reste fonctionne sans lui
  if (typeof ajouterNotif === 'function') {   // liste de la cloche (notifications.js)
    nouvelles.forEach(source => ajouterNotif('flux:' + source.cle, 'flux', 'Nouveau flux ajouté', source.nom));
  }
  const dejaNotifiees = lireTableau(SOURCES_NOTIFIEES_KEY);
  const aNotifier = nouvelles.filter(source => !dejaNotifiees.includes(source.cle));
  if (aNotifier.length && typeof notifierNouvellesSources === 'function') {
    notifierNouvellesSources(aNotifier.map(source => source.nom));   // notifications.js
    ajouterAuTableau(SOURCES_NOTIFIEES_KEY, aNotifier.map(source => source.cle));
  }
}

// ----- Filtrer l'accueil -----------------------------------------------------------------------------------------
// On masque (style.display = 'none') plutôt que retirer : décocher puis recocher une source la fait revenir sans
// recharger la page.

// La grande galerie : ses cartes (celles de la page, puis celles chargées au défilement, galerie.js) sont
// affichées si leur source est cochée et leur catégorie n'est pas masquée. Plus de nombre maximal : la galerie
// parcourt toute la semaine. Appelée par accueil_personnalisation.js et galerie.js, avec la règle `estVisible`.
function filtrerGaleriePrincipale(estVisible) {
  const galerie = document.querySelector('.galerie-principale .galerie');
  if (!galerie) return;
  // Les copies du défilement infini (galerie.js) ne comptent pas : elles sont refaites après le tri
  galerie.querySelectorAll(':scope > .galerie-carte-wrapper:not(.galerie-copie)').forEach(carte => {
    carte.style.display = estVisible(carte) ? '' : 'none';
  });
  if (typeof rafraichirBoucleGalerie === 'function') rafraichirBoucleGalerie();
}

// Filtre l'accueil pour n'afficher que les sources choisies : boutons des sources, blocs des catégories, cartes
// des galeries. La grande galerie passe par appliquerMasquesAccueil (accueil_personnalisation.js), qui combine
// le choix des sources et les catégories masquées par l'œil 👁.
function appliquerFiltreAccueil() {
  filtrerAccueil(VUE_MON_KIOSKE ? getCustomFluxSources() : {});
  majMonKioske();   // mon_kioske.js
}

function filtrerAccueil(choix) {
  // Cartes de la grande galerie : traitées à part (voir filtrerGaleriePrincipale)
  const dansGrandeGalerie = carte => !!carte.closest('.galerie-principale');

  if (Object.keys(choix).length === 0) {
    // Pas de choix : tout est réaffiché
    document.querySelectorAll('.nuage .tag, .groupe, .sous-categorie').forEach(element => { element.style.display = ''; });
    // Les wrappers aussi : appliquerMasquesAccueil cache ceux de « Les + vus »
    document.querySelectorAll('.galerie-carte-wrapper, .galerie-carte').forEach(carte => {
      if (!dansGrandeGalerie(carte)) carte.style.display = '';
    });
    appliquerMasquesAccueil();
    return;
  }

  // Boutons des sources (les sources nouvelles restent visibles)
  const connues = getSourcesConnues();
  document.querySelectorAll('.nuage .tag').forEach(tag => {
    tag.style.display = sourceVisible(choix, tag.getAttribute('data-source-key'), connues) ? '' : 'none';
  });

  // Une catégorie ou un panneau dont aucune source n'est visible disparaît entier (titre et galerie compris)
  document.querySelectorAll('.groupe, .sous-categorie').forEach(groupe => {
    const auMoinsUne = [...groupe.querySelectorAll('.nuage .tag')].some(tag => tag.style.display !== 'none');
    groupe.style.display = auMoinsUne ? '' : 'none';
  });

  // Une carte est visible si sa source est cochée (ou nouvelle). Les cartes ne portent que le nom affiché de leur
  // source (data-source) : cleDeNomSource (accueil_personnalisation.js) retrouve sa clé.
  const sourceDeCarte = carte => {
    const cle = cleDeNomSource(carte.getAttribute('data-source'));
    return !!cle && sourceVisible(choix, cle, connues);
  };

  // Galerie des catégories et galerie « Les + vus » : chaque carte suit sa source
  document.querySelectorAll('.galerie-carte-wrapper, .galerie-carte[data-source]').forEach(carte => {
    if (dansGrandeGalerie(carte)) return;
    if (carte.getAttribute('data-source')) carte.style.display = sourceDeCarte(carte) ? '' : 'none';
  });

  // Grande galerie : les cartes des sources cochées, sans les catégories masquées
  appliquerMasquesAccueil(sourceDeCarte);
}

// ----- Panneau « Choisir mes sources » ------------------------------------------------------------------------

// Sources rangées par catégorie, dans l'ordre des métadonnées de la page : { catégorie: [{ key, name }] }.
// Les métadonnées (window.sourcesMetadata) sont dans l'accueil dès l'ouverture ; à défaut, les articles déjà
// chargés (window.sourcesData), mais sans leur catégorie : tout va alors dans « Autres ».
function sourcesParCategorie() {
  const parCategorie = {};
  const ajouter = (categorie, source) => { (parCategorie[categorie] = parCategorie[categorie] || []).push(source); };
  if (window.sourcesMetadata) {
    Object.entries(window.sourcesMetadata).forEach(([cle, meta]) => {
      ajouter(meta.category || 'Autres', { key: cle, name: meta.name || cle });
    });
  } else if (window.sourcesData) {
    Object.keys(window.sourcesData).forEach(cle => {
      const premier = window.sourcesData[cle][0];
      ajouter('Autres', { key: cle, name: (premier && premier.source) || cle });
    });
  }
  return parCategorie;
}

// Cases du panneau que la recherche ne cache pas
function casesVisibles(zone) {
  return [...zone.querySelectorAll('.custom-flux-checkbox')].filter(caseSource => !caseSource.closest('label').hidden);
}

// Coche ou décoche plusieurs cases : une seule écriture et un seul filtrage pour toutes
function cocherCases(cases, cochee) {
  const choix = getCustomFluxSources();
  cases.forEach(caseSource => {
    caseSource.checked = cochee;
    cocherSource(choix, caseSource.value, cochee);
  });
  saveCustomFluxSources(choix);
}

// Crée le panneau (refait à chaque ouverture : le choix a pu changer depuis, question de Mon KiosKe). Chaque case enregistre le choix
// tout de suite : pas de bouton « Enregistrer ».
function createCustomFluxPanel() {
  document.getElementById('container-custom-flux')?.remove();

  const container = document.createElement('div');
  container.id = 'container-custom-flux';
  container.className = 'categorie-container';
  container.hidden = true;

  const backdrop = document.createElement('div');
  backdrop.className = 'categorie-backdrop';
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closePopover(); });

  const panneau = document.createElement('div');
  panneau.id = 'custom-flux-panneau';
  panneau.className = 'categorie-panneau';

  const entete = document.createElement('div');
  entete.className = 'panneau-entete panneau-entete-ligne';
  const titre = document.createElement('h2');
  titre.textContent = '⚙️ Choisir mes sources';
  const fermer = document.createElement('button');
  fermer.type = 'button';
  fermer.className = 'categorie-fermer fermer-entete';
  fermer.setAttribute('aria-label', 'Fermer');
  fermer.textContent = '×';
  fermer.addEventListener('click', () => closePopover());
  entete.append(titre, fermer);
  panneau.appendChild(entete);

  const contenu = document.createElement('div');
  contenu.className = 'panneau-defilant';

  // Tout cocher / tout décocher : si toutes les cases sont cochées, tout est décoché ; sinon, tout est coché.
  // Le libellé annonce l'action suivante.
  const blocToutCocher = document.createElement('div');
  blocToutCocher.className = 'custom-flux-toggle-all';
  const toutCocher = document.createElement('button');
  toutCocher.type = 'button';
  toutCocher.className = 'panneau-bouton';
  toutCocher.textContent = '✓ Tout cocher';
  toutCocher.addEventListener('click', () => {
    // Avec une recherche en cours : seulement les sources trouvées
    const cases = casesVisibles(contenu);
    const toutesCochees = cases.every(caseSource => caseSource.checked);
    cocherCases(cases, !toutesCochees);
    toutCocher.textContent = toutesCochees ? '✓ Tout cocher' : '✗ Tout décocher';
  });
  // Recherche d'une source par son nom (majuscules et accents ignorés)
  const recherche = document.createElement('input');
  recherche.type = 'search';
  recherche.className = 'custom-flux-recherche';
  recherche.placeholder = 'Chercher une source…';
  recherche.setAttribute('aria-label', 'Chercher une source');
  const sansAccents = texte => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  recherche.addEventListener('input', () => {
    const cherche = sansAccents(recherche.value.trim());
    contenu.querySelectorAll('.custom-flux-checkbox-label').forEach(ligne => { ligne.hidden = !sansAccents(ligne.textContent).includes(cherche); });
    contenu.querySelectorAll('.custom-flux-category').forEach(bloc => { bloc.hidden = casesVisibles(bloc).length === 0; });
  });
  blocToutCocher.append(recherche, toutCocher);
  contenu.appendChild(blocToutCocher);

  // Une case par source, groupées par catégorie
  const choixEnregistre = getCustomFluxSources();
  Object.entries(sourcesParCategorie()).forEach(([categorie, sources]) => {
    const blocCategorie = document.createElement('div');
    blocCategorie.className = 'custom-flux-category';

    const titreCategorie = document.createElement('h3');
    titreCategorie.className = 'custom-flux-category-title';
    titreCategorie.textContent = categorie;
    // Toute la catégorie d'un coup : cochée, ou décochée si elle l'était déjà entière
    const touteLaCategorie = boutonMonKioske('Tout / rien', 'panneau-bouton', () => {
      const cases = casesVisibles(blocCategorie);
      cocherCases(cases, !cases.every(caseSource => caseSource.checked));
    });
    touteLaCategorie.setAttribute('aria-label', 'Tout cocher ou tout décocher : ' + categorie);
    const ligneTitre = document.createElement('div');
    ligneTitre.className = 'custom-flux-ligne-titre';
    ligneTitre.append(titreCategorie, touteLaCategorie);
    blocCategorie.appendChild(ligneTitre);

    const groupeCases = document.createElement('div');
    groupeCases.className = 'custom-flux-checkboxes-group';

    sources.forEach(({ key, name }) => {
      const ligne = document.createElement('label');
      ligne.className = 'custom-flux-checkbox-label';
      const caseSource = document.createElement('input');
      caseSource.type = 'checkbox';
      caseSource.value = key;
      caseSource.className = 'custom-flux-checkbox';
      caseSource.checked = !!choixEnregistre[key];
      caseSource.addEventListener('change', () => {
        // Choix relu à chaque clic : une autre case (ou « Tout cocher ») a pu le changer depuis l'ouverture
        const choix = getCustomFluxSources();
        cocherSource(choix, key, caseSource.checked);
        saveCustomFluxSources(choix);
      });
      const nom = document.createElement('span');
      nom.textContent = name;
      ligne.append(caseSource, nom);
      groupeCases.appendChild(ligne);
    });

    blocCategorie.appendChild(groupeCases);
    contenu.appendChild(blocCategorie);
  });

  // Boutons d'action
  const actions = document.createElement('div');
  actions.className = 'panneau-actions';

  const voir = document.createElement('button');
  voir.type = 'button';
  voir.textContent = '📰 Tous mes articles';
  voir.className = 'panneau-bouton';
  voir.addEventListener('click', () => {
    if (isFluxPersonnalise()) {
      openCustomFluxPanel();
      closePopover();
    } else {
      alert('Sélectionnez au moins une source');
    }
  });
  actions.appendChild(voir);

  // « Réinitialiser » seulement s'il y a un choix à effacer. Le rechargement remet toute la page dans son état
  // sans choix (plus simple que de défaire chaque masque).
  if (isFluxPersonnalise()) {
    const reinitialiser = document.createElement('button');
    reinitialiser.type = 'button';
    reinitialiser.textContent = '🔄 Réinitialiser';
    reinitialiser.className = 'panneau-bouton';
    reinitialiser.addEventListener('click', () => {
      if (confirm('Oublier les sources choisies ?')) {
        localStorage.removeItem(CUSTOM_FLUX_KEY);
        window.location.reload();
      }
    });
    actions.appendChild(reinitialiser);
  }

  panneau.append(contenu, actions);
  container.append(backdrop, panneau);
  document.body.appendChild(container);
}

// Les articles des sources cochées (`sourcesData` : articles par clé de source, donnees_accueil.js), du plus récent
// au plus ancien ; à date égale, l'ordre des sources est gardé (tri stable).
// La date d'un article est un texte « jj/mm/aaaa » (rendu.py). Elle est lue par horodatageArticle
// (accueil_favoris.js), jamais par new Date() : celui-ci lit ce format à l'américaine (« 01/02/2026 » = 2 janvier)
// ou pas du tout (« 30/11/2026 » = date invalide), et le panneau n'était alors pas trié (corrigé le 2026-11-30).
// Un article sans date lisible va à la fin.
function articlesDuFluxPersonnalise(choix, sourcesData) {
  const articles = [];
  Object.keys(choix).forEach(cle => {
    if (sourcesData[cle]) articles.push(...sourcesData[cle]);
  });
  return articles.sort((a, b) => ordreDesc(horodatageArticle(a), horodatageArticle(b)));
}

// Affiche le panneau « Tous mes articles » : les articles des sources cochées, dans un panneau d'articles
// comme ceux des sources (creerPanneauArticles, accueil_panneaux.js).
function openCustomFluxPanel() {
  const choix = getCustomFluxSources();
  if (Object.keys(choix).length === 0) {
    alert('Aucune source sélectionnée');
    return;
  }

  // Articles des panneaux pas encore chargés (donnees_accueil.js) : les charger, puis rouvrir
  if (!window.sourcesData) {
    avecDonneesAccueil(openCustomFluxPanel);
    return;
  }

  creerPanneauArticles({
    id: 'custom-flux-articles',
    titre: '📰 Tous mes articles',
    cle: 'custom-flux',
    articles: articlesDuFluxPersonnalise(choix, window.sourcesData),
    ancre: page => 'custom-flux&p=' + page,   // adresse de chaque page du panneau (#custom-flux&p=2…)
    galerie: true
  });
  showPopover('custom-flux-articles');
}

// Ouvre le panneau « Choisir mes sources ». Il n'agit que dans Mon KiosKe : ailleurs, on y renvoie, avec
// ?flux=personnaliser pour qu'il s'ouvre à l'arrivée (voir en bas du fichier).
function ouvrirPersonnalisation() {
  if (!VUE_MON_KIOSKE) {
    location.href = '/site/?flux=personnaliser';
    return;
  }
  createCustomFluxPanel();
  showPopover('custom-flux');
}

// ----- Démarrage -------------------------------------------------------------------------------------------------

// Démarrage à DOMContentLoaded, donc après tout le bundle : en defer, readyState vaut déjà « interactive »
// et les constantes de notifications.js (plus bas dans le même bundle) ne seraient pas encore définies.
function demarrerFluxPersonnalise() {
  demarrerMonKioske();   // mon_kioske.js
  ajouterBoutonsAccueil();
  appliquerFiltreAccueil();
  remplirGaleriesMonKioske();
  annoncerNouvellesSources();
}
if (document.readyState === 'complete') demarrerFluxPersonnalise();
else document.addEventListener('DOMContentLoaded', demarrerFluxPersonnalise);

// Lien « Choisir mes sources » venu d'une autre page (/site/?flux=personnaliser) : le panneau s'ouvre, et le
// paramètre est remplacé dans l'adresse par celui de Mon KiosKe (un rechargement ne le rouvre pas). En bas du fichier : le panneau a besoin de
// toutes les fonctions et constantes de ce script.
if (document.body.dataset.page === 'accueil' && new URLSearchParams(location.search).get('flux') === 'personnaliser') {
  history.replaceState(null, '', ADRESSE_MON_KIOSKE);
  ouvrirPersonnalisation();
}
