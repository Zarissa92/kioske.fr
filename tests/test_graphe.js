// Graphe des étiquettes (graphe.js) : onglet « Graphe » de Mes favoris. Bulles, traits et leurs poids, choix d'une
// bulle ou d'un trait (cartes affichées), clavier, liste, mise à jour, cas vides, aucun nom d'étiquette lu comme du HTML.
const { attendre, charger, clic, suite } = require('./outils');

const favori = (i, etiquettes) => [`https://exemple.test/f${i}`, { lien: `https://exemple.test/f${i}`, url: `/articles/f${i}/`,
  title: `Favori ${i}`, source: 'Exemple', ajoute: 1000 + i, etiquettes }];
const page = (favoris, ancre = '#graphe') => charger('menu/favoris/index.html', '/menu/favoris/' + ancre, {
  avant: w => w.localStorage.setItem('kioske_favoris', JSON.stringify(Object.fromEntries(favoris))) });
const bulles = (d) => [...d.querySelectorAll('.graphe-bulle')];
const bulle = (d, nom) => bulles(d).find(g => JSON.parse(g.dataset.graphe)[0] === nom);
const traits = (d) => [...d.querySelectorAll('.graphe-trait')];
const titresCartes = (d) => [...d.querySelectorAll('.graphe-cartes .carte-fav .carte-titre')].map(e => e.textContent).join(',');
const touche = (w, el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

(async () => {
  const t = suite('Graphe des étiquettes');
  const base = [favori(1, ['societe', 'logement']), favori(2, ['Société', 'logement', 'paris']), favori(3, ['societe', 'feminisme']),
                favori(4, ['seule']), favori(5, []), ['abime', 'pas un objet']];
  let r = page(base);
  await attendre(200);
  let d = r.d;
  t.verif('#graphe ouvre l\'onglet', d.getElementById('onglet-graphe')?.getAttribute('aria-selected') === 'true'
    && d.getElementById('graphe-etiquettes').hidden === false && d.getElementById('favoris').hidden === true);
  t.verif('titre de la page', d.querySelector('h1').textContent === 'Graphe de mes étiquettes');
  t.verif('une bulle par étiquette, la plus utilisée d\'abord', bulles(d).length === 5 && bulles(d)[0].querySelector('.graphe-nombre').textContent === '3',
    bulles(d).map(b => b.dataset.graphe).join(' '));
  t.verif('traits : quatre paires', traits(d).length === 4, String(traits(d).length));
  const epaisseur = (a, b) => Number(traits(d).find(x => { const n = JSON.parse(x.dataset.graphe); return n.includes(a) && n.includes(b); })
    .querySelector('.graphe-trait-visible').getAttribute('stroke-width'));
  const nomSociete = JSON.parse(bulles(d)[0].dataset.graphe)[0];
  t.verif('trait plus épais quand deux étiquettes reviennent ensemble', epaisseur(nomSociete, 'logement') > epaisseur(nomSociete, 'paris'));
  t.verif('bulle : bouton nommé, au clavier', bulles(d)[0].getAttribute('role') === 'button' && bulles(d)[0].getAttribute('tabindex') === '0'
    && /3 cartes/.test(bulles(d)[0].getAttribute('aria-label')));

  clic(r.w, bulle(d, 'logement').querySelector('.graphe-rond'));
  t.verif('bulle : ses cartes, la dernière ajoutée d\'abord', titresCartes(d) === 'Favori 2,Favori 1', titresCartes(d));
  t.verif('bulle choisie : marquée, la bulle sans lien estompée, la voisine non', bulle(d, 'logement').getAttribute('aria-pressed') === 'true'
    && bulle(d, 'seule').classList.contains('estompe') && !bulle(d, 'paris').classList.contains('estompe'));
  t.verif('cartes faites par boiteCarte (bouton de note)', !!d.querySelector('.graphe-cartes .carte-fav[data-notes]'));
  clic(r.w, traits(d).find(x => x.dataset.graphe.includes('logement') && x.dataset.graphe.includes('paris')).querySelector('.graphe-trait-zone'));
  t.verif('trait : les cartes qui ont les deux', titresCartes(d) === 'Favori 2', titresCartes(d));
  touche(r.w, bulle(d, 'seule'), 'Enter');
  t.verif('Entrée : choisit la bulle', titresCartes(d) === 'Favori 4');
  touche(r.w, bulle(d, 'seule'), ' ');
  t.verif('Espace sur la bulle choisie : plus rien de choisi', titresCartes(d) === '' && !d.querySelector('.graphe-dessin .estompe'));
  t.verif('liste : toutes les étiquettes', d.querySelectorAll('.graphe-liste li').length === 5);
  clic(r.w, [...d.querySelectorAll('.graphe-liste .graphe-choix')].find(b => b.textContent === 'feminisme (1)' && JSON.parse(b.dataset.graphe).length === 2));
  t.verif('liste : un lien se choisit aussi', titresCartes(d) === 'Favori 3');

  r.w.eval(`{ const f = getFavorites(); delete f['https://exemple.test/f3']; saveFavorites(f); }`);
  t.verif('favori retiré : bulle partie, choix oublié', !bulle(d, 'feminisme') && titresCartes(d) === '');
  clic(r.w, d.getElementById('onglet-favoris'));
  t.verif('retour aux favoris : graphe caché', d.getElementById('graphe-etiquettes').hidden && !d.getElementById('favoris').hidden);
  t.verif('aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  r.w.close();

  // Vide, une seule étiquette
  r = page([favori(1, [])]);
  await attendre(200);
  t.verif('sans étiquette : message et aide, pas de dessin', !r.d.querySelector('.graphe-dessin') && r.d.querySelector('.graphe-contenu').hidden
    && !!r.d.querySelector('.graphe-resume a.lien-aide'));
  r.w.close();
  r = page([favori(1, ['<img src=x>'])]);
  await attendre(200);
  t.verif('nom d\'étiquette jamais lu comme du HTML', bulles(r.d).length === 1 && !r.d.querySelector('.graphe-etiquettes img[src="x"]'));
  t.verif('aucun lien : dit comment relier', /relier/.test(r.d.querySelector('.graphe-resume').textContent));
  r.w.close();

  // Beaucoup : 30 bulles au plus, sans valeur invalide, dans le dessin, sans se recouvrir ; cartes par lots de 20
  r = page(Array.from({ length: 45 }, (_, i) => favori(i, ['commune', `theme ${i}`, `theme ${(i + 1) % 45}`])));
  await attendre(300);
  d = r.d;
  t.verif('30 bulles au plus, résumé réduit aux deux nombres', bulles(d).length === 30 && /^\d+ étiquettes, \d+ liens$/.test(d.querySelector('.graphe-resume').textContent));
  const [, , L, H] = d.querySelector('.graphe-dessin').getAttribute('viewBox').split(' ').map(Number);
  const places = bulles(d).map(b => /translate\((\S+) (\S+)\)/.exec(b.getAttribute('transform')).slice(1).map(Number));
  t.verif('toutes les bulles dans le dessin', places.every(([x, y]) => x > 0 && x < L && y > 0 && y < H));
  t.verif('aucun rond sur un autre', places.every((a, i) => places.slice(i + 1).every(b => Math.hypot(a[0] - b[0], a[1] - b[1]) > 24)));
  clic(r.w, bulle(d, 'commune'));
  t.verif('20 cartes d\'abord', d.querySelectorAll('.graphe-cartes .carte-fav').length === 20 && !d.querySelector('.graphe-suite').hidden);
  clic(r.w, d.querySelector('.graphe-suite')); clic(r.w, d.querySelector('.graphe-suite'));
  t.verif('« Afficher la suite » : toutes, puis le bouton part', d.querySelectorAll('.graphe-cartes .carte-fav').length === 45 && d.querySelector('.graphe-suite').hidden);
  t.verif('aucune erreur JavaScript (beaucoup d\'étiquettes)', r.erreurs.length === 0, r.erreurs.join(' | '));
  t.fin();
})();
