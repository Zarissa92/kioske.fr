// Notes des articles enregistrés (notes.js) : bouton et aperçu sur les cartes de Mes favoris, fenêtre de lecture et
// d'écriture, Markdown rendu sans jamais interpréter de HTML, brouillon, suppression confirmée dans la page, filtre
// et recherche, sauvegarde (export, import qui garde la note la plus récente), notes hors des favoris (donc hors des
// liens partagés).
const { attendre, charger, clic, suite } = require('./outils');

const A = 'https://exemple.test/a', B = 'https://exemple.test/b', C = 'https://exemple.test/c';
const FAVORIS = {
  [A]: { title: 'Premier', url: '/articles/a/', ajoute: 3 },
  [B]: { title: 'Deuxième', url: '/articles/b/', ajoute: 2 },
  [C]: { title: 'Troisième', url: '/articles/c/', ajoute: 1 },
};
// Note piégée : du HTML, un lien javascript:, et du Markdown ordinaire
const NOTE_A = [
  '# Mon titre',
  'Texte **important** et *penché* avec `code`.',
  'Suite du même paragraphe <img src=x onerror=window.pirate=1>',
  '',
  '- un',
  '- deux',
  '',
  '3. trois',
  '4. quatre',
  '',
  '> cité',
  '',
  '[bon lien](https://exemple.org/page) [interne](/menu/) [piège](javascript:window.pirate=2) [data](data:text/html,x)',
].join('\n');
const NOTES = {
  [A]: { texte: NOTE_A, cree: 1000, modifie: 2000 },
  ['__proto__']: { texte: 'pollution', cree: 1, modifie: 1 },   // clé calculée : une vraie clé, pas le prototype
  'https://exemple.test/vide': { texte: '   ', cree: 1, modifie: 1 },
  'https://exemple.test/abimee': { texte: 42 },
};

const notes = (w) => JSON.parse(w.localStorage.getItem('kioske_notes') || '{}');
const carte = (d, cle) => [...d.querySelectorAll('#fav-grille .carte-fav')].find(c => c.dataset.cle === cle);
const boutonNote = (d, cle) => carte(d, cle)?.querySelector(':scope > .note-bouton');
const fenetre = (d) => d.querySelector('.note-fenetre');
const bouton = (d, texte) => [...(fenetre(d)?.querySelectorAll('button') || [])].find(b => b.textContent === texte);
const taper = (w, champ, texte) => { champ.value = texte; champ.dispatchEvent(new w.Event('input', { bubbles: true })); };
const touche = (w, el, key, options = {}) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));

(async () => {
  const t = suite('Notes des articles enregistrés');
  const { w, d, erreurs } = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => {
      f.localStorage.setItem('kioske_favoris', JSON.stringify(FAVORIS));
      f.localStorage.setItem('kioske_notes', JSON.stringify(NOTES));
    },
  });
  await attendre(300);

  // ----- Cartes
  t.verif('chaque carte a son bouton « Note », hors du lien', ['a', 'b', 'c'].every(x => boutonNote(d, 'https://exemple.test/' + x))
    && !d.querySelector('#fav-grille a.carte .note-bouton'));
  t.verif('avec une note : « 📝 Note », classe a-note, nom lu « Lire la note : Premier »',
    boutonNote(d, A).textContent === '📝 Note' && carte(d, A).classList.contains('a-note')
    && boutonNote(d, A).getAttribute('aria-label') === 'Lire la note : Premier');
  t.verif('sans note : « ＋ Note », nom lu « Ajouter une note : Deuxième »',
    boutonNote(d, B).textContent === '＋ Note' && !carte(d, B).classList.contains('a-note')
    && boutonNote(d, B).getAttribute('aria-label') === 'Ajouter une note : Deuxième');
  const apercu = carte(d, A).querySelector(':scope > .note-apercu');
  t.verif('aperçu : première ligne sans signes de Markdown, juste après le lien', apercu?.textContent === 'Mon titre'
    && apercu.previousElementSibling?.matches('a.carte'), apercu?.textContent);
  t.verif('pas d\'aperçu sans note', !carte(d, B).querySelector('.note-apercu'));
  t.verif('valeurs abîmées et « __proto__ » écartées à la lecture',
    JSON.stringify(Object.keys(w.lireNotes())) === JSON.stringify([A]) && Object.getPrototypeOf(w.lireNotes()) === w.Object.prototype);

  // ----- Lecture : Markdown rendu sans HTML
  clic(w, boutonNote(d, A)); await attendre();
  let f = fenetre(d);
  t.verif('la fenêtre s\'ouvre dans <body>, hors de la grille, en lecture', !!f && f.parentElement === d.body
    && !!f.querySelector('.note-rendu') && !f.querySelector('textarea'));
  t.verif('dialogue nommé par son titre, focus sur le titre, aria-expanded', f.getAttribute('role') === 'dialog'
    && d.getElementById(f.getAttribute('aria-labelledby'))?.textContent === 'Note · Premier'
    && d.activeElement === d.getElementById('note-fenetre-titre') && boutonNote(d, A).getAttribute('aria-expanded') === 'true');
  const rendu = f.querySelector('.note-rendu');
  t.verif('« # » : paragraphe en gras, jamais un vrai titre', rendu.querySelector('p.note-titre')?.textContent === 'Mon titre'
    && !rendu.querySelector('h1, h2, h3, h4, h5, h6'));
  t.verif('gras, italique, code', rendu.querySelector('strong')?.textContent === 'important'
    && rendu.querySelector('em')?.textContent === 'penché' && rendu.querySelector('code')?.textContent === 'code');
  t.verif('lignes qui se suivent : même paragraphe, avec retour à la ligne', !!rendu.querySelector('p:not(.note-titre) br'));
  t.verif('HTML écrit dans la note : affiché comme du texte', !rendu.querySelector('img') && w.pirate === undefined
    && rendu.textContent.includes('<img src=x onerror=window.pirate=1>'));
  t.verif('listes - et 1., la seconde reprend à 3', rendu.querySelectorAll('ul > li').length === 2
    && rendu.querySelectorAll('ol > li').length === 2 && rendu.querySelector('ol').start === 3);
  t.verif('citation', rendu.querySelector('blockquote')?.textContent === 'cité');
  const liens = [...rendu.querySelectorAll('a')];
  t.verif('lien https : nouvel onglet, noopener noreferrer', liens[0]?.href === 'https://exemple.org/page'
    && liens[0].target === '_blank' && liens[0].rel === 'noopener noreferrer');
  t.verif('lien interne : même onglet', liens[1]?.getAttribute('href') === '/menu/' && !liens[1].target);
  t.verif('javascript: et data: ne font pas de lien (texte tel qu\'écrit)', liens.length === 2
    && rendu.textContent.includes('[piège](javascript:window.pirate=2)') && rendu.textContent.includes('[data](data:text/html,x)'));
  t.verif('date de modification affichée', /^Modifiée le \d{2}\/\d{2}\/\d{4} à \d{1,2} h \d{2}$/.test(f.querySelector('.note-date')?.textContent || ''));
  touche(w, f, 'Escape'); await attendre();
  t.verif('Échap ferme, focus rendu au bouton', !fenetre(d) && d.activeElement === boutonNote(d, A)
    && boutonNote(d, A).getAttribute('aria-expanded') === 'false');

  // ----- Ajout d'une note
  clic(w, boutonNote(d, B)); await attendre();
  f = fenetre(d);
  let champ = f?.querySelector('textarea.note-champ');
  t.verif('« ＋ Note » : écriture directe, champ au focus, compteur', !!champ && d.activeElement === champ
    && f.querySelector('.note-compteur')?.textContent === '0 / 5000' && champ.maxLength === 5000);
  taper(w, champ, 'À **relire** demain\nseconde ligne');
  t.verif('brouillon gardé pendant la saisie', JSON.parse(w.sessionStorage.getItem('kioske_note_brouillon')).texte === 'À **relire** demain\nseconde ligne');
  clic(w, bouton(d, 'Aperçu')); await attendre();
  t.verif('onglet Aperçu : rendu, champ caché', champ.hidden && f.querySelector('.note-apercu-rendu strong')?.textContent === 'relire');
  clic(w, bouton(d, 'Écrire')); await attendre();
  touche(w, champ, 'Enter', { ctrlKey: true }); await attendre();
  t.verif('Ctrl+Entrée enregistre', notes(w)[B]?.texte === 'À **relire** demain\nseconde ligne' && notes(w)[B].cree > 0);
  t.verif('après l\'enregistrement : lecture, brouillon effacé', !!fenetre(d)?.querySelector('.note-rendu strong')
    && !fenetre(d).querySelector('textarea') && w.sessionStorage.getItem('kioske_note_brouillon') === null);
  t.verif('la carte suit : « 📝 Note » et aperçu sans Markdown', boutonNote(d, B).textContent === '📝 Note'
    && carte(d, B).querySelector('.note-apercu')?.textContent === 'À relire demain');
  t.verif('la note n\'entre pas dans les favoris (donc jamais dans un lien partagé)',
    !w.localStorage.getItem('kioske_favoris').includes('relire'));

  // ----- Modifier, puis abandonner
  clic(w, bouton(d, 'Modifier')); await attendre();
  champ = fenetre(d).querySelector('textarea');
  t.verif('Modifier : le texte enregistré dans le champ', champ.value === 'À **relire** demain\nseconde ligne' && d.activeElement === champ);
  taper(w, champ, 'changé');
  touche(w, champ, 'Escape'); await attendre();
  t.verif('Échap avec un texte changé : question dans la fenêtre, focus sur « Non, continuer »',
    fenetre(d)?.querySelector('.note-question [role="alert"]')?.textContent === 'Abandonner les changements ?'
    && d.activeElement === bouton(d, 'Non, continuer'));
  clic(w, bouton(d, 'Non, continuer')); await attendre();
  t.verif('« Non, continuer » : retour au champ, texte gardé', d.activeElement === fenetre(d).querySelector('textarea')
    && fenetre(d).querySelector('textarea').value === 'changé');
  clic(w, bouton(d, 'Annuler')); await attendre();
  clic(w, bouton(d, 'Oui, abandonner')); await attendre();
  t.verif('« Oui, abandonner » : la note reste l\'ancienne, retour à la lecture', notes(w)[B]?.texte.startsWith('À **relire**')
    && !!fenetre(d)?.querySelector('.note-rendu'));

  // ----- Supprimer (confirmé dans la page)
  clic(w, bouton(d, 'Supprimer')); await attendre();
  t.verif('Supprimer : question, focus sur « Non »', fenetre(d)?.querySelector('.note-question [role="alert"]')?.textContent === 'Supprimer cette note ?'
    && d.activeElement === bouton(d, 'Non') && !!notes(w)[B]);
  clic(w, bouton(d, 'Oui, supprimer')); await attendre();
  t.verif('« Oui, supprimer » : note retirée, fenêtre fermée, focus sur le bouton redevenu « ＋ Note »', !notes(w)[B] && !fenetre(d)
    && boutonNote(d, B).textContent === '＋ Note' && d.activeElement === boutonNote(d, B) && !carte(d, B).querySelector('.note-apercu'));

  // ----- Brouillon repris après un clic ailleurs
  clic(w, boutonNote(d, C)); await attendre();
  taper(w, fenetre(d).querySelector('textarea'), 'brouillon pas fini');
  d.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
  await attendre();
  t.verif('clic ailleurs : fenêtre fermée, rien d\'enregistré', !fenetre(d) && !notes(w)[C]);
  clic(w, boutonNote(d, C)); await attendre();
  t.verif('réouverture : brouillon repris et signalé', fenetre(d)?.querySelector('textarea')?.value === 'brouillon pas fini'
    && /Brouillon repris/.test(fenetre(d).querySelector('.note-erreur')?.textContent || ''));
  taper(w, fenetre(d).querySelector('textarea'), '   ');
  clic(w, bouton(d, 'Enregistrer')); await attendre();
  t.verif('enregistrer un texte vide : pas de note, fenêtre fermée', !notes(w)[C] && !fenetre(d));

  // ----- Second clic sur le bouton : referme
  clic(w, boutonNote(d, A)); await attendre();
  clic(w, boutonNote(d, A)); await attendre();
  t.verif('second clic sur le bouton : la fenêtre se referme', !fenetre(d));

  // ----- Filtre et recherche
  const menuNotes = d.getElementById('fav-notes');
  t.verif('menu Notes : compte des favoris avec une note', !!menuNotes && !menuNotes.disabled
    && [...menuNotes.options].map(o => o.textContent).join('|') === 'Tous|Avec une note (1)|Sans note');
  menuNotes.value = 'avec';
  menuNotes.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre();
  t.verif('filtre « Avec une note » : seulement Premier', [...d.querySelectorAll('#fav-grille .carte-fav')].map(c => c.dataset.cle).join('|') === A);
  const menu2 = d.getElementById('fav-notes');
  menu2.value = '';
  menu2.dispatchEvent(new w.Event('change', { bubbles: true })); await attendre();
  const recherche = d.querySelector('#fav-bandeau .recherche-favoris');
  recherche.value = 'IMPORTANT';
  recherche.dispatchEvent(new w.Event('input', { bubbles: true })); await attendre(400);
  t.verif('la recherche lit le texte des notes (sans Markdown, sans casse)',
    [...d.querySelectorAll('#fav-grille .carte-fav')].map(c => c.dataset.cle).join('|') === A,
    [...d.querySelectorAll('#fav-grille .carte-fav')].map(c => c.dataset.cle).join('|'));
  const recherche2 = d.querySelector('#fav-bandeau .recherche-favoris');
  recherche2.value = '';
  recherche2.dispatchEvent(new w.Event('input', { bubbles: true })); await attendre(400);

  // ----- Sauvegarde : export et import
  let fichier = null;
  w.URL.createObjectURL = (blob) => { fichier = blob; return 'blob:test'; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = () => {};   // le téléchargement : jsdom ne sait pas naviguer vers blob:
  w.exportFavorites();
  // FileReader et non blob.text() : le Blob de jsdom n'a pas text()
  const texteFichier = fichier ? await new Promise(ok => { const lecteur = new w.FileReader(); lecteur.onload = () => ok(lecteur.result); lecteur.readAsText(fichier); }) : '{}';
  const exporte = JSON.parse(texteFichier);
  t.verif('export : les notes sont dans le fichier', exporte.notes?.[A]?.texte === NOTE_A, Object.keys(exporte.notes || {}).join(','));
  w.chargerSauvegarde({ kioske: 'favoris', version: 2, favoris: {}, notes: {
    [A]: { texte: 'vieille version', cree: 1, modifie: 1500 },        // plus ancienne que celle d'ici : ignorée
    [B]: { texte: 'note importée', cree: 1, modifie: 1 },               // absente ici : ajoutée
    'https://exemple.test/piege': { texte: '<script>window.pirate=3</script>' },
  } });
  await attendre();
  t.verif('import : la note la plus récente gagne, les nouvelles s\'ajoutent', notes(w)[A].texte === NOTE_A
    && notes(w)[B]?.texte === 'note importée' && boutonNote(d, B).textContent === '📝 Note');
  w.chargerSauvegarde({ kioske: 'favoris', version: 2, favoris: {}, notes: { [A]: { texte: 'plus récente', cree: 1, modifie: 9e12 } } });
  await attendre();
  t.verif('import d\'une note plus récente : elle remplace', notes(w)[A].texte === 'plus récente');
  t.verif('ancien fichier sans notes : rien ne casse', (() => { try { w.chargerSauvegarde({ kioske: 'favoris', favoris: {} }); return true; } catch (e) { return false; } })()
    && notes(w)[A].texte === 'plus récente');
  t.verif('aucun script exécuté', w.pirate === undefined);

  // ----- Limite de taille
  w.enregistrerNote(C, 'x'.repeat(6000));
  t.verif('une note est coupée à 5 000 caractères', notes(w)[C].texte.length === 5000);

  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();
})();
