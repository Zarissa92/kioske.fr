// Étiquettes des favoris : stockage, règles et saisie, communs au panneau « Mes favoris » (accueil_favoris.js)
// et à la carte d'article (ouverte par-dessus la page, ou page d'article) : bouton 🏷 à côté de 📤.
// Le stockage des favoris est dans favoris.js (getFavorites, saveFavorites).
//
// Chaque favori garde ses étiquettes dans favorites[clé].etiquettes (liste de textes) : elles partent avec
// « Télécharger mes favoris » et reviennent avec « Charger des favoris ». La liste des étiquettes, dans l'ordre
// choisi, est à part dans kioske_etiquettes : une étiquette créée existe même sans favori, jusqu'à sa suppression.
// Une étiquette d'un favori qui n'y est pas encore (fichier importé) vient à la fin, par ordre alphabétique.
// « Tout remettre par défaut » (Paramètres) ne touche à rien de tout cela : ce sont des données, pas des réglages.
const CLE_ORDRE_ETIQUETTES = 'kioske_etiquettes';
const CLE_COULEURS_ETIQUETTES = 'kioske_couleurs_etiquettes';   // { nom: '#rrggbb' } : seulement les couleurs choisies
// Palette proposée pour une étiquette (sans choix : la couleur du thème, --color-fav-heart)
const PALETTE_ETIQUETTES = ['#7fe5ff', '#ffd0dd', '#b57bff', '#ff0054', '#ffb347', '#c6f35a', '#ffe066', '#ffffff'];
const ETIQUETTE_MAX = 30;             // caractères d'une étiquette
const ETIQUETTES_PAR_FAVORI = 12;

// Majuscules et accents ne comptent pas : « écologie » et « Écologie » sont la même étiquette
const comparerNoms = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' });
const memeNom = (a, b) => comparerNoms(a, b) === 0;

function nettoyerEtiquette(texte) {
  return String(texte ?? '').replace(/\s+/g, ' ').trim().slice(0, ETIQUETTE_MAX);
}

// Étiquettes d'un favori, nettoyées et sans doublon : un fichier importé peut contenir n'importe quoi
function etiquettesDe(data) {
  const resultat = [];
  (Array.isArray(data && data.etiquettes) ? data.etiquettes : []).forEach(e => {
    const nom = typeof e === 'string' ? nettoyerEtiquette(e) : '';
    if (nom && !resultat.some(x => memeNom(x, nom))) resultat.push(nom);
  });
  return resultat.slice(0, ETIQUETTES_PAR_FAVORI);
}

function lireOrdreEtiquettes() {
  try {
    const ordre = JSON.parse(localStorage.getItem(CLE_ORDRE_ETIQUETTES) || '[]');
    if (!Array.isArray(ordre)) return [];
    const resultat = [];
    ordre.forEach(e => {
      const nom = typeof e === 'string' ? nettoyerEtiquette(e) : '';
      if (nom && !resultat.some(x => memeNom(x, nom))) resultat.push(nom);
    });
    return resultat;
  } catch (e) {
    return [];
  }
}

function ecrireOrdreEtiquettes(ordre) {
  try { localStorage.setItem(CLE_ORDRE_ETIQUETTES, JSON.stringify(ordre)); } catch (e) {}
}

// Couleurs choisies, par nom d'étiquette. Une étiquette absente de la liste garde la couleur du thème.
function lireCouleurs() {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE_COULEURS_ETIQUETTES) || '{}');
    const couleurs = {};
    if (brut && typeof brut === 'object' && !Array.isArray(brut)) {
      Object.entries(brut).forEach(([nom, couleur]) => {
        const propre = nettoyerEtiquette(nom);
        if (propre && typeof couleur === 'string' && /^#[0-9a-f]{6}$/i.test(couleur)) couleurs[propre] = couleur.toLowerCase();
      });
    }
    return couleurs;
  } catch (e) {
    return {};
  }
}

function ecrireCouleurs(couleurs) {
  try { localStorage.setItem(CLE_COULEURS_ETIQUETTES, JSON.stringify(couleurs)); } catch (e) {}
}

function couleurDe(nom, couleurs = lireCouleurs()) {
  const cle = Object.keys(couleurs).find(e => memeNom(e, nom));
  return cle ? couleurs[cle] : null;
}

// Pose la couleur choisie sur une tuile (la tuile et ses enfants lisent --couleur-etiquette) ; sans couleur
// choisie, la tuile garde celle du thème.
function appliquerCouleur(tuile, nom, couleurs = lireCouleurs()) {
  const couleur = couleurDe(nom, couleurs);
  if (couleur) tuile.style.setProperty('--couleur-etiquette', couleur);
  else tuile.style.removeProperty('--couleur-etiquette');
  // Couleur choisie presque noire : sur le fond sombre des thèmes, la tuile n'aurait plus de contour visible
  // (style_favoris.css éclaircit alors sa bordure). Les couleurs des thèmes, elles, sont toujours vives.
  if (couleur && luminance(couleur) < SEUIL_COULEUR_SOMBRE) tuile.dataset.couleurSombre = '';
  else delete tuile.dataset.couleurSombre;
  return tuile;
}

// Luminance relative d'une couleur '#rrggbb' (définition du WCAG) : 0 pour le noir, 1 pour le blanc
const SEUIL_COULEUR_SOMBRE = 0.06;   // en dessous (gris foncé #454545 et plus sombre), contour éclairci
function luminance(couleur) {
  const canal = (debut) => {
    const valeur = parseInt(couleur.slice(debut, debut + 2), 16) / 255;
    return valeur <= 0.03928 ? valeur / 12.92 : ((valeur + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

// Sans doublon (majuscules et accents ne comptent pas), dans l'ordre
const sansDoublon = (noms) => noms.filter((nom, i) => noms.findIndex(x => memeNom(x, nom)) === i);

// Modifie une étiquette : nouveau nom (mêmes règles que la saisie) et couleur (null : couleur du thème).
// Le renommage suit partout : la liste, chaque favori qui la porte, la couleur. Un nom déjà pris par une autre
// étiquette est refusé (rien n'est fusionné en silence). Renvoie '' ou le message d'erreur à afficher.
function modifierEtiquette(ancien, nouveau, couleur) {
  const propre = nettoyerEtiquette(nouveau);
  if (!propre) return 'Donne un nom à l\'étiquette.';
  const liste = etiquettesRangees().liste;
  if (liste.some(e => memeNom(e, propre) && !memeNom(e, ancien))) return 'Une étiquette porte déjà ce nom.';
  const couleurs = lireCouleurs();
  Object.keys(couleurs).forEach(e => { if (memeNom(e, ancien)) delete couleurs[e]; });
  if (couleur) couleurs[propre] = couleur;
  ecrireCouleurs(couleurs);
  const favorites = getFavorites();
  Object.values(favorites).forEach(data => {
    if (!data || typeof data !== 'object' || !Array.isArray(data.etiquettes)) return;
    if (!etiquettesDe(data).some(e => memeNom(e, ancien))) return;
    data.etiquettes = sansDoublon(etiquettesDe(data).map(e => memeNom(e, ancien) ? propre : e));
  });
  ecrireOrdreEtiquettes(sansDoublon(liste.map(e => memeNom(e, ancien) ? propre : e)));
  saveFavorites(favorites);
  return '';
}

// Toutes les étiquettes, dans l'ordre choisi, avec le nombre de favoris de chacune (0 pour une étiquette créée
// et pas encore posée). canonique(nom) donne l'écriture gardée : celle de la liste, sinon la première vue.
function etiquettesRangees(favorites = getFavorites()) {
  const ordre = lireOrdreEtiquettes();
  const comptes = new Map(ordre.map(nom => [nom, 0]));
  const trouver = (nom) => [...comptes.keys()].find(e => memeNom(e, nom));
  Object.values(favorites).forEach(data => etiquettesDe(data).forEach(nom => {
    const c = trouver(nom) || nom;
    comptes.set(c, (comptes.get(c) || 0) + 1);
  }));
  const nouvelles = [...comptes.keys()].filter(nom => !ordre.includes(nom)).sort(comparerNoms);
  const liste = ordre.concat(nouvelles);
  return { liste, comptes, canonique: (nom) => liste.find(e => memeNom(e, nom)) || nom };
}

// Texte saisi : une ou plusieurs étiquettes séparées par des virgules. Une étiquette qui existe déjà avec
// d'autres majuscules ou accents prend l'écriture existante.
function nomsSaisis(texte) {
  const { canonique } = etiquettesRangees();
  const noms = [];
  String(texte).split(',').map(nettoyerEtiquette).filter(Boolean).map(canonique)
    .forEach(nom => { if (!noms.some(x => memeNom(x, nom))) noms.push(nom); });
  return noms;
}

// Ajoute des étiquettes à la liste (à la fin) : elles existent désormais, même sans favori
function creerEtiquettes(noms) {
  const liste = etiquettesRangees().liste;
  noms.forEach(nom => { if (!liste.some(e => memeNom(e, nom))) liste.push(nom); });
  ecrireOrdreEtiquettes(liste);
}

function modifierEtiquettesFavori(cle, modifier) {
  const favorites = getFavorites();
  const data = favorites[cle];
  if (!data || typeof data !== 'object') return;
  const etiquettes = modifier(etiquettesDe(data)).slice(0, ETIQUETTES_PAR_FAVORI);
  if (etiquettes.length) data.etiquettes = etiquettes;
  else delete data.etiquettes;
  saveFavorites(favorites);
}

function ajouterEtiquettes(cle, texte) {
  const noms = nomsSaisis(texte);
  if (!noms.length) return;
  creerEtiquettes(noms);
  modifierEtiquettesFavori(cle, liste => {
    noms.forEach(nom => { if (!liste.some(e => memeNom(e, nom))) liste.push(nom); });
    return liste;
  });
}

function retirerEtiquette(cle, nom) {
  modifierEtiquettesFavori(cle, liste => liste.filter(x => !memeNom(x, nom)));
}

// Supprime des étiquettes : de la liste et de tous les favoris (les favoris restent). Sans confirmation ici :
// elle est demandée avant, dans la page (« Supprimer … ? Oui / Non », accueil_favoris.js).
function supprimerEtiquettes(noms) {
  if (!noms.length) return false;
  const garder = (e) => !noms.some(nom => memeNom(e, nom));
  const favorites = getFavorites();
  Object.values(favorites).forEach(data => {
    if (!data || typeof data !== 'object' || !Array.isArray(data.etiquettes)) return;
    const reste = etiquettesDe(data).filter(garder);
    if (reste.length) data.etiquettes = reste;
    else delete data.etiquettes;
  });
  ecrireOrdreEtiquettes(etiquettesRangees(favorites).liste.filter(garder));
  saveFavorites(favorites);
  return true;
}

function boutonEtiquette(classe, texte, libelle, action, nom) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = classe;
  b.textContent = texte;
  if (libelle) { b.setAttribute('aria-label', libelle); b.title = libelle; }
  b.dataset.action = action;
  if (nom !== undefined) b.dataset.etiquette = nom;
  return b;
}

// Suggestions des champs de saisie (<datalist id="fav-etiquettes-liste">, panneaux_communs.html)
function remplirSuggestions(liste = etiquettesRangees().liste) {
  const suggestions = document.getElementById('fav-etiquettes-liste');
  if (!suggestions) return;
  suggestions.replaceChildren(...liste.map(nom => {
    const o = document.createElement('option');
    o.value = nom;
    return o;
  }));
}

// Remplace un bouton par un champ de saisie. Entrée ou sortie du champ : valider(texte) ; Échap : annuler().
// Échap ne remonte pas : il ne ferme ni le panneau ni la carte ouverte.
// ancre (facultatif) : élément où poser le menu des étiquettes existantes (style_favoris.css le place). Le menu
// s'ouvre avec le champ : chaque étiquette qui n'est pas dans exclure est une tuile ; un clic l'ajoute tout de
// suite. Le texte tapé filtre le menu (sans majuscules ni accents). Clavier : ↓ entre dans le menu, ↑ ↓ s'y
// déplacent, Échap annule.
function saisirEtiquette(bouton, { libelle, valider, annuler, ancre = null, exclure = [] }) {
  const champ = document.createElement('input');
  champ.type = 'text';
  champ.className = 'etiquette-saisie';
  champ.maxLength = 200;
  champ.setAttribute('aria-label', libelle + ' (plusieurs : séparées par des virgules)');
  champ.placeholder = 'étiquette…';
  champ.autocomplete = 'off';
  remplirSuggestions();

  const existantes = ancre ? etiquettesRangees().liste.filter(nom => !exclure.some(e => memeNom(e, nom))) : [];
  let menu = null;
  if (existantes.length) {
    menu = document.createElement('div');
    menu.className = 'etiquette-propositions';
    menu.id = 'etiquette-propositions';
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', 'Étiquettes existantes');
    const titre = document.createElement('p');
    titre.className = 'propositions-titre';
    titre.textContent = 'Étiquettes existantes';
    menu.appendChild(titre);
    const couleurs = lireCouleurs();
    existantes.forEach(nom => {
      const b = appliquerCouleur(document.createElement('button'), nom, couleurs);   // couleur choisie, sinon celle du thème
      b.type = 'button';
      b.className = 'etiquette-proposition';
      b.textContent = nom;
      b.dataset.etiquette = nom;
      b.addEventListener('mousedown', e => e.preventDefault());   // le champ garde le focus : pas de fermeture
      b.addEventListener('click', () => terminer(true, nom));
      menu.appendChild(b);
    });
    champ.setAttribute('aria-controls', menu.id);
  }
  const propositions = () => menu ? [...menu.querySelectorAll('.etiquette-proposition:not([hidden])')] : [];
  // Filtre : le dernier morceau tapé (après la dernière virgule)
  const filtrer = () => {
    if (!menu) return;
    const tape = nettoyerEtiquette(champ.value.split(',').pop()).toLocaleLowerCase('fr');
    const sansAccent = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
    menu.querySelectorAll('.etiquette-proposition').forEach(b => {
      b.hidden = !!tape && !sansAccent(b.dataset.etiquette.toLocaleLowerCase('fr')).includes(sansAccent(tape));
    });
    menu.hidden = propositions().length === 0;
  };

  let fini = false;
  function terminer(garder, nom) {
    if (fini) return;
    fini = true;
    menu?.remove();
    if (nom) valider(nom);
    else if (garder && champ.value.trim()) valider(champ.value);
    else annuler();
  }
  // Le focus quitte le champ et le menu : la saisie se termine (comme Entrée)
  const sortie = (e) => {
    const vers = e.relatedTarget;
    if (vers && (vers === champ || (menu && menu.contains(vers)))) return;
    setTimeout(() => {
      const actif = document.activeElement;
      if (actif === champ || (menu && menu.contains(actif))) return;
      terminer(true);
    }, 0);
  };
  champ.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); terminer(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminer(false); }
    else if (e.key === 'ArrowDown' && propositions().length) { e.preventDefault(); propositions()[0].focus(); }
  });
  champ.addEventListener('input', filtrer);
  champ.addEventListener('blur', sortie);
  if (menu) {
    menu.addEventListener('focusout', sortie);
    menu.addEventListener('keydown', e => {
      const liste = propositions(), i = liste.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminer(false); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); (liste[i + 1] || liste[i])?.focus(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); (i > 0 ? liste[i - 1] : champ).focus(); }
    });
  }
  bouton.replaceWith(champ);
  if (menu) ancre.appendChild(menu);
  champ.focus();
  return champ;
}

// ----- Sélecteur d'étiquettes d'un favori : 🏷 d'une carte d'article, « + » d'une carte de « Mes favoris ».
// Il s'ouvre contre le bouton qui l'appelle (au-dessus s'il y a la place, sinon en dessous ; sur toute la
// largeur sur téléphone). Un clic sur une étiquette l'ajoute ou la retire (✓), et le sélecteur reste ouvert :
// on en pose plusieurs d'un coup. Chaque changement est enregistré tout de suite : fermer (Terminé, ×, Échap,
// clic ailleurs) ne perd rien. Une étiquette n'est créée que par la ligne « ＋ Créer « … » », jamais en quittant
// le champ (avant, le texte tapé était créé à la sortie du champ : fautes de frappe et doublons).
// Choix de l'utilisatrice (2026-12-01) : « Fréquentes » puis toutes les étiquettes de A à Z.
// Accessibilité : motif « combobox » : le focus reste dans le champ, ↑ ↓ déplacent l'option active
// (aria-activedescendant), Entrée la coche ou la décoche ; une zone aria-live annonce chaque changement.
const SELECTEUR_FREQUENTES = 6;          // étiquettes du groupe « Fréquentes »
const SELECTEUR_SEUIL_FREQUENTES = 10;   // en dessous de ce nombre d'étiquettes, la liste A → Z suffit
const SELECTEUR_PETIT_ECRAN = '(max-width: 640px)';   // même seuil que le panneau d'article plein écran
let selecteurOuvert = null;              // un seul sélecteur à la fois : { cle, hote, element, fermer }

// Les étiquettes « Fréquentes » : les plus portées (au moins un favori), à égalité par ordre alphabétique
function etiquettesFrequentes(liste, comptes) {
  return liste.filter(nom => (comptes.get(nom) || 0) > 0)
    .sort((a, b) => (comptes.get(b) - comptes.get(a)) || comparerNoms(a, b))
    .slice(0, SELECTEUR_FREQUENTES);
}

// Option de la liste : coche (✓, décorative) et nom, dans la couleur de l'étiquette
function optionSelecteur(nom, choisie, bloquee, couleurs, numero) {
  const option = appliquerCouleur(document.createElement('div'), nom, couleurs);
  option.className = 'selecteur-option';
  option.id = 'selecteur-option-' + numero;
  option.setAttribute('role', 'option');
  option.setAttribute('aria-selected', String(choisie));
  if (bloquee) option.setAttribute('aria-disabled', 'true');
  option.dataset.etiquette = nom;
  const coche = document.createElement('span');
  coche.className = 'selecteur-coche';
  coche.setAttribute('aria-hidden', 'true');
  coche.textContent = choisie ? '✓' : '';
  const texte = document.createElement('span');
  texte.className = 'selecteur-nom';
  texte.textContent = nom;
  option.append(coche, texte);
  return option;
}

// Groupe titré de la liste (« Fréquentes », « Toutes (A → Z) »)
function groupeSelecteur(titre, id) {
  const groupe = document.createElement('div');
  groupe.className = 'selecteur-groupe';
  groupe.setAttribute('role', 'group');
  groupe.setAttribute('aria-labelledby', id);
  const legende = document.createElement('div');
  legende.className = 'selecteur-groupe-titre';
  legende.id = id;
  legende.setAttribute('role', 'presentation');
  legende.textContent = titre;
  groupe.appendChild(legende);
  return groupe;
}

// Ouvre le sélecteur des étiquettes du favori cle.
// hote : élément positionné, jamais refait pendant que le sélecteur est ouvert (le panneau de l'article,
//   #favoris), qui reçoit le sélecteur ; ancre() : le bouton qui l'a ouvert, relu à chaque placement (dans
//   « Mes favoris », la grille est refaite à chaque changement, et son « + » avec elle).
// avantAjout() : appelé avant la première étiquette posée (un article pas encore en favori y est ajouté).
// apresFermeture(rendreFocus) : rendreFocus est faux quand on a cliqué ailleurs (le focus va où l'on a cliqué).
function ouvrirSelecteurEtiquettes(cle, { hote, ancre, titre, avantAjout = () => {}, apresFermeture = () => {} }) {
  fermerSelecteurEtiquettes(false);
  const element = document.createElement('div');
  element.className = 'selecteur-etiquettes';
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', titre);

  const entete = document.createElement('div');
  entete.className = 'selecteur-entete';
  const intitule = document.createElement('span');
  intitule.className = 'selecteur-titre';
  intitule.textContent = titre;
  const compte = document.createElement('span');
  compte.className = 'selecteur-compte';
  const croix = boutonEtiquette('selecteur-fermer', '×', 'Fermer', 'fermer-selecteur');
  entete.append(intitule, compte, croix);

  const champ = document.createElement('input');
  champ.type = 'text';
  champ.className = 'selecteur-champ';
  champ.maxLength = 200;
  champ.placeholder = 'Chercher ou créer…';
  champ.autocomplete = 'off';
  champ.setAttribute('role', 'combobox');
  champ.setAttribute('aria-autocomplete', 'list');
  champ.setAttribute('aria-expanded', 'true');
  champ.setAttribute('aria-label', 'Chercher une étiquette ou en créer une (plusieurs : séparées par des virgules)');
  const liste = document.createElement('div');
  liste.className = 'selecteur-liste';
  liste.id = 'selecteur-liste';
  liste.setAttribute('role', 'listbox');
  liste.setAttribute('aria-multiselectable', 'true');
  liste.setAttribute('aria-label', 'Étiquettes');
  champ.setAttribute('aria-controls', liste.id);
  const message = document.createElement('p');
  message.className = 'selecteur-message';
  const pied = document.createElement('div');
  pied.className = 'selecteur-pied';
  pied.appendChild(boutonEtiquette('selecteur-terminer', 'Terminé', '', 'fermer-selecteur'));
  const annonce = document.createElement('p');
  annonce.className = 'sr-only';
  annonce.setAttribute('aria-live', 'polite');
  element.append(entete, champ, message, liste, pied, annonce);

  let active = null;   // { etiquette } ou { creer: true } : l'option active, retrouvée après chaque affichage
  const options = () => [...liste.querySelectorAll('[role="option"]')];
  const etiquettesDuFavori = () => etiquettesDe(getFavorites()[cle]);

  function activer(option) {
    options().forEach(o => o.classList.toggle('active', o === option));
    if (option) {
      champ.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView?.({ block: 'nearest' });   // absent de jsdom (tests)
      active = option.classList.contains('selecteur-creer') ? { creer: true } : { etiquette: option.dataset.etiquette };
    } else {
      champ.removeAttribute('aria-activedescendant');
      active = null;
    }
  }

  // Refait la liste depuis les favoris : appelé à l'ouverture, à chaque frappe et après chaque changement
  function afficher() {
    const { liste: toutes, comptes, canonique } = etiquettesRangees();
    const posees = etiquettesDuFavori().map(canonique);
    const pleine = posees.length >= ETIQUETTES_PAR_FAVORI;
    const estPosee = (nom) => posees.some(e => memeNom(e, nom));
    const couleurs = lireCouleurs();
    const tape = nettoyerEtiquette(champ.value.split(',').pop());
    const sansAccent = (t) => t.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const trouvees = toutes.filter(nom => !tape || sansAccent(nom).includes(sansAccent(tape))).sort(comparerNoms);
    let numero = 0;
    const option = (nom) => optionSelecteur(nom, estPosee(nom), pleine && !estPosee(nom), couleurs, numero++);

    compte.textContent = `${posees.length}/${ETIQUETTES_PAR_FAVORI}`;
    compte.title = `${posees.length} étiquette${posees.length > 1 ? 's' : ''} sur ${ETIQUETTES_PAR_FAVORI} possibles`;
    liste.replaceChildren();
    if (!tape && toutes.length >= SELECTEUR_SEUIL_FREQUENTES) {
      const frequentes = etiquettesFrequentes(toutes, comptes);
      if (frequentes.length) {
        const groupe = groupeSelecteur('Fréquentes', 'selecteur-frequentes');
        frequentes.forEach(nom => groupe.appendChild(option(nom)));
        liste.appendChild(groupe);
      }
    }
    if (trouvees.length) {
      const groupe = groupeSelecteur(tape ? 'Étiquettes trouvées' : 'Toutes (A → Z)', 'selecteur-toutes');
      trouvees.forEach(nom => groupe.appendChild(option(nom)));
      liste.appendChild(groupe);
    }
    // « Créer » : seulement pour un nom qui n'existe pas encore (majuscules et accents ne comptent pas)
    const nouveaux = nomsSaisis(champ.value).filter(nom => !toutes.some(e => memeNom(e, nom)));
    if (nouveaux.length && !pleine) {
      const creer = document.createElement('div');
      creer.className = 'selecteur-option selecteur-creer';
      creer.id = 'selecteur-option-' + numero++;
      creer.setAttribute('role', 'option');
      creer.setAttribute('aria-selected', 'false');
      creer.textContent = '＋ Créer ' + nouveaux.map(nom => `« ${nom} »`).join(', ');
      liste.appendChild(creer);
    }
    message.textContent = pleine ? `${ETIQUETTES_PAR_FAVORI} étiquettes au maximum : retire-en une pour en poser une autre.`
      : !toutes.length && !tape ? 'Aucune étiquette pour l\'instant : tape un nom pour la créer.'
      : tape && !trouvees.length && !nouveaux.length ? 'Aucune étiquette ne correspond.' : '';
    message.hidden = !message.textContent;
    liste.hidden = !liste.children.length;
    champ.setAttribute('aria-expanded', String(!liste.hidden));

    // L'option active reste la même après un changement ; en cours de frappe, la première trouvée
    const retrouvee = active && options().find(o => active.creer ? o.classList.contains('selecteur-creer') : o.dataset.etiquette === active.etiquette);
    activer(retrouvee || (tape ? options()[0] : null) || null);
    // La hauteur change avec la liste : placé au-dessus du bouton, le sélecteur doit rester collé à lui
    if (element.isConnected) placer();
  }

  // Coche ou décoche une option, ou crée les étiquettes tapées. Le champ se vide ensuite : on enchaîne.
  function choisir(option) {
    if (!option || option.getAttribute('aria-disabled') === 'true') {
      if (option) annonce.textContent = message.textContent;
      return;
    }
    if (option.classList.contains('selecteur-creer')) {
      const noms = nomsSaisis(champ.value);
      if (!getFavorites()[cle]) avantAjout();
      ajouterEtiquettes(cle, champ.value);
      annonce.textContent = `${noms.join(', ')} : créée${noms.length > 1 ? 's' : ''} et ajoutée${noms.length > 1 ? 's' : ''}`;
      active = null;
    } else {
      const nom = option.dataset.etiquette;
      if (option.getAttribute('aria-selected') === 'true') {
        retirerEtiquette(cle, nom);
        annonce.textContent = `${nom} : retirée`;
      } else {
        if (!getFavorites()[cle]) avantAjout();
        ajouterEtiquettes(cle, nom);
        annonce.textContent = `${nom} : ajoutée`;
      }
    }
    if (champ.value) { champ.value = ''; active = null; }
    afficher();
    champ.focus();
  }

  // Placement contre le bouton, dans l'hôte : au-dessus si la place visible y est la plus grande, sinon en
  // dessous ; la hauteur tient dans la partie visible (l'hôte « Mes favoris » peut être plus haut que l'écran).
  // Tout passe par top et left : dans un hôte qui défile, bottom se compterait depuis le bas de sa partie
  // visible au départ, pas depuis le contenu (d'où scrollTop) ; clientTop et clientLeft : la position se compte
  // depuis l'intérieur de la bordure de l'hôte.
  function placer() {
    const bouton = ancre();
    if (!bouton || !bouton.isConnected) return;
    const cadre = hote.getBoundingClientRect(), repere = bouton.getBoundingClientRect();
    const ecart = 8;
    const visibleHaut = Math.max(cadre.top, 0), visibleBas = Math.min(cadre.bottom, window.innerHeight);
    const placeDessus = repere.top - visibleHaut, placeDessous = visibleBas - repere.bottom;
    const dessus = placeDessus >= placeDessous;
    element.style.maxHeight = Math.max(160, (dessus ? placeDessus : placeDessous) - 2 * ecart) + 'px';
    if (window.matchMedia?.(SELECTEUR_PETIT_ECRAN).matches) {
      // Téléphone : toute la largeur de l'hôte, comme une feuille qui monte du bas
      element.style.left = element.style.right = ecart + 'px';
      element.style.width = 'auto';
    } else {
      element.style.right = 'auto';
      element.style.width = '';
      const largeur = element.offsetWidth;
      const centre = repere.left + repere.width / 2 - cadre.left - hote.clientLeft + hote.scrollLeft;
      const maximum = Math.max(ecart, hote.clientWidth - largeur - ecart);
      element.style.left = Math.min(Math.max(centre - largeur / 2, ecart), maximum) + 'px';
    }
    // La hauteur se mesure après la largeur (le texte des options passe à la ligne selon la largeur)
    const origine = hote.scrollTop - cadre.top - hote.clientTop;
    element.style.top = (dessus ? repere.top + origine - element.offsetHeight - ecart : repere.bottom + origine + ecart) + 'px';
  }

  // Fermeture : rien à enregistrer (chaque changement l'est déjà) ; le texte tapé non créé est abandonné
  function fermer(rendreFocus = true) {
    if (selecteurOuvert?.element !== element) return;
    selecteurOuvert = null;
    element.remove();
    document.removeEventListener('pointerdown', clicAilleurs, true);
    document.removeEventListener('kioske-favoris', afficher);
    window.removeEventListener('resize', placer);
    apresFermeture(rendreFocus);
  }
  // Un clic hors du sélecteur le ferme, sauf sur son bouton : le clic du bouton le referme lui-même
  function clicAilleurs(e) {
    if (element.contains(e.target) || ancre()?.contains(e.target)) return;
    fermer(false);
  }

  champ.addEventListener('input', () => { active = null; afficher(); });
  champ.addEventListener('keydown', e => {
    const lesOptions = options(), position = lesOptions.findIndex(o => o.classList.contains('active'));
    if (e.key === 'ArrowDown' && lesOptions.length) { e.preventDefault(); activer(lesOptions[Math.min(position + 1, lesOptions.length - 1)]); }
    else if (e.key === 'ArrowUp' && lesOptions.length) { e.preventDefault(); activer(lesOptions[Math.max(position - 1, 0)]); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      // Sans option active : le nom tapé, s'il existe exactement, sinon la ligne « Créer »
      const tape = nettoyerEtiquette(champ.value.split(',').pop());
      choisir(lesOptions[position] || lesOptions.find(o => tape && o.dataset.etiquette && memeNom(o.dataset.etiquette, tape))
        || lesOptions.find(o => o.classList.contains('selecteur-creer')));
    }
  });
  // Échap ferme le sélecteur seulement : il ne remonte pas jusqu'à la carte ouverte ni au panneau
  element.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(true); }
  });
  // Un clic dans le sélecteur (hors champ et boutons) ne retire pas le focus du champ
  element.addEventListener('mousedown', e => { if (!e.target.closest('input, button')) e.preventDefault(); });
  liste.addEventListener('click', e => choisir(e.target.closest('[role="option"]')));
  element.addEventListener('click', e => { if (e.target.closest('[data-action="fermer-selecteur"]')) fermer(true); });
  // Le focus quitte le sélecteur (Tab) : il se ferme, sans rendre le focus (il est déjà ailleurs). Sauf vers son
  // bouton : le clic qui suit le referme lui-même (sinon il se fermerait ici, puis le clic le rouvrirait).
  element.addEventListener('focusout', e => {
    const vers = e.relatedTarget;
    if (vers && !element.contains(vers) && !ancre()?.contains(vers)) fermer(false);
  });

  selecteurOuvert = { cle, hote, element, fermer };
  hote.appendChild(element);
  afficher();   // le place aussi
  document.addEventListener('pointerdown', clicAilleurs, true);
  document.addEventListener('kioske-favoris', afficher);   // ♡ retiré, import… pendant que le sélecteur est ouvert
  window.addEventListener('resize', placer);
  champ.focus();
  return element;
}

function fermerSelecteurEtiquettes(rendreFocus = true) {
  selecteurOuvert?.fermer(rendreFocus);
}

// Sélecteur ouvert pour ce favori dans cet hôte (un second clic sur son bouton le referme)
const selecteurOuvertPour = (cle, hote) => !!selecteurOuvert && selecteurOuvert.cle === cle && selecteurOuvert.hote === hote;

// ----- Carte d'article (ouverte ou page d'article). Bouton 🏷 dans la barre du bas, à côté de 📤, même style que
// ♡ et 📤 : il ouvre le sélecteur ; un article qui n'est pas en favori n'est ajouté aux favoris (comme un clic
// sur ♡) qu'une fois une étiquette posée.
// Les étiquettes d'un article sont une colonne dans le coin en haut à droite du panneau de l'article
// (et non dans la barre des boutons, qui est collante) : la zone est posée dans le panneau.
function panneauDe(nav) {
  return nav.closest('.panel-article') || nav;
}

function zoneEtiquettesArticle(nav, cle, favorites, canonique) {
  if (!nav.querySelector(':scope > .etiquette-btn')) {
    const bouton = boutonEtiquette('etiquette-btn', '🏷️', 'Étiquettes de cet article', 'saisir-article');
    bouton.setAttribute('aria-haspopup', 'dialog');
    const partage = nav.querySelector(':scope > .share-btn');
    if (partage) partage.after(bouton);
    else nav.querySelector(':scope > .fav-heart')?.after(bouton);
  }
  let zone = panneauDe(nav).querySelector(':scope > .etiquettes-article');
  if (!zone) {
    zone = document.createElement('div');
    zone.className = 'etiquettes etiquettes-article';
    zone.setAttribute('role', 'group');
    zone.setAttribute('aria-label', 'Étiquettes de cet article');
    panneauDe(nav).prepend(zone);
  }
  const etiquettes = etiquettesDe(favorites[cle]).map(canonique);
  zone.replaceChildren();
  zone.hidden = etiquettes.length === 0;
  const couleurs = lireCouleurs();
  etiquettes.forEach(nom => {
    const tuile = appliquerCouleur(document.createElement('span'), nom, couleurs);
    tuile.className = 'etiquette';
    const texte = document.createElement('span');
    texte.className = 'etiquette-texte';
    texte.textContent = nom;
    tuile.append(texte, boutonEtiquette('etiquette-retirer', '×', `Retirer l'étiquette « ${nom} » de cet article`, 'retirer-article', nom));
    zone.appendChild(tuile);
  });
  // 🏷 reste actif à 12 étiquettes : le sélecteur sert aussi à en retirer (il dit pourquoi on ne peut plus en poser)
  const bouton = nav.querySelector(':scope > .etiquette-btn');
  bouton.setAttribute('aria-expanded', String(selecteurOuvertPour(cle, panneauDe(nav))));
}

function rafraichirEtiquettesArticles() {
  const favorites = getFavorites();
  const { canonique } = etiquettesRangees(favorites);
  document.querySelectorAll('.panel-article .fav-heart[data-article-link]').forEach(coeur => {
    const nav = coeur.closest('.article-nav');
    if (nav) zoneEtiquettesArticle(nav, coeur.dataset.articleLink, favorites, canonique);
  });
}

document.addEventListener('click', e => {
  const bouton = e.target.closest('.article-nav button[data-action="saisir-article"], .etiquettes-article button[data-action]');
  if (!bouton) return;
  const hote = bouton.closest('.panel-article') || bouton.closest('.article-nav')?.parentElement;
  const nav = hote && hote.querySelector('.article-nav');
  const coeur = nav && nav.querySelector('.fav-heart[data-article-link]');
  if (!coeur) return;
  const cle = coeur.dataset.articleLink;
  const btn = () => nav.querySelector(':scope > .etiquette-btn');
  if (bouton.dataset.action === 'retirer-article') {
    retirerEtiquette(cle, bouton.dataset.etiquette);
    btn()?.focus();
  } else if (bouton.dataset.action === 'saisir-article') {
    // Le sélecteur est déjà ouvert : un second clic sur 🏷 le referme (comme Échap)
    if (selecteurOuvertPour(cle, panneauDe(nav))) { fermerSelecteurEtiquettes(true); return; }
    ouvrirSelecteurEtiquettes(cle, {
      hote: panneauDe(nav),
      ancre: btn,
      titre: 'Étiquettes de l\'article',
      avantAjout: () => coeur.click(),   // ♡ : ajoute aux favoris, avec son animation
      apresFermeture: (rendreFocus) => { rafraichirEtiquettesArticles(); if (rendreFocus) btn()?.focus(); },
    });
    rafraichirEtiquettesArticles();   // aria-expanded du bouton
  }
});

// Favoris modifiés (♡, étiquettes, import…) : saveFavorites (favoris.js) prévient, les cartes suivent
document.addEventListener('kioske-favoris', rafraichirEtiquettesArticles);
rafraichirEtiquettesArticles();   // page d'article ; la carte ouverte appelle la fonction à l'affichage

// ----- Bandeau d'outils : partagé par « Mes favoris » (accueil_favoris.js) et les panneaux (accueil_panneaux.js)
// Bouton d'outil du bandeau
function outilBandeau(texte, action, libelle = '') {
  return boutonEtiquette('etiquette-outil', texte, libelle, action);
}

// Menu déroulant du bandeau (Trier, Média). change(valeur) met à jour l'état, rafraichir() réaffiche.
function menuBandeau(id, texte, options, valeur, change, rafraichir) {
  const etiquette = document.createElement('label');
  etiquette.className = 'bandeau-tri';
  etiquette.append(texte + ' : ');
  const menu = document.createElement('select');
  menu.id = id;
  options.forEach(([v, t, desactivee]) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    if (desactivee) o.disabled = true;
    menu.appendChild(o);
  });
  menu.value = valeur;
  menu.addEventListener('change', () => {
    change(menu.value);
    rafraichir();
    document.getElementById(id)?.focus();
  });
  etiquette.appendChild(menu);
  return etiquette;
}

// Options du menu Média à partir des médias comptés (Map nom → nombre), « Sans média » à la fin
function optionsMedia(medias, sansMedia) {
  const noms = [...medias.keys()].sort((a, b) => (a === sansMedia) - (b === sansMedia) || comparerNoms(a, b));
  return [['', 'Tous les médias'], ...noms.map(nom => [nom, `${nom} (${medias.get(nom)})`])];
}
