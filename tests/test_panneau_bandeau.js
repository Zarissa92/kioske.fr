// Bandeau des panneaux de catégorie (comme « Mes favoris ») : Sélectionner choisit des articles du panneau,
// Appliquer une étiquette les ajoute aux favoris, et fermer le panneau arrête la sélection en cours.
const { attendre, charger, clic, panneauOuvert, suite } = require('./outils');
const touche = (w, el, key) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

(async () => {
  const t = suite('Bandeau des panneaux de catégorie');
  const { w, d, erreurs } = charger('site/index.html', '/site/');
  await attendre(300);
  await w.chargerDonneesAccueil();
  const cat = Object.keys(w.categoriesData)[0];
  const articles = w.categoriesData[cat];
  const bouton = (action) => [...panneauOuvert(d).querySelectorAll('.panneau-bandeau button[data-action]')]
    .find(b => b.dataset.action === action);
  const cartes = () => [...panneauOuvert(d).querySelectorAll('.grille a.carte')];
  const texteBandeau = () => panneauOuvert(d).querySelector('.panneau-bandeau').textContent;

  const btnCat = [...d.querySelectorAll('.titre-panneau[data-category-name]')].find(e => e.dataset.categoryName === cat);
  clic(w, btnCat); await attendre();
  t.verif('hors sélection : Sélectionner, Créer, Trier, Média et les liens vers Mes favoris',
    ['selectionner', 'creer'].every(a => bouton(a)) && panneauOuvert(d).querySelector('.panneau-bandeau select[id$="-tri"]')
    && [...panneauOuvert(d).querySelectorAll('.panneau-bandeau a.etiquette-outil')].length === 5);

  clic(w, bouton('selectionner')); await attendre();
  clic(w, cartes()[0]); clic(w, cartes()[1]); await attendre();
  t.verif('sélection : deux articles choisis et annoncés', /2 articles sélectionnés/.test(texteBandeau())
    && panneauOuvert(d).querySelectorAll('.grille a.carte.choisie').length === 2);

  clic(w, panneauOuvert(d).querySelector('.categorie-fermer')); await attendre();
  t.verif('fermer le panneau : la sélection s\'arrête', !panneauOuvert(d) && w.document.querySelectorAll('.selection-articles').length === 0);
  const btnCat2 = [...d.querySelectorAll('.titre-panneau[data-category-name]')].find(e => e.dataset.categoryName === cat);
  clic(w, btnCat2); await attendre();
  t.verif('réouverture : pas de sélection, bouton Sélectionner de nouveau proposé',
    !!bouton('selectionner') && panneauOuvert(d).querySelectorAll('.grille a.carte.choisie').length === 0);

  clic(w, bouton('selectionner')); await attendre();
  clic(w, cartes()[0]); await attendre();
  clic(w, bouton('appliquer-etiquette')); await attendre();
  const champ = panneauOuvert(d).querySelector('.panneau-bandeau .etiquette-saisie');
  t.verif('Appliquer : un champ dans le bandeau du panneau', !!champ);
  champ.value = 'Lutte';
  touche(w, champ, 'Enter'); await attendre(400);
  const favoris = JSON.parse(w.localStorage.getItem('kioske_favoris') || '{}');
  const posee = Object.values(favoris).some(f => f.url === articles[0].url && (f.etiquettes || []).includes('Lutte'));
  t.verif('Appliquer : l\'article choisi entre dans les favoris avec l\'étiquette', posee, JSON.stringify(Object.keys(favoris)));
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();
})();
