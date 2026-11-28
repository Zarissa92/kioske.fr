// Partager ses favoris par un lien, sans serveur : la liste est dans l'adresse, après le « # » (le navigateur
// ne l'envoie jamais au site). Le destinataire ouvre /menu/favoris/#liste=… : il voit la liste, choisit les
// favoris qui l'intéressent (mode Sélectionner) et les ajoute aux siens. Rien ne remplace ses favoris.
// Quand le lien est trop long, la même liste se télécharge en fichier (kioske : « liste-partagee »), que le
// destinataire ouvre avec « Charger des favoris ».
// Contenu : pour un article de l'index du site (articles-index.json), seul le lien et les étiquettes partent :
// le titre, l'adresse, la source et la date sont retrouvés dans l'index à l'ouverture. Lien valable 30 jours.

const PARTAGE_DUREE_JOURS = 30;
const PARTAGE_PSEUDO_MAX = 30;
const PARTAGE_MAX_FAVORIS = 2000;
const PARTAGE_PREFIXE = '#liste=';
const ETIQUETTE_MAX_PARTAGE = 30;
const PARTAGE_TITRE_MAX = 120;
// Au-delà de cette longueur, l'éditeur propose de télécharger la liste en fichier (à envoyer tel quel)
const PARTAGE_LONGUEUR_MAX = 200;
// Identifiant court d'un article : les 12 caractères hexadécimaux de son adresse dans l'index (« /articles/<id>-… »)
const idDe = (url) => { const m = /^\/articles\/([0-9a-f]{12})-/.exec(String(url || '')); return m ? m[1] : ''; };
const ID_COURT = /^[0-9a-f]{12}$/;
// Helpers de factorisation (même comportement que les écritures qu'ils remplacent)
const dateCourte = (ms) => new Date(ms).toLocaleDateString('fr-FR');
const lienPour = (code) => `${location.origin}${PAGE_FAVORIS}${PARTAGE_PREFIXE}${code}`;
const entreesFavoris = () => Object.entries(getFavorites()).filter(([, d]) => d && typeof d === 'object');
const boutonValider = (texte, action, libelle = '') => boutonEtiquette('etiquette-confirmer', texte, libelle, action);
const spanBandeau = (classe = '', attributs = {}) => {
  const s = document.createElement('span');
  s.className = 'bandeau-texte' + (classe ? ' ' + classe : '');
  Object.entries(attributs).forEach(([k, v]) => s.setAttribute(k, v));
  return s;
};
// Quitte le mode Sélectionner en vidant la sélection
function sortirDeSelection() {
  cartesChoisies = [];
  modeEtiquettes = '';
}
// Nom de l'hôte d'un lien (le champ « host » n'est pas dans le lien : il se déduit de l'adresse)
const hoteDe = (lien) => { try { return new URL(lien).hostname; } catch (e) { return ''; } };
// Titre affiché : celui de la liste, sinon l'hôte, sinon l'adresse elle-même
const titreDe = (f) => f.titre || hoteDe(f.lien) || f.lien;

// Ce qui est ouvert sur la page : null (ses propres favoris), 'attente' (lien en cours de lecture),
// { erreur } (lien non valable), { expiree, pseudo } (lien périmé), ou la liste { pseudo, creee, expire, favoris }.
let listePartagee = null;
// Éditeur de lien dans le bandeau : null (fermé), ou { pseudo, lien, expire, erreur, info, portee, avecEtiquettes }
let partage = null;
// À l'import : true = cartes et étiquettes, false = cartes seules (choix du destinataire, bandeau de la liste)
let importerEtiquettes = true;
// Message affiché une fois dans le bandeau (après l'ajout de favoris depuis une liste partagée)
let messagePartage = '';

// ----- Encodage -----

function versBase64Url(octets) {
  let texte = '';
  octets.forEach(b => { texte += String.fromCharCode(b); });
  return btoa(texte).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(texte) {
  const base = texte.replace(/-/g, '+').replace(/_/g, '/');
  const binaire = atob(base + '='.repeat((4 - (base.length % 4)) % 4));
  return Uint8Array.from(binaire, c => c.charCodeAt(0));
}

// Compression deflate-raw si le navigateur sait la faire (préfixe « z »), sinon le JSON brut (« p »)
async function transformerOctets(octets, transformation) {
  const flux = new Blob([octets]).stream().pipeThrough(transformation);
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

async function encoderPartage(charge) {
  const octets = new TextEncoder().encode(JSON.stringify(charge));
  if (typeof CompressionStream === 'function') {
    return 'z' + versBase64Url(await transformerOctets(octets, new CompressionStream('deflate-raw')));
  }
  return 'p' + versBase64Url(octets);
}

// Texte d'un champ du lien : chaîne, coupée à une longueur raisonnable
const texteSur = (valeur, max = 300) => String(valeur == null ? '' : valeur).slice(0, max);

// ----- Index des articles du site : raccourcit le lien et complète une liste reçue -----

let indexPartage = null;   // promesse de la Map lien → article (ou null si pas encore demandée)
function indexDesArticles() {
  if (!indexPartage) {
    indexPartage = fetch('/articles-index.json')
      .then(r => { if (!r.ok) throw new Error('index'); return r.json(); })
      .then(liste => new Map(liste.map(a => [a.link, a])))
      .catch(() => { indexPartage = null; return new Map(); });   // pas d'index : on enverra tout
  }
  return indexPartage;
}

// Complète les favoris reçus depuis l'index : résout les identifiants courts (lien, titre, adresse, source, date)
// et complète les liens complets. Renvoie les favoris retrouvés et le nombre d'articles introuvables.
// Image de l'article, telle que le site l'affiche dans ses propres cartes : prise dans l'index des articles
// (aperçu local /img/…, ou image de la source en https). Jamais une image donnée par la liste elle-même.
function apercuDuSite(article) {
  const image = String(article && article.image || '');
  return /^\/img\/[^\s"<>]*$/.test(image) || /^https:\/\/[^\s"<>]+$/.test(image) ? image : '';
}

async function completerDepuisIndex(favoris) {
  const index = await indexDesArticles();
  const parId = new Map();
  index.forEach(a => { const id = idDe(a.url); if (id) parId.set(id, a); });
  let introuvables = 0;
  favoris.forEach(f => {
    if (f.id) {
      const a = parId.get(f.id);
      if (!a) { introuvables++; return; }
      f.lien = a.link;
      f.titre = a.title || '';
      f.url = a.url || a.link;
      f.source = a.source || '';
      f.date = a.date || '';
      f.host = a.host || hoteDe(a.link);
      f.image = apercuDuSite(a);
      return;
    }
    const a = index.get(f.lien);
    if (!a) return;
    f.titre = f.titre || a.title || '';
    f.url = f.url && f.url !== f.lien ? f.url : (a.url || f.lien);
    f.source = f.source || a.source || '';
    f.date = f.date || a.date || '';
    f.host = a.host || f.host;
    f.image = apercuDuSite(a);
  });
  return { favoris: favoris.filter(f => f.lien), introuvables };
}

// ----- Lecture d'une liste -----

// Vérifie la forme de la liste reçue : rien d'autre que des textes et des nombres n'est accepté
function validerCharge(charge) {
  if (!charge || typeof charge !== 'object' || charge.v !== 1 || !Array.isArray(charge.f)) throw new Error('forme');
  if (typeof charge.x !== 'number' || typeof charge.c !== 'number') throw new Error('dates');
  if (charge.f.length > PARTAGE_MAX_FAVORIS) throw new Error('trop long');
  const favoris = charge.f.map(e => {
    if (!Array.isArray(e) || e.length !== 6) throw new Error('favori');
    // Première case : identifiant court (article de l'index, résolu à l'ouverture) ou lien complet
    const ref = texteSur(e[0], 2000);
    const estId = ID_COURT.test(ref);
    const lien = estId ? '' : ref;
    if (!estId && !/^https?:\/\//.test(lien) && !lien.startsWith('/')) throw new Error('lien');
    const etiquettes = Array.isArray(e[5]) ? e[5].filter(x => typeof x === 'string').map(x => texteSur(x, ETIQUETTE_MAX_PARTAGE)) : [];
    return {
      id: estId ? ref : '', lien, titre: texteSur(e[1], PARTAGE_TITRE_MAX), url: texteSur(e[2], 2000) || lien,
      source: texteSur(e[3], 60), date: texteSur(e[4], 20), host: hoteDe(lien),
      etiquettes: sansDoublon(etiquettes).slice(0, ETIQUETTES_PAR_FAVORI)
    };
  }).filter(f => f.lien || f.id);
  return { pseudo: texteSur(charge.p, PARTAGE_PSEUDO_MAX) || 'Anonyme', creee: charge.c, expire: charge.x, favoris };
}

async function decoderPartage(code) {
  const prefixe = code.charAt(0);
  const octets = deBase64Url(code.slice(1));
  let brut;
  if (prefixe === 'z') brut = await transformerOctets(octets, new DecompressionStream('deflate-raw'));
  else if (prefixe === 'p') brut = octets;
  else throw new Error('préfixe');
  return validerCharge(JSON.parse(new TextDecoder().decode(brut)));
}

// Affiche une liste lue (lien ou fichier) : complète depuis l'index, vérifie la date, puis réaffiche la page
async function montrerListe(liste) {
  const { favoris, introuvables } = await completerDepuisIndex(liste.favoris);
  liste.favoris = favoris;
  liste.introuvables = introuvables;
  listePartagee = Date.now() > liste.expire ? { expiree: liste.expire, pseudo: liste.pseudo } : liste;
  sortirDeSelection();
  afficherFavoris(getFavorites());
}

// Ouverture d'un lien partagé (appelée à l'arrivée sur la page, si l'adresse contient #liste=)
async function ouvrirListePartagee() {
  const code = location.hash.startsWith(PARTAGE_PREFIXE) ? location.hash.slice(PARTAGE_PREFIXE.length) : '';
  if (!code || code.length > 400000) { listePartagee = { erreur: 'Ce lien n’est pas valable.' }; }
  else {
    listePartagee = 'attente';
    afficherFavoris(getFavorites());
    try {
      await montrerListe(await decoderPartage(code));
      return;
    } catch (e) {
      listePartagee = { erreur: 'Ce lien n’est pas valable.' };
    }
  }
  sortirDeSelection();
  afficherFavoris(getFavorites());
}

// Fichier « liste-partagee » ouvert avec « Charger des favoris » : même liste que le lien
async function ouvrirListeDepuisFichier(donnees) {
  try {
    await montrerListe(validerCharge(donnees));
  } catch (e) {
    listePartagee = { erreur: 'Ce fichier n’est pas une liste valable.' };
    sortirDeSelection();
    afficherFavoris(getFavorites());
  }
}

// Quitte la liste partagée : retour à ses propres favoris, adresse nettoyée (pas de réouverture au rechargement)
function fermerListePartagee(message = '') {
  listePartagee = null;
  sortirDeSelection();
  messagePartage = message;
  history.replaceState(null, '', PAGE_FAVORIS);
  afficherFavoris(getFavorites());
}

// ----- Vue de la liste partagée (dans la grille de la page, bandeau propre) -----

// Étiquettes d'une liste reçue : affichées comme sur « Mes favoris » (mêmes couleurs), sans boutons (lecture seule)
function etiquettesDeLecture(etiquettes) {
  const zone = document.createElement('div');
  zone.className = 'etiquettes';
  const couleurs = lireCouleurs();
  (etiquettes || []).forEach(nom => {
    const tuile = appliquerCouleur(document.createElement('span'), nom, couleurs);
    tuile.className = 'etiquette';
    const texte = document.createElement('span');
    texte.className = 'etiquette-texte';
    texte.textContent = nom;
    tuile.appendChild(texte);
    zone.appendChild(tuile);
  });
  return zone;
}

function afficherListePartagee() {
  const grille = document.getElementById('fav-grille');
  const barre = document.getElementById('fav-etiquettes');
  const bandeau = document.getElementById('fav-bandeau');
  barre.replaceChildren();
  bandeau.replaceChildren(...barreListePartagee());
  grille.replaceChildren();
  const message = (texte) => {
    const p = document.createElement('p');
    p.className = 'grille-vide';
    p.textContent = texte;
    grille.appendChild(p);
  };
  if (listePartagee === 'attente') return message('Ouverture de la liste…');
  if (listePartagee.erreur) return message(listePartagee.erreur);
  if (listePartagee.expiree) {
    return message(`Ce lien de ${listePartagee.pseudo} a expiré le ${dateCourte(listePartagee.expiree)}.`);
  }
  cartesVisibles = [];
  listePartagee.favoris.forEach(f => {
    cartesVisibles.push(f.lien);
    const boite = document.createElement('div');
    boite.className = 'carte-fav';
    boite.dataset.cle = f.lien;
    if (cartesChoisies.includes(f.lien)) boite.classList.add('choisie');
    boite.append(creerCarte({
      adresse: adresseSure(f.url || f.lien),
      image: adresseSure(f.image, ''),   // aperçu du site (index des articles), s'il existe
      source: f.source || 'Article',
      meta: [f.date, f.host].filter(x => x).join(' · ') || 'Sans date',
      titre: titreDe(f),
      extrait: '',
      favori: false
    }), etiquettesDeLecture(f.etiquettes));
    grille.appendChild(boite);
  });
  if (!grille.children.length) message('Cette liste est vide.');
}

function barreListePartagee() {
  // Pas encore de liste (lecture en cours, lien abîmé ou expiré) : seulement de quoi revenir
  if (!listePartagee.favoris) return [outilBandeau('Fermer la liste', 'fermer-partage', 'Revenir à mes favoris')];
  const n = cartesChoisies.length;
  const texte = spanBandeau();
  const manquants = listePartagee.introuvables ? ` · ${listePartagee.introuvables} article${listePartagee.introuvables > 1 ? 's' : ''} introuvable${listePartagee.introuvables > 1 ? 's' : ''}` : '';
  texte.textContent = `Liste de ${listePartagee.pseudo || 'quelqu’un'} · ${listePartagee.favoris.length} favori${listePartagee.favoris.length > 1 ? 's' : ''}${manquants} · valable jusqu’au ${dateCourte(listePartagee.expire)}`;
  const selection = modeEtiquettes === 'selection';
  const outil = outilBandeau;
  const importer = menuBandeau('partage-import', 'Importer',
    [['tout', 'cartes et étiquettes'], ['cartes', 'cartes seules']],
    importerEtiquettes ? 'tout' : 'cartes',
    (v) => { importerEtiquettes = v === 'tout'; }, rafraichirFavorisMenu);
  const elements = [texte, importer, outil(selection ? 'Terminé' : 'Sélectionner', 'selectionner', 'Choisir les favoris à ajouter à mes favoris')];
  if (selection) {
    const tout = outil('Tout sélectionner', 'tout-selectionner', 'Sélectionner toutes les cartes de la liste');
    tout.disabled = cartesVisibles.every(cle => cartesChoisies.includes(cle));
    const vider = outil('Tout désélectionner', 'tout-deselectionner', 'Retirer toutes les cartes de la sélection');
    vider.disabled = n === 0;
    const ajouter = outil(n ? `Ajouter ${n} à mes favoris` : 'Ajouter à mes favoris', 'ajouter-partage', 'Ajouter les favoris choisis à mes favoris');
    ajouter.disabled = n === 0;
    ajouter.classList.add('bouton-ajout');
    elements.push(tout, vider, ajouter);
  }
  elements.push(outil('Fermer la liste', 'fermer-partage', 'Revenir à mes favoris'));
  return elements;
}

// Ajoute les favoris choisis à ceux qui existent déjà. Un favori déjà présent n'est pas remplacé : ses
// étiquettes sont complétées par celles de la liste.
function ajouterListePartagee() {
  const favorites = getFavorites();
  let ajoutes = 0;
  let dejaLa = 0;
  listePartagee.favoris.forEach(f => {
    if (!cartesChoisies.includes(f.lien)) return;
    const existant = favorites[f.lien];
    if (existant) {
      if (importerEtiquettes) {
        const fusion = sansDoublon([...etiquettesDe(existant), ...f.etiquettes]);
        existant.etiquettes = fusion.slice(0, ETIQUETTES_PAR_FAVORI);
      }
      dejaLa++;
    } else {
      favorites[f.lien] = {
        ajoute: Date.now(),
        titre: titreDe(f), title: titreDe(f),
        lien: f.lien, url: f.url || f.lien, image: '',
        date: f.date, host: f.host, source: f.source, summary: '',
        etiquettes: importerEtiquettes ? f.etiquettes : []
      };
      ajoutes++;
    }
  });
  saveFavorites(favorites);
  const bilan = `${ajoutes} favori${ajoutes > 1 ? 's' : ''} ajouté${ajoutes > 1 ? 's' : ''}`
    + (dejaLa ? `, ${dejaLa} déjà dans vos favoris (étiquettes complétées)` : '') + '.';
  fermerListePartagee(bilan);
}

// ----- Créer un lien ou un fichier (éditeur dans le bandeau de « Mes favoris ») -----

// Longueur prévue du lien pour « les choisis », recalculée en arrière-plan puis affichée
function calculerLongueurPrevue() {
  if (!partage || partage.portee !== 'choisis') return;
  longueurPourCles(cartesChoisies).then(L => {
    if (partage && partage.portee === 'choisis') { partage.longueurPrevue = L; rafraichirFavoris(); }
  });
}

function ouvrirPartage() {
  // Les favoris choisis (mode Sélectionner) sont partagés si la personne en a choisi ; sinon, tous
  // Par défaut : cartes seules. Les étiquettes ne partent que si on les choisit (menu « Partager »)
  partage = { pseudo: '', lien: '', expire: 0, erreur: '', info: '', avecEtiquettes: false, portee: cartesChoisies.length ? 'choisis' : 'tous' };
  // Partager, c'est choisir des cartes : on passe directement en mode Sélectionner (pas de bouton à part)
  modeEtiquettes = 'selection';
  calculerLongueurPrevue();
  rafraichirFavoris();
}

function fermerPartage() {
  partage = null;
  sortirDeSelection();   // le mode Sélectionner était celui du partage : on en sort avec lui
  rafraichirFavoris();
}

// Favoris à partager, selon le choix « tous » ou « les choisis »
function entreesPartagees() {
  let entrees = entreesFavoris();
  if (partage.portee === 'choisis') entrees = entrees.filter(([cle]) => cartesChoisies.includes(cle));
  return entrees;
}

// Contenu de la liste. Pour un article de l'index, seul le lien part (sauf si « complet » : fichier) : le
// destinataire retrouve le titre, l'adresse, la source et la date dans son index.
async function construireCharge(pseudo, entrees, complet) {
  const maintenant = Date.now();
  const index = complet ? new Map() : await indexDesArticles();
  return {
    v: 1, p: pseudo, c: maintenant, x: maintenant + PARTAGE_DUREE_JOURS * 24 * 60 * 60 * 1000,
    f: entrees.map(([cle, d]) => {
      const lien = texteSur(d.lien || cle, 2000);
      const etiquettes = partage.avecEtiquettes ? etiquettesDe(d) : [];
      const id = index.has(lien) ? idDe(index.get(lien).url) : '';
      if (id) return [id, '', '', '', '', etiquettes];
      const url = texteSur(d.url || lien, 2000);
      return [
        lien, texteSur(d.titre || d.title || 'Sans titre', PARTAGE_TITRE_MAX), url === lien ? '' : url,
        texteSur(d.source, 60), texteSur(d.date, 20), etiquettes
      ];
    })
  };
}

function pseudoSaisi() {
  const champ = document.querySelector('#fav-bandeau [data-role="pseudo"]');
  return texteSur(champ ? champ.value.trim() : partage.pseudo, PARTAGE_PSEUDO_MAX).trim();
}

async function creerLienPartage() {
  const pseudo = pseudoSaisi();
  partage.pseudo = pseudo;
  const entrees = entreesPartagees();
  if (!pseudo) { partage.erreur = 'Donne un pseudo : il apparaît à la personne qui ouvre le lien.'; partage.lien = ''; }
  else if (!entrees.length) {
    partage.erreur = partage.portee === 'choisis' ? 'Choisis au moins un favori (Sélectionner).' : 'Tu n’as pas encore de favoris à partager.';
    partage.lien = '';
  }
  else {
    const charge = await construireCharge(pseudo, entrees, false);
    const code = await encoderPartage(charge);
    partage = { ...partage, pseudo, lien: lienPour(code), expire: charge.x, erreur: '', info: '' };
    // Seule façon de créer un lien : l'adresse courte, envoyée au serveur. Le lien long reste interne.
    rafraichirFavoris();
    await creerLienCourt();
    document.querySelector('#fav-bandeau [data-role="lien-court"]')?.select();
    return;
  }
  rafraichirFavoris();
}

async function copierLienPartage(court = false) {
  const texte = court ? lienCourtAffiche() : (partage && partage.lien);
  if (!texte) return;
  let copie = false;
  try { await navigator.clipboard.writeText(texte); copie = true; } catch (e) { copie = false; }
  partage.info = copie ? (court ? 'Lien court copié.' : 'Lien copié.') : 'Copie impossible : sélectionne le lien et copie-le à la main.';
  rafraichirFavoris();
  document.querySelector(`#fav-bandeau [data-role="${court ? 'lien-court' : 'lien'}"]`)?.select();
}

// Adresse du lien court affiché, seulement s'il correspond encore au lien long (un autre choix l'efface)
function lienCourtAffiche() {
  return partage && partage.lienCourt && partage.lienCourtPour === partage.lien ? partage.lienCourt : '';
}

// Adresse courte : la liste part au serveur à ce clic seulement (POST /api/lien, JSON). Le serveur écrit la
// correspondance et répond l'adresse /l/<code> ; en cas d'échec, le lien long et le fichier restent utilisables.
const LIENS_COURTS_ADRESSE = '/api/lien';
async function creerLienCourt() {
  if (!partage || !partage.lien) return;
  const lien = partage.lien;
  const marque = lien.indexOf(PARTAGE_PREFIXE);
  const liste = marque >= 0 ? lien.slice(marque + PARTAGE_PREFIXE.length) : '';
  partage.info = 'Création du lien court…';
  rafraichirFavoris();
  let court = '';
  try {
    const reponse = await fetch(LIENS_COURTS_ADRESSE, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ liste }),
      cache: 'no-store', credentials: 'omit', redirect: 'error'
    });
    const donnees = reponse.ok ? await reponse.json() : null;
    // Seule une adresse de ce site, de la forme /l/<code>, est affichée : une réponse venue d'ailleurs est ignorée
    if (donnees && typeof donnees.lien === 'string' && donnees.lien.startsWith(location.origin + '/l/') && /^[a-z0-9]{8}$/.test(donnees.lien.slice(location.origin.length + 3))) {
      court = donnees.lien;
    }
  } catch (e) { court = ''; }
  if (!partage || partage.lien !== lien) return;   // le choix a changé pendant l'envoi : résultat ignoré
  if (court) {
    partage = { ...partage, lienCourt: court, lienCourtPour: lien, info: 'Lien court créé. Il ouvre la même liste.', erreur: '' };
  } else {
    partage = { ...partage, lienCourt: '', lienCourtPour: '', info: '',
      erreur: 'Le lien court n’a pas pu être créé (trop de demandes, ou service indisponible). Le lien long et le fichier restent utilisables.' };
  }
  rafraichirFavoris();
}

// Garde le pseudo tapé avant que le bandeau soit refait (choisir des cartes réaffiche la grille)
function synchroniserPartage() {
  if (!partage) return;
  const champ = document.querySelector('#fav-bandeau [data-role="pseudo"]');
  if (champ) partage.pseudo = champ.value;
}

// Longueur du lien pour une liste de favoris donnée (même construction que le lien réel, en arrière-plan)
async function longueurPourCles(cles) {
  const entrees = entreesFavoris().filter(([cle]) => cles.includes(cle));
  if (!entrees.length) return 0;
  const pseudo = (partage && (pseudoSaisi() || partage.pseudo)) || 'x';
  const charge = await construireCharge(pseudo, entrees, false);
  const code = await encoderPartage(charge);
  return lienPour(code).length;
}

// Clic sur une carte pendant un partage « les choisis » : on recalcule le lien, et on refuse l'ajout s'il dépasse la limite
async function choisirCartePartagee(cle) {
  const avant = cartesChoisies.slice();
  const apres = avant.includes(cle) ? avant.filter(c => c !== cle) : avant.concat(cle);
  // Cocher une carte, c'est partager la sélection : le menu passe sur « les choisis » (avant le calcul)
  if (partage.portee !== 'choisis' && apres.length) partage.portee = 'choisis';
  const longueur = await longueurPourCles(apres);
  cartesChoisies = apres;
  if (partage) partage.longueurPrevue = longueur;
  afficherFavoris(getFavorites());
  const carte = [...document.querySelectorAll('#fav-grille .carte-fav')].find(c => c.dataset.cle === cle);
  carte?.querySelector(':scope > a.carte')?.focus();
}

// « Tout sélectionner » pendant un partage : toutes les cartes affichées. Pas de limite : un lien long se raccourcit
// (« Créer un lien court »)
async function toutSelectionnerPartage() {
  const toutes = cartesVisibles.slice();
  const longueur = await longueurPourCles(toutes);
  cartesChoisies = toutes;
  if (partage) { partage.portee = 'choisis'; partage.longueurPrevue = longueur; }
  afficherFavoris(getFavorites());
}

// Fenêtre d'information (à la place d'un alert : pas de boîte du navigateur). Fermée par OK ou Échap.
function popupInformation(texte) {
  document.getElementById('partage-popup')?.remove();
  const fond = document.createElement('div');
  fond.id = 'partage-popup';
  fond.className = 'partage-popup';
  const boite = document.createElement('div');
  boite.className = 'partage-popup-boite';
  boite.setAttribute('role', 'alertdialog');
  boite.setAttribute('aria-modal', 'true');
  boite.setAttribute('aria-labelledby', 'partage-popup-texte');
  const p = document.createElement('p');
  p.id = 'partage-popup-texte';
  p.textContent = texte;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'etiquette-confirmer';
  ok.textContent = 'OK';
  const fermer = () => { fond.remove(); document.removeEventListener('keydown', echap); };
  const echap = (e) => { if (e.key === 'Escape') fermer(); };
  ok.addEventListener('click', fermer);
  document.addEventListener('keydown', echap);
  boite.append(p, ok);
  fond.appendChild(boite);
  document.body.appendChild(fond);
  ok.focus();
}

// Contenu de l'éditeur, dans le bandeau
function editeurPartage() {
  const titre = spanBandeau();
  titre.textContent = 'Partager mes favoris';
  // Le partage est toujours en mode Sélectionner (ouvrirPartage) : un clic sur une carte la coche
  const elements = [titre];
  // En mode Sélectionner, « Tout sélectionner » coche toutes les cartes affichées
  if (modeEtiquettes === 'selection') {
    elements.push(outilBandeau('Tout sélectionner', 'tout-selectionner', 'Cocher toutes les cartes affichées pour le partage'));
  }
  // Quels favoris : tous, ou seulement ceux choisis dans « Mes favoris » (mode Sélectionner)
  const total = Object.keys(getFavorites()).length;
  const choisis = cartesChoisies.length;
  const portee = menuBandeau('partage-portee', 'Favoris',
    [['tous', `tous mes favoris (${total})`], ['choisis', `les choisis (${choisis})`, choisis === 0]],
    partage.portee,
    (v) => {
      partage.pseudo = pseudoSaisi() || partage.pseudo;
      partage.portee = v;
      partage.lien = '';
      partage.info = '';
      if (v === 'choisis') calculerLongueurPrevue();
    }, rafraichirFavorisMenu);
  elements.push(portee);
  // Ce qui part dans le lien : cartes et étiquettes (par défaut), ou cartes seules
  const contenu = menuBandeau('partage-contenu', 'Partager',
    [['tout', 'cartes et étiquettes'], ['cartes', 'cartes seules']],
    partage.avecEtiquettes ? 'tout' : 'cartes',
    (v) => {
      // Le pseudo tapé est gardé ; un lien déjà créé ne correspond plus au choix : il faut le recréer
      partage.pseudo = pseudoSaisi() || partage.pseudo;
      partage.avecEtiquettes = v === 'tout';
      partage.lien = '';
      partage.info = '';
    }, rafraichirFavorisMenu);
  elements.push(contenu);
  const pseudo = document.createElement('input');
  pseudo.type = 'text';
  pseudo.className = 'partage-saisie';
  pseudo.dataset.role = 'pseudo';
  pseudo.maxLength = PARTAGE_PSEUDO_MAX;
  pseudo.value = partage.pseudo;
  pseudo.placeholder = 'Ton pseudo';
  pseudo.setAttribute('aria-label', 'Pseudo affiché à la personne qui ouvre le lien');
  pseudo.autocomplete = 'off';
  elements.push(pseudo, boutonValider('Créer le lien', 'creer-lien', ''));
  if (partage.lien) {
    // Le lien long n'est pas affiché : il sert seulement à créer l'adresse courte (champ caché)
    const cache = document.createElement('input');
    cache.type = 'hidden';
    cache.dataset.role = 'lien';
    cache.value = partage.lien;
    elements.push(cache);
    const court = lienCourtAffiche();
    if (court) {
      const champ = document.createElement('input');
      champ.type = 'text';
      champ.readOnly = true;
      champ.className = 'partage-saisie partage-lien';
      champ.dataset.role = 'lien-court';
      champ.value = court;
      champ.setAttribute('aria-label', 'Lien à envoyer');
      const aide = spanBandeau();
      aide.textContent = `Valable jusqu’au ${dateCourte(partage.expire)}.`;
      elements.push(champ, boutonValider('Copier le lien', 'copier-lien-court', ''), aide);
    }
  }
  if (partage.info) {
    const info = spanBandeau('', { role: 'status' });
    info.textContent = partage.info;
    elements.push(info);
  }
  if (partage.erreur) {
    const erreur = spanBandeau('erreur', { role: 'alert' });
    erreur.textContent = partage.erreur;
    elements.push(erreur);
  }
  elements.push(boutonEtiquette('etiquette-annuler', 'Fermer', '', 'fermer-partage-editeur'));
  return elements;
}

// ----- Étiquettes d'un article partagé (bouton 📤) : dans le « # » de l'adresse, jamais envoyées au site -----

const ETIQUETTES_EN_ADRESSE = 'etiquettes=';

// Adresse de l'article, avec ses étiquettes si l'article est en favori et étiqueté
function adresseDePartage(bouton) {
  const base = location.origin + location.pathname;
  const coeur = bouton.closest('nav')?.querySelector('.fav-heart[data-article-link]')
    || bouton.closest('.panel-article')?.querySelector('.fav-heart[data-article-link]');
  const cle = coeur ? coeur.dataset.articleLink : '';
  const favori = cle ? getFavorites()[cle] : null;
  const etiquettes = favori ? etiquettesDe(favori) : [];
  return etiquettes.length
    ? `${base}#${ETIQUETTES_EN_ADRESSE}${etiquettes.map(encodeURIComponent).join(',')}`
    : base;
}

// Étiquettes portées par l'adresse ouverte (vides si l'adresse n'en a pas)
function etiquettesDeLAdresse() {
  const debut = '#' + ETIQUETTES_EN_ADRESSE;
  if (!location.hash.startsWith(debut)) return [];
  const noms = location.hash.slice(debut.length).split(',').map(x => {
    try { return decodeURIComponent(x); } catch (e) { return ''; }
  });
  return sansDoublon(noms.map(nettoyerEtiquette).filter(Boolean)).slice(0, ETIQUETTES_PAR_FAVORI);
}

// Page d'article ouverte avec des étiquettes dans l'adresse : elles s'affichent, sauf si la personne a déjà
// cet article en favori avec ses propres étiquettes (ce sont alors les siennes qui s'affichent).
function montrerEtiquettesPartagees() {
  if (document.body.dataset.page !== 'article') return;
  const noms = etiquettesDeLAdresse();
  const article = document.querySelector('.panel-article');
  if (!noms.length || !article) return;
  const coeur = article.querySelector('.fav-heart[data-article-link]');
  const cle = coeur ? coeur.dataset.articleLink : '';
  const favori = cle ? getFavorites()[cle] : null;
  if (favori && etiquettesDe(favori).length) return;

  const zone = document.createElement('div');
  zone.className = 'etiquettes-partagees';
  zone.setAttribute('role', 'group');
  zone.setAttribute('aria-label', 'Étiquettes partagées avec cet article');
  const texte = document.createElement('span');
  texte.className = 'etiquettes-partagees-texte';
  texte.textContent = 'Étiquettes de la personne qui t’envoie cet article :';
  zone.append(texte);
  noms.forEach(nom => {
    const tuile = document.createElement('span');
    tuile.className = 'etiquette';
    tuile.textContent = nom;
    zone.append(tuile);
  });
  const ajouter = document.createElement('button');
  ajouter.type = 'button';
  ajouter.className = 'etiquettes-partagees-ajout';
  ajouter.textContent = 'Ajouter à mes favoris avec ces étiquettes';
  ajouter.addEventListener('click', () => {
    if (!cle) return;
    if (!getFavorites()[cle] && coeur) coeur.click();   // comme un clic sur ♡ : l'article devient un favori
    const favoris = getFavorites();
    if (!favoris[cle]) return;
    favoris[cle].etiquettes = sansDoublon([...etiquettesDe(favoris[cle]), ...noms]).slice(0, ETIQUETTES_PAR_FAVORI);
    saveFavorites(favoris);
    if (typeof rafraichirEtiquettesArticles === 'function') rafraichirEtiquettesArticles();
    ajouter.textContent = 'Étiquettes ajoutées';
    ajouter.disabled = true;
  });
  zone.append(ajouter);
  // Sous l'image, juste avant la ligne date · site · source : en haut de la carte, le bouton « ← Retour » (position
  // absolue, coin en haut à gauche) passerait par-dessus le texte
  const meta = article.querySelector('.meta');
  if (meta) meta.before(zone);
  else article.append(zone);
}
document.addEventListener('DOMContentLoaded', montrerEtiquettesPartagees);

