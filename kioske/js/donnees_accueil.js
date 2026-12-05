// Données de l'accueil. Python les écrit en JSON dans <script type="application/json" id="kioske-donnees">
// (kioske/rendu.py) ; ce script les lit et les range là où le reste du code les attend.
// Les articles des panneaux (par source et par catégorie, plusieurs Mo) ne sont pas dans la page : ils sont
// dans un fichier à part (donnees_panneaux, /donnees-accueil.json), téléchargé au premier panneau ouvert.
// Tant qu'il n'est pas chargé, window.sourcesData et window.categoriesData valent null.
let promesseDonneesAccueil = null;
let adresseDonneesPanneaux = '';
// Listes complètes des galeries (semaine entière) et données de leurs cartes : fichier à part (donnees_galeries,
// /galeries.json, environ 300 Ko), lu par completerGalerie (galerie.js) au premier geste sur une galerie. Avant le
// 2026-11-30, elles étaient dans le fichier des panneaux : le premier geste téléchargeait 3 Mo. null tant que le
// fichier n'est pas chargé.
let promesseDonneesGaleries = null;
let adresseDonneesGaleries = '';
window.galeriesData = null;
// Identifiants des articles du top du jour (plus lus depuis minuit, clé « top_jour » des deux fichiers) : bouton
// « Récupérer » (mythiques.js). Vide tant qu'aucun des deux n'est chargé.
window.topJour = [];

(function () {
  const element = document.getElementById('kioske-donnees');
  if (!element) return;   // page sans données (texte) : rien à ranger
  const donnees = JSON.parse(element.textContent);
  window.sourcesMetadata = donnees.sources_metadata; // métadonnées des sources (nom, catégorie)
  window.galeriePanneau = donnees.galerie_panneau ?? 1; // afficher galeries dans panneaux (1 = oui, 0 = non)
  adresseDonneesPanneaux = donnees.donnees_panneaux || '';
  adresseDonneesGaleries = donnees.donnees_galeries || '';
  // Page sans fichier de panneaux (Menu, article, catégorie) : données vides, disponibles tout de suite
  window.sourcesData = adresseDonneesPanneaux ? null : (donnees.sources || {});
  window.categoriesData = adresseDonneesPanneaux ? null : (donnees.categories || {});
})();

// Les catégories du fichier ne recopient pas les articles : chaque entrée est une référence [rang de la source,
// rang de l'article dans cette source] (kioske/rendu.py). On la remplace par l'article lui-même (même objet que
// dans sources : rien n'est dupliqué en mémoire). Une entrée qui est déjà un article (ancien fichier gardé en
// cache) est prise telle quelle.
function categoriesDepuisReferences(sources, categories) {
  const listes = Object.values(sources);
  const resultat = {};
  Object.entries(categories).forEach(([nom, entrees]) => {
    resultat[nom] = entrees
      .map(e => (Array.isArray(e) ? (listes[e[0]] || [])[e[1]] : e))
      .filter(Boolean);
  });
  return resultat;
}

// Charge les articles des panneaux (une seule fois) ; la promesse se résout quand window.sourcesData et
// window.categoriesData sont remplis. En cas d'échec (réseau), elle est rejetée et un appel suivant réessaie.
function chargerDonneesAccueil() {
  if (window.sourcesData && window.categoriesData) return Promise.resolve();
  if (!promesseDonneesAccueil) {
    promesseDonneesAccueil = fetch(adresseDonneesPanneaux)
      .then(reponse => {
        if (!reponse.ok) throw new Error('données des panneaux : HTTP ' + reponse.status);
        return reponse.json();
      })
      .then(donnees => {
        const sources = donnees.sources || {};
        window.sourcesData = sources;
        window.categoriesData = categoriesDepuisReferences(sources, donnees.categories || {});
        window.topJour = Array.isArray(donnees.top_jour) ? donnees.top_jour : [];
      })
      .catch(erreur => {
        promesseDonneesAccueil = null;
        throw erreur;
      });
  }
  return promesseDonneesAccueil;
}

// Charge les listes des galeries (une seule fois) dans window.galeriesData. Même principe que chargerDonneesAccueil :
// en cas d'échec, la promesse est rejetée et un appel suivant réessaie.
function chargerDonneesGaleries() {
  if (window.galeriesData) return Promise.resolve();
  if (!adresseDonneesGaleries) return Promise.reject(new Error('page sans galeries à compléter'));
  if (!promesseDonneesGaleries) {
    promesseDonneesGaleries = fetch(adresseDonneesGaleries)
      .then(reponse => {
        if (!reponse.ok) throw new Error('données des galeries : HTTP ' + reponse.status);
        return reponse.json();
      })
      .then(donnees => {
        window.galeriesData = { listes: donnees.listes || {}, cartes: donnees.cartes || {} };
        if (Array.isArray(donnees.top_jour)) window.topJour = donnees.top_jour;
      })
      .catch(erreur => {
        promesseDonneesGaleries = null;
        throw erreur;
      });
  }
  return promesseDonneesGaleries;
}

// Lance action() une fois les données des panneaux chargées. Le curseur d'attente s'affiche pendant le
// téléchargement (premier panneau seulement) ; sans réseau, un message le dit au lieu d'un panneau vide.
function avecDonneesAccueil(action) {
  if (window.sourcesData && window.categoriesData) { action(); return; }
  document.documentElement.classList.add('chargement-donnees');
  chargerDonneesAccueil()
    .then(action, () => alert('Impossible de charger les articles : vérifie ta connexion, puis réessaie.'))
    .finally(() => document.documentElement.classList.remove('chargement-donnees'));
}
