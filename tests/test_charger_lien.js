// « Charger des favoris » : coller un lien partagé (#liste=… ou /l/… du même site) ; un autre lien est refusé.
const { attendre, charger, suite } = require('./outils');

(async () => {
  const t = suite('Charger des favoris : lien partagé à coller');
  const r = charger('menu/favoris/index.html', '/menu/favoris/');
  await attendre(300);
  const w = r.w, d = r.d;

  w.ouvrirChargement();
  const panneau = d.getElementById('fav-charger');
  t.verif('panneau ouvert par « Charger des favoris »', !!panneau);
  t.verif('champ pour coller un lien', !!panneau && !!panneau.querySelector('input[type="url"]'));

  t.verif('lien d\'un autre site : refusé', w.lienVersListe('https://exemple.test/menu/favoris/#liste=abc') === null);
  t.verif('texte sans lien : refusé', w.lienVersListe('bonjour') === null);
  t.verif('lien long du site : reconnu', (w.lienVersListe(w.location.origin + '/menu/favoris/#liste=ABC') || {}).code === 'ABC');
  t.verif('lien court du site : reconnu', (w.lienVersListe(w.location.origin + '/l/abcd1234') || {}).court === '/l/abcd1234');

  const champ = panneau.querySelector('input[type="url"]');
  champ.value = 'https://exemple.test/x';
  panneau.querySelector('.fav-charger-ligne button').click();
  await attendre(50);
  t.verif('lien refusé : message affiché', panneau.querySelector('.fav-charger-erreur').textContent.includes('lien de partage'));

  w.ouvrirChargement();   // deuxième appel : le panneau se referme
  t.verif('deuxième clic : panneau refermé', !d.getElementById('fav-charger'));

  t.verif('aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  w.close();
  t.fin();
})();
