// Graphe des étiquettes : onglet « Graphe » de la page Mes favoris (/menu/favoris/#graphe ; onglets : historique.js,
// ONGLETS_FAVORIS). Une bulle par étiquette posée sur au moins un favori, d'autant plus grosse qu'elle a de cartes ;
// un trait entre deux étiquettes posées sur la même carte, d'autant plus épais qu'elles le sont souvent.
// Toucher une bulle ou un trait montre ses cartes dessous (boiteCarte, accueil_favoris.js).
// Tout est calculé dans le navigateur à partir des favoris : rien n'est écrit ici, rien n'est envoyé au site.
//
// Dessin en SVG, sans bibliothèque et sans animation : le placement est calculé d'un coup, sans hasard (mêmes
// étiquettes, même dessin). Il n'y a donc rien à couper pour le mode sobre ou « réduire les animations ».
// Au clavier et aux lecteurs d'écran : les bulles sont des boutons ; les traits, trop fins pour en être, se
// retrouvent dans la liste « Voir en liste », avec toutes les étiquettes.

const GRAPHE_BULLES = 30;             // bulles dessinées au plus (les plus utilisées) : au-delà, les noms se chevauchent
const GRAPHE_BULLES_ETROIT = 18;      // idem sur téléphone
const GRAPHE_LARGEUR_ETROITE = 600;   // largeur du dessin (px) en dessous de laquelle il est « étroit »
const GRAPHE_NOM_MAX = 16;            // caractères d'un nom sous sa bulle (le nom entier : bulle d'aide et liste)
const GRAPHE_CARTES_PAR_LOT = 20;     // cartes montrées à la fois sous le graphe
const SVG_NS = 'http://www.w3.org/2000/svg';

let choixGraphe = [];        // ce qui est choisi : [] (rien), [étiquette] (une bulle), [étiquette, étiquette] (un trait)
let largeurGraphe = 0;       // largeur du dernier dessin : le graphe n'est refait que si elle change
let donneesDuGraphe = null;  // données du dernier dessin (calculerGraphe)

const cleLien = (a, b) => JSON.stringify([a, b].sort());   // les deux sens d'un trait ont la même clé
const accorder = (nombre, mot) => `${nombre} ${mot}${nombre > 1 ? 's' : ''}`;

// ----- Données

// Lit les favoris : { noms (de la plus à la moins utilisée), cartes : nom → [[clé, données]], liens : [{ a, b, poids }] }
// (du plus au moins fort). Les étiquettes sont écrites comme dans la barre (canonique) : « Écologie » = « écologie ».
function calculerGraphe(favorites = getFavorites()) {
  const { canonique } = etiquettesRangees(favorites);
  const cartes = new Map();
  const liens = new Map();
  Object.entries(favorites).forEach(([cle, data]) => {
    if (!data || typeof data !== 'object') return;   // fichier importé abîmé
    const noms = [...new Set(etiquettesDe(data).map(canonique))];
    noms.forEach((nom, i) => {
      if (!cartes.has(nom)) cartes.set(nom, []);
      cartes.get(nom).push([cle, data]);
      noms.slice(i + 1).forEach(autre => {
        const cleTrait = cleLien(nom, autre);
        const lien = liens.get(cleTrait) || { a: nom, b: autre, poids: 0 };
        lien.poids++;
        liens.set(cleTrait, lien);
      });
    });
  });
  const noms = [...cartes.keys()].sort((a, b) => cartes.get(b).length - cartes.get(a).length || comparerNoms(a, b));
  return { noms, cartes, liens: [...liens.values()].sort((x, y) => y.poids - x.poids) };
}

// Cartes du choix : celles de l'étiquette, ou celles qui portent les deux ; la dernière ajoutée d'abord
function cartesDuChoix(donnees, choix) {
  const [premiere, seconde] = choix;
  const clesSeconde = seconde && new Set((donnees.cartes.get(seconde) || []).map(([cle]) => cle));
  return (donnees.cartes.get(premiere) || [])
    .filter(([cle]) => !clesSeconde || clesSeconde.has(cle))
    .sort(([, x], [, y]) => horodatageAjout(y) - horodatageAjout(x));
}

// ----- Placement des bulles

// Garde une bulle (et son nom, dessous) dans le dessin
function retenirBulle(bulle, largeur, hauteur) {
  const marge = 6;
  bulle.x = Math.min(Math.max(bulle.x, bulle.demiLargeur + marge), largeur - bulle.demiLargeur - marge);
  bulle.y = Math.min(Math.max(bulle.y, bulle.rayon + marge), hauteur - bulle.rayon - bulle.sousBulle - marge);
}

// Ramène les positions d'un axe (« x » ou « y ») entre deux bornes. Une seule bulle, ou toutes au même endroit : au milieu.
// Étirement limité à 2 : deux bulles voisines ne sont pas envoyées aux deux bouts du dessin.
function etirer(bulles, axe, debut, fin) {
  const valeurs = bulles.map(bulle => bulle[axe]);
  const min = Math.min(...valeurs), max = Math.max(...valeurs);
  const echelle = max > min ? Math.min(2, (fin - debut) / (max - min)) : 0;
  bulles.forEach(bulle => { bulle[axe] = (debut + fin) / 2 + (bulle[axe] - (min + max) / 2) * echelle; });
}

// Place les bulles (x, y) : elles se repoussent toutes, celles qui sont reliées s'attirent (méthode de Fruchterman et
// Reingold), le tout est étiré aux dimensions du dessin, puis celles qui se recouvrent encore, nom compris, sont écartées.
function placerBulles(bulles, liens, largeur, hauteur) {
  const parNom = new Map(bulles.map(bulle => [bulle.nom, bulle]));
  const centreX = largeur / 2, centreY = hauteur / 2;
  // Départ en spirale depuis le centre (angle d'or) : jamais deux bulles au même point, la plus utilisée au milieu
  bulles.forEach((bulle, i) => {
    const eloignement = 0.45 * Math.sqrt(i / bulles.length);
    bulle.x = centreX + Math.cos(i * 2.4) * eloignement * largeur;
    bulle.y = centreY + Math.sin(i * 2.4) * eloignement * hauteur;
  });
  const distanceIdeale = 0.7 * Math.sqrt(largeur * hauteur / Math.max(1, bulles.length));
  const TOURS = 250;
  for (let tour = 0; tour < TOURS; tour++) {
    const pasMax = largeur / 10 * (1 - tour / TOURS);   // de moins en moins de mouvement : le dessin se fige
    // Rappel vers le centre : sans lui, les groupes sans lien entre eux s'éloignent sans fin
    bulles.forEach(bulle => { bulle.dx = (centreX - bulle.x) * 1.5; bulle.dy = (centreY - bulle.y) * 1.5; });
    bulles.forEach((a, i) => bulles.slice(i + 1).forEach(b => {
      const ecartX = a.x - b.x, ecartY = a.y - b.y;
      const distance = Math.max(1, Math.hypot(ecartX, ecartY));
      const force = distanceIdeale ** 2 / distance ** 2;
      a.dx += ecartX * force; a.dy += ecartY * force;
      b.dx -= ecartX * force; b.dy -= ecartY * force;
    }));
    liens.forEach(lien => {
      const a = parNom.get(lien.a), b = parNom.get(lien.b);
      const ecartX = a.x - b.x, ecartY = a.y - b.y;
      const force = Math.hypot(ecartX, ecartY) / distanceIdeale * Math.min(1, 0.4 + lien.poids / 10);
      a.dx -= ecartX * force; a.dy -= ecartY * force;
      b.dx += ecartX * force; b.dy += ecartY * force;
    });
    bulles.forEach(bulle => {
      const longueur = Math.max(1, Math.hypot(bulle.dx, bulle.dy));
      bulle.x += bulle.dx / longueur * Math.min(longueur, pasMax);
      bulle.y += bulle.dy / longueur * Math.min(longueur, pasMax);
    });
  }
  // Pas de bords pendant le calcul (les bulles s'y écrasaient, le centre restait vide) : les positions sont ramenées
  // aux dimensions du dessin ensuite, en largeur et en hauteur séparément, pour le remplir.
  etirer(bulles, 'x', 60, largeur - 60);
  etirer(bulles, 'y', 36, hauteur - 56);
  bulles.forEach(bulle => retenirBulle(bulle, largeur, hauteur));
  // Chevauchements : chaque bulle est un rectangle (le rond et son nom) ; deux rectangles qui se recouvrent s'écartent
  // dans le sens où il y a le moins à bouger. Le centre du rectangle est sous celui du rond : le nom est dessous.
  const milieu = (bulle) => bulle.y + bulle.sousBulle / 2;
  for (let tour = 0; tour < 600; tour++) {
    let bouge = false;
    bulles.forEach((a, i) => bulles.slice(i + 1).forEach(b => {
      const tropX = a.demiLargeur + b.demiLargeur + 8 - Math.abs(a.x - b.x);
      const tropY = a.rayon + b.rayon + (a.sousBulle + b.sousBulle) / 2 + 6 - Math.abs(milieu(a) - milieu(b));
      if (tropX <= 0 || tropY <= 0) return;
      bouge = true;
      if (tropX < tropY) {
        const sens = a.x < b.x ? -1 : 1;
        a.x += sens * tropX / 2; b.x -= sens * tropX / 2;
      } else {
        const sens = milieu(a) < milieu(b) ? -1 : 1;
        a.y += sens * tropY / 2; b.y -= sens * tropY / 2;
      }
      retenirBulle(a, largeur, hauteur);
      retenirBulle(b, largeur, hauteur);
    }));
    if (!bouge) break;
  }
}

// ----- Dessin

function elementSvg(nom, attributs = {}) {
  const element = document.createElementNS(SVG_NS, nom);
  Object.entries(attributs).forEach(([cle, valeur]) => element.setAttribute(cle, valeur));
  return element;
}

// Bulle d'aide d'un élément du dessin (au survol)
function titreSvg(texte) {
  const titre = elementSvg('title');
  titre.textContent = texte;
  return titre;
}

// Trait entre deux bulles : une ligne visible, et une plus large, invisible, pour qu'un doigt puisse la toucher
function dessinerTrait(lien, a, b) {
  const trait = elementSvg('g', { class: 'graphe-trait', 'aria-hidden': 'true' });
  trait.dataset.graphe = JSON.stringify([lien.a, lien.b]);
  const bouts = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  trait.append(
    titreSvg(`${lien.a} + ${lien.b} : ${accorder(lien.poids, 'carte')}`),
    elementSvg('line', { ...bouts, class: 'graphe-trait-zone' }),
    elementSvg('line', { ...bouts, class: 'graphe-trait-visible', 'stroke-width': Math.min(8, 1 + lien.poids) }));
  return trait;
}

function dessinerBulle(bulle, couleurs) {
  const groupe = elementSvg('g', { class: 'graphe-bulle', role: 'button', tabindex: '0', 'aria-pressed': 'false',
                                   'aria-label': `${bulle.nom}, ${accorder(bulle.compte, 'carte')}`,
                                   transform: `translate(${bulle.x} ${bulle.y})` });
  groupe.dataset.graphe = JSON.stringify([bulle.nom]);
  appliquerCouleur(groupe, bulle.nom, couleurs);
  const nombre = elementSvg('text', { class: 'graphe-nombre', dy: '0.35em' });
  nombre.textContent = bulle.compte;
  const nom = elementSvg('text', { class: 'graphe-nom', y: bulle.rayon + 15 });
  nom.textContent = bulle.libelle;
  groupe.append(
    titreSvg(`${bulle.nom} : ${accorder(bulle.compte, 'carte')}`),
    elementSvg('circle', { class: 'graphe-zone', r: Math.max(22, bulle.rayon) }),   // cible du doigt : 44 px au moins
    elementSvg('circle', { class: 'graphe-rond', r: bulle.rayon }), nombre, nom);
  return groupe;
}

// Bulle d'une étiquette, pas encore placée. La largeur du nom est estimée (7,4 px par lettre) : la mesurer
// demanderait de dessiner d'abord.
function preparerBulle(nom, compte, compteMax) {
  const libelle = nom.length > GRAPHE_NOM_MAX ? nom.slice(0, GRAPHE_NOM_MAX - 1) + '…' : nom;
  const rayon = Math.round(12 + 16 * Math.sqrt(compte / compteMax));
  return { nom, libelle, compte, rayon, demiLargeur: Math.max(22, rayon, libelle.length * 3.7), sousBulle: 20 };
}

function dessinerGraphe(zone, donnees) {
  const largeur = Math.max(260, zone.clientWidth || 800);
  largeurGraphe = zone.clientWidth;
  const noms = donnees.noms.slice(0, largeur < GRAPHE_LARGEUR_ETROITE ? GRAPHE_BULLES_ETROIT : GRAPHE_BULLES);
  const compteMax = donnees.cartes.get(noms[0]).length;
  const bulles = noms.map(nom => preparerBulle(nom, donnees.cartes.get(nom).length, compteMax));
  // Hauteur selon la place que prennent les bulles : peu d'étiquettes, petit dessin ; les cartes restent visibles dessous
  const surface = bulles.reduce((somme, b) => somme + 2 * b.demiLargeur * (2 * b.rayon + b.sousBulle), 0);
  // (520 px au plus), mais assez haut pour ne pas tout aligner sur un écran large (au moins 160 px + 18 par bulle)
  const hauteur = Math.round(Math.min(520, Math.max(160 + 18 * bulles.length, surface * 3 / largeur)));
  const parNom = new Map(bulles.map(bulle => [bulle.nom, bulle]));
  const liens = donnees.liens.filter(lien => parNom.has(lien.a) && parNom.has(lien.b));
  placerBulles(bulles, liens, largeur, hauteur);
  bulles.forEach(bulle => { bulle.x = Math.round(bulle.x); bulle.y = Math.round(bulle.y); });

  const svg = elementSvg('svg', { class: 'graphe-dessin', viewBox: `0 0 ${largeur} ${hauteur}`, role: 'group',
                                  'aria-label': 'Graphe de mes étiquettes' });
  const couleurs = lireCouleurs();
  // Les traits d'abord : en SVG, ce qui vient après passe par-dessus
  svg.append(...liens.map(lien => dessinerTrait(lien, parNom.get(lien.a), parNom.get(lien.b))),
             ...bulles.map(bulle => dessinerBulle(bulle, couleurs)));
  // Dessin refait (écran tourné, favori changé) : la bulle qui avait le focus le garde
  const focus = zone.contains(document.activeElement) ? document.activeElement.dataset.graphe : null;
  zone.replaceChildren(svg);
  if (focus) [...svg.querySelectorAll('.graphe-bulle')].find(g => g.dataset.graphe === focus)?.focus();
}

// « Voir en liste » : chaque étiquette, et celles qu'elle croise. Les mêmes choix que le dessin, en vrais boutons.
function remplirListeGraphe(liste, donnees) {
  const bouton = (choix, texte, libelle) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'graphe-choix';
    b.dataset.graphe = JSON.stringify(choix);
    b.setAttribute('aria-label', libelle);
    b.setAttribute('aria-pressed', 'false');
    b.textContent = texte;
    return b;
  };
  liste.replaceChildren(...donnees.noms.map(nom => {
    const ligne = document.createElement('li');
    const compte = donnees.cartes.get(nom).length;
    ligne.append(bouton([nom], `${nom} (${compte})`, `${nom}, ${accorder(compte, 'carte')}`));
    const voisins = donnees.liens.filter(lien => lien.a === nom || lien.b === nom);
    if (voisins.length) ligne.append(' avec ');
    voisins.forEach(lien => {
      const autre = lien.a === nom ? lien.b : lien.a;
      ligne.append(bouton([lien.a, lien.b], `${autre} (${lien.poids})`, `${nom} et ${autre}, ${accorder(lien.poids, 'carte')}`), ' ');
    });
    return ligne;
  }));
}

// ----- Choix d'une bulle ou d'un trait

// Met en avant ce qui est choisi (et les bulles voisines), estompe le reste. Sans refaire le dessin : le focus reste.
function marquerChoixGraphe(section) {
  const cleChoisie = choixGraphe.length === 2 ? cleLien(...choixGraphe) : null;
  const enAvant = new Set(choixGraphe);
  if (choixGraphe.length === 1) {
    donneesDuGraphe.liens.forEach(({ a, b }) => {
      if (a === choixGraphe[0]) enAvant.add(b);
      if (b === choixGraphe[0]) enAvant.add(a);
    });
  }
  section.querySelectorAll('[data-graphe]').forEach(element => {
    const noms = JSON.parse(element.dataset.graphe);
    const choisi = noms.length === choixGraphe.length
      && (noms.length === 2 ? cleLien(...noms) === cleChoisie : noms[0] === choixGraphe[0]);
    element.classList.toggle('choisi', choisi);
    if (element.hasAttribute('aria-pressed')) element.setAttribute('aria-pressed', String(choisi));
    // Trait : gardé s'il est choisi, ou s'il part de la bulle choisie ; bulle : gardée si elle est en avant
    const garde = choisi || (noms.length === 1 ? enAvant.has(noms[0]) : choixGraphe.length === 1 && noms.includes(choixGraphe[0]));
    element.classList.toggle('estompe', choixGraphe.length > 0 && !garde);
  });
}

// Cartes du choix, sous le graphe, par lots
function afficherCartesGraphe(section) {
  const titre = section.querySelector('.graphe-titre');
  const grille = section.querySelector('.graphe-cartes > .grille');
  const suite = section.querySelector('.graphe-suite');
  grille.replaceChildren();
  suite.hidden = true;
  if (!choixGraphe.length) {
    titre.textContent = 'Touche une bulle ou un trait pour voir ses cartes.';
    return;
  }
  const cartes = cartesDuChoix(donneesDuGraphe, choixGraphe);
  titre.textContent = `${choixGraphe.join(' + ')} : ${accorder(cartes.length, 'carte')}`;
  // Lus une seule fois pour toutes les cartes (voir boiteCarte)
  const mythiques = getMythiques(), notes = lireNotes();
  const ajouterLot = () => {
    const debut = grille.children.length;
    grille.append(...cartes.slice(debut, debut + GRAPHE_CARTES_PAR_LOT).map(([cle, data]) => boiteCarte(cle, data, { mythiques, notes })));
    suite.hidden = grille.children.length >= cartes.length;
    return grille.children[debut];
  };
  ajouterLot();
  // Le bouton disparaît au dernier lot : le focus passe à la première carte ajoutée
  suite.onclick = () => ajouterLot()?.querySelector('a.carte')?.focus();
}

// Choisit une bulle ou un trait ; le même une seconde fois : plus rien de choisi
function choisirDansGraphe(noms) {
  const section = document.getElementById('graphe-etiquettes');
  if (!section || !donneesDuGraphe) return;
  const deja = noms.length === choixGraphe.length && noms.every(nom => choixGraphe.includes(nom));
  choixGraphe = deja ? [] : noms;
  marquerChoixGraphe(section);
  afficherCartesGraphe(section);
}

// ----- Onglet

// Panneau de l'onglet, posé par installerOngletLus (historique.js) après « Ma collection »
function creerSectionGraphe() {
  if (document.getElementById('graphe-etiquettes')) return null;
  const section = document.createElement('section');
  section.id = 'graphe-etiquettes';
  section.className = 'graphe-etiquettes';
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'onglet-graphe');
  section.hidden = true;
  // Balisage fixe (aucune donnée dedans) : les noms d'étiquettes sont toujours posés par textContent
  section.innerHTML = '<p class="graphe-resume"></p>'
    + '<div class="graphe-contenu"><div class="graphe-zone-dessin"></div>'
    + '<details class="graphe-liste"><summary>Voir en liste</summary><ul></ul></details>'
    + '<div class="graphe-cartes"><h2 class="graphe-titre" aria-live="polite"></h2><div class="grille"></div>'
    + '<button type="button" class="menu-button graphe-suite" hidden>Afficher la suite</button></div></div>';

  section.addEventListener('click', (e) => {
    const element = e.target.closest('[data-graphe]');
    if (element) choisirDansGraphe(JSON.parse(element.dataset.graphe));
  });
  // Une bulle n'est pas un vrai <button> (impossible en SVG) : Entrée et Espace sont à brancher
  section.addEventListener('keydown', (e) => {
    const bulle = e.target.closest('.graphe-bulle');
    if (!bulle || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();   // Espace ferait défiler la page
    choisirDansGraphe(JSON.parse(bulle.dataset.graphe));
  });
  // Écran tourné, fenêtre redimensionnée : le dessin suit la largeur. Onglet caché (largeur 0) : rien à faire.
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      const zone = section.querySelector('.graphe-zone-dessin');
      if (section.hidden || !zone.clientWidth || zone.clientWidth === largeurGraphe) return;
      afficherGraphe();
    }).observe(section);
  }
  return section;
}

function afficherGraphe() {
  const section = document.getElementById('graphe-etiquettes');
  if (!section) return;
  const donnees = donneesDuGraphe = calculerGraphe();
  const resume = section.querySelector('.graphe-resume');
  const vide = donnees.noms.length === 0;
  section.querySelector('.graphe-contenu').hidden = vide;
  if (vide) {
    choixGraphe = [];
    section.querySelector('.graphe-zone-dessin').replaceChildren();
    resume.textContent = 'Aucune étiquette sur tes favoris pour le moment. Pose plusieurs étiquettes sur une même carte '
      + '(le « + » de la carte) : elles seront reliées ici. ';
    resume.appendChild(lienAide('tes-favoris'));
    return;
  }
  // Étiquette renommée ou supprimée, favori retiré : un choix qui n'a plus de carte est oublié
  if (choixGraphe.length && !cartesDuChoix(donnees, choixGraphe).length) choixGraphe = [];
  dessinerGraphe(section.querySelector('.graphe-zone-dessin'), donnees);
  // Seulement les deux nombres (choix de l'utilisatrice), plus l'aide s'il n'y a aucun lien
  resume.textContent = `${accorder(donnees.noms.length, 'étiquette')}, ${accorder(donnees.liens.length, 'lien')}`
    + (donnees.liens.length ? '' : '. Pose plusieurs étiquettes sur une même carte pour les relier.');
  remplirListeGraphe(section.querySelector('.graphe-liste ul'), donnees);
  marquerChoixGraphe(section);
  afficherCartesGraphe(section);
}

// Favori ajouté, retiré, récupéré, étiquette changée (saveFavorites) : le graphe affiché suit
document.addEventListener('kioske-favoris', () => {
  if (document.getElementById('graphe-etiquettes')?.hidden === false) afficherGraphe();
});
