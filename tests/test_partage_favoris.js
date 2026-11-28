// Partage des favoris par un lien (kioske/js/favoris_partage.js) : créer le lien depuis « Mes favoris », l'ouvrir
// chez une autre personne, choisir des favoris, les ajouter aux siens (sans remplacer ceux qui existent).
// Liens expiré et abîmé : un message, rien d'ajouté.
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const { attendre, charger, clic, suite } = require('./outils');

// Les API de compression du navigateur, fournies à la page de test (jsdom ne les a pas)
const injecter = (f) => Object.assign(f, { CompressionStream, DecompressionStream, Blob, Response, TextEncoder, TextDecoder });
const base64Url = (tampon) => tampon.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Lien de test : même format que le site (préfixe « z », deflate-raw, base64url)
const codeAvec = (charge) => 'z' + base64Url(zlib.deflateRawSync(Buffer.from(JSON.stringify(charge), 'utf8')));
const ouvrir = (code, favoris = {}) => charger('menu/favoris/index.html', '/menu/favoris/', {
  avant: (f) => {
    injecter(f);
    // « Créer le lien » envoie la liste au serveur : réponse simulée (adresse courte du site)
    // (les autres adresses, comme l'index des articles, gardent leur réponse réelle : le fichier du build)
    f.fetch = async (url) => {
      if (String(url).includes('/api/lien')) return { status: 201, ok: true, json: async () => ({ lien: f.location.origin + '/l/abcd2345' }) };
      const texte = fs.readFileSync(path.join(__dirname, '..', 'build', String(url).replace(/^\//, '').split('?')[0]), 'utf8');
      return { status: 200, ok: true, json: async () => JSON.parse(texte), text: async () => texte };
    };
    f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris));
    if (code) f.history.replaceState(null, '', '/menu/favoris/#liste=' + code);
  },
});

(async () => {
  const t = suite('Partage des favoris par un lien');
  const favoris = {
    'https://exemple.test/a': { title: 'Écologie du sol', titre: 'Écologie du sol', url: '/articles/a/', lien: 'https://exemple.test/a', source: 'Le Monde', date: '2026-11-01', etiquettes: ['Luttes'] },
    'https://exemple.test/b': { title: 'Usine', titre: 'Usine', url: '/articles/b/', lien: 'https://exemple.test/b', source: 'Reporterre', date: '2026-11-02', etiquettes: [] },
    'https://exemple.test/c': { title: 'Sport', titre: 'Sport', url: '/articles/c/', lien: 'https://exemple.test/c', host: 'lequipe.test', date: '2026-11-03', etiquettes: ['Luttes', 'Sport'] },
  };

  // 1. Créer le lien
  const p1 = ouvrir(null, favoris);
  const { w, d } = p1;
  await attendre(300);
  const bouton = (action) => d.querySelector(`#fav-bandeau [data-action="${action}"]`);
  const pseudo = () => d.querySelector('#fav-bandeau [data-role="pseudo"]');
  t.verif('bouton Partager dans le bandeau', !!bouton('partager'));
  clic(w, bouton('partager'));
  await attendre(30);
  t.verif("l'éditeur s'ouvre avec le champ de pseudo", !!pseudo());
  // Ce test crée le lien « avec étiquettes » : le choix est fait explicitement (le défaut est « cartes seules »)
  const choixTout = d.querySelector('#fav-bandeau #partage-contenu');
  choixTout.value = 'tout';
  choixTout.dispatchEvent(new w.Event('change', { bubbles: true }));
  await attendre(30);
  clic(w, bouton('creer-lien'));
  await attendre(30);
  t.verif('sans pseudo : message et pas de lien', /Donne un pseudo/.test(d.querySelector('#fav-bandeau').textContent) && !d.querySelector('#fav-bandeau [data-role="lien"]'));
  pseudo().value = 'Zed';
  clic(w, bouton('creer-lien'));
  await attendre(400);
  const champLien = d.querySelector('#fav-bandeau [data-role="lien"]');
  t.verif('le lien est créé, à l’adresse de la page des favoris', !!champLien && champLien.value.includes('/menu/favoris/#liste=z'), champLien && champLien.value.slice(0, 60));
  const code = champLien ? champLien.value.split('#liste=')[1] : '';
  t.verif('aucune erreur JavaScript (créer)', p1.erreurs.length === 0, p1.erreurs.join(' | '));

  // 1 bis. Partage « cartes seules » : le lien ne porte aucune étiquette
  const p1b = ouvrir(null, favoris);
  await attendre(300);
  clic(p1b.w, p1b.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  const contenu = p1b.d.querySelector('#fav-bandeau #partage-contenu');
  t.verif('menu de contenu présent, « cartes seules » par défaut', !!contenu && contenu.value === 'cartes');
  contenu.value = 'cartes';
  contenu.dispatchEvent(new p1b.w.Event('change', { bubbles: true }));
  await attendre(30);
  p1b.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Nina';
  clic(p1b.w, p1b.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(400);
  const codeSeules = p1b.d.querySelector('#fav-bandeau [data-role="lien"]').value.split('#liste=')[1];
  const p1c = ouvrir(codeSeules, {});
  await attendre(400);
  t.verif('lien « cartes seules » : des cartes, aucune étiquette affichée',
    p1c.d.querySelectorAll('#fav-grille .carte-fav').length === 3 && !/Étiquettes :/.test(p1c.d.querySelector('#fav-grille').textContent));
  const p1d = ouvrir(code, {});
  await attendre(400);
  t.verif('lien par défaut : les étiquettes sont affichées sur les cartes', p1d.d.querySelectorAll('#fav-grille .carte-fav .etiquettes .etiquette').length > 0);

  // 1 ter. Partage des seules cartes choisies
  const p1e = ouvrir(null, favoris);
  await attendre(300);
  clic(p1e.w, p1e.d.querySelector('#fav-bandeau [data-action="selectionner"]'));
  await attendre(30);
  clic(p1e.w, p1e.d.querySelector('.carte-fav[data-cle="https://exemple.test/b"] > a.carte'));
  await attendre(30);
  clic(p1e.w, p1e.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  const portee = p1e.d.querySelector('#fav-bandeau #partage-portee');
  t.verif('avec une carte choisie, « les choisis » est proposé par défaut', !!portee && portee.value === 'choisis' && /les choisis \(1\)/.test(portee.textContent));
  p1e.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Omar';
  clic(p1e.w, p1e.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(400);
  const codeChoisis = p1e.d.querySelector('#fav-bandeau [data-role="lien"]').value.split('#liste=')[1];
  const p1f = ouvrir(codeChoisis, {});
  await attendre(400);
  t.verif('lien des choisis : une seule carte, « Usine »',
    p1f.d.querySelectorAll('#fav-grille .carte-fav').length === 1 && /Usine/.test(p1f.d.querySelector('#fav-grille').textContent));

  // 1 quater. Partager d'abord, puis cocher les cartes depuis l'éditeur
  const p1g = ouvrir(null, favoris);
  await attendre(300);
  clic(p1g.w, p1g.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  p1g.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Ida';
  // Partager ouvre directement le mode Sélectionner
  clic(p1g.w, p1g.d.querySelector('.carte-fav[data-cle="https://exemple.test/c"] > a.carte'));
  await attendre(30);
  t.verif('après Partager : on coche des cartes, le pseudo tapé reste', p1g.d.querySelector('#fav-bandeau [data-role="pseudo"]').value === 'Ida'
    && /les choisis \(1\)/.test(p1g.d.querySelector('#fav-bandeau #partage-portee').textContent));
  p1g.d.querySelector('#fav-bandeau #partage-portee').value = 'choisis';
  p1g.d.querySelector('#fav-bandeau #partage-portee').dispatchEvent(new p1g.w.Event('change', { bubbles: true }));
  await attendre(30);
  clic(p1g.w, p1g.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(400);
  const codeCoches = p1g.d.querySelector('#fav-bandeau [data-role="lien"]').value.split('#liste=')[1];
  const p1h = ouvrir(codeCoches, {});
  await attendre(400);
  t.verif('cartes cochées après Partager : seule « Sport » est partagée',
    p1h.d.querySelectorAll('#fav-grille .carte-fav').length === 1 && /Sport/.test(p1h.d.querySelector('#fav-grille').textContent));

  // 2. Ouvrir le lien chez une autre personne, qui a déjà « Écologie du sol » avec une autre étiquette
  const p2 = ouvrir(code, { 'https://exemple.test/a': { title: 'Écologie du sol', titre: 'Écologie du sol', lien: 'https://exemple.test/a', url: '/articles/a/', etiquettes: ['Mine'] } });
  const { w: w2, d: d2 } = p2;
  await attendre(400);
  t.verif('la liste de Zed s’affiche : trois cartes', d2.querySelectorAll('#fav-grille .carte-fav').length === 3);
  t.verif('le bandeau nomme la personne', /Liste de Zed/.test(d2.querySelector('#fav-bandeau').textContent));
  t.verif('ses propres favoris ne bougent pas avant l’ajout', Object.keys(JSON.parse(w2.localStorage.getItem('kioske_favoris'))).length === 1);
  clic(w2, d2.querySelector('#fav-bandeau [data-action="selectionner"]'));
  await attendre(30);
  clic(w2, d2.querySelector('.carte-fav[data-cle="https://exemple.test/b"] > a.carte'));
  await attendre(30);
  clic(w2, d2.querySelector('.carte-fav[data-cle="https://exemple.test/a"] > a.carte'));
  await attendre(30);
  t.verif('deux favoris choisis : le bouton le dit', /Ajouter 2 à mes favoris/.test(d2.querySelector('#fav-bandeau').textContent));
  clic(w2, d2.querySelector('#fav-bandeau [data-action="ajouter-partage"]'));
  await attendre(30);
  const apres = JSON.parse(w2.localStorage.getItem('kioske_favoris'));
  t.verif('« Usine » est ajouté', !!apres['https://exemple.test/b']);
  t.verif('« Sport » (non choisi) n’est pas ajouté', !apres['https://exemple.test/c']);
  t.verif('« Écologie du sol » déjà là : pas remplacé, étiquettes complétées',
    !!apres['https://exemple.test/a'] && apres['https://exemple.test/a'].title === 'Écologie du sol'
    && apres['https://exemple.test/a'].etiquettes.includes('Mine') && apres['https://exemple.test/a'].etiquettes.includes('Luttes'));
  t.verif('bilan affiché sur « Mes favoris »', /1 favori ajouté, 1 déjà/.test(d2.querySelector('#fav-bandeau').textContent));
  t.verif('adresse nettoyée (pas de réouverture au rechargement)', w2.location.hash === '');
  t.verif('aucune erreur JavaScript (ouvrir et ajouter)', p2.erreurs.length === 0, p2.erreurs.join(' | '));

  // 2 bis. Import « cartes seules » : le favori arrive sans ses étiquettes
  const p2b = ouvrir(code, {});
  await attendre(400);
  const choix = p2b.d.querySelector('#fav-bandeau #partage-import');
  t.verif('menu Importer présent', !!choix && choix.value === 'tout');
  choix.value = 'cartes';
  choix.dispatchEvent(new p2b.w.Event('change', { bubbles: true }));
  await attendre(30);
  clic(p2b.w, p2b.d.querySelector('#fav-bandeau [data-action="selectionner"]'));
  await attendre(30);
  clic(p2b.w, p2b.d.querySelector('.carte-fav[data-cle="https://exemple.test/c"] > a.carte'));
  await attendre(30);
  clic(p2b.w, p2b.d.querySelector('#fav-bandeau [data-action="ajouter-partage"]'));
  await attendre(30);
  const seules = JSON.parse(p2b.w.localStorage.getItem('kioske_favoris'));
  t.verif('cartes seules : le favori arrive sans étiquettes', !!seules['https://exemple.test/c'] && seules['https://exemple.test/c'].etiquettes.length === 0);

  // 3. Lien expiré : la liste n'est pas montrée
  const expire = codeAvec({ v: 1, p: 'Vieux', c: Date.now() - 2e9, x: Date.now() - 1000, f: [['https://exemple.test/z', 'Z', '/articles/z/', 'Src', '', []]] });
  const p3 = ouvrir(expire);
  await attendre(300);
  t.verif('lien expiré : message, rien d’affiché', /Vieux a expiré/.test(p3.d.querySelector('#fav-grille').textContent) && p3.d.querySelectorAll('#fav-grille .carte-fav').length === 0);

  // 4. Lien abîmé : message
  const p4 = ouvrir('zAAAA');
  await attendre(300);
  t.verif('lien abîmé : message « pas valable »', /pas valable/.test(p4.d.querySelector('#fav-grille').textContent));

  // 5. Lien court : le titre et l'adresse d'un article viennent de l'index du site, pas du lien
  const index = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'articles-index.json'), 'utf8'));
  const article = index.find(a => a.link && a.title);
  const pS = ouvrir(null, { [article.link]: { title: 'Titre local', titre: 'Titre local', lien: article.link, url: '/articles/x/', etiquettes: ['Lu'] } });
  await attendre(300);
  clic(pS.w, pS.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  pS.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Index';
  clic(pS.w, pS.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(500);
  const codeIndex = pS.d.querySelector('#fav-bandeau [data-role="lien"]').value.split('#liste=')[1];
  const pR = ouvrir(codeIndex, {});
  await attendre(500);
  t.verif('lien court : le titre vient de l’index du site', pR.d.querySelector('#fav-grille').textContent.includes(article.title));
  t.verif('lien court (moins de 200 caractères) : pas de bouton fichier', !pS.d.querySelector('#fav-bandeau [data-action="telecharger-liste"]'));

  // 6. Fichier « liste-partagee » : affiché comme une liste reçue par lien
  const pF = ouvrir(null, {});
  await attendre(300);
  pF.w.ouvrirListeDepuisFichier({ kioske: 'liste-partagee', v: 1, p: 'Fil', c: Date.now(), x: Date.now() + 1e6, f: [['https://exemple.test/q', 'Titre du fichier', '', 'Src', '', ['Tag']]] });
  await attendre(400);
  t.verif('fichier : la liste s’affiche avec son pseudo', /Titre du fichier/.test(pF.d.querySelector('#fav-grille').textContent) && /Liste de Fil/.test(pF.d.querySelector('#fav-bandeau').textContent));

  // 7. Plus de fichier proposé : une liste longue se partage par lien court (test_lien_court.js)
  const pD = charger('menu/favoris/index.html', '/menu/favoris/', { avant: (f) => { injecter(f); f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris)); } });
  await attendre(300);
  clic(pD.w, pD.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  pD.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Fichier';
  clic(pD.w, pD.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(400);
  t.verif('aucun bouton « Télécharger le fichier »', !pD.d.querySelector('#fav-bandeau [data-action="telecharger-liste"]'));

  // 8. Pas de blocage au-delà de 200 caractères : la sélection va au bout, et le lien long propose le lien court
  const beaucoup = {};
  for (let i = 0; i < 30; i++) {
    const lien = `https://exemple-${i}.test/articles/titre-long-numero-${i}-avec-du-texte-a-rallonge`;
    beaucoup[lien] = { title: `Titre long numéro ${i} avec du texte à rallonge`, titre: `Titre long numéro ${i} avec du texte à rallonge`, lien, url: `/articles/x${i}/`, etiquettes: ['Luttes'] };
  }
  const pB = ouvrir(null, beaucoup);
  await attendre(300);
  clic(pB.w, pB.d.querySelector('#fav-bandeau [data-action="selectionner"]'));
  await attendre(30);
  clic(pB.w, pB.d.querySelector('#fav-bandeau [data-action="tout-selectionner"]'));
  await attendre(200);
  // 20 cartes par page (réglage par défaut) : « Tout sélectionner » choisit aussi celles de la page 2
  const choisies = pB.d.querySelectorAll('#fav-grille .carte-fav.choisie').length;
  t.verif('tout sélectionner : les 20 cartes de la page 1 sont choisies, sans fenêtre', choisies === 20 && !pB.d.getElementById('partage-popup'), String(choisies));
  clic(pB.w, pB.d.querySelector('#fav-pages button[data-page="1"]'));
  await attendre(50);
  const page2 = pB.d.querySelectorAll('#fav-grille .carte-fav');
  t.verif('tout sélectionner : les 10 cartes de la page 2 aussi (30 en tout)', page2.length === 10
    && [...page2].every(c => c.classList.contains('choisie')), String(page2.length));
  clic(pB.w, pB.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(60);
  pB.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Long';
  clic(pB.w, pB.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(300);
  t.verif('lien long : l’adresse courte est créée et affichée', !!pB.d.querySelector('#fav-bandeau [data-role="lien-court"]'));
  t.verif('aucune erreur JavaScript (sélection longue)', pB.erreurs.length === 0, pB.erreurs.join(' | '));

  // 9. Partager d'abord, puis cocher : le partage porte sur les cartes cochées (et non sur tous les favoris)
  const pP = ouvrir(null, favoris);
  await attendre(300);
  clic(pP.w, pP.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(30);
  // Partager ouvre directement le mode Sélectionner
  clic(pP.w, pP.d.querySelector('.carte-fav[data-cle="https://exemple.test/b"] > a.carte'));
  await attendre(300);
  t.verif('cocher pendant le partage : le menu passe sur « les choisis »', pP.d.querySelector('#fav-bandeau #partage-portee').value === 'choisis');
  pP.d.querySelector('#fav-bandeau [data-role="pseudo"]').value = 'Lou';
  clic(pP.w, pP.d.querySelector('#fav-bandeau [data-action="creer-lien"]'));
  await attendre(400);
  const codePP = pP.d.querySelector('#fav-bandeau [data-role="lien"]').value.split('#liste=')[1];
  const pPQ = ouvrir(codePP, {});
  await attendre(400);
  t.verif('le lien ne porte que la carte cochée', pPQ.d.querySelectorAll('#fav-grille .carte-fav').length === 1);

  // 10. « Tout sélectionner » dans l'éditeur de partage
  // Trois vrais articles de l'index (identifiants courts) : le lien reste sous la limite
  const indexT = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'articles-index.json'), 'utf8')).slice(0, 3);
  const favT = {};
  indexT.forEach(a => { favT[a.link] = { title: a.title, titre: a.title, lien: a.link, url: a.url, source: a.source, date: a.date, host: a.host, etiquettes: ['Luttes'] }; });
  const pT = ouvrir(null, favT);
  await attendre(300);
  clic(pT.w, pT.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(60);
  // Partager ouvre directement le mode Sélectionner
  clic(pT.w, pT.d.querySelector('#fav-bandeau [data-action="tout-selectionner"]'));
  await attendre(300);
  t.verif('tout sélectionner (éditeur) : les cartes affichées sont cochées', pT.d.querySelectorAll('#fav-grille .carte-fav.choisie').length === 3);
  t.verif('tout sélectionner (éditeur) : le menu passe sur « les choisis »', pT.d.querySelector('#fav-bandeau #partage-portee').value === 'choisis');

  // 11. Partager ouvre directement le mode Sélectionner (même sans étiquette), Fermer en sort
  const sansEtiquette = { 'https://exemple.test/x': { title: 'X', titre: 'X', lien: 'https://exemple.test/x', url: '/articles/x/', etiquettes: [] } };
  const pS2 = ouvrir(null, sansEtiquette);
  await attendre(300);
  clic(pS2.w, pS2.d.querySelector('#fav-bandeau [data-action="partager"]'));
  await attendre(60);
  t.verif('partager : pas de bouton Sélectionner dans l’éditeur', !pS2.d.querySelector('#fav-bandeau [data-action="selectionner"]'));
  t.verif('partager : mode Sélectionner actif, même sans étiquette', pS2.d.getElementById('fav-grille').classList.contains('selection'));
  clic(pS2.w, pS2.d.querySelector('.carte-fav[data-cle="https://exemple.test/x"] > a.carte'));
  await attendre(300);
  t.verif('partager : un clic coche la carte', pS2.d.querySelectorAll('#fav-grille .carte-fav.choisie').length === 1);
  clic(pS2.w, pS2.d.querySelector('#fav-bandeau [data-action="fermer-partage-editeur"]'));
  await attendre(60);
  t.verif('fermer le partage : sortie du mode Sélectionner', !pS2.d.getElementById('fav-grille').classList.contains('selection')
    && pS2.d.querySelectorAll('#fav-grille .carte-fav.choisie').length === 0);

  // 10. Aperçu : seul celui du site (index des articles) s'affiche ; une image donnée par la liste est ignorée
  const idxArt = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'articles-index.json'), 'utf8'))
    .find(a => a.link && a.image && a.image.startsWith('/img/previews/'));
  const pI = ouvrir(codeAvec({ v: 1, p: 'Img', c: Date.now(), x: Date.now() + 1e7, f: [[idxArt.link, '', '', '', '', []]] }), {});
  await attendre(500);
  const imgs = [...pI.d.querySelectorAll('#fav-grille img')].map(i => i.getAttribute('src'));
  t.verif('aperçu du site affiché sur la carte reçue', imgs.includes(idxArt.image), JSON.stringify(imgs));
  const pX = ouvrir(codeAvec({ v: 1, p: 'Ext', c: Date.now(), x: Date.now() + 1e7, f: [['https://exemple.test/x', 'Sans index', 'https://pisteur.test/p.gif', '', '', []]] }), {});
  await attendre(500);
  t.verif('pas d’image venue de la liste (adresse externe ignorée)', ![...pX.d.querySelectorAll('#fav-grille img')].some(i => /pisteur/.test(i.getAttribute('src') || '')));

  // 11. Étiquettes d'une liste reçue : visibles sur la carte, sans boutons
  const pE = ouvrir(codeAvec({ v: 1, p: 'Eti', c: Date.now(), x: Date.now() + 1e7, f: [['https://exemple.test/eti', 'Article étiqueté', '', '', '', ['Luttes', 'Lu']]] }), {});
  await attendre(500);
  const tuiles = [...pE.d.querySelectorAll('#fav-grille .carte-fav .etiquettes .etiquette')].map(e => e.textContent.trim());
  t.verif('étiquettes visibles sur la carte reçue', tuiles.includes('Luttes') && tuiles.includes('Lu'), JSON.stringify(tuiles));
  t.verif('étiquettes reçues sans boutons (lecture seule)', !pE.d.querySelector('#fav-grille .carte-fav .etiquettes button'));

  t.fin();
})();
