// Notes des articles enregistrés : un texte personnel, en Markdown, attaché à un article. La clé est le lien d'origine,
// comme pour les favoris. Posées sur les cartes faites par boiteCarte (accueil_favoris.js) : Mes favoris, « Lus »,
// « Ma collection » et « Reprendre ». Une carte a un bouton « ＋ Note » (sans note) ou « 📝 Note » (avec), et la
// première ligne de la note sous son texte. Le bouton ouvre une fenêtre : la note affichée et « Modifier », ou le
// champ d'écriture.
// Données du navigateur seulement : jamais envoyées au site, jamais dans un lien partagé (favoris_partage.js ne lit
// que les favoris). Elles entrent dans la sauvegarde des favoris (champ « notes », accueil_favoris.js). Rangées à part
// des favoris, comme les mythiques : retirer le ♡ ne perd pas la note, qui revient avec le favori.

const CLE_NOTES = 'kioske_notes';
const CLE_BROUILLON_NOTE = 'kioske_note_brouillon';   // sessionStorage : texte en cours, gardé si la fenêtre se ferme
const NOTE_MAX = 5000;         // caractères par note : le localStorage du site tient en ~5 Mo, pour tout le reste aussi
const CLE_NOTE_MAX = 2000;     // longueur d'une clé (lien d'origine) acceptée depuis un fichier importé
const APERCU_MAX = 200;        // caractères de l'aperçu sur la carte (une ligne, coupée par le CSS de toute façon)

// ----- Stockage ------------------------------------------------------------------------------------------------

// Notes valables seulement : un fichier importé ou une valeur abîmée ne doit rien casser. Une note est
// { texte, cree, modifie } (dates en millisecondes, 0 si inconnues). La clé « __proto__ » est écartée : affectée à
// un objet ordinaire, elle changerait son prototype au lieu d'ajouter une note.
function nettoyerNotes(objet) {
  const propres = {};
  if (!objet || typeof objet !== 'object' || Array.isArray(objet)) return propres;
  const date = (valeur) => (typeof valeur === 'number' && isFinite(valeur) && valeur > 0 ? valeur : 0);
  Object.entries(objet).forEach(([cle, note]) => {
    if (!cle || cle === '__proto__' || cle.length > CLE_NOTE_MAX) return;
    if (!note || typeof note !== 'object' || typeof note.texte !== 'string') return;
    const texte = note.texte.slice(0, NOTE_MAX);
    if (!texte.trim()) return;
    propres[cle] = { texte, cree: date(note.cree), modifie: date(note.modifie) || date(note.cree) };
  });
  return propres;
}

function lireNotes() {
  try { return nettoyerNotes(JSON.parse(localStorage.getItem(CLE_NOTES) || '{}')); } catch (e) { return {}; }
}

// Écrit toutes les notes. Faux si le navigateur refuse (mémoire du site pleine, navigation privée stricte) : la
// fenêtre le dit, et le texte reste dans le champ et dans le brouillon.
function ecrireNotes(notes) {
  try {
    if (Object.keys(notes).length) localStorage.setItem(CLE_NOTES, JSON.stringify(notes));
    else localStorage.removeItem(CLE_NOTES);
    return true;
  } catch (e) {
    return false;
  }
}

// Note d'un article, ou null. hasOwnProperty : une clé comme « constructor » ne doit pas trouver la fonction
// héritée de tout objet.
function noteDe(cle, notes = lireNotes()) {
  return Object.prototype.hasOwnProperty.call(notes, cle) ? notes[cle] : null;
}

// Enregistre le texte de la note d'un article (un texte vide la supprime). Prévient la page (« kioske-notes ») :
// les cartes et le filtre de Mes favoris suivent. Renvoie faux si l'écriture a échoué.
function enregistrerNote(cle, texte) {
  const notes = lireNotes();
  const propre = String(texte || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').slice(0, NOTE_MAX);
  if (!propre.trim()) {
    delete notes[cle];
  } else {
    const maintenant = Date.now();
    notes[cle] = { texte: propre, cree: noteDe(cle, notes)?.cree || maintenant, modifie: maintenant };
  }
  if (!ecrireNotes(notes)) return false;
  document.dispatchEvent(new Event('kioske-notes'));
  return true;
}

const supprimerNote = (cle) => enregistrerNote(cle, '');

// Notes d'un fichier importé réunies avec celles d'ici : pour un article noté des deux côtés, la plus récemment
// modifiée l'emporte (une note d'ici plus récente n'est jamais écrasée par une vieille sauvegarde).
function fusionnerNotes(locales, importees) {
  const reunies = { ...locales };
  Object.entries(nettoyerNotes(importees)).forEach(([cle, note]) => {
    const locale = noteDe(cle, reunies);
    if (!locale || note.modifie > locale.modifie) reunies[cle] = note;
  });
  return reunies;
}

// ----- Markdown -------------------------------------------------------------------------------------------------
// Une note peut venir d'un fichier importé, donc d'ailleurs : son texte n'est JAMAIS interprété comme du HTML. Le
// rendu fabrique les éléments un par un (createElement, et du texte ajouté comme texte) : « <img onerror=…> » écrit
// dans une note s'affiche tel quel. Pas de bibliothèque (marked, DOMPurify : ~50 Ko à héberger) pour un petit
// sous-ensemble : paragraphes, retours à la ligne, **gras**, *italique*, `code`, listes - et 1., > citation,
// [texte](adresse). Un titre « # … » devient un paragraphe en gras, pas un vrai titre : il casserait l'ordre
// h1 > h2 > h3 de la page. Pas d'images : elles feraient demander un autre site à chaque affichage.

// Morceaux en ligne, dans cet ordre de priorité : code, gras, italique, lien. Le gras ne contient pas d'étoile
// (« **a *b* c** » reste simple) : pas de récursion sans fin, et pas de cas ambigu à trancher.
const MOTIF_EN_LIGNE = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\s][^*\n]*)\*|\[([^\]\n]+)\]\(([^()\s]+)\)/g;

// Lien d'une note : adresse http(s), ou chemin du site (cheminInterne, accueil_favoris.js). Toute autre adresse
// (javascript:, data:…) ne fait pas de lien : le texte reste tel qu'écrit. Un lien externe s'ouvre dans un autre
// onglet, sans accès à cette page (noopener) ni référent (noreferrer).
function lienDeNote(libelle, adresse) {
  const lien = document.createElement('a');
  const interne = cheminInterne(adresse);
  if (interne) {
    lien.href = interne;
  } else {
    if (!/^https?:\/\//i.test(adresse)) return null;
    try { lien.href = new URL(adresse).href; } catch (e) { return null; }
    lien.target = '_blank';
    lien.rel = 'noopener noreferrer';
  }
  lien.textContent = libelle;
  return lien;
}

// Ajoute à parent le texte d'une ligne, avec ses morceaux en ligne. Renvoie parent.
function ajouterEnLigne(parent, texte) {
  let position = 0;
  for (const morceau of texte.matchAll(MOTIF_EN_LIGNE)) {
    const [entier, code, gras, italique, libelle, adresse] = morceau;
    parent.append(texte.slice(position, morceau.index));
    if (code !== undefined) {
      const element = document.createElement('code');
      element.textContent = code;
      parent.append(element);
    } else if (gras !== undefined) {
      parent.append(ajouterEnLigne(document.createElement('strong'), gras));
    } else if (italique !== undefined) {
      parent.append(ajouterEnLigne(document.createElement('em'), italique));
    } else {
      parent.append(lienDeNote(libelle, adresse) || entier);
    }
    position = morceau.index + entier.length;
  }
  parent.append(texte.slice(position));
  return parent;
}

// Le texte d'une note rendu en éléments (DocumentFragment). Lecture ligne par ligne : une ligne vide ferme le bloc
// en cours ; des lignes qui se suivent restent dans le même paragraphe (retour à la ligne gardé), la même liste ou
// la même citation.
function rendreNote(texte) {
  const fragment = document.createDocumentFragment();
  let bloc = null;   // bloc en cours : { type: 'p' | 'ul' | 'ol' | 'blockquote', element }
  // Bloc du type demandé : celui en cours s'il a ce type, sinon un nouveau, ajouté au fragment
  const blocDe = (type, creer) => {
    if (bloc?.type !== type) {
      bloc = { type, element: creer() };
      fragment.append(bloc.element);
      return { element: bloc.element, nouveau: true };
    }
    return { element: bloc.element, nouveau: false };
  };
  const elementDe = (balise, classe) => () => {
    const element = document.createElement(balise);
    if (classe) element.className = classe;
    return element;
  };
  for (const ligne of String(texte || '').replace(/\r\n?/g, '\n').split('\n')) {
    let morceaux;
    if (!ligne.trim()) {
      bloc = null;
    } else if ((morceaux = ligne.match(/^\s{0,3}#{1,6}\s+(.*)$/))) {
      bloc = null;
      fragment.append(ajouterEnLigne(elementDe('p', 'note-titre')(), morceaux[1]));
    } else if ((morceaux = ligne.match(/^\s*[-*+]\s+(.*)$/))) {
      blocDe('ul', elementDe('ul')).element.append(ajouterEnLigne(document.createElement('li'), morceaux[1]));
    } else if ((morceaux = ligne.match(/^\s*(\d{1,9})[.)]\s+(.*)$/))) {
      const { element, nouveau } = blocDe('ol', elementDe('ol'));
      if (nouveau && Number(morceaux[1]) !== 1) element.start = Number(morceaux[1]);   // liste qui reprend à 3, par exemple
      element.append(ajouterEnLigne(document.createElement('li'), morceaux[2]));
    } else if ((morceaux = ligne.match(/^\s*>\s?(.*)$/))) {
      const { element, nouveau } = blocDe('blockquote', elementDe('blockquote'));
      if (!nouveau) element.append(document.createElement('br'));
      ajouterEnLigne(element, morceaux[1]);
    } else {
      const { element, nouveau } = blocDe('p', elementDe('p'));
      if (!nouveau) element.append(document.createElement('br'));
      ajouterEnLigne(element, ligne);
    }
  }
  return fragment;
}

// Première ligne écrite de la note, sans les signes du Markdown : l'aperçu de la carte, et la recherche de Mes favoris
// lit le texte entier par texteBrutNote.
function texteBrutNote(texte) {
  return String(texte || '')
    .replace(/\[([^\]\n]+)\]\([^()\s]+\)/g, '$1')          // [texte](adresse) → texte
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d{1,9}[.)])\s+/gm, '') // signes de début de ligne
    .replace(/\*\*|\*|`/g, '');
}
function apercuNote(texte) {
  const premiere = texteBrutNote(texte).split('\n').map(ligne => ligne.trim()).find(ligne => ligne) || '';
  return premiere.length > APERCU_MAX ? premiere.slice(0, APERCU_MAX) + '…' : premiere;
}

// « Modifiée le 04/12/2026 à 14 h 10 » (heure du navigateur)
function dateDeNote(millisecondes) {
  if (!millisecondes) return '';
  const date = new Date(millisecondes);
  const deux = (nombre) => String(nombre).padStart(2, '0');
  return `Modifiée le ${deux(date.getDate())}/${deux(date.getMonth() + 1)}/${date.getFullYear()} à ${date.getHours()} h ${deux(date.getMinutes())}`;
}

// ----- Sur les cartes ---------------------------------------------------------------------------------------------
// boiteCarte marque ses cartes (data-notes) et appelle poserNote. Les autres cartes .carte-fav (liste partagée
// reçue, favoris_partage.js) n'ont pas de note : ce sont les favoris de quelqu'un d'autre.

// Bouton et aperçu de la note d'une carte, créés ou mis à jour SUR PLACE : le bouton qui a le focus (après
// l'enregistrement, ou au clavier) n'est jamais remplacé, le focus ne saute pas.
function poserNote(boite, notes = lireNotes()) {
  const cle = boite.dataset.cle;
  const note = noteDe(cle, notes);
  const titre = boite.querySelector('.carte-titre')?.textContent || 'cet article';
  let bouton = boite.querySelector(':scope > .note-bouton');
  if (!bouton) {
    bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'note-bouton';
    bouton.setAttribute('aria-haspopup', 'dialog');
    boite.append(bouton);
  }
  // Carte refaite (grille de Mes favoris) pendant que sa fenêtre est ouverte : le nouveau bouton le dit aussi
  bouton.setAttribute('aria-expanded', String(noteOuverte?.cle === cle));
  // L'icône est décorative : le nom lu à voix haute est l'aria-label (action et titre de l'article)
  const icone = document.createElement('span');
  icone.setAttribute('aria-hidden', 'true');
  icone.textContent = note ? '📝' : '＋';
  bouton.replaceChildren(icone, ' Note');
  bouton.setAttribute('aria-label', (note ? 'Lire la note : ' : 'Ajouter une note : ') + titre);
  boite.classList.toggle('a-note', Boolean(note));

  let apercu = boite.querySelector(':scope > .note-apercu');
  if (!note) { apercu?.remove(); return; }
  if (!apercu) {
    apercu = document.createElement('p');
    apercu.className = 'note-apercu';
    const lien = boite.querySelector(':scope > a.carte');
    if (lien) lien.after(apercu); else boite.append(apercu);
  }
  apercu.textContent = apercuNote(note.texte);
}

// Toutes les cartes à notes de la page, après un changement de note (ici ou dans un autre onglet)
function rafraichirNotesCartes() {
  const notes = lireNotes();
  document.querySelectorAll('.carte-fav[data-notes]').forEach(boite => poserNote(boite, notes));
}
document.addEventListener('kioske-notes', rafraichirNotesCartes);
// Autre onglet du site : même stockage, la page suit
window.addEventListener('storage', (e) => { if (e.key === CLE_NOTES) document.dispatchEvent(new Event('kioske-notes')); });

// ----- La fenêtre de la note ---------------------------------------------------------------------------------------
// Une seule à la fois. Posée dans <body>, jamais dans la carte ni dans la grille : Mes favoris refait sa grille à
// chaque changement (afficherFavoris), et la fenêtre disparaîtrait en pleine saisie. Elle retrouve son bouton par la
// clé de la carte (ancre), dans le même conteneur que le bouton cliqué.
// Ordinateur : contre le bouton (dessous, ou dessus si la place y est plus grande). Téléphone : panneau en bas de
// l'écran, au-dessus de la barre d'onglets (CSS).
const NOTE_PETIT_ECRAN = '(max-width: 640px)';   // même seuil que le sélecteur d'étiquettes
let noteOuverte = null;                          // { cle, element, fermer }

// Brouillon (sessionStorage) : le texte tapé survit à une fenêtre fermée par un clic ailleurs ou à un rechargement
function lireBrouillon(cle) {
  try {
    const brouillon = JSON.parse(sessionStorage.getItem(CLE_BROUILLON_NOTE) || 'null');
    return brouillon && brouillon.cle === cle && typeof brouillon.texte === 'string' ? brouillon.texte : null;
  } catch (e) { return null; }
}
function ecrireBrouillon(cle, texte) {
  try {
    if (texte === null) sessionStorage.removeItem(CLE_BROUILLON_NOTE);
    else sessionStorage.setItem(CLE_BROUILLON_NOTE, JSON.stringify({ cle, texte }));
  } catch (e) {}
}

// Bouton de la fenêtre (même allure pour tous ; classe en plus pour la croix et l'action principale)
function boutonNote(texte, classe, libelle) {
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = classe;
  bouton.textContent = texte;
  if (libelle) bouton.setAttribute('aria-label', libelle);
  return bouton;
}

function fermerNote(rendreFocus = true) {
  noteOuverte?.fermer(rendreFocus);
}

// Ouvre la fenêtre de la note de l'article cle. bouton : le bouton cliqué (sa carte donne le titre et le conteneur
// où retrouver son remplaçant si la grille est refaite).
function ouvrirNote(cle, bouton) {
  fermerNote(false);
  const conteneur = bouton.closest('[id]') || document;
  const titre = bouton.closest('.carte-fav')?.querySelector('.carte-titre')?.textContent || 'Article';
  // Le bouton de la carte, relu à chaque fois : celui du clic a pu être remplacé (grille refaite)
  const ancre = () => {
    const trouver = (racine) => [...racine.querySelectorAll('.carte-fav[data-notes]')]
      .find(boite => boite.dataset.cle === cle)?.querySelector(':scope > .note-bouton');
    return (bouton.isConnected && bouton) || trouver(conteneur) || trouver(document) || null;
  };

  const element = document.createElement('div');
  element.className = 'note-fenetre';
  element.setAttribute('role', 'dialog');
  element.id = 'note-fenetre';
  const entete = document.createElement('div');
  entete.className = 'note-entete';
  const intitule = document.createElement('p');
  intitule.className = 'note-fenetre-titre';
  intitule.id = 'note-fenetre-titre';
  intitule.tabIndex = -1;   // reçoit le focus en lecture (lu à voix haute à l'ouverture)
  intitule.textContent = 'Note · ' + titre;
  element.setAttribute('aria-labelledby', intitule.id);
  const croix = boutonNote('×', 'note-fermer', 'Fermer la note');
  entete.append(intitule, croix);
  const corps = document.createElement('div');
  corps.className = 'note-corps';
  element.append(entete, corps);

  // État de la fenêtre : 'lecture' ou 'ecriture' ; texteDepart : le texte au début de l'écriture (pour savoir s'il
  // a changé) ; confirmation : 'supprimer' ou 'abandonner' quand une question Oui / Non est posée dans la fenêtre.
  let mode = 'lecture', texteDepart = '', confirmation = '';
  let champ = null;

  const modifie = () => champ !== null && champ.value !== texteDepart;

  // Pied d'une question Oui / Non posée dans la fenêtre (jamais confirm() : il bloque la page et ignore le thème)
  function question(texte, oui, non) {
    const pied = document.createElement('div');
    pied.className = 'note-pied note-question';
    const message = document.createElement('p');
    message.className = 'note-message';
    message.setAttribute('role', 'alert');
    message.textContent = texte;
    const boutonOui = boutonNote(oui.texte, 'note-principal');
    boutonOui.addEventListener('click', oui.action);
    const boutonNon = boutonNote(non.texte, '');
    boutonNon.addEventListener('click', non.action);
    pied.append(message, boutonOui, boutonNon);
    return { pied, boutonNon };
  }

  function afficherLecture() {
    mode = 'lecture'; confirmation = ''; champ = null;
    const note = noteDe(cle);
    if (!note) { fermer(true); return; }   // supprimée ailleurs (autre onglet)
    const rendu = document.createElement('div');
    rendu.className = 'note-rendu';
    rendu.append(rendreNote(note.texte));
    const date = document.createElement('p');
    date.className = 'note-date';
    date.textContent = dateDeNote(note.modifie);
    const pied = document.createElement('div');
    pied.className = 'note-pied';
    const modifier = boutonNote('Modifier', 'note-principal note-modifier');
    modifier.addEventListener('click', () => { afficherEcriture(); champ.focus(); });
    const supprimer = boutonNote('Supprimer', 'note-supprimer');
    supprimer.addEventListener('click', () => {
      const { pied: piedQuestion, boutonNon } = question('Supprimer cette note ?',
        { texte: 'Oui, supprimer', action: () => { if (supprimerNote(cle)) { annoncer('Note supprimée'); fermer(true); } } },
        { texte: 'Non', action: () => { afficherLecture(); corps.querySelector('.note-supprimer')?.focus(); } });
      confirmation = 'supprimer';
      pied.replaceWith(piedQuestion);
      boutonNon.focus();   // le choix sans risque a le focus : Entrée par mégarde ne supprime rien
    });
    pied.append(modifier, supprimer);
    corps.replaceChildren(rendu, date, pied);
    placer();
  }

  function afficherEcriture() {
    mode = 'ecriture'; confirmation = '';
    const note = noteDe(cle);
    texteDepart = note ? note.texte : '';
    const brouillon = lireBrouillon(cle);
    // Onglets Écrire / Aperçu : sur téléphone, voir le rendu sans quitter l'écriture
    const onglets = document.createElement('div');
    onglets.className = 'note-onglets';
    const ecrire = boutonNote('Écrire', 'note-onglet');
    const voir = boutonNote('Aperçu', 'note-onglet');
    onglets.append(ecrire, voir);
    champ = document.createElement('textarea');
    champ.className = 'note-champ';
    champ.maxLength = NOTE_MAX;
    champ.rows = 6;
    champ.value = brouillon ?? texteDepart;
    champ.setAttribute('aria-label', 'Texte de la note (Markdown)');
    champ.setAttribute('aria-describedby', 'note-aide');
    const apercu = document.createElement('div');
    apercu.className = 'note-rendu note-apercu-rendu';
    apercu.hidden = true;
    const aide = document.createElement('p');
    aide.className = 'note-aide';
    aide.id = 'note-aide';
    aide.textContent = '**gras**  *italique*  - liste  > citation  [texte](https://…)  · Ctrl+Entrée : enregistrer';
    const compteur = document.createElement('p');
    compteur.className = 'note-compteur';
    const erreur = document.createElement('p');
    erreur.className = 'note-message note-erreur';
    erreur.setAttribute('role', 'alert');
    erreur.hidden = !brouillon || brouillon === texteDepart;
    erreur.textContent = erreur.hidden ? '' : 'Brouillon repris : il n\'est pas encore enregistré.';
    const bas = document.createElement('div');
    bas.className = 'note-bas';
    bas.append(aide, compteur);
    const pied = document.createElement('div');
    pied.className = 'note-pied';
    const enregistrer = boutonNote('Enregistrer', 'note-principal note-enregistrer');
    const annuler = boutonNote('Annuler', 'note-annuler');
    pied.append(enregistrer, annuler);

    const montrerOnglet = (apercuVisible) => {
      ecrire.setAttribute('aria-pressed', String(!apercuVisible));
      voir.setAttribute('aria-pressed', String(apercuVisible));
      if (apercuVisible) apercu.replaceChildren(rendreNote(champ.value));
      apercu.hidden = !apercuVisible;
      champ.hidden = apercuVisible;
      placer();
    };
    const compter = () => {
      compteur.textContent = `${champ.value.length} / ${NOTE_MAX}`;
      compteur.classList.toggle('note-compteur-plein', champ.value.length >= NOTE_MAX * 0.9);
    };
    ecrire.addEventListener('click', () => { montrerOnglet(false); champ.focus(); });
    voir.addEventListener('click', () => montrerOnglet(true));
    champ.addEventListener('input', () => { compter(); ecrireBrouillon(cle, champ.value); });
    champ.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); valider(); }
    });
    enregistrer.addEventListener('click', valider);
    annuler.addEventListener('click', () => quitterEcriture());

    function valider() {
      const vide = !champ.value.trim();
      if (!enregistrerNote(cle, champ.value)) {
        erreur.hidden = false;
        erreur.textContent = 'Note non enregistrée : la mémoire du navigateur pour ce site est pleine. Ton texte est gardé ici.';
        return;
      }
      ecrireBrouillon(cle, null);
      annoncer(vide ? 'Note supprimée' : 'Note enregistrée');
      if (vide) { fermer(true); return; }
      afficherLecture();
      document.getElementById('note-fenetre-titre')?.focus();
    }

    corps.replaceChildren(onglets, champ, apercu, bas, erreur, pied);
    montrerOnglet(false);
    compter();
  }

  // Annuler ou Échap pendant l'écriture : une question si le texte a changé, sinon retour à la note (ou fermeture
  // s'il n'y en a pas). « Oui, abandonner » efface aussi le brouillon.
  function quitterEcriture() {
    const sortir = () => {
      ecrireBrouillon(cle, null);
      if (noteDe(cle)) { afficherLecture(); document.getElementById('note-fenetre-titre')?.focus(); } else fermer(true);
    };
    if (!modifie()) { sortir(); return; }
    const pied = corps.querySelector(':scope > .note-pied');
    const { pied: piedQuestion, boutonNon } = question('Abandonner les changements ?',
      { texte: 'Oui, abandonner', action: sortir },
      { texte: 'Non, continuer', action: () => { piedQuestion.replaceWith(pied); confirmation = ''; champ.focus(); } });
    confirmation = 'abandonner';
    pied.replaceWith(piedQuestion);
    boutonNon.focus();
  }

  function annoncer(texte) {
    // Hors de la fenêtre aussi : elle peut se fermer juste après (suppression)
    const zone = document.getElementById('note-annonce') || (() => {
      const nouvelle = document.createElement('p');
      nouvelle.id = 'note-annonce';
      nouvelle.className = 'sr-only';
      nouvelle.setAttribute('aria-live', 'polite');
      document.body.append(nouvelle);
      return nouvelle;
    })();
    zone.textContent = texte;
  }

  // Placement contre le bouton (ordinateur), en coordonnées de la page : la fenêtre suit la page qui défile.
  // Sur téléphone, le CSS la pose en bas de l'écran : les réglages en ligne sont retirés.
  function placer() {
    if (window.matchMedia?.(NOTE_PETIT_ECRAN).matches) {
      element.style.left = element.style.top = element.style.maxHeight = '';
      return;
    }
    const repere = ancre()?.getBoundingClientRect();
    if (!repere) return;
    const ecart = 8;
    const placeDessous = window.innerHeight - repere.bottom, placeDessus = repere.top;
    const dessous = placeDessous >= placeDessus || placeDessous >= 320;
    element.style.maxHeight = Math.max(200, (dessous ? placeDessous : placeDessus) - 2 * ecart) + 'px';
    const largeur = element.offsetWidth;
    const gauche = Math.min(Math.max(repere.left, ecart), Math.max(ecart, document.documentElement.clientWidth - largeur - ecart));
    element.style.left = (gauche + window.scrollX) + 'px';
    const haut = dessous ? repere.bottom + ecart : repere.top - element.offsetHeight - ecart;
    element.style.top = (Math.max(ecart, haut) + window.scrollY) + 'px';
  }
  let placementPrevu = false;
  const replacer = () => {
    if (placementPrevu) return;
    placementPrevu = true;
    requestAnimationFrame(() => { placementPrevu = false; if (noteOuverte?.element === element) placer(); });
  };

  function fermer(rendreFocus = true) {
    if (noteOuverte?.element !== element) return;
    noteOuverte = null;
    element.remove();
    document.removeEventListener('pointerdown', clicAilleurs, true);
    document.removeEventListener('kioske-notes', changementAilleurs);
    window.removeEventListener('resize', replacer);
    window.removeEventListener('scroll', replacer, true);
    const bouton = ancre();
    bouton?.setAttribute('aria-expanded', 'false');
    if (rendreFocus) bouton?.focus();
  }
  // Un clic hors de la fenêtre la ferme (le brouillon garde le texte), sauf sur le bouton ou l'aperçu de sa carte :
  // leur clic la referme lui-même (sinon elle se fermerait ici, puis le clic la rouvrirait)
  function clicAilleurs(e) {
    if (element.contains(e.target) || ancre()?.contains(e.target)) return;
    if (e.target.closest?.('.carte-fav[data-notes] > .note-apercu')?.parentElement.dataset.cle === cle) return;
    fermer(false);
  }
  // Note changée ailleurs (autre onglet, import) : la lecture suit ; l'écriture garde le texte en cours
  function changementAilleurs() {
    if (mode === 'lecture' && !confirmation) afficherLecture();
  }

  croix.addEventListener('click', () => {
    if (mode === 'ecriture' && modifie()) quitterEcriture(); else fermer(true);
  });
  // Échap : ferme une question posée, sinon quitte l'écriture (question si le texte a changé), sinon ferme.
  // Il ne remonte pas jusqu'à la carte ouverte ni aux panneaux.
  element.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (confirmation === 'supprimer') { afficherLecture(); return; }
    if (confirmation === 'abandonner') { corps.querySelector('.note-question button:last-child')?.click(); return; }
    if (mode === 'ecriture' && modifie()) quitterEcriture(); else fermer(true);
  });

  noteOuverte = { cle, element, fermer };
  document.body.append(element);
  ancre()?.setAttribute('aria-expanded', 'true');
  const note = noteDe(cle);
  // Brouillon identique au texte enregistré : rien à reprendre
  if (lireBrouillon(cle) === (note ? note.texte : '')) ecrireBrouillon(cle, null);
  if (note && lireBrouillon(cle) === null) {
    afficherLecture();
    intitule.focus();
  } else {
    afficherEcriture();
    champ.focus();
  }
  document.addEventListener('pointerdown', clicAilleurs, true);
  document.addEventListener('kioske-notes', changementAilleurs);
  window.addEventListener('resize', replacer);
  window.addEventListener('scroll', replacer, true);   // capture : la grille de Mes favoris défile elle aussi
  return element;
}

// Bouton « Note » ou aperçu d'une carte : ouvre sa note, ou la referme (second clic). Écouteur sur document : les
// cartes sont refaites sans cesse (grilles, galerie « Reprendre »), un écouteur posé sur elles serait perdu.
// En mode Sélectionner de Mes favoris, le CSS cache le bouton et l'aperçu ne réagit pas.
document.addEventListener('click', (e) => {
  const cible = e.target.closest?.('.carte-fav[data-notes] > .note-bouton, .carte-fav[data-notes] > .note-apercu');
  if (!cible || cible.closest('#fav-grille.selection')) return;
  const boite = cible.closest('.carte-fav');
  const bouton = boite.querySelector(':scope > .note-bouton');
  if (noteOuverte?.cle === boite.dataset.cle) { fermerNote(true); return; }
  ouvrirNote(boite.dataset.cle, bouton);
});
