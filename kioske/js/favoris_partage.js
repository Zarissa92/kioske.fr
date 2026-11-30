// Partager ses favoris par un lien. La liste est dans l'adresse, après le « # » : le navigateur ne l'envoie jamais
// au site, rien n'est donc gardé sur le serveur. Seule exception, à la demande : l'adresse courte /l/<code>
// (creerLienCourt), pour laquelle la liste part au serveur.
//
// Le destinataire ouvre /menu/favoris/#liste=… : il voit la liste, choisit les favoris qui l'intéressent (mode
// Sélectionner) et les ajoute aux siens. Rien ne remplace ses favoris. La même liste peut aussi arriver en fichier
// (kioske : « liste-partagee »), ouvert avec « Charger des favoris » (accueil_favoris.js). Lien valable 30 jours.
//
// Pour garder le lien court, un article de l'index du site (articles-index.json) ne part que par son identifiant
// (12 caractères) et ses étiquettes : titre, adresse, source et date sont retrouvés dans l'index à l'ouverture.
//
// Ce fichier partage l'état de la page avec accueil_favoris.js (même bundle) : il lit et modifie modeEtiquettes,
// cartesChoisies et cartesVisibles, et accueil_favoris.js lit partage, listePartagee et messagePartage.

// ----- Format du lien ----------------------------------------------------------------------------------------
// Le code après « #liste= » : une lettre, puis le contenu en base64 (variante des adresses, base64url).
//   « z » : JSON compressé (deflate-raw) — les navigateurs récents ; « p » : JSON brut — repli sans compression.
// Le JSON (la « charge ») a des clés d'une lettre, pour que le lien reste court :
//   { v: 1 (version), p: pseudo, c: création (ms), x: expiration (ms), f: [favori, …] }
// Chaque favori est un tableau de 6 cases : [identifiant court OU lien complet, titre, adresse, source, date,
// [étiquettes]]. Pour un identifiant court, les cases 2 à 5 sont vides (retrouvées dans l'index).
const PARTAGE_DUREE_JOURS = 30;
const PARTAGE_PSEUDO_MAX = 30;
const PARTAGE_MAX_FAVORIS = 2000;       // au-delà, une liste reçue est refusée (lien fabriqué à la main)
const PARTAGE_PREFIXE = '#liste=';
const ETIQUETTE_MAX_PARTAGE = 30;
const PARTAGE_TITRE_MAX = 120;
// Identifiant court d'un article : les 12 caractères hexadécimaux de son adresse dans l'index (« /articles/<id>-… »)
const idDe = (url) => { const morceaux = /^\/articles\/([0-9a-f]{12})-/.exec(String(url || '')); return morceaux ? morceaux[1] : ''; };
const ID_COURT = /^[0-9a-f]{12}$/;

// ----- Petits outils -------------------------------------------------------------------------------------------
const dateCourte = (millisecondes) => new Date(millisecondes).toLocaleDateString('fr-FR');
const lienPour = (code) => `${location.origin}${PAGE_FAVORIS}${PARTAGE_PREFIXE}${code}`;
// Mes favoris, sans les valeurs qui ne sont pas des objets (fichier abîmé, ancienne version)
const entreesFavoris = () => Object.entries(getFavorites()).filter(([, data]) => data && typeof data === 'object');
const boutonValider = (texte, action, libelle = '') => boutonEtiquette('etiquette-confirmer', texte, libelle, action);
// « 1 favori », « 3 favoris » : le nombre et le mot, au pluriel au-delà de 1
const avecNombre = (nombre, mot) => `${nombre} ${mot}${nombre > 1 ? 's' : ''}`;
// Quitte le mode Sélectionner en vidant la sélection
function sortirDeSelection() {
  cartesChoisies = [];
  modeEtiquettes = '';
}
// Nom de l'hôte d'un lien (le champ « host » n'est pas dans le lien : il se déduit de l'adresse)
const hoteDe = (lien) => { try { return new URL(lien).hostname; } catch (e) { return ''; } };
// Titre affiché : celui de la liste, sinon l'hôte, sinon l'adresse elle-même
const titreDe = (favori) => favori.titre || hoteDe(favori.lien) || favori.lien;
// Texte d'un champ du lien : chaîne, coupée à une longueur raisonnable (une liste reçue peut être fabriquée)
const texteSur = (valeur, max = 300) => String(valeur == null ? '' : valeur).slice(0, max);

// ----- État ----------------------------------------------------------------------------------------------------
// Ce qui est ouvert sur la page : null (ses propres favoris), 'attente' (lien en cours de lecture),
// { erreur } (lien non valable), { expiree, pseudo } (lien périmé), ou la liste { pseudo, creee, expire, favoris }.
let listePartagee = null;
// Éditeur de lien dans le bandeau : null (fermé), ou { pseudo, lien, expire, erreur, info, portee, avecEtiquettes,
// lienCourt, lienCourtPour }. portee : 'tous' ou 'choisis' (les favoris sélectionnés).
let partage = null;
// À l'import : true = cartes et étiquettes, false = cartes seules (choix du destinataire, bandeau de la liste)
let importerEtiquettes = true;
// Message affiché une fois dans le bandeau (après l'ajout de favoris depuis une liste partagée)
let messagePartage = '';

// ----- Encodage ------------------------------------------------------------------------------------------------

// base64url : base64 sans « + », « / » ni « = », qui ont un sens dans une adresse
function versBase64Url(octets) {
  let texte = '';
  octets.forEach(octet => { texte += String.fromCharCode(octet); });
  return btoa(texte).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deBase64Url(texte) {
  const base = texte.replace(/-/g, '+').replace(/_/g, '/');
  // Les « = » de fin retirés à l'encodage sont remis : atob veut une longueur multiple de 4
  const binaire = atob(base + '='.repeat((4 - (base.length % 4)) % 4));
  return Uint8Array.from(binaire, caractere => caractere.charCodeAt(0));
}

// Fait passer des octets dans un flux de (dé)compression du navigateur et rend le résultat
async function transformerOctets(octets, transformation) {
  const flux = new Blob([octets]).stream().pipeThrough(transformation);
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

// Compression deflate-raw si le navigateur sait la faire (préfixe « z »), sinon le JSON brut (« p »).
// deflate-raw plutôt que gzip : pas d'en-tête ni de somme de contrôle, quelques octets de moins dans le lien.
async function encoderPartage(charge) {
  const octets = new TextEncoder().encode(JSON.stringify(charge));
  if (typeof CompressionStream === 'function') {
    return 'z' + versBase64Url(await transformerOctets(octets, new CompressionStream('deflate-raw')));
  }
  return 'p' + versBase64Url(octets);
}

// ----- Index des articles du site : raccourcit le lien et complète une liste reçue -----------------------------

let indexPartage = null;   // promesse de la Map lien → article (ou null si pas encore demandée)
// L'index est téléchargé une seule fois par page (la promesse est gardée). En cas d'échec, il sera redemandé au
// prochain appel ; en attendant, Map vide : le lien part complet (plus long) au lieu de ne pas partir.
function indexDesArticles() {
  if (!indexPartage) {
    indexPartage = fetch('/articles-index.json')
      .then(reponse => { if (!reponse.ok) throw new Error('index'); return reponse.json(); })
      .then(liste => new Map(liste.map(article => [article.link, article])))
      .catch(() => { indexPartage = null; return new Map(); });
  }
  return indexPartage;
}

// Image de l'article, telle que le site l'affiche dans ses propres cartes : prise dans l'index des articles
// (aperçu local /img/…, ou image de la source en https). Jamais une image donnée par la liste elle-même : une liste
// fabriquée pourrait sinon faire charger n'importe quelle adresse au destinataire.
function apercuDuSite(article) {
  const image = String(article && article.image || '');
  return /^\/img\/[^\s"<>]*$/.test(image) || /^https:\/\/[^\s"<>]+$/.test(image) ? image : '';
}

// Complète les favoris reçus depuis l'index : résout les identifiants courts (lien, titre, adresse, source, date)
// et complète les liens complets. Renvoie les favoris retrouvés et le nombre d'articles introuvables (un
// identifiant court dont l'article a quitté l'index depuis la création du lien).
async function completerDepuisIndex(favoris) {
  const index = await indexDesArticles();
  const parId = new Map();
  index.forEach(article => { const id = idDe(article.url); if (id) parId.set(id, article); });
  let introuvables = 0;
  favoris.forEach(favori => {
    if (favori.id) {
      const article = parId.get(favori.id);
      if (!article) { introuvables++; return; }
      favori.lien = article.link;
      favori.titre = article.title || '';
      favori.url = article.url || article.link;
      favori.source = article.source || '';
      favori.date = article.date || '';
      favori.host = article.host || hoteDe(article.link);
      favori.image = apercuDuSite(article);
      return;
    }
    // Lien complet : ce que la liste donne est gardé, l'index complète ce qui manque
    const article = index.get(favori.lien);
    if (!article) return;
    favori.titre = favori.titre || article.title || '';
    favori.url = favori.url && favori.url !== favori.lien ? favori.url : (article.url || favori.lien);
    favori.source = favori.source || article.source || '';
    favori.date = favori.date || article.date || '';
    favori.host = article.host || favori.host;
    favori.image = apercuDuSite(article);
  });
  // Un identifiant court non résolu n'a pas de lien : il est retiré
  return { favoris: favoris.filter(favori => favori.lien), introuvables };
}

// ----- Lecture d'une liste -------------------------------------------------------------------------------------

// Vérifie la forme de la liste reçue (voir « Format du lien ») et la traduit en objets lisibles. Rien d'autre que
// des textes et des nombres n'est accepté, chaque texte est coupé à sa longueur maximale, et un lien qui n'est ni
// http(s) ni un chemin du site est refusé (pas de « javascript: »). Lève une erreur si la forme ne va pas.
function validerCharge(charge) {
  if (!charge || typeof charge !== 'object' || charge.v !== 1 || !Array.isArray(charge.f)) throw new Error('forme');
  if (typeof charge.x !== 'number' || typeof charge.c !== 'number') throw new Error('dates');
  if (charge.f.length > PARTAGE_MAX_FAVORIS) throw new Error('trop long');
  const favoris = charge.f.map(entree => {
    if (!Array.isArray(entree) || entree.length !== 6) throw new Error('favori');
    const [reference, titre, adresse, source, date, etiquettesRecues] = entree;
    // Première case : identifiant court (article de l'index, résolu à l'ouverture) ou lien complet
    const ref = texteSur(reference, 2000);
    const estId = ID_COURT.test(ref);
    const lien = estId ? '' : ref;
    if (!estId && !/^https?:\/\//.test(lien) && !lien.startsWith('/')) throw new Error('lien');
    const etiquettes = Array.isArray(etiquettesRecues)
      ? etiquettesRecues.filter(nom => typeof nom === 'string').map(nom => texteSur(nom, ETIQUETTE_MAX_PARTAGE)) : [];
    return {
      id: estId ? ref : '', lien, titre: texteSur(titre, PARTAGE_TITRE_MAX), url: texteSur(adresse, 2000) || lien,
      source: texteSur(source, 60), date: texteSur(date, 20), host: hoteDe(lien),
      etiquettes: sansDoublon(etiquettes).slice(0, ETIQUETTES_PAR_FAVORI)
    };
  }).filter(favori => favori.lien || favori.id);
  return { pseudo: texteSur(charge.p, PARTAGE_PSEUDO_MAX) || 'Anonyme', creee: charge.c, expire: charge.x, favoris };
}

// Code du lien → liste vérifiée. Un lien « z » reçu par un navigateur sans DecompressionStream lève une erreur :
// il s'affiche alors comme « lien pas valable ».
async function decoderPartage(code) {
  const prefixe = code.charAt(0);
  const octets = deBase64Url(code.slice(1));
  let brut;
  if (prefixe === 'z') brut = await transformerOctets(octets, new DecompressionStream('deflate-raw'));
  else if (prefixe === 'p') brut = octets;
  else throw new Error('préfixe');
  return validerCharge(JSON.parse(new TextDecoder().decode(brut)));
}

// Affiche une liste lue (lien ou fichier) : complète depuis l'index, vérifie la date, puis réaffiche la page.
// L'expiration est vérifiée ici, dans le navigateur : ce n'est pas une révocation (voir les spécifications).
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
  // Un code de plus de 400 000 caractères est refusé d'office : on ne décompresse pas n'importe quoi
  if (!code || code.length > 400000) { listePartagee = { erreur: 'Ce lien n’est pas valable.' }; }
  else {
    listePartagee = 'attente';   // « Ouverture de la liste… » pendant le téléchargement de l'index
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

// ----- Vue de la liste partagée (dans la grille de la page, bandeau propre) ----------------------------------

// Étiquettes d'une liste reçue : affichées comme sur « Mes favoris » (mêmes couleurs), sans boutons (lecture seule).
// Aussi utilisée par mythiques.js.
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

// Remplace la page « Mes favoris » par la liste reçue (appelée par afficherFavoris tant que listePartagee est ouverte)
function afficherListePartagee() {
  const grille = document.getElementById('fav-grille');
  const barre = document.getElementById('fav-etiquettes');
  const bandeau = document.getElementById('fav-bandeau');
  barre.replaceChildren();
  bandeau.replaceChildren(...barreListePartagee());
  grille.replaceChildren();
  const message = (texte) => {
    const paragraphe = document.createElement('p');
    paragraphe.className = 'grille-vide';
    paragraphe.textContent = texte;
    grille.appendChild(paragraphe);
  };
  if (listePartagee === 'attente') return message('Ouverture de la liste…');
  if (listePartagee.erreur) return message(listePartagee.erreur);
  if (listePartagee.expiree) {
    return message(`Ce lien de ${listePartagee.pseudo} a expiré le ${dateCourte(listePartagee.expiree)}.`);
  }
  cartesVisibles = [];
  listePartagee.favoris.forEach(favori => {
    cartesVisibles.push(favori.lien);
    // Pas boiteCarte (accueil_favoris.js) : ces cartes ne sont pas des favoris de la personne (pas de ♡, pas de
    // bouton « Récupérer »), et leurs étiquettes sont en lecture seule
    const boite = document.createElement('div');
    boite.className = 'carte-fav';
    boite.dataset.cle = favori.lien;
    if (cartesChoisies.includes(favori.lien)) boite.classList.add('choisie');
    boite.append(creerCarte({
      adresse: adresseSure(favori.url || favori.lien),
      image: adresseSure(favori.image, ''),   // aperçu du site (index des articles), s'il existe
      source: favori.source || 'Article',
      meta: [favori.date, favori.host].filter(morceau => morceau).join(' · ') || 'Sans date',
      titre: titreDe(favori),
      extrait: '',
      favori: false
    }), etiquettesDeLecture(favori.etiquettes));
    grille.appendChild(boite);
  });
  if (!grille.children.length) message('Cette liste est vide.');
}

// Bandeau de la liste reçue : de qui elle vient, le choix « Importer », Sélectionner (puis Tout sélectionner,
// Tout désélectionner, Ajouter à mes favoris), Fermer la liste
function barreListePartagee() {
  // Pas encore de liste (lecture en cours, lien abîmé ou expiré) : seulement de quoi revenir
  if (!listePartagee.favoris) return [outilBandeau('Fermer la liste', 'fermer-partage', 'Revenir à mes favoris')];
  const nombre = cartesChoisies.length;
  const manquants = listePartagee.introuvables ? ` · ${avecNombre(listePartagee.introuvables, 'article')} introuvable${listePartagee.introuvables > 1 ? 's' : ''}` : '';
  const texte = messageBandeau(`Liste de ${listePartagee.pseudo || 'quelqu’un'} · ${avecNombre(listePartagee.favoris.length, 'favori')}${manquants} · valable jusqu’au ${dateCourte(listePartagee.expire)}`);
  const selection = modeEtiquettes === 'selection';
  const outil = outilBandeau;
  const importer = menuBandeau('partage-import', 'Importer',
    [['tout', 'cartes et étiquettes'], ['cartes', 'cartes seules']],
    importerEtiquettes ? 'tout' : 'cartes',
    (valeur) => { importerEtiquettes = valeur === 'tout'; }, rafraichirFavorisMenu);
  const elements = [texte, importer, outil(selection ? 'Terminé' : 'Sélectionner', 'selectionner', 'Choisir les favoris à ajouter à mes favoris')];
  if (selection) {
    const tout = outil('Tout sélectionner', 'tout-selectionner', 'Sélectionner toutes les cartes de la liste');
    tout.disabled = cartesVisibles.every(cle => cartesChoisies.includes(cle));
    const vider = outil('Tout désélectionner', 'tout-deselectionner', 'Retirer toutes les cartes de la sélection');
    vider.disabled = nombre === 0;
    const ajouter = outil(nombre ? `Ajouter ${nombre} à mes favoris` : 'Ajouter à mes favoris', 'ajouter-partage', 'Ajouter les favoris choisis à mes favoris');
    ajouter.disabled = nombre === 0;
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
  listePartagee.favoris.forEach(favori => {
    if (!cartesChoisies.includes(favori.lien)) return;
    const existant = favorites[favori.lien];
    if (existant) {
      if (importerEtiquettes) {
        const fusion = sansDoublon([...etiquettesDe(existant), ...favori.etiquettes]);
        existant.etiquettes = fusion.slice(0, ETIQUETTES_PAR_FAVORI);
      }
      dejaLa++;
    } else {
      // Même forme qu'un favori ajouté par le ♡ (favoriDepuisArticle, favoris.js) ; pas d'image : celle de la
      // liste n'est pas sûre, et les anciens favoris sont complétés depuis l'index (completerFavoris)
      favorites[favori.lien] = {
        ajoute: Date.now(),
        titre: titreDe(favori), title: titreDe(favori),
        lien: favori.lien, url: favori.url || favori.lien, image: '',
        date: favori.date, host: favori.host, source: favori.source, summary: '',
        etiquettes: importerEtiquettes ? favori.etiquettes : []
      };
      ajoutes++;
    }
  });
  saveFavorites(favorites);
  const bilan = `${avecNombre(ajoutes, 'favori')} ajouté${ajoutes > 1 ? 's' : ''}`
    + (dejaLa ? `, ${dejaLa} déjà dans vos favoris (étiquettes complétées)` : '') + '.';
  fermerListePartagee(bilan);
}

// ----- Créer un lien (éditeur dans le bandeau de « Mes favoris ») --------------------------------------------

function ouvrirPartage() {
  // Les favoris choisis (mode Sélectionner) sont partagés si la personne en a choisi ; sinon, tous.
  // Par défaut : cartes seules. Les étiquettes ne partent que si on les choisit (menu « Partager »).
  partage = { pseudo: '', lien: '', expire: 0, erreur: '', info: '', avecEtiquettes: false, portee: cartesChoisies.length ? 'choisis' : 'tous' };
  // Partager, c'est choisir des cartes : on passe directement en mode Sélectionner (pas de bouton à part)
  modeEtiquettes = 'selection';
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

// Contenu de la liste (voir « Format du lien »). Pour un article de l'index, seul son identifiant part : le
// destinataire retrouve le titre, l'adresse, la source et la date dans son index. L'adresse n'est écrite que si
// elle diffère du lien.
async function construireCharge(pseudo, entrees) {
  const maintenant = Date.now();
  const index = await indexDesArticles();
  return {
    v: 1, p: pseudo, c: maintenant, x: maintenant + PARTAGE_DUREE_JOURS * 24 * 60 * 60 * 1000,
    f: entrees.map(([cle, data]) => {
      const lien = texteSur(data.lien || cle, 2000);
      const etiquettes = partage.avecEtiquettes ? etiquettesDe(data) : [];
      const id = index.has(lien) ? idDe(index.get(lien).url) : '';
      if (id) return [id, '', '', '', '', etiquettes];
      const url = texteSur(data.url || lien, 2000);
      return [
        lien, texteSur(data.titre || data.title || 'Sans titre', PARTAGE_TITRE_MAX), url === lien ? '' : url,
        texteSur(data.source, 60), texteSur(data.date, 20), etiquettes
      ];
    })
  };
}

// Pseudo tapé dans l'éditeur (ou celui gardé si le champ n'est pas affiché)
function pseudoSaisi() {
  const champ = document.querySelector('#fav-bandeau [data-role="pseudo"]');
  return texteSur(champ ? champ.value.trim() : partage.pseudo, PARTAGE_PSEUDO_MAX).trim();
}

// « Créer le lien » : vérifie pseudo et favoris, fabrique le lien long, puis demande l'adresse courte au serveur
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
    const charge = await construireCharge(pseudo, entrees);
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

// Copie le lien dans le presse-papiers. Refusée par certains navigateurs (page non sécurisée, permission) : le
// lien reste alors sélectionné, à copier à la main.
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
// Code d'une adresse courte : 8 lettres minuscules ou chiffres (deploy/liens/liens_courts.py)
const CODE_LIEN_COURT = /^[a-z0-9]{8}$/;
// La réponse est-elle bien une adresse courte de ce site (https://<ce site>/l/<code>) ?
function estLienCourtDuSite(adresse) {
  const debut = location.origin + '/l/';
  return typeof adresse === 'string' && adresse.startsWith(debut) && CODE_LIEN_COURT.test(adresse.slice(debut.length));
}
async function creerLienCourt() {
  if (!partage || !partage.lien) return;
  const lien = partage.lien;
  const marque = lien.indexOf(PARTAGE_PREFIXE);
  const liste = marque >= 0 ? lien.slice(marque + PARTAGE_PREFIXE.length) : '';
  partage.info = 'Création du lien court…';
  rafraichirFavoris();
  let court = '';
  try {
    // credentials 'omit' : aucun cookie n'accompagne la liste ; redirect 'error' : une réponse qui redirige
    // (ailleurs) est traitée comme un échec
    const reponse = await fetch(LIENS_COURTS_ADRESSE, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ liste }),
      cache: 'no-store', credentials: 'omit', redirect: 'error'
    });
    const donnees = reponse.ok ? await reponse.json() : null;
    // Seule une adresse de ce site, de la forme /l/<code>, est affichée : une réponse venue d'ailleurs est ignorée
    if (donnees && estLienCourtDuSite(donnees.lien)) court = donnees.lien;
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

// Clic sur une carte pendant un partage : la carte est cochée ou décochée. Pas de limite de longueur : le lien
// envoyé est toujours l'adresse courte.
function choisirCartePartagee(cle) {
  const avant = cartesChoisies.slice();
  const apres = avant.includes(cle) ? avant.filter(choisie => choisie !== cle) : avant.concat(cle);
  // Cocher une carte, c'est partager la sélection : le menu passe sur « les choisis »
  if (partage.portee !== 'choisis' && apres.length) partage.portee = 'choisis';
  cartesChoisies = apres;
  afficherFavoris(getFavorites());
  const carte = [...document.querySelectorAll('#fav-grille .carte-fav')].find(boite => boite.dataset.cle === cle);
  carte?.querySelector(':scope > a.carte')?.focus();
}

// « Tout sélectionner » pendant un partage : toutes les cartes affichées. Pas de limite : le lien envoyé est
// toujours l'adresse courte.
function toutSelectionnerPartage() {
  cartesChoisies = cartesVisibles.slice();
  if (partage) partage.portee = 'choisis';
  afficherFavoris(getFavorites());
}

// Contenu de l'éditeur, dans le bandeau : quels favoris, avec ou sans étiquettes, pseudo, « Créer le lien », puis
// l'adresse courte à copier, les messages et « Fermer ». Chaque changement de choix efface le lien déjà créé : il
// ne correspondrait plus.
function editeurPartage() {
  // Le partage est toujours en mode Sélectionner (ouvrirPartage) : un clic sur une carte la coche
  const elements = [messageBandeau('Partager mes favoris')];
  if (modeEtiquettes === 'selection') {
    elements.push(outilBandeau('Tout sélectionner', 'tout-selectionner', 'Cocher toutes les cartes affichées pour le partage'));
  }
  // Quels favoris : tous, ou seulement ceux choisis dans « Mes favoris » (mode Sélectionner)
  const total = Object.keys(getFavorites()).length;
  const choisis = cartesChoisies.length;
  const portee = menuBandeau('partage-portee', 'Favoris',
    [['tous', `tous mes favoris (${total})`], ['choisis', `les choisis (${choisis})`, choisis === 0]],
    partage.portee,
    (valeur) => {
      partage.pseudo = pseudoSaisi() || partage.pseudo;
      partage.portee = valeur;
      partage.lien = '';
      partage.info = '';
    }, rafraichirFavorisMenu);
  elements.push(portee);
  // Ce qui part dans le lien : cartes et étiquettes, ou cartes seules (par défaut, ouvrirPartage)
  const contenu = menuBandeau('partage-contenu', 'Partager',
    [['tout', 'cartes et étiquettes'], ['cartes', 'cartes seules']],
    partage.avecEtiquettes ? 'tout' : 'cartes',
    (valeur) => {
      // Le pseudo tapé est gardé ; un lien déjà créé ne correspond plus au choix : il faut le recréer
      partage.pseudo = pseudoSaisi() || partage.pseudo;
      partage.avecEtiquettes = valeur === 'tout';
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
      elements.push(champ, boutonValider('Copier le lien', 'copier-lien-court', ''),
        messageBandeau(`Valable jusqu’au ${dateCourte(partage.expire)}.`));
    }
  }
  if (partage.info) elements.push(messageBandeau(partage.info, 'status'));
  if (partage.erreur) {
    const erreur = messageBandeau(partage.erreur, 'alert');
    erreur.classList.add('erreur');
    elements.push(erreur);
  }
  elements.push(boutonEtiquette('etiquette-annuler', 'Fermer', '', 'fermer-partage-editeur'));
  return elements;
}

// ----- Étiquettes d'un article partagé (bouton 📤) : dans le « # » de l'adresse, jamais envoyées au site -------

const ETIQUETTES_EN_ADRESSE = 'etiquettes=';

// Adresse de l'article, avec ses étiquettes si l'article est en favori et étiqueté (partage.js).
// Le cœur ♡ porte le lien d'origine de l'article : on le cherche dans la barre du bas (nav) ou la carte ouverte.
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

// Étiquettes portées par l'adresse ouverte (vides si l'adresse n'en a pas). Nettoyées comme une saisie : l'adresse
// peut avoir été modifiée à la main.
function etiquettesDeLAdresse() {
  const debut = '#' + ETIQUETTES_EN_ADRESSE;
  if (!location.hash.startsWith(debut)) return [];
  const noms = location.hash.slice(debut.length).split(',').map(morceau => {
    try { return decodeURIComponent(morceau); } catch (e) { return ''; }   // « % » mal formé : ignoré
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
    // Comme un clic sur ♡ : l'article devient un favori, avec exactement les mêmes données
    if (!getFavorites()[cle] && coeur) coeur.click();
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
