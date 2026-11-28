// Recherche dans « Mes favoris » (titre, résumé, média, sans majuscules ni accents) et bouton « Terminé »
// rouge du mode Sélectionner. Le champ est dans le bandeau ; il garde le focus pendant la frappe.
const { attendre, charger, clic, suite } = require('./outils');

(async () => {
  const t = suite('Recherche dans Mes favoris');
  const favoris = {
    'https://exemple.test/a': { title: 'Écologie du sol', url: '/articles/a/', etiquettes: ['Luttes'], source: 'Le Monde', date: '2026-11-01' },
    'https://exemple.test/b': { title: 'Usine', summary: 'Un texte sur l’ecologie locale', url: '/articles/b/', etiquettes: ['Luttes'], source: 'Reporterre', date: '2026-11-02' },
    'https://exemple.test/c': { title: 'Sport du week-end', url: '/articles/c/', etiquettes: ['Luttes'], host: 'lequipe.test', date: '2026-11-03' },
  };
  const { w, d, erreurs } = charger('menu/favoris/index.html', '/menu/favoris/', {
    avant: (f) => f.localStorage.setItem('kioske_favoris', JSON.stringify(favoris)),
  });
  await attendre(300);

  const champ = () => d.querySelector('#fav-bandeau [data-role="recherche"]');
  const cartes = () => d.querySelectorAll('#fav-grille .carte-fav').length;
  // Saisie : la valeur du champ, puis l'événement « input » comme le navigateur le fait
  const saisir = async (texte) => {
    const c = champ();
    c.value = texte;
    c.dispatchEvent(new w.Event('input', { bubbles: true }));
    await attendre(20);
  };

  t.verif('le champ de recherche est dans le bandeau', !!champ() && champ().type === 'search');
  t.verif('trois cartes au départ', cartes() === 3, String(cartes()));

  await saisir('ECOLOGIE');
  t.verif('majuscules et accents ignorés : deux cartes pour « ECOLOGIE »', cartes() === 2, String(cartes()));
  t.verif('le champ garde le focus après la frappe', d.activeElement === champ());
  t.verif('le texte tapé est gardé dans le champ', champ().value === 'ECOLOGIE');

  await saisir('reporterre');
  t.verif('recherche sur le média (source)', cartes() === 1 && !!d.querySelector('#fav-grille [data-cle="https://exemple.test/b"]'));

  await saisir('lequipe');
  t.verif('recherche sur le média (hôte, sans source)', cartes() === 1 && !!d.querySelector('#fav-grille [data-cle="https://exemple.test/c"]'));

  await saisir('zzzz');
  t.verif('aucun résultat : message dédié', cartes() === 0 && /ne correspond à cette recherche/.test(d.querySelector('#fav-grille').textContent));

  await saisir('');
  t.verif('champ vidé : tous les favoris reviennent', cartes() === 3, String(cartes()));

  // Mode Sélectionner : « Terminé » est rouge, « Tout sélectionner » ne prend que les cartes affichées
  await saisir('sport');
  const selectionner = [...d.querySelectorAll('#fav-bandeau [data-action="selectionner"]')].find(b => b.textContent.trim() === 'Sélectionner');
  clic(w, selectionner);
  await attendre(20);
  t.verif('mode Sélectionner : le champ reste dans le bandeau', !!champ());
  t.verif('mode Sélectionner : le texte de recherche est gardé', champ() && champ().value === 'sport');
  const termine = d.querySelector('#fav-bandeau [data-action="selectionner"].bouton-termine');
  t.verif('« Terminé » porte la classe rouge', !!termine && termine.textContent.trim() === 'Terminé');
  const tout = d.querySelector('#fav-bandeau [data-action="tout-selectionner"]');
  clic(w, tout);
  await attendre(20);
  t.verif('« Tout sélectionner » ne prend que la carte affichée', /1 favori sélectionné/.test(d.querySelector('#fav-bandeau').textContent));

  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  t.fin();
})();
