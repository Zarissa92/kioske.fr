// Bouton 📤 d'un article avec ses étiquettes : l'adresse les porte dans son « # » (jamais envoyé au site).
// La personne qui ouvre le lien voit ces étiquettes, sauf si elle a déjà l'article étiqueté ; elle peut les ajouter.
const fs = require('fs');
const path = require('path');
const { attendre, charger, clic, suite, premierArticle } = require('./outils');

(async () => {
  const t = suite('Partage d’un article avec ses étiquettes');
  const dossier = premierArticle();
  const chemin = `/articles/${dossier}/`;
  const index = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'build', 'articles-index.json'), 'utf8'));
  const article = index.find(a => a.url === chemin);
  const lien = article.link;
  const favoris = { [lien]: { title: article.title, lien, url: article.url, etiquettes: ['Luttes', 'Écologie'] } };

  // 1. Émetteur : l'adresse porte les étiquettes dans son fragment
  const emetteur = charger(`articles/${dossier}/index.html`, chemin, {
    avant: (f) => f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris)),
  });
  await attendre(300);
  const bouton = emetteur.d.querySelector('.share-btn');
  const adresse = emetteur.w.adresseDePartage(bouton);
  t.verif('adresse avec étiquettes dans le « # »', adresse.endsWith(chemin + '#etiquettes=Luttes,%C3%89cologie'), adresse);
  t.verif('pas d’étiquettes : adresse inchangée', emetteur.w.adresseDePartage(emetteur.d.querySelector('.share-btn')) !== chemin + '#');

  // 2. Destinataire sans favori : les étiquettes partagées s'affichent, avec le bouton d’ajout
  const sansFavori = charger(`articles/${dossier}/index.html`, chemin, {
    avant: (f) => {
      f.localStorage.setItem('kioske_favoris', JSON.stringify({}));
      f.history.replaceState(null, '', chemin + '#etiquettes=Luttes,%C3%89cologie');
    },
  });
  await attendre(300);
  const zone = sansFavori.d.querySelector('.etiquettes-partagees');
  t.verif('bloc partagé : sous l\'image, avant la ligne date · source (pas sous « ← Retour »)', !!zone
    && zone.nextElementSibling === sansFavori.d.querySelector('.panel-article .meta')
    && !!zone.previousElementSibling && zone.previousElementSibling.matches('.article-image'));
  t.verif('sans favori : étiquettes partagées affichées', !!zone && /Luttes/.test(zone.textContent) && /Écologie/.test(zone.textContent));
  clic(sansFavori.w, sansFavori.d.querySelector('.etiquettes-partagees-ajout'));
  await attendre(100);
  const apres = JSON.parse(sansFavori.w.localStorage.getItem('kioske_favoris'));
  t.verif('ajout : l’article devient favori avec les étiquettes', !!apres[lien] && apres[lien].etiquettes.join(',') === 'Luttes,Écologie');

  // 3. Destinataire qui a déjà l'article étiqueté : ses étiquettes s'affichent, pas le bloc partagé
  const avecFavori = charger(`articles/${dossier}/index.html`, chemin, {
    avant: (f) => {
      f.localStorage.setItem('kioske_favoris', JSON.stringify({ [lien]: { title: article.title, lien, url: article.url, etiquettes: ['Maison'] } }));
      f.history.replaceState(null, '', chemin + '#etiquettes=Luttes');
    },
  });
  await attendre(300);
  t.verif('déjà étiqueté : pas de bloc partagé', !avecFavori.d.querySelector('.etiquettes-partagees'));

  t.verif('aucune erreur JavaScript', emetteur.erreurs.length + sansFavori.erreurs.length + avecFavori.erreurs.length === 0);
  t.fin();
})();
