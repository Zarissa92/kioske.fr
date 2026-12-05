# Fixtures du test de styles

`tests/test_styles.js` lit ces fichiers au lieu de `build/`, pour que la référence (`tests/reference/styles.json`)
ne dépende pas du contenu du jour :

- `accueil.html` : copie de `build/site/index.html` (l'accueil complet ; `build/index.html` n'est que la page d'entrée) ;
- `article.html` : copie de `build/articles/0004e5616878-la-presse-matraquee-0004e561/index.html` ;
- `kioske.css` : copie de `build/css/kioske.<empreinte>.css`, la feuille commune que les pages appellent depuis le
  2026-11-30 (le test la remet à la place du `<link>`). Première copie le 2026-12-01, avec `accueil.html` et
  `article.html` (refaite de la barre du haut) ;
- `style_lgbtqia.css`, `style_neon_bi.css`, `style_palestine.css`, `style_trans.css` : copies de `build/style_*.css`
  (une par thème, sauf le défaut qui est dans la feuille commune ; un thème ajouté ou supprimé ajoute ou retire son fichier ici).

Les fichiers sont figés : ils ne se mettent pas à jour tout seuls. Pour les refaire après une modification voulue
des styles (ou de la page d'accueil), relance un build complet puis recopie les fichiers ci-dessus, et enfin
`node tests/test_styles.js --mettre-a-jour`. Les styles des thèmes sont dans `kioske/style_*.css` ; sans nouvelle
copie, un changement de style n'apparaît pas dans les fixtures.
