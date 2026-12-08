// Mon KiosKe (/site/?vue=mon-kioske) : question de départ, filtrage, et Accueil resté complet.
const { attendre, charger, clic, suite } = require('./outils');
const VUE = '/site/?vue=mon-kioske';
const stockage = (valeurs) => (w) => Object.entries(valeurs).forEach(([c, v]) => w.localStorage.setItem(c, typeof v === 'string' ? v : JSON.stringify(v)));
const tagsCaches = (d) => [...d.querySelectorAll('.nuage .tag')].filter(t => t.style.display === 'none').length;
const courant = (d, c) => d.querySelector('.kioske-navbar .' + c).getAttribute('aria-current');

(async () => {
  const t = suite('Mon KiosKe');
  // ---------- première visite : la question
  let r = charger('site/index.html', VUE);
  await attendre(300);
  let { w, d } = r;
  const main = d.querySelector('main.panel');
  t.verif('bouton Mon KiosKe courant, pas Accueil', courant(d, 'btn-mon-kioske') === 'page' && courant(d, 'btn-accueil') === null);
  t.verif('un seul h1, « Mon KiosKe », visible', d.querySelectorAll('h1').length === 1 && d.querySelector('h1').textContent === 'Mon KiosKe' && !d.querySelector('h1.sr-only'));
  t.verif('première visite : la question, seule', main.classList.contains('mon-kioske-a-creer') && w.getComputedStyle(d.querySelector('.groupes')).display === 'none');
  const creer = d.querySelector('.mon-kioske-creer');
  const boutons = [...d.querySelectorAll('.mon-kioske-categories button')];
  t.verif('rien de choisi : « Créer » désactivé', boutons.length > 5 && creer.disabled);
  clic(w, boutons[0]); clic(w, boutons[0]);
  t.verif('second clic : catégorie retirée', creer.disabled && boutons[0].getAttribute('aria-pressed') === 'false');
  clic(w, boutons[0]); clic(w, creer);
  await attendre(300);
  const choix = Object.keys(JSON.parse(w.localStorage.getItem('kioske_flux_personnalise')));
  t.verif('« Créer » : sources enregistrées, question partie, page filtrée', choix.length > 0 && !main.classList.contains('mon-kioske-a-creer') && tagsCaches(d) > 0);
  t.verif('compte des sources', new RegExp('^' + choix.length + ' sources? sur \\d+$').test(d.querySelector('.mon-kioske-compte').textContent), d.querySelector('.mon-kioske-compte').textContent);
  t.verif('catégories sans source : cachées', [...d.querySelectorAll('.sous-categorie')].filter(s => s.style.display !== 'none').length === 1);
  t.verif('catégories : seulement leurs articles choisis', w.sourceDansMonKioske('Source inconnue') === false);
  // ---------- panneau
  clic(w, d.querySelector('.mon-kioske-choisir'));
  let panneau = d.getElementById('container-custom-flux');
  t.verif('« Choisir mes sources » : cases à jour', !panneau.hidden && panneau.querySelectorAll('.custom-flux-checkbox:checked').length >= choix.length);
  const champ = panneau.querySelector('.custom-flux-recherche');
  champ.value = 'zzzz-rien'; champ.dispatchEvent(new w.Event('input'));
  t.verif('recherche sans résultat : tout caché', [...panneau.querySelectorAll('.custom-flux-category')].every(b => b.hidden));
  champ.value = ''; champ.dispatchEvent(new w.Event('input'));
  const tout = panneau.querySelector('.custom-flux-toggle-all button');
  clic(w, tout);
  t.verif('tout cocher : toutes les sources', tagsCaches(d) === 0 && /^Toutes/.test(d.querySelector('.mon-kioske-compte').textContent));
  clic(w, tout);
  t.verif('tout décocher : la question revient', main.classList.contains('mon-kioske-a-creer'));
  t.verif('aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  w.close();

  // ---------- Accueil : complet malgré les réglages, annonce une seule fois
  const regles = { kioske_flux_personnalise: { [choix[0]]: true }, kioske_accueil_masques: { panneaux: [], categories: ['Youtube'] } };
  r = charger('site/index.html', '/site/', { avant: stockage(regles) });
  await attendre(300);
  ({ w, d } = r);
  t.verif('Accueil : aucune source cachée, aucun bloc masqué, pas d\'œil', tagsCaches(d) === 0 && !d.querySelector('.accueil-masque, .accueil-outil, .mon-kioske-entete'));
  t.verif('Accueil : bouton Accueil courant', courant(d, 'btn-accueil') === 'page' && courant(d, 'btn-mon-kioske') === null);
  const annonce = d.querySelector('.mon-kioske-annonce');
  t.verif('Accueil : annonce pour qui avait des réglages', !!annonce && annonce.querySelector('a').getAttribute('href') === VUE);
  clic(w, annonce.querySelector('button'));
  t.verif('annonce fermée : retenue', !d.querySelector('.mon-kioske-annonce') && w.localStorage.getItem('kioske_mon_kioske_vu') === '1');
  t.verif('réglages gardés', JSON.parse(w.localStorage.getItem('kioske_accueil_masques')).categories[0] === 'Youtube');
  t.verif('Accueil : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  w.close();
  r = charger('site/index.html', '/site/');
  await attendre(200);
  t.verif('sans réglage : pas d\'annonce', !r.d.querySelector('.mon-kioske-annonce'));
  r.w.close();

  // ---------- seulement des blocs masqués : pas de question
  r = charger('site/index.html', VUE, { avant: stockage({ kioske_accueil_masques: regles.kioske_accueil_masques }) });
  await attendre(300);
  t.verif('blocs masqués sans choix de sources : pas de question, masque repris', !r.d.querySelector('.mon-kioske-a-creer') && !!r.d.querySelector('.accueil-masque'));
  clic(r.w, r.d.querySelector('.accueil-bandeau-bouton'));
  t.verif('tout réafficher : la page reste', !r.d.querySelector('.mon-kioske-a-creer') && !r.d.querySelector('.accueil-masque'));
  r.w.close();

  // ---------- flèches ↑ ↓
  r = charger('site/index.html', VUE, { avant: stockage({ kioske_accueil_masques: regles.kioske_accueil_masques, kioske_accueil_ordre: 'abîmé' }) });
  await attendre(300);
  ({ w, d } = r);
  const noms = () => [...d.querySelectorAll('.groupes > .groupe')].map(g => g.querySelector('[data-category-name]').dataset.categoryName);
  const fleche = (nom, action) => d.querySelector(`.accueil-outil[data-type="panneau"][data-action="${action}"][data-nom="${nom}"]`);
  const depart = noms();
  t.verif('première ↑ et dernière ↓ éteintes', fleche(depart[0], 'monter').getAttribute('aria-disabled') === 'true' && fleche(depart[0], 'descendre').getAttribute('aria-disabled') === 'false'
    && fleche(depart.at(-1), 'descendre').getAttribute('aria-disabled') === 'true');
  fleche(depart[1], 'monter').focus();
  clic(w, fleche(depart[1], 'monter'));
  t.verif('↑ : le bloc monte, garde le focus, annonce sa position', noms()[0] === depart[1] && noms()[1] === depart[0]
    && d.activeElement === fleche(depart[1], 'monter') && /position 1 sur/.test(d.getElementById('mon-kioske-position').textContent));
  clic(w, fleche(depart[1], 'monter'));
  t.verif('↑ au bout : rien ne bouge', noms()[0] === depart[1] && !d.querySelector('.categorie-container:not([hidden])'));
  const sous = () => [...d.querySelectorAll('.groupe.panneau')].find(g => g.querySelector('[data-category-name]').dataset.categoryName === depart[1]);
  const nomsSous = () => [...sous().querySelectorAll(':scope > .sous-categorie > .titre-categorie')].map(x => x.dataset.categoryName);
  const avantSous = nomsSous();
  clic(w, sous().querySelector('.sous-categorie [data-action="descendre"]'));
  t.verif('une catégorie se range dans son panneau', nomsSous()[0] === avantSous[1] && nomsSous()[1] === avantSous[0]);
  const ordre = w.localStorage.getItem('kioske_accueil_ordre');
  t.verif('flèches : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  w.close();
  r = charger('site/index.html', VUE, { avant: stockage({ kioske_accueil_masques: regles.kioske_accueil_masques, kioske_accueil_ordre: ordre }) });
  await attendre(300);
  ({ w, d } = r);
  t.verif('ordre repris à la visite suivante', noms()[0] === depart[1] && nomsSous()[0] === avantSous[1]);
  clic(w, d.querySelector('.accueil-bandeau-ordre'));
  t.verif('ordre d\'origine remis et oublié', noms().join() === depart.join() && nomsSous().join() === avantSous.join()
    && w.localStorage.getItem('kioske_accueil_ordre') === null && d.querySelector('.accueil-bandeau-ordre').hidden);
  w.close();
  r = charger('site/index.html', '/site/', { avant: stockage({ kioske_accueil_ordre: ordre }) });
  await attendre(300);
  d = r.d;
  t.verif('Accueil : ordre du site', noms().join() === depart.join());

  // ---------- « ＋ Mon KiosKe » sur une source, depuis l'Accueil
  w = r.w;
  clic(w, d.querySelector('.nuage .tag'));
  await attendre(600);
  const ajout = d.querySelector('.source-mon-kioske');
  t.verif('panneau d\'une source : bouton ＋ Mon KiosKe', !!ajout && ajout.getAttribute('aria-pressed') === 'false');
  clic(w, ajout);
  const cle = d.querySelector('.nuage .tag').dataset.sourceKey;
  t.verif('ajoutée : seule source choisie, Accueil inchangé', Object.keys(JSON.parse(w.localStorage.getItem('kioske_flux_personnalise'))).join() === cle
    && ajout.textContent === '✓ Dans Mon KiosKe' && tagsCaches(d) === 0);
  clic(w, ajout);
  t.verif('retirée', w.localStorage.getItem('kioske_flux_personnalise') === '{}' && ajout.getAttribute('aria-pressed') === 'false');
  w.localStorage.setItem('kioske_accueil_masques', JSON.stringify(regles.kioske_accueil_masques));
  w.basculerSource(cle);
  const restantes = JSON.parse(w.localStorage.getItem('kioske_flux_personnalise'));
  t.verif('toutes y étaient (blocs masqués seuls) : en retirer une garde les autres', !restantes[cle] && Object.keys(restantes).length > 10);
  t.verif('source : aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  w.close();
  t.fin();
})();
