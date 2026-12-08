// « Mon KiosKe » (/site/?vue=mon-kioske) : la même page que l'accueil, réglée par la personne. L'Accueil (/site/) est
// le même pour tout le monde ; les sources cochées (flux_personnalise.js) et les blocs masqués par l'œil 👁
// (accueil_personnalisation.js) n'agissent qu'ici. Une seule page HTML pour les deux vues : rien de plus à construire
// ni à ouvrir dans nginx. La vue est lue une fois, à l'ouverture (VUE_MON_KIOSKE, barre.js).
// Ce fichier : l'en-tête de la vue, la question de départ (« Qu'est-ce qui t'intéresse ? ») et, sur l'Accueil, l'annonce
// faite une fois aux personnes qui avaient déjà réglé leur accueil.
//
// Gardé dans le navigateur (localStorage) :
//   kioske_mon_kioske_vu  « 1 » quand la vue a été ouverte ou l'annonce fermée (donnée)
//   kioske_accueil_ordre  { nom du panneau, ou '' pour la page : [noms des blocs] }, l'ordre choisi (réglage)

const CLE_MON_KIOSKE_VU = 'kioske_mon_kioske_vu';
const CLE_ORDRE_BLOCS = 'kioske_accueil_ordre';
const GALERIES_MON_KIOSKE = '.galerie-unes, .galerie-plus-lus, .galerie-nouveautes, .galerie-derniers';

// Tout de suite, pas à DOMContentLoaded : carte_ouverte.js, plus loin dans le bundle, retient le titre de la page
if (VUE_MON_KIOSKE) document.title = 'Mon KiosKe : mes sources, mes blocs';

// A-t-on réglé quelque chose ? (sources cochées, ou blocs masqués)
function monKioskeRegle() {
  const masques = lireMasquesEnregistres();
  return isFluxPersonnalise() || masques.panneaux.length + masques.categories.length > 0;
}

// La question de départ est-elle à poser ? Décidé à l'ouverture et quand le choix des sources change, pas à chaque
// filtrage : réafficher le dernier bloc masqué ne doit pas faire disparaître la page.
let questionMonKioske = false;

function marquerMonKioskeVu() {
  try { localStorage.setItem(CLE_MON_KIOSKE_VU, '1'); } catch (e) {}
}

// Un article de cette source (nom affiché) fait-il partie de Mon KiosKe ? Toujours vrai sur l'Accueil ou sans choix.
function sourceDansMonKioske(nom) {
  if (!VUE_MON_KIOSKE || !isFluxPersonnalise()) return true;
  const cle = cleDeNomSource(nom);
  return !!cle && sourceVisible(getCustomFluxSources(), cle, getSourcesConnues());
}

function boutonMonKioske(texte, classe, action) {
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = classe;
  bouton.textContent = texte;
  bouton.addEventListener('click', action);
  return bouton;
}

// ----- En-tête de la vue

// Le h1 de l'accueil (caché à l'écran) devient le titre visible, dans une boîte avec le compte et le bouton.
function creerEnteteMonKioske() {
  const main = document.querySelector('main.panel');
  const titre = main && main.querySelector(':scope > h1');
  if (!titre) return;
  const entete = document.createElement('div');
  entete.className = 'mon-kioske-entete';
  main.insertBefore(entete, titre);
  titre.className = 'mon-kioske-titre';
  titre.textContent = 'Mon KiosKe';
  const compte = document.createElement('p');
  compte.className = 'mon-kioske-compte';
  entete.append(titre, compte,
    boutonMonKioske('⚙ Choisir mes sources', 'panneau-bouton mon-kioske-choisir', () => ouvrirPersonnalisation()));
}

// Met à jour la vue après un filtrage (appelée à la fin d'appliquerFiltreAccueil)
function majMonKioske() {
  const main = document.querySelector('main.panel');
  if (!VUE_MON_KIOSKE || !main) return;
  main.classList.toggle('mon-kioske-a-creer', questionMonKioske);
  const compte = main.querySelector('.mon-kioske-compte');
  if (compte) {
    const toutes = clesDesSourcesAffichees();
    const choix = getCustomFluxSources(), connues = getSourcesConnues();
    const miennes = isFluxPersonnalise() ? toutes.filter(cle => sourceVisible(choix, cle, connues)) : toutes;
    compte.textContent = miennes.length === toutes.length ? `Toutes les sources (${toutes.length})`
      : `${miennes.length} source${miennes.length > 1 ? 's' : ''} sur ${toutes.length}`;
  }
  // Une galerie dont aucune carte n'est à ces sources disparaît, titre compris
  main.querySelectorAll(GALERIES_MON_KIOSKE).forEach(bloc => {
    bloc.classList.toggle('mon-kioske-vide',
      ![...bloc.querySelectorAll('.galerie-carte-wrapper:not(.galerie-copie)')].some(carte => carte.style.display !== 'none'));
  });
}

// Les douze cartes de départ d'une galerie sont celles de tout le monde : il peut n'en rester que deux ou trois, voire
// aucune. Dans ce cas la suite est chargée sans attendre un geste (galerie.js), sinon la galerie paraîtrait vide.
// À part de majMonKioske : ajouterPaquet refait le filtrage, qui la rappellerait sans fin.
function remplirGaleriesMonKioske() {
  if (!VUE_MON_KIOSKE || questionMonKioske) return;
  document.querySelectorAll(GALERIES_MON_KIOSKE).forEach(bloc => {
    const galerie = bloc.querySelector('.galerie');
    if (!galerie || [...galerie.querySelectorAll(ORIGINALES)].filter(visible).length >= MIN_CARTES_BOUCLE) return;
    if (galerie.dataset.complete === '1') ajouterPaquet(galerie);
    else completerGalerie(galerie);
  });
}

// Le choix des sources vient de changer (saveCustomFluxSources) : avant le filtrage, puis après
function avantFiltrageMonKioske() {
  questionMonKioske = VUE_MON_KIOSKE && !monKioskeRegle();
  // Panneaux de catégorie déjà ouverts : ils gardaient les articles de l'ancien choix
  if (VUE_MON_KIOSKE) document.querySelectorAll('[id^="container-cat-"], #container-custom-flux-articles').forEach(p => p.remove());
}

// ----- Ordre des blocs (flèches ↑ ↓ des titres)

// Deux niveaux : les blocs de la page (panneaux, catégories hors panneau), et les catégories d'un panneau, qui se
// rangent à l'intérieur de leur panneau.
const nomDuBloc = bloc => bloc.querySelector(':scope > [data-category-name]')?.dataset.categoryName || '';
const blocsFreres = bloc => [...bloc.parentElement.children].filter(f =>
  f.matches(bloc.matches('.sous-categorie') ? '.sous-categorie' : '.groupe'));
const cleDuNiveau = bloc => bloc.matches('.sous-categorie') ? nomDuBloc(bloc.closest('.groupe')) : '';
const blocAffiche = bloc => bloc.style.display !== 'none';   // les blocs sans source choisie sont cachés

// Un groupe de blocs frères par niveau (le premier bloc de chacun suffit à retrouver les autres)
function niveauxDeBlocs() {
  return [document.querySelector('.groupes > .groupe'),
          ...[...document.querySelectorAll('.groupes > .groupe')].map(g => g.querySelector(':scope > .sous-categorie'))].filter(b => b);
}

function ordreEnregistre() {
  const ordre = lireJsonLocal(CLE_ORDRE_BLOCS, null);
  return ordre && typeof ordre === 'object' && !Array.isArray(ordre) ? ordre : null;
}

let ordreDOrigine = null;   // l'ordre du site, relevé avant tout rangement

function rangerBlocs(ordre) {
  niveauxDeBlocs().forEach(premier => {
    const noms = ordre[cleDuNiveau(premier)];
    if (!Array.isArray(noms)) return;
    const blocs = blocsFreres(premier);
    const apres = blocs[blocs.length - 1].nextSibling, parent = premier.parentElement;
    // Un bloc absent de la liste (ajouté au site depuis) va à la fin, dans l'ordre du site
    const rang = bloc => { const i = noms.indexOf(nomDuBloc(bloc)); return i < 0 ? noms.length : i; };
    blocs.sort((a, b) => rang(a) - rang(b)).forEach(bloc => parent.insertBefore(bloc, apres));
  });
}

function appliquerOrdreBlocs() {
  ordreDOrigine = Object.fromEntries(niveauxDeBlocs().map(b => [cleDuNiveau(b), blocsFreres(b).map(nomDuBloc)]));
  const ordre = ordreEnregistre();
  if (ordre) rangerBlocs(ordre);
}

function remettreOrdreDOrigine() {
  try { localStorage.removeItem(CLE_ORDRE_BLOCS); } catch (e) {}
  rangerBlocs(ordreDOrigine);
  majBoutonsAccueil();
}

// Voisin avec qui échanger : le bloc affiché juste avant (monter) ou juste après ; null au bout de la liste
function voisinDeBloc(bloc, monter) {
  const freres = blocsFreres(bloc).filter(blocAffiche);
  return freres[freres.indexOf(bloc) + (monter ? -1 : 1)] || null;
}

function deplacerBloc(bouton) {
  const bloc = bouton.closest('.sous-categorie, .groupe');
  const monter = bouton.dataset.action === 'monter';
  const voisin = voisinDeBloc(bloc, monter);
  if (!voisin) return;
  const avant = bouton.getBoundingClientRect().top;
  // C'est le voisin qui bouge dans la page, jamais le bloc : déplacer un élément lui fait perdre le focus
  if (monter) bloc.after(voisin); else bloc.before(voisin);
  // La page suit le bloc : la flèche reste sous le doigt, on peut appuyer plusieurs fois de suite
  window.scrollBy({ top: bouton.getBoundingClientRect().top - avant, behavior: 'instant' });
  ecrireLocal(CLE_ORDRE_BLOCS, { ...ordreEnregistre(), [cleDuNiveau(bloc)]: blocsFreres(bloc).map(nomDuBloc) });
  majBoutonsAccueil();
  const freres = blocsFreres(bloc).filter(blocAffiche);
  annoncerDeplacement(`${nomDuBloc(bloc)} : position ${freres.indexOf(bloc) + 1} sur ${freres.length}`);
}

// Pour les lecteurs d'écran : le déplacement ne se voit qu'à l'œil
function annoncerDeplacement(texte) {
  let zone = document.getElementById('mon-kioske-position');
  if (!zone) {
    zone = document.createElement('p');
    zone.id = 'mon-kioske-position';
    zone.className = 'sr-only';
    zone.setAttribute('role', 'status');
    document.body.appendChild(zone);
  }
  zone.textContent = texte;
}

// Première et dernière flèches éteintes. aria-disabled et non disabled : un bouton désactivé perdrait le focus.
function majFleches() {
  document.querySelectorAll('.accueil-outil:not([data-action="masquer"])').forEach(bouton => {
    const bloc = bouton.closest('.sous-categorie, .groupe');
    bouton.setAttribute('aria-disabled', String(!voisinDeBloc(bloc, bouton.dataset.action === 'monter')));
  });
}

// ----- « ＋ Mon KiosKe » (panneau d'une source, sur l'Accueil et dans Mon KiosKe)

// Sans sources choisies mais avec des blocs masqués, Mon KiosKe montre toutes les sources : elles y sont donc toutes.
function sourceChoisie(cle) {
  return isFluxPersonnalise() ? sourceVisible(getCustomFluxSources(), cle, getSourcesConnues()) : monKioskeRegle();
}

function basculerSource(cle) {
  const ajouter = !sourceChoisie(cle);
  const choix = getCustomFluxSources();
  // Retirer une source quand elles y sont toutes : le choix devient « toutes les autres »
  if (!ajouter && !isFluxPersonnalise()) clesDesSourcesAffichees().forEach(autre => cocherSource(choix, autre, true));
  cocherSource(choix, cle, ajouter);
  saveCustomFluxSources(choix);
}

// Posé (ou remis à jour : le choix a pu changer entre-temps) à chaque ouverture du panneau
function poserBoutonSource(cle, nom) {
  const titre = document.getElementById('container-' + idPanneau('source-', cle))?.querySelector('.panneau-titre');
  if (!titre) return;
  let bouton = titre.parentElement.querySelector('.source-mon-kioske');
  const maj = () => {
    const choisie = sourceChoisie(cle);
    bouton.textContent = choisie ? '✓ Dans Mon KiosKe' : '＋ Mon KiosKe';
    bouton.title = (choisie ? 'Retirer de Mon KiosKe : ' : 'Ajouter à Mon KiosKe : ') + nom;
    bouton.setAttribute('aria-pressed', String(choisie));
    bouton.setAttribute('aria-label', 'Mon KiosKe : ' + nom);   // fixe : l'état est dans aria-pressed
  };
  if (!bouton) {
    bouton = boutonMonKioske('', 'panneau-bouton source-mon-kioske', () => {
      basculerSource(cle);
      marquerMonKioskeVu();   // choisie ici, pas sur l'ancien accueil : l'annonce ne la concerne pas
      maj();
    });
    titre.after(bouton);
  }
  maj();
}

// ----- Question de départ

// Catégories de la page, groupées par panneau : [{ panneau, categories: [{ nom, cles }] }]
function categoriesMonKioske() {
  const groupes = [];
  document.querySelectorAll('.groupes .titre-categorie[data-category-name]').forEach(titre => {
    const boite = titre.parentElement;
    const cles = [...new Set([...boite.querySelectorAll('.nuage .tag')].map(tag => tag.dataset.sourceKey))];
    if (!cles.length) return;
    const titrePanneau = boite.closest('section.groupe.panneau')?.querySelector('.titre-du-panneau');
    const panneau = titrePanneau ? titrePanneau.dataset.categoryName : 'Autres';
    let groupe = groupes.find(g => g.panneau === panneau);
    if (!groupe) groupes.push(groupe = { panneau, categories: [] });
    groupe.categories.push({ nom: titre.dataset.categoryName, cles });
  });
  return groupes;
}

function creerQuestionMonKioske() {
  const entete = document.querySelector('.mon-kioske-entete');
  if (!entete || document.querySelector('.mon-kioske-question')) return;
  const section = document.createElement('section');
  section.className = 'mon-kioske-question';
  section.setAttribute('aria-labelledby', 'titre-question-mon-kioske');
  const titre = document.createElement('h2');
  titre.id = 'titre-question-mon-kioske';
  titre.textContent = 'Qu\'est-ce qui t\'intéresse ?';
  const phrase = document.createElement('p');
  phrase.textContent = 'Choisis des catégories : Mon KiosKe ne montrera que leurs sources. Tu pourras affiner ensuite, '
    + 'source par source. L\'Accueil, lui, ne change pas. Ton choix reste dans ton navigateur.';
  section.append(titre, phrase);

  const choisies = new Set();   // boutons enfoncés, par leurs clés de sources
  const clesChoisies = () => new Set([...choisies].flat());
  const enregistrer = (cles) => {
    const choix = {};
    cles.forEach(cle => cocherSource(choix, cle, true));
    saveCustomFluxSources(choix);
    // La question vient de disparaître, avec le bouton qui avait le focus : il passe au contenu, en haut de page
    document.getElementById('contenu')?.focus();
    window.scrollTo(0, 0);
  };
  const creer = boutonMonKioske('', 'panneau-bouton mon-kioske-creer', () => enregistrer(clesChoisies()));
  const majCreer = () => {
    const nombre = clesChoisies().size;
    creer.disabled = nombre === 0;
    creer.textContent = nombre ? `Créer Mon KiosKe (${nombre} source${nombre > 1 ? 's' : ''})` : 'Créer Mon KiosKe';
  };

  categoriesMonKioske().forEach(({ panneau, categories }) => {
    const groupe = document.createElement('div');
    groupe.className = 'mon-kioske-groupe';
    groupe.setAttribute('role', 'group');
    groupe.setAttribute('aria-label', panneau);   // « FR » ou « Presse » seuls ne disent pas de quel panneau ils sont
    const nom = document.createElement('h3');
    nom.textContent = panneau;
    const boutons = document.createElement('div');
    boutons.className = 'mon-kioske-categories';
    categories.forEach(categorie => {
      const bouton = boutonMonKioske(`${categorie.nom} (${categorie.cles.length})`, 'menu-button', () => {
        const choisie = !choisies.delete(categorie.cles);
        if (choisie) choisies.add(categorie.cles);
        bouton.setAttribute('aria-pressed', String(choisie));
        majCreer();
      });
      bouton.setAttribute('aria-pressed', 'false');
      boutons.appendChild(bouton);
    });
    groupe.append(nom, boutons);
    section.appendChild(groupe);
  });

  const actions = document.createElement('div');
  actions.className = 'mon-kioske-actions';
  actions.append(creer, boutonMonKioske('Tout garder, je trierai ensuite', 'panneau-bouton', () => enregistrer(clesDesSourcesAffichees())));
  section.appendChild(actions);
  majCreer();
  entete.after(section);
}

// ----- Annonce sur l'Accueil

// Pour qui avait réglé son accueil avant l'arrivée de Mon KiosKe : sans elle, l'accueil redevenu complet passerait
// pour des réglages perdus. Une seule fois (fermée, ou Mon KiosKe ouvert).
function annoncerMonKioske() {
  if (lireTexteLocal(CLE_MON_KIOSKE_VU) || !monKioskeRegle()) return;
  const bandeau = document.createElement('aside');
  bandeau.className = 'mon-kioske-annonce';
  bandeau.setAttribute('aria-label', 'Nouveau : Mon KiosKe');
  const texte = document.createElement('p');
  const lien = document.createElement('a');
  lien.href = ADRESSE_MON_KIOSKE;
  lien.className = 'lien-aide';
  lien.textContent = 'Mon KiosKe';
  texte.append('Tes sources et tes blocs masqués sont maintenant dans ', lien, '. L\'Accueil montre à nouveau tout.');
  const fermer = boutonMonKioske('×', 'bienvenue-fermer', () => {
    marquerMonKioskeVu();
    bandeau.remove();
    document.getElementById('contenu')?.focus();   // le bouton disparaît : le focus irait sur <body>
  });
  fermer.setAttribute('aria-label', 'Fermer ce message');
  bandeau.append(texte, fermer);
  placerSurAccueil(bandeau, null);
}

// Au démarrage de l'accueil (demarrerFluxPersonnalise), avant le premier filtrage
function demarrerMonKioske() {
  if (document.body.dataset.page !== 'accueil') return;
  if (!VUE_MON_KIOSKE) { annoncerMonKioske(); return; }
  marquerMonKioskeVu();
  questionMonKioske = !monKioskeRegle();
  creerEnteteMonKioske();
  appliquerOrdreBlocs();
  // Toujours posée, montrée par le CSS (main.mon-kioske-a-creer) : décocher toutes ses sources la fait revenir
  creerQuestionMonKioske();
}
