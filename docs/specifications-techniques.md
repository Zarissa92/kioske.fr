# Spécifications techniques — kioske.fr (version 2.0)

Ce document décrit le fonctionnement technique du projet : architecture, données, comportements et pièges connus. Il accompagne la documentation PDF (`docs/kioske-documentation.pdf`).

- Le README présente le projet à qui découvre le dépôt.
- `CLAUDE.md` donne les règles de travail et renvoie ici pour le détail.
- `CHANGELOG.md` garde les décisions datées.

Les mentions « choix de l'utilisatrice » marquent une décision de la mainteneuse : ne pas revenir dessus sans lui en parler.

## Sommaire

1. Hébergement et chaîne de travail
2. Build, données et fichiers produits
3. Pages, gabarits et Menu
4. Barre du haut
5. Accueil et galeries
6. Carte d'article
7. Favoris et étiquettes
8. Partage et liens courts
9. Top du jour et mythiques
10. Historique, nouveautés, collection, article du jour
11. La semaine du KiosKe
12. Notifications
13. Recherche, réglages, bouton précédent
14. Thèmes et CSS
15. Serveur : nginx, service worker, fail2ban, timer
16. Référencement
17. Documentation PDF

## 1. Hébergement et chaîne de travail

- Le site tourne sur un serveur virtuel (VPS) loué chez Ionos et administré par la mainteneuse : Debian 13, nginx, timers systemd. Ce n'est pas une machine personnelle, et l'hébergement n'est pas « sans prestataire ».
- Le PC de développement écrit, construit et teste ; **seul le serveur publie** (`deploy/kioske.sh`). Le serveur reconstruit `build/` toutes les 30 minutes (timer). `build/` et `data/` ne sont jamais envoyés.
- **Python** : un venv par environnement, `venv_blog/bin/python` sur le PC et `venv/bin/python` sur le serveur. Jamais le Python système, sauf une exception : le service des liens courts (voir la partie 8 et `TODO.md`).
- **Raccourci** : `bin/kioske simple|build|test|publier|serveur|aide` choisit le venv tout seul.
- **Build** : `bin/build_site.py [--simple|--no-twitch|--no-previews|--no-cache]`.
- **Publication** : `bin/publier_public.py [--simple|--sans-build]`, sur le serveur.
- **Tests** : `bash tests/lancer.sh` (jsdom, sans navigateur).
- **Envoi vers le serveur** : `kioske_update` depuis le PC (fonction fish, rsync en liste blanche, `--dry-run` d'abord). `blog_push` ne concerne que le blog zarisse.fr.
- `.rsync-filter` n'est pas utilisé par `kioske_update`, qui a sa propre liste blanche. Ce fichier exclut d'ailleurs `kioske.cfg`, que `kioske_update` envoie.
- **Obsidian** : les dossiers `.obsidian/`, à tout niveau, sont exclus de git (`.gitignore`) et de rsync (`kioske_update`, `.rsync-filter`). Ne jamais les envoyer au serveur.

## 2. Build, données et fichiers produits

### Écritures du build

- Les écritures passent par trois fonctions (`construction.py`, sauf `ecrire_fichier`, dans `menu.py`) :
  - `ecrire_fichier` : fichier temporaire puis renommage, pour que nginx ne serve jamais un fichier à moitié écrit ;
  - `ecrire_si_change` : la date d'un fichier inchangé ne bouge pas ;
  - `ecrire_flux` : un flux RSS vide est retiré plutôt qu'écrit.
- Le build et la publication partagent un verrou (`data/build.lock`, `verrou.py`).
- La publication copie seulement les fichiers changés. Elle retire de la racine web les images disparues de `build/` (`img/veille`) et garde, pour chaque fichier à empreinte (bundle, script des thèmes, feuille commune, et leur `.gz`), les deux versions précédentes (`BUNDLES_GARDES`, comptées par famille : `anciens_a_retirer`) : une page encore en cache garde son script et son style.
- **Fichiers à empreinte** (depuis le 2026-11-30) : chaque page appelle trois fichiers dont le nom porte une empreinte du contenu, servis avec un cache d'un an (`immutable`) : `/css/kioske.<empreinte>.css` (feuille commune, `themes.CSS_SITE`, balise `BALISE_FEUILLE`), `/js/theme.<empreinte>.js` (`static/theme.js`, `NOM_SCRIPT_THEME`) et `/js/kioske.<empreinte>.js` (bundle). Écrits par `ecrire_fichiers_versionnes`. Avant, la feuille commune était recopiée dans un `<style>` de chaque page : 135 Ko retéléchargés à chaque page, 600 Mo dans `build/articles/` (une page d'article fait maintenant 15 Ko). Ne pas remettre de CSS en ligne, sauf dans la page d'entrée (`entree.html`, thème à part). `/theme.js` reste copié pour les pages en cache qui l'appellent encore.
- **Copies gzip** : en tout dernier, `compresser_fichiers` écrit `<fichier>.gz` (niveau 9) à côté de chaque fichier texte de plus de 1 Ko (HTML, CSS, JS, JSON, XML, SVG, TXT ; pas `img/`), seulement s'il manque ou est plus ancien que le fichier, et retire les `.gz` orphelins. nginx les sert directement (`gzip_static on;`). Un fichier écrit après ce passage garderait un `.gz` périmé : rien ne doit écrire dans `build/` après lui.

### Données de l'accueil

- Les articles des panneaux ne sont pas dans la page, mais dans `build/donnees-accueil.json` ; les listes des galeries sont dans `build/galeries.json`. Les deux sont écrits par `ecrire_page`, avant la page ; `render_page` renvoie `(page, données des panneaux, données des galeries)`.
- Tout code qui lit `window.sourcesData` ou `window.categoriesData` sur l'accueil passe par `avecDonneesAccueil(action)` ou attend `chargerDonneesAccueil()` (`kioske/js/donnees_accueil.js`) : ces variables valent `null` avant. Les tests jsdom font `await w.chargerDonneesAccueil()` avant de les lire.
- Dans le fichier, les catégories sont des références `[rang de la source, rang de l'article]` vers `sources`. L'ordre des clés de `sources` est l'ordre Python, et les clés ne sont jamais des nombres. Ne pas y remettre des articles complets.

### Fichiers produits pour le navigateur

| Fichier | Contenu |
| --- | --- |
| `articles-index.json` | Tous les articles : recherche, favoris, listes partagées. |
| `donnees-accueil.json` | Panneaux de l'accueil (références), clé `top_jour`. Chargé au premier panneau ouvert. Servi en `no-cache`. |
| `galeries.json` | Listes complètes des galeries et données de leurs cartes (partie 5), clé `top_jour`. Environ 300 Ko (dix fois moins que le précédent). Chargé au premier geste sur une galerie. Liste blanche nginx et `no-cache`, dans les deux fichiers `deploy/` ; dans `OBLIGATOIRES` (`publication.py`). |
| `nouveautes.json` | Arrivées de la semaine (partie 10). Liste blanche nginx et `no-cache`, dans les deux fichiers `deploy/`. |
| `top-jour.json` | `{top, types, libelles, premier}` (partie 9). Liste blanche nginx, dans les deux fichiers `deploy/`. |

Tout nouveau fichier à la racine du site s'ajoute à la liste blanche nginx, dans `deploy/kioske-nginx.conf` **et** `deploy/deployer_nginx.sh`. Sinon, il répond 404 et ses visiteurs sont comptés comme des sondes par fail2ban.

La règle des fichiers cachés (`location ~ /\.`, 404) reste la **première** des règles `location ~` des deux fichiers : nginx garde la première expression qui répond, et placée plus bas elle laissait la règle des images du Menu servir `/menu/.dossier/image.png`.

### Flux RSS produits

- `rss.xml` : les `articles_flux_rss` (100) articles les plus récents, en résumé court (texte complet seulement pour une source autorisée). Pas réécrit par un build `--simple`.
- `plus-lus.xml` : partie 5. `rss-semaine.xml` et `rss-editos.xml` : partie 11. `rss-mises-a-jour.xml` : un élément par point de la page Mise à jour.
- `rss-menu.xml` : construit par `ecrire_flux_menu` (`construction.py`) à partir de `flux_du_menu` (`menu.py`). Seuls les documents qui ont une ligne `date:` y entrent (`jj/mm/aaaa` ou `aaaa-mm-jj`, comptée à midi, heure de Paris). Sans document daté, le fichier est retiré.
- La page `/rss.html` (`render_rss_page`) liste les flux présents dans `build/`. Un nouveau flux à la racine s'ajoute à ce tableau, et ses écritures (`ecrire_flux_menu`, flux de la semaine) restent **avant** `ecrire_page_rss`.
- Chaque flux est dans la liste blanche nginx, dans les deux fichiers. Ne jamais le retirer d'un seul des deux.
- Pas de flux par catégorie depuis le 2026-11-17 : leur adresse dépendait du nom de la catégorie (voir `TODO.md`).

### Récupération des flux : 429

- Un flux qui répond 429 (ou 503 avec `Retry-After`) met **son site** en pause (`kioske/flux.py` : `charger_flux` et `load_feed`), dans `data/cache/pauses_flux.json`. Clé : le nom d'hôte, sans `www.`.
- Durée : l'en-tête `Retry-After`, sinon `[veille] pause_429_minutes`, au plus `pause_429_max_heures`.
- Pas de nouvel essai dans le même build : le timer repasse toutes les 30 minutes. Ne pas remettre une lecture du flux qui ignore la pause.
- Les articles déjà en base restent affichés. Les autres erreurs (404, 500…) ne posent pas de pause. Supprimer le fichier lève toutes les pauses.

### Images

- Les images des articles ne sont jamais copiées. Seules les adresses https sont gardées (`image_affichable`).
- `adresseImage` (`kioske/js/accueil_cartes.js`), par où passent toutes les cartes, répare ou ignore les adresses avant affichage :
  - « /https://… » (ancien index) perd son « / » en trop ;
  - « /img/veille/… » (anciennes copies locales, encore gardées dans des favoris, l'historique ou des sauvegardes) est ignorée : la carte prend la lettre de repli au lieu de produire un 404 (journal du 29/11).
  - Test : `tests/test_images_index.js`.
- L'ancien dossier `build/img/veille/` est vidé à chaque build (`purger_images`).

### Droits sur les contenus (`kioske/droits.py`)

- Une source n'a droit qu'au résumé court (`summary`, 280 caractères au plus, coupé par `flux.py`), sur la page d'article (`render_article_page`) comme dans les flux RSS du KiosKe (`render_rss`) ; sa photo n'entre pas dans l'image d'aperçu.
- Exception : les domaines de la section `[sources_autorisees]` de `kioske.cfg` (`domaine = mention`), sous-domaines compris (comparaison sur un point : `linuxfr.org` ne couvre pas `faux-linuxfr.org`). Texte complet (`content`), mention sous le texte (`<p class="meta article-licence">Texte repris : …</p>`, exigée par les licences CC) et photo dans l'image d'aperçu.
- Le texte complet reste dans `data/historique.db` (jamais publiée) : il sert aux mots-clés des mythiques et revient tout seul si la source est autorisée plus tard.
- Pourquoi : droit d'auteur (L.122-4) et droit voisin des éditeurs de presse (L.218-2) ; seuls les liens et les très courts extraits sont libres. Analyse : `docs/analyse-juridique.md`.

### Images d'aperçu (`kioske/previews.py`)

- L'image qui accompagne un lien partagé (`og:image`, format « carte à jouer », 1200 × 1600). Dans le code, elles gardent le nom `preview` (`previews.py`, `img/previews/`) : renommer changerait l'adresse des images déjà partagées.

- `build/img/previews/<empreinte>-v5.jpg`, composées au build à partir de l'image d'origine, lue en mémoire et jamais écrite. Photo seulement pour une source de `[sources_autorisees]` (`kioske.cfg`, `droits.photo_autorisee`) ; sinon la lettre de la source (v5, 2026-12-03 : les cartes v4 recopiaient la photo de toutes les sources, voir `docs/analyse-juridique.md`). JPEG progressif, qualité 82 (`QUALITE_JPEG`), 200 à 300 Ko.
- Police Inter du site (`static/fonts/inter.woff2`). Rien ne dépend des polices de la machine. Les lettres d'Europe centrale sortent en carré vide. Si le fichier de police est illisible, le build prend la police de Pillow et écrit un avertissement.
- Sans image : la première lettre du nom de la source. Une image inutilisable laisse `[preview] image non utilisée … : raison` dans le journal.
- `VERSION_PREVIEW` fait partie du nom du fichier : une image absente dans la version actuelle est recomposée. Le build ne retire pas les anciennes versions : il faut les effacer du serveur à la main.

### Identifiants et dates

- ID d'article : 12 caractères du SHA-256 du lien. Slug : titre + 8 caractères du hash. Les catégories ont un slug tiré de leur nom.
- Toutes les dates affichées sont en heure de Paris ; l'attribut `datetime` reste en UTC.

## 3. Pages, gabarits et Menu

### Pages statiques

- Le build écrit :
  - `index.html` : la page d'entrée (`render_entree`, `entree.html`, `static/entree.js`), qui renvoie vers `/site/` en gardant `?q=` et le `#` ;
  - `site/index.html` : le KiosKe ;
  - une page par article (`articles/{id}-{slug}/`) et une par catégorie (`categories/{slug}/`) ;
  - `rss.html`, `code-de-conduite.html` (texte : `accueil/code-de-conduite.html`), `menu/…`.
- Ce sont ces pages que lisent les moteurs de recherche. Sans JavaScript, un navigateur ne montre que le message de la porte (`style_porte.css`, classe `js-ok` posée par `theme.js`).
- **Gabarits** (`kioske/gabarits/`, `gabarits.py`) : `${nom}` marque une valeur, sans boucle ni condition. `remplir()` arrête le build si une valeur manque. Le texte est échappé par Python (`esc()`) avant d'être passé, et un vrai dollar s'écrit `$$`.

### Pied de page

- Un seul partiel, `kioske/gabarits/partiels/pied_page.html`, présent sur **toutes les pages visibles** (choix de l'utilisatrice, 2026-11-21). Chaque gabarit l'inclut par `${pied_page}`, une valeur fournie par `valeurs_barre()` : toute page construite avec la barre l'a.
- `static/404.html` et `static/hors-ligne.html` en ont une copie écrite à la main, sans lien GitHub : elles ne chargent aucune ressource externe (test_securite).
- Ne pas remettre le pied de page en dur dans un gabarit. Un nouveau lien va dans `.pied-liens`, avec le séparateur `<span aria-hidden="true"> · </span>`. Ordre : « Comment ça marche ? » (`/menu/fonctionnement/`, depuis le 2026-12-06 : c'est là qu'on cherche l'aide), GitHub, puis Dispositions légales (`test_lien_sous_github`, `LiensAide`).
- Seul le bouton « Réafficher » des éléments masqués reste hors du pied de page.

### Titres et structure de l'accueil

- Hiérarchie : `h1` (caché, `sr-only`) > `h2` (galeries, panneaux, catégories hors panneau) > `h3` (catégories d'un panneau), sans niveau sauté.
- Le CSS (tous les thèmes) et le JS ciblent les titres par leur rôle (`titre-du-panneau`, `titre-categorie`, sélecteurs `:is(h2, h3).…`), jamais par la balise : on peut changer un niveau sans toucher aux styles.
- Une catégorie est un titre `.titre-categorie[data-category-name]` dans sa boîte : `section.groupe` hors panneau (`h2`), `div.sous-categorie` dans un panneau (`h3`). Le titre d'un panneau est un `h2.titre-du-panneau` dans `section.groupe.panneau`. `accueil_personnalisation.js` repère les deux : un nouveau gabarit doit garder cette structure.

### Menu (`kioske/menu.py`)

- `build/menu/` est reconstruit à chaque build : un document supprimé disparaît du site.
- Markdown : extensions `extra`, `sane_lists`, `nl2br`, `toc` (une ancre par titre : `## Tes favoris` donne `#tes-favoris`). Les sous-puces à 2, 3 ou 4 espaces sont ramenées à 4 par niveau (`_sous_listes()`). Une image seule devient une figure centrée, légendée par son texte alternatif (`_figures_images()`). Les lignes vides en trop deviennent `<p class="menu-espace">`, et les espaces sont gardés (`white-space: pre-wrap`). Tests : `FonctionsDuMarkdown`, `EspacesDuMarkdown`.
- Le sommaire est du HTML rendu au build (`sommaire_html()`). Bouton 📤 en bas de chaque page (`BOUTON_PARTAGE`).
- **Page Paramètres** (`menu/Parametres.md`) :
  - les sections sont des `<details class="reglages">` avec un `<summary><h3>` (ou `<h4>`), et le Markdown est séparé des balises par une ligne vide ;
  - le repère `[[choix-theme]]` ne se transforme que s'il est seul dans un `<p>` : écrire `<p>[[choix-theme]]</p>` ;
  - un lien Markdown posé directement dans un `<details>` n'est pas converti : utiliser `<a href>` ou un `<p>` ;
  - les boutons des catégories sont créés par `static/theme.js` à partir du JSON `kioske-themes` (`categories`, groupées par panneau) : seul le conteneur `#galeries-categories` s'écrit dans le Markdown.
- **Sommaire de page** : `sommaire: oui` dans le bloc de tête d'un document ajoute, sous sa description, l'encadré « Sur cette page » (`_sommaire_de_page`, `nav.menu-sur-page`) : un lien par titre `##`, en colonnes qui se replient selon la largeur. Moins de deux titres : rien. Le titre de l'encadré est un `<p>`, pas un `<h2>` (il passerait avant les sections dans le plan de la page).
- **Page d'aide « Comment ça marche ? »** (`menu/Fonctionnement.md`, adresse `/menu/fonctionnement/` : le nom du fichier donne l'adresse, le titre peut changer sans casser les liens). Rendue facile à trouver le 2026-12-06 :
  - premier document du Menu (`ordre: 1` ; `index.md` n'est pas une catégorie), lien dans le texte d'accueil du Menu et dans le pied de page de toutes les pages ;
  - lisible hors ligne (préchargée par `sw.js`) ;
  - sommaire « Sur cette page » ;
  - **liens d'aide** (`lienAide(ancre, texte)`, `barre.js`, classe `.lien-aide`) posés à côté des fonctions qu'ils expliquent : Mes favoris vide (`#tes-favoris`), onglet « Lus » vide (`#tes-lectures`), Ma collection vide et fenêtre de l'article du jour (`#le-top-du-jour-et-les-mythiques`), « Depuis ta visite » (`#depuis-ta-derniere-visite`), réglages des notifications (`#les-notifications`), et dans Paramètres (liens `<a class="lien-aide">` écrits dans le HTML des `<details>`) ;
  - pas de bouton « ? » dans la barre (la barre d'onglets du téléphone garde ses cinq entrées) ;
  - renommer un titre `##` de la page change son ancre : le test `LiensAide` vérifie que chaque ancre demandée (JS, Menu, gabarits) existe.
- **Mes favoris** (`/menu/favoris/`) n'est pas un document du Menu : voir la partie 7.

## 4. Barre du haut

### Disposition

- **Deux lignes à toutes les largeurs** (choix de l'utilisatrice, 2026-11-28), en **deux éléments** depuis le 2026-12-01 (`barre_haut.html`) :
  - `<header class="kioske-entete">` (première ligne) : il défile avec la page. Grille à trois zones `"marque accroche reseaux"`. `position: relative; z-index: 100`, sinon la pluie des thèmes (`#pluie`, fixe, z-index 0) passe par-dessus ;
  - `<nav class="kioske-navbar" aria-label="Navigation principale">` (seconde ligne) : **seule partie collée en haut** (`position: sticky`). Elle porte la bordure du bas (et le `border-image` des thèmes à drapeau). Hauteur collante mesurée : 49 px à 600 px et moins (le champ seul : les boutons sont en bas), 63 à 66 px au-delà.
  - Les deux ont le même fond (`#1a1a1a`) et les mêmes marges : à l'écran, une seule barre. Variables et marges communes : sélecteur `.kioske-entete, .kioske-navbar`.
- **Collage** : `html { overflow-x: hidden }` et `body { overflow-x: clip }`. Ne jamais remettre `overflow` (autre que `visible` ou `clip`) sur `<body>` : il devient un conteneur de défilement qui ne défile pas, et `position: sticky` ne colle plus (c'était le cas avant le 2026-12-01 avec `html, body { overflow-x: hidden; overflow-y: auto }` : la barre ne restait pas en haut).
- `html { scroll-padding-top }` (4,5 rem ; 4 rem à 600 px et moins, avec `scroll-padding-bottom` pour les onglets) : une ancre visée (lien d'évitement, titres du Menu) arrive sous la navigation collante.
- **Lien d'évitement** : `a.lien-evitement` « Aller au contenu », premier élément du `<body>`, hors écran sauf au focus ; il vise `<main id="contenu" tabindex="-1">` (toutes les pages à barre : accueil, article, catégorie, Menu, RSS, texte).
- **Première ligne** : la marque, la phrase d'accroche, puis `.navbar-reseaux` (RSS, Mastodon, Discord, collés à droite par `justify-self: end`, depuis le 2026-11-30).
- **Seconde ligne** : `.navbar-droite` (flex, toute la largeur de la `<nav>`). Dans le HTML : `.navbar-search` (le champ seul), puis `.navbar-controls` (`.navbar-pages` : maison `.btn-accueil` vers `/site/` et `.btn-mon-kioske` ; ♡, cloche, Menu ; chacun avec un `.btn-libelle` en `aria-hidden`).
- ♡, cloche et Menu sont groupés dans `.navbar-actions` (flex), dans `.navbar-controls` après `.navbar-pages`.
- **Au-dessus de 600 px** : `.navbar-controls { display: contents }` (les deux groupes rejoignent la ligne) et `.navbar-pages { order: -1 }` : à l'écran, maison, Mon KiosKe, recherche, ♡, cloche, Menu.
- **À partir de 1100 px** : `.navbar-droite` en grille `auto minmax(0, 1fr) auto`, puis, à partir de 1400 px, `minmax(--cote-navigation, 1fr) minmax(0, 40rem) minmax(--cote-navigation, 1fr)` (`--cote-navigation` : 23 rem, les deux côtés égaux) : la maison et Mon KiosKe à gauche, la recherche au centre, sous la phrase d'accroche (40 rem au plus ; elle s'étirait sur 1 028 px à 1600 px), `.navbar-actions` à droite. Champ centré sur la barre à partir de 1400 px ; en dessous, les libellés des boutons prennent la place. La phrase d'accroche passe à 0,9 rem. Écart de 0,5 rem entre boutons, 0,8 rem de part et d'autre du champ (`margin-inline`). Au clavier, l'ordre suit le HTML : recherche, puis maison et les boutons.
- Le champ (`.champ-recherche`, 5 rem au moins, 4,5 rem sous 360 px) prend la place libre : un nouveau bouton se met dans la seconde ligne sans autre règle de taille.
- **Au-dessus de 900 px** : colonnes `1fr minmax(0, auto) 1fr` (`.kioske-entete`). La phrase est centrée sur la barre entière, et les icônes sont dans la colonne de droite.
- **À 600 px et moins** : colonnes `minmax(0, 1fr) auto`, zones « marque reseaux », « accroche accroche » (`.kioske-entete`). Serrée entre la marque et les icônes, la phrase montait à quatre lignes et plus ; elle passe dessous, sur toute la largeur.
- **À 600 px et moins : barre d'onglets en bas** (choix de l'utilisatrice, 2026-12-01 ; remplace « à 480 px et moins, la recherche a sa propre ligne », du 2026-11-28) :
  - en haut, seul le champ de recherche reste collé (une ligne). Pas de bouton de recherche ;
  - `.navbar-controls` passe en `position: fixed` en bas (`--hauteur-onglets` : 3,6 rem, plus `env(safe-area-inset-bottom)`) : Accueil, Mon KiosKe, Favoris, Notifs, Menu, chacun avec son libellé sous l'icône. Mêmes éléments qu'au-dessus de 600 px : aucun bouton en double (la cloche garde son `id`) ;
  - onglets sans cadre ni halo ; l'onglet de la page courante (`aria-current`) a un fond teinté et une bordure violette (thèmes néon : leur règle) ; filet du haut : `--color-text-accent`, néon du cœur (`style_neon_commun.css`), drapeau (`style_lgbtqia.css`, `style_palestine.css`, `style_neon_bi.css`) ;
  - `body` a un `padding-bottom` de la hauteur des onglets ; le bandeau `.flux-nouveau` se pose au-dessus ;
  - **page d'article** (`body.page-article`) : pas d'onglets, sa barre Précédent / ♡ / 📤 / 🏷 / Suivant tient le bas. La carte ouverte (z-index 10000) couvre les onglets ;
  - `.navbar-actions` passe en `display: contents` : ♡, cloche et Menu sont des onglets comme la maison ;
  - sélecteurs à deux classes (`.kioske-navbar .navbar-controls`) : ils passent devant `.btn-settings`, `.btn-favs` et les thèmes. La règle de `style_menu.css` qui mettait `.navbar-controls` en `position: static` sous 900 px (héritée de l'ancien menu déroulant) est retirée : elle annulait le `fixed`.
- Mesuré sans débordement de 1600 à 320 px. La hauteur de la barre n'est écrite nulle part : `placerSousLaBarre` la mesure (bas de la `<nav>`).
- Libellés : `.btn-libelle` caché par défaut ; à côté de chaque icône à partir de 1100 px (Accueil, Mon KiosKe, Favoris, Notifications, Menu), celui de Mon KiosKe à toutes les largeurs ; sous chaque icône dans les onglets, où `.libelle-long` reste caché (« Notifs »).

### Marque

- La taille est réglée dans `kioske/style_menu.css`, par des sélecteurs `.kioske-entete .navbar-brand` qui passent devant les feuilles de thème : 1,85 rem (drapeau 2,3 rem), 1,6 rem jusqu'à 768 px, 1,45 rem jusqu'à 480 px.
- Au-dessus de 900 px (`style_default.css`) :
  - `.navbar-marque { min-width: max-content }` : avec `min-width: 0`, la colonne de la marque rétrécissait et le nom passait sur la phrase.
- Plus de compteur « articles · sources » sous le nom (2026-12-01) : illisible en petit, le nombre d'articles est passé dans l'invite de la recherche.
- Toute retouche de la marque : vérifier l'absence de chevauchement entre le nom et la phrase, de 901 à 1920 px.

### Phrase d'accroche

- `ACCROCHE_BARRE`, `accroche_html` (`kioske/rendu.py`) : une phrase fixe, sans lien (choix de l'utilisatrice, 2026-11-22 ; le lien vers l'accueil, revenu entre-temps, est retiré le 2026-12-01 : la marque et la maison y mènent déjà), rendue dans le HTML (`<p class="navbar-accroche">`). Ne pas la mettre en `aria-hidden`.
- « toutes les 30 minutes » vient de `[serveur] intervalle_timer` (`duree_en_francais`). Changer le timer, c'est changer cette clé et relancer `deploy/installer_serveur.sh`.
- Les mots-clés `TAGS_BANDEAU` ne sont plus affichés ; ils restent dans la balise `keywords` de l'accueil.

### Icônes

- Ordre dans `kioske/gabarits/partiels/barre_haut.html` : `.navbar-reseaux` après la phrase ; dans `.navbar-search`, le champ seul ; la maison et Mon KiosKe dans `.navbar-pages`.
- Chaque icône est un SVG au dégradé du drapeau trans, avec un `<linearGradient>` à identifiant unique (`rss-trans`, `mastodon-trans`, `discord-trans`, `maison-trans`, `etoile-trans`, `coeur-trans`, `cloche-trans`, `menu-trans`). Un nouvel SVG prend un identifiant nouveau, sinon deux icônes partagent le même dégradé.
- Une seule taille pour toutes les icônes : `--icone-barre` sur `.kioske-entete, .kioske-navbar` (1,5 rem ; 1,3 rem à 480 px et moins ; 1,1 rem sous 360 px). Les cases RSS, Mastodon et Discord ont la taille des boutons (2,6 rem, puis 2,4 et 2 rem). Ne pas donner de taille propre à une icône : changer la variable.
- **Hiérarchie** (2026-12-01) : RSS, Mastodon et Discord sont des liens secondaires, sans cadre ni fond dans tous les thèmes, icône à 85 % de `--icone-barre`, opacité 0,8 (1 au survol, avec un contour). La case garde la taille des boutons (cible au doigt).
- **Page courante** : `barre.js` (`marquerPageCourante`) pose `aria-current` : `page` sur la maison (`/`, `/site/`) ou sur Mon KiosKe (même chemin, `VUE_MON_KIOSKE`), sur ♡ (`/menu/favoris/`), sur Menu (`/menu/`) ; `true` sur Menu dans les autres pages de `/menu/`. Seul ce bouton s'allume (`.kioske-navbar [aria-current]` : fond teinté, bordure et halo `--violet-favoris` ; thèmes néon : halo du cœur, hors survol et focus). ♡ n'a plus de halo permanent : il avait l'air sélectionné partout.
- Au survol, un liseré sombre (`drop-shadow`) garde le blanc lisible sur le fond clair du bouton.
- Thèmes néon : la lueur sous la barre est portée par `.kioske-navbar::after`, coupé au ras du bas (`clip-path: inset(100% 0 -40px 0)`), et non par un `box-shadow` de la barre : son flou débordait de 4 à 8 px vers le haut et dessinait une jointure sur l'en-tête. Reste visible seulement en zoomant : le halo du nom (`text-shadow`) s'arrête au bord de la navigation, dont le fond passe devant.
- Thèmes néon (`style_neon_commun.css`) : les icônes RSS, Mastodon et Discord sont sans cadre, en néon (`--neon-halo`, `--neon-coeur`). Le néon touche aussi la barre, les boutons, la recherche, le pied de page et la phrase. Le thème par défaut n'a pas de néon sur ces éléments, par choix.
- L'icône Discord (dessinée pour le site, `viewBox` recadrée) mène à `/menu/discord/` (invitation et code de conduite), jamais directement à l'invitation.

### Recherche

- Pas de bouton (choix de l'utilisatrice, 2026-11-27) : la recherche part en direct (dès 2 caractères, après 300 ms sans frappe) et avec Entrée (`accueil_recherche.js`, dans le bundle de toutes les pages).
- Formulaire `role="search"`. Invite : « Chercher dans 4 463 articles… » (`invite_recherche`, `rendu.py`, espace fine entre les milliers ; « Chercher… » sans compte).
- Contraste (2026-12-01) : fond `--fond-sombre`, bordure `--color-text-main` à 45 %, invite en `--color-light` à 72 %, loupe en `--color-text-main` (elle était en `--color-text-accent`, presque noir dans le thème par défaut) ; au focus, bordure et anneau `--color-text-main`.
- Clavier : `/` (hors champ de saisie, sans touche de modification, pas sous la carte ouverte) place le curseur dans la recherche (`aria-keyshortcuts="/"`) ; Échap dans le champ le vide (et ferme les résultats, par l'écouteur d'`accueil_clavier.js`).
- Champ `type="search"`, `enterkeyhint="search"` (touche « Rechercher » du téléphone), `appearance: none` (style du site sur Safari). La loupe (`.loupe`, dessinée en CSS) est en position absolue, sans clic (`pointer-events: none`).
- `/articles-index.json` est chargé au premier clic dans le champ. Les résultats s'affichent en cartes dans un panneau sous la barre ; sans résultat, un message (pas d'alerte) ; champ vidé, le panneau se ferme. Depuis une page d'article ou de catégorie, la recherche renvoie vers l'accueil (`?q=…`).
- Tests : `tests/test_pages.js`, `tests/test_recherche_directe.js`, `tests/test_barre.js` (structure, lien d'évitement, page courante, invite, `/` et Échap).

## 5. Accueil et galeries

### Ordre de l'accueil

- « L'article du jour » (pastille « ★ Article du jour » en tête du grand panneau, partie 10).
- Puis « Les Unes du Jour », « Les plus vus », « Depuis ta visite », « Les derniers articles », « Reprendre où tu en étais » (dernière galerie, avant les blocs des catégories).
- Puis les blocs des catégories, chacun avec sa galerie et ses étiquettes de sources.
- Affichage par défaut dans `kioske.cfg` (`grande_galerie`, `galerie_unes`, `galerie_plus_lus`, `galeries_blocs`, `galerie_nouveautes`, `reprendre`, `article_du_jour`), appliqué par `static/theme.js` (`GALERIES`) tant que le visiteur n'a rien choisi.

### Galeries : la semaine, chargée au défilement

- Toutes les galeries parcourent la semaine (7 jours, `JOURS_GALERIES` dans `rendu.py` et `galerie.js`). « Les plus vus » montre tout le classement de `plus_lus_jours` (`plus_lus_nombre` ne sert qu'au flux `plus-lus.xml`).
- La page ne contient que les 12 premières cartes de chaque galerie (`CARTES_DANS_LA_PAGE`, `PREMIERES_CARTES`).
  - La liste complète et les données des cartes sont dans `galeries.json` : `{listes: {principale, unes, plus_lus, "cat:<slug>"}, cartes: {id: [titre, image, adresse, source]}, top_jour}`. Les `render_galerie*` les remplissent (`_retenir`, sans doublon : un article publié par deux flux n'y entre qu'une fois), et `render_page` les renvoie.
  - Fichier à part depuis le 2026-11-30 : dans `donnees-accueil.json`, le premier geste sur une galerie téléchargeait aussi les articles des panneaux (3 Mo en tout). Ne pas les y remettre.
  - Premier geste sur une galerie (`completerGalerie`, `galerie.js`) : `chargerDonneesGaleries` (`donnees_accueil.js`) télécharge le fichier, `preparerSuite` met les articles pas encore affichés dans `galerie.resteACharger`, puis `ajouterPaquet` en affiche 24 (`PAQUET_CARTES`).
  - Les paquets suivants arrivent quand il reste moins de deux largeurs de galerie à voir (`ajouterSuiteSiBesoin`, appelée au défilement et par `boucler` avant un saut d'un tour). Les cartes s'insèrent avant les copies de la boucle, à la même position à l'écran.
  - Avec un filtre (sources cochées, catégories masquées), `ajouterPaquet` recommence, avec des paquets deux fois plus grands à chaque tour, jusqu'à 24 cartes visibles ou la fin de la liste.
  - Ne pas revenir à l'ajout de toute la semaine d'un coup : les ~1000 cartes de « Les derniers articles », avec la reconstruction de toutes les boucles de l'accueil, bloquaient la page au premier clic.
  - Ne pas remettre toute la semaine dans la page (3,5 Mo mesurés).
- Chaque galerie porte `data-liste`, `data-cartes` (`enveloppe` : `.galerie-carte-wrapper` ; `directe` : `a.galerie-carte`) et `data-repli` ; chaque carte porte `data-id`. Les cartes ajoutées sont faites par `creerCarteGalerie`, sur le même modèle que le HTML de `rendu.py` : changer l'un, c'est changer l'autre.
- Panneaux et « Depuis ta visite » : `resteACharger`, `creerCarte` et `apresChargement` sont posés par `accueil_panneaux.js` et `nouveautes.js` ; leurs cartes arrivent par les mêmes paquets.
- Ne jamais donner de largeur fixe à une carte. La taille vient de `--echelle-galeries` (partie 13).
- Un article sans image (ou dont l'image ne charge pas) garde sa carte, avec son titre à la place de la vignette.

### Grande galerie (« Les derniers articles »)

- Tirage fait par `_ordre_galerie` (`rendu.py`) à chaque build : au hasard sur les `grande_galerie_fenetre_heures` dernières heures, au plus `grande_galerie_par_source` par source. Les articles français tirés passent en tête, du plus récent au plus ancien (choix de l'utilisatrice, 2026-11-23) ; les autres tirés restent au hasard. Vient ensuite le reste, du plus récent au plus ancien.
- Ne pas revenir à l'ordre par date seul : un flux arrivé d'un coup remplissait la galerie.
- Plus de réglage du nombre de cartes (choix de l'utilisatrice, 2026-11-23) : ne pas remettre `grande_galerie_nombre`, `grande_galerie_candidats` ni `galeries_blocs_nombre`.
- Les 5 premières cartes de la première galerie écrite sur l'accueil (`en_tete`) se chargent sans attendre, la première en `fetchpriority="high"`.

### Galeries des blocs et par catégorie

- Dans chaque bloc de l'accueil, entre le titre et les étiquettes. Tri du plus récent au plus ancien, un article d'une source de `sources/francaises.txt` étant classé comme s'il était `priorite_francais_heures` heures plus récent (`_ordre_avec_priorite()`, `rendu.py`).
- Les panneaux ouverts (tuile, étiquette, titre) n'ont jamais de galerie.
- Galeries par catégorie (Paramètres) :
  - un interrupteur par catégorie (`#galeries-categories`, rempli par `theme.js` depuis `CATEGORIES_GALERIE` de `themes.py`) ;
  - masquées par défaut ; choix gardé dans `kioske-galerie-cat-<slug>` ;
  - en activer une allume l'interrupteur général.

### Boucle et défilement (`galerie.js`)

- **Boucle vers la droite seulement** (choix de l'utilisatrice, 2026-11-23) : copies des 40 premières cartes après les originales (`COPIES`), rien avant ; à gauche, la galerie s'arrête au début.
  - Pas de copie de toute la galerie, et pas de boucle sous 8 cartes ni quand les cartes ne remplissent pas l'écran.
  - Les `.galerie-copie` sont cachées aux lecteurs d'écran, et leurs liens sont en `tabindex="-1"`.
- **Tout code qui parcourt les cartes d'une galerie ignore `.galerie-copie`**. S'il change les cartes, il appelle ensuite `rafraichirBoucleGalerie()` ou `construireBoucle(galerie)` (exemples : `filtrerGaleriePrincipale`, `appliquerMasquesAccueil`, `majGalerie`). Une reconstruction garde la position (`positionRelative`, `positionAGarder`).
- Retour à l'accueil depuis un panneau (`masquerPanneau(true)` → `remettreGaleriesAuDebut`) : chaque galerie repart de son début. Fermer une carte d'article ne remet rien à zéro.
- Le saut d'un tour vers la droite se fait avant le mouvement (`boucler` : flèches et survol). Pour le doigt et le pavé tactile, un filet de sécurité saute dès qu'on dépasse les cartes d'origine.
- **Survol des flèches : déplacements instantanés** à chaque image (`scrollTo({behavior: "instant"})`, position gardée avec ses fractions de pixel). Pendant ce temps, la classe `galerie-anime` coupe l'aimantage (`scroll-snap-type`) et `scroll-behavior: smooth`.
  - Sans ça, Chromium relance une animation à chaque image, et l'aimantage `x mandatory` ramène la galerie sur sa colonne : la galerie était bloquée au survol (0 px parcouru) ou saccadée.
  - Ne jamais faire avancer une galerie par petits pas avec `scrollLeft +=` ou `behavior: "smooth"`.
  - L'aimantage revient à la fin du geste.
- **La molette de la souris ne fait pas défiler les galeries** (choix de l'utilisatrice, 2026-11-30) : au-dessus d'une galerie, elle fait défiler la page. `brancherMolette` (qui détournait la molette verticale vers la galerie, avec `preventDefault`) a été retirée, avec `debutGalerie` et `PIXELS_PAR_LIGNE`. Ne pas remettre d'écouteur `wheel` qui la détourne.
  - Restent au navigateur : le geste horizontal d'un pavé tactile et Maj + molette (défilement de côté natif). L'écouteur `wheel` passif de `brancherGalerie` ne sert qu'à charger le reste des cartes (`completerGalerie`).

### « Les plus vus des 7 derniers jours » (`kioske/plus_lus.py`)

- Source : le journal d'accès de nginx, sans pistage ajouté. Toute page d'article servie compte, qu'il s'agisse d'une carte ouverte depuis l'accueil (`/articles/<id>-<titre>/?carte=1`) ou d'une visite directe.
- Règles de comptage :
  - réponses 200 ou 304 ;
  - une adresse IP compte une fois par article ;
  - robots déclarés et adresses de `ip_jamais_bannies` retirés ;
  - seuls les articles encore affichés sont gardés.
- Le journal du jour et ses archives (`.1`, `.gz`) sont lus, et les dates sont lues sans dépendre de la langue du système.
- Flux `plus-lus.xml` (`plus_lus_nombre` articles) : figé chaque vendredi à 8 h, heure de Paris (`dernier_moment_de_publication`), depuis `data/plus-lus-semaine.json`. Le bot Mastodon (`bot_mastodon/publier_plus_lus.py`) et l'édito hebdomadaire le lisent. La galerie, elle, suit chaque build.
- Sans journal lisible (PC, droits manquants), la galerie n'est pas écrite, et une ligne le signale dans le journal de build.

### « Les Unes du Jour »

- Même journal et mêmes règles de comptage, depuis minuit, heure de Paris : `classement_du_jour` (`kioske/construction.py`), recalculé à chaque build. Classement complet ; ses `top_jour_nombre` premiers sont le top du jour (« Récupérer »).
- Rendu : `render_galerie_unes` (`.galerie-unes`, liste `unes` de `galeries.json`), avec le même code que « Les plus vus » (`_galerie_classement`). Placée juste avant elle.
- Interrupteur : `kioske-galerie-unes` (`data-galerie-unes`), défaut `galerie_unes` de `kioske.cfg`.
- Aucune lecture depuis minuit, ou pas de journal : la galerie n'est pas écrite.
- Tests : `PlusLus`, `FenetreDuClassement`, `FluxDesPlusLus`, `FluxFigeLeVendredi` (`tests/test_python.py`).

### Mon KiosKe (`mon_kioske.js`)

- Vue `/site/?vue=mon-kioske` : la même page HTML que l'accueil. `VUE_MON_KIOSKE` (`barre.js`) est lue une fois, à l'ouverture. `?flux=personnaliser` y mène aussi, avec le panneau des sources ouvert. Rien à ajouter dans nginx ; hors ligne, le service worker sert la copie de `/site/`.
- **L'Accueil n'est jamais filtré** : sources cochées et blocs masqués n'agissent que dans cette vue (`appliquerFiltreAccueil`, `masquesAccueil`).
- Sans aucun réglage : la question « Qu'est-ce qui t'intéresse ? » seule (`main.mon-kioske-a-creer`), un bouton par catégorie. Tout décocher la fait revenir.
- En-tête `.mon-kioske-entete` (il contient le `h1`), compte des sources, « Choisir mes sources ». Une galerie sans carte visible disparaît (`.mon-kioske-vide`) ; une galerie presque vide charge sa suite sans attendre un geste (`remplirGaleriesMonKioske`).
- Les panneaux de catégorie et « Depuis ta visite » suivent les sources cochées (`sourceDansMonKioske`). La recherche et les panneaux de source, non.
- **Ordre des blocs** : flèches ↑ ↓ (`deplacerBloc`), clé `kioske_accueil_ordre` (`{niveau: [noms]}`, niveau `''` pour la page, sinon le nom du panneau), un réglage. Le bloc déplacé ne bouge jamais dans le DOM, c'est son voisin (le focus reste). Un bloc inconnu de la liste va à la fin.
- **« ＋ Mon KiosKe »** dans le panneau d'une source (`poserBoutonSource`), sur les deux vues.
- Annonce sur l'Accueil pour qui avait déjà des réglages, une seule fois : `kioske_mon_kioske_vu` (donnée, hors `REGLAGES`).
- Tests : `tests/test_mon_kioske.js`.

### Blocs masqués et sources choisies (Mon KiosKe)

- Un bouton 👁 sur chaque titre de panneau et de catégorie ; clé `kioske_accueil_masques` (`{panneaux, categories}`).
- Un titre masqué reste visible, grisé (`.accueil-masque`). Un bandeau « Réafficher » apparaît dès qu'un élément est masqué.
- Une catégorie masquée sort des galeries (`filtrerGaleriePrincipale`).
- Flux personnalisé (`flux_personnalise.js`) : une source ajoutée après le choix reste visible, une source décochée reste masquée.

### Mise en page

- Panneaux : plein écran, au-dessus de la barre. Ils se ferment par la croix, Échap ou le fond sombre, et leurs cartes défilent à l'intérieur. Pour les sources et les catégories, la zone défilante est créée par le script ; pour les favoris et la recherche, c'est la grille (`.categorie-panneau > .grille`).
- Croix de l'en-tête (`.fermer-entete`) : une barre pleine largeur, × au centre. Sur téléphone, ne jamais lui redonner une largeur fixe (elle se collait à gauche) : les règles `@media` ciblent `.categorie-fermer:not(.fermer-entete)`.
- Téléphone (640 px et moins) : deux cartes par ligne, titre seul. Trois cartes jusqu'à 960 px, quatre au-delà. Blocs de catégories sur une seule colonne à toutes les largeurs (`.groupes`, grille d'une colonne ; écart de 1rem dès 900 px), avec ou sans galerie de catégorie. Les anciennes deux colonnes CSS (`columns: 2`) sont retirées : le navigateur équilibrait les hauteurs, une galerie allongeait son panneau et les suivants passaient dans l'autre colonne, ce qui changeait l'ordre à l'écran (2026-11-30).
- Cartes et panneaux opaques ; seul le grand panneau principal est translucide (`opacite_panneau`).
- Étiquettes de sources : un clic ouvre le panneau de la source (30 cartes par page). Le « + » d'un titre de catégorie ouvre le panneau de la catégorie, toutes sources mélangées.

## 6. Carte d'article

- Format « carte à jouer » (ratio 2,5:3,5) : image en haut (35 %), texte défilant au milieu. Plein écran sur téléphone.
- **Ouverture en JavaScript** (`carte_ouverte.js`) :
  - un clic charge la page statique de l'article (`fetch`), en extrait `main.panel-article` et l'affiche dans `.carte-ouverte` ;
  - `history.pushState` met l'adresse de l'article, et `popstate` referme ou rouvre la carte ;
  - Ctrl+clic, Maj+clic, clic molette, la navigation sans JavaScript et un échec de chargement ouvrent la page statique.
- Fermeture : « ← Retour », Échap, fond sombre, bouton précédent ; on retrouve le panneau d'origine.
- **Précédent et Suivant** :
  - par défaut, l'article voisin dans l'ordre chronologique, chargé dans la même carte, sans nouvelle entrée d'historique ;
  - depuis la tuile d'un média (`from=/#source=…`) : les articles de ce média (`voisinsDansOrigine`), sans lien au premier ni au dernier ;
  - depuis la grille de « Mes favoris » (`#fav-grille`) : les favoris affichés, dans l'ordre de la grille (tri, filtres, recherche, page affichée). `grilleOrigine` est fixée par le clic sur une carte et gardée par Précédent/Suivant ; `voisinsDansGrille` relit la grille à chaque carte ; `poserLienVoisin` crée le lien qui manque ou retire celui qui n'a pas de voisin.
- **Barre du bas** (Précédent, ♡, 📤, 🏷, Suivant) : toujours sur une seule ligne (choix de l'utilisatrice, 2026-11-20), `flex-wrap: nowrap`. Un nouveau bouton doit y tenir jusqu'à ~280 px, en réduisant les tailles dans les `@media` de `style_default.css` (480 px, 340 px). Ne jamais remettre le retour à la ligne.
- Étiquettes de l'article : une colonne dans le coin en haut à droite du panneau (`.etiquettes-article`, `position: absolute` dans `.panel-article`, zone posée par `zoneEtiquettesArticle`, hors de la barre collante).
- Effet brillant de la carte ouverte : seulement pour un article mythique (`carte-mythique-ouverte`, posée par `marquerCarteOuverte`, `favoris.js`).

## 7. Favoris et étiquettes

### Page « Mes favoris »

- `/menu/favoris/` : `render_page_favoris` (`kioske/rendu.py`), gabarit `texte.html`, écrite par `ecrire_page_favoris` après le Menu.
- **Hors du Menu** (choix de l'utilisatrice, 2026-11-20) : pas de sommaire, absente de la liste du Menu et du sitemap. Ne pas la remettre en document Markdown de `menu/`. L'adresse reste sous `/menu/` pour la liste blanche nginx.
- Le ♡ de la barre est un lien vers elle. Le panneau `#favoris` est posé dans `#page-favoris` par `installerPageFavoris` (`accueil_favoris.js`). Les tests chargent `menu/favoris/index.html`.
- Onglets : Favoris, « Lus » (partie 10), « ✦ Ma collection » (partie 10), « Graphe » (ci-dessous). Un nouvel onglet s'ajoute dans `ONGLETS_FAVORIS` (`historique.js`).

### Graphe des étiquettes (`graphe.js`)

- Onglet `#graphe`, panneau `#graphe-etiquettes` (`creerSectionGraphe`). Rien n'est enregistré : tout vient des favoris (`calculerGraphe`), et le dessin suit l'événement `kioske-favoris`.
- Bulle : une étiquette posée sur au moins un favori (taille : racine du nombre de cartes ; couleur : celle de l'étiquette). Trait : deux étiquettes sur la même carte (épaisseur : 1 + nombre de cartes communes, 8 px au plus).
- 30 bulles au plus (18 sous 600 px de dessin), les plus utilisées. La liste « Voir en liste » les a toutes.
- Placement (`placerBulles`) : Fruchterman-Reingold en 250 tours, puis écartement des rectangles (rond et nom) qui se recouvrent. Sans hasard ni animation. `viewBox` de la largeur du panneau : redessiné quand elle change (`ResizeObserver`).
- Choix (`choixGraphe`) : une bulle (ses cartes) ou un trait (celles qui ont les deux) ; le même une seconde fois annule. Cartes par `boiteCarte`, par lots de 20.
- Accessibilité : bulles en `role="button"` (Entrée, Espace, `aria-pressed`), traits `aria-hidden` (doublés par la liste).

### Stockage

| Clé `localStorage` | Contenu | Nature |
| --- | --- | --- |
| `kioske_favoris` | les favoris, chacun avec `etiquettes` et `ajoute` (date d'ajout, écrite par `toggleFavorite`) | donnée |
| `kioske_etiquettes` | liste et ordre des étiquettes (une étiquette existe sans favori) | donnée |
| `kioske_couleurs_etiquettes` | `{nom: '#rrggbb'}`, seulement les couleurs choisies | donnée |
| `kioske_notes` | `{lien d'origine: {texte, cree, modifie}}`, notes en Markdown (`notes.js`) | donnée |
| `kioske_tri_favoris`, `kioske_echelle_favoris`, `kioske_par_page_favoris` | tri, taille des cartes, cartes par page | réglages (`REGLAGES`) |

- Les données ne vont pas dans `REGLAGES` (`static/theme.js`) : « Tout remettre par défaut » doit les garder.
- **Toute écriture des favoris passe par `saveFavorites`**, qui envoie l'évènement `kioske-favoris` : les cartes d'article et le panneau suivent.
- Les favoris d'une ancienne version (lien d'origine seul) sont complétés depuis `articles-index.json` ; un article sorti de l'index garde son lien d'origine.

### Fichier de sauvegarde

- Format 2 : `{kioske: "favoris", version: 2, favoris, etiquettes, couleurs, mythiques, historique, notes}`. `couleurs`, `mythiques`, `historique` et `notes` sont facultatives : un fichier sans elles reste valable.
- `lireSauvegarde` lit toujours l'ancien format (favoris à plat). Le chargement ne perd rien : étiquettes réunies, ordre local gardé, historique réuni en gardant la lecture la plus récente, notes réunies en gardant la plus récemment modifiée (`fusionnerNotes`).
- Une nouvelle donnée liée aux favoris entre dans ce fichier.
- « Charger des favoris » (`ouvrirChargement`) accepte un fichier de sauvegarde ou un lien partagé collé. `lienVersListe` n'accepte que les liens du même site : `#liste=…` (ouvert par `ouvrirListePartagee`, sans rechargement) ou `/l/<code>` (le navigateur le suit). Ne jamais ouvrir un lien d'un autre site.

### Cartes de « Mes favoris »

- Structure : `div.carte-fav` contient `a.carte`, puis `div.etiquettes` (colonne dans le coin en haut à droite, une étiquette par ligne, qui défile au-delà de 65 % de la hauteur), puis le « + » (`.etiquette-ajout`, en bas au centre, enfant direct de `.carte-fav`, présent même à 12 étiquettes : il ouvre le sélecteur d'étiquettes). Choix de l'utilisatrice (2026-11-20) : ne pas remettre les étiquettes en bande ni le « + » dans la colonne.
- Les tuiles sont des boutons, à côté du lien, jamais dedans. Les textes sont posés avec `textContent` et comparés sans majuscules ni accents (`memeNom`).
- Toute carte d'article enregistré (favoris, « Lus », « Reprendre », « Ma collection ») se fait par **`boiteCarte(cle, data, { meta, favori, mythiques, notes })`**. Elle marque la carte `data-notes` et y pose le bouton et l'aperçu de la note (`poserNote`, `notes.js`). Jamais de carte à part : « Récupérer » et les mythiques arrivent par le `MutationObserver` de `mythiques.js` sur toute `.carte-fav`.

### Bandeau

- **Sélectionner** : un clic sur une carte la choisit ou la retire, sans ouvrir l'article. Le bandeau propose alors :
  - Tout sélectionner (tous les favoris retenus, toutes pages : `cartesVisibles`) et Tout désélectionner ;
  - Appliquer ou Retirer une étiquette sur les cartes choisies (`cartesChoisies`, `changerEtiquettesCartes`) ;
  - Supprimer ces favoris, après confirmation dans le bandeau.
  - En mode Sélectionner, « Terminé » porte `.bouton-termine` (rouge, `--rouge-termine`).
- **+ Créer une étiquette**.
- **✎ Modifier une étiquette** : un clic sur une étiquette ouvre l'éditeur dans le bandeau (nouveau nom, palette `PALETTE_ETIQUETTES`, couleur libre ; Enregistrer, Supprimer, Annuler). Le renommage suit dans tous les favoris ; un nom déjà pris est refusé, jamais fusionné en silence.
- **Trier** : date de l'article, date d'ajout, média, étiquettes, mythiques. **Média** : filtre, le média étant `source`, sinon `host`, comparé sans majuscules ni accents. **Étiquette** : filtre, avec « Sans étiquette ». **Ranger** : ◀ ▶, ×, « A → Z ».
- **Notes** (`choixNotes`, `filtreNotes`) : Tous, « Avec une note (n) », « Sans note ». Désactivé tant qu'aucun favori n'a de note.
- **Recherche** (`champRecherche`, `correspondRecherche`, `texteRecherche`) : un `input[type=search][data-role="recherche"]`, en mode normal comme en mode Sélectionner. Elle filtre le titre, le résumé, `source`, `host` et le texte de la note (sans ses signes de Markdown : `texteBrutNote`), sans majuscules ni accents. La saisie refait le bandeau et remet le focus sur le champ. Le texte n'est pas gardé d'une visite à l'autre.
- **Taille des cartes** : curseur `curseurTaille`, de 80 à 120 %, variable `--echelle-cartes`.
- **Cartes par page** : `choixParPage` (20, 50 ou 100, 20 par défaut).
  - `afficherFavoris` filtre (`retenues`), puis n'affiche que la page `numeroPageFavoris`.
  - Un autre tri, filtre, recherche ou nombre par page ramène à la page 1 (`filtresPage`) ; un favori retiré garde la page (bornée à la dernière).
  - La navigation `#fav-pages` sous la grille (`afficherPagesFavoris`) est cachée s'il n'y a qu'une page.
- Télécharger, Charger et Effacer forment le groupe `.bandeau-fichiers`, à droite.
- **Suppression d'une étiquette** : toujours confirmée dans la page (`aSupprimer`, « Oui / Non », focus sur « Non », Échap annule), jamais par `confirm()`. `supprimerEtiquettes()` ne demande rien : l'appeler seulement après confirmation.

### Bandeau des panneaux de l'accueil

- `creerPanneauArticles` (`accueil_panneaux.js`) : même bandeau que « Mes favoris », avec des outils partagés (`outilBandeau`, `menuBandeau`, `optionsMedia`, dans `etiquettes.js`).
- Appliquer une étiquette crée le favori, avec le lien d'origine lu dans `chargerIndexArticles()`.
- Fermer le panneau appelle `container.reinitialiser` (`masquerPanneau`) et arrête la sélection.
- Ranger, Modifier une étiquette et le groupe Télécharger / Charger / Effacer renvoient à `PAGE_FAVORIS`.

### Étiquettes : couleurs et affichage

- Couleur : `--couleur-etiquette`, qui vaut `--color-fav-heart` du thème sauf couleur choisie (posée par `appliquerCouleur`). Jamais de couleur fixe. Une couleur choisie presque noire (luminance WCAG < `SEUIL_COULEUR_SOMBRE`, 0,06) reçoit `data-couleur-sombre` : sa bordure s'éclaircit (sinon la tuile se confond avec le fond).
- Le bouton 🏷 des cartes d'article (`.etiquette-btn`, juste après 📤) partage ses règles avec `.share-btn`. Un article pas encore en favori y est ajouté à la première étiquette posée. Il reste actif à 12 étiquettes (le sélecteur sert aussi à retirer).
- **Sélecteur d'étiquettes** (`ouvrirSelecteurEtiquettes`, `etiquettes.js`), ouvert par le 🏷 d'un article et le « + » d'une carte de « Mes favoris » (refonte du 2026-12-01) :
  - posé dans un hôte qui n'est jamais refait (`.panel-article`, `#favoris`), pas dans la carte : la grille des favoris est refaite à chaque changement ; placé par `top`/`left` contre son bouton (`ancre()`, relu à chaque placement), au-dessus s'il y a plus de place visible, sinon en dessous ; sur téléphone (≤ 640 px), toute la largeur de l'hôte ;
  - en-tête (titre, compteur `n/12`, ×), champ « Chercher ou créer… », liste, « Terminé ». Groupes : « Fréquentes » (les 6 plus portées, seulement à partir de 10 étiquettes et sans texte tapé) puis « Toutes (A → Z) » ; choix de l'utilisatrice : A → Z dans le sélecteur, l'ordre rangé reste celui de la barre de « Mes favoris » ;
  - un clic (ou Entrée sur l'option active) ajoute ou retire l'étiquette (✓, `aria-selected`) et le sélecteur reste ouvert ; chaque changement est enregistré tout de suite. Fermer (Terminé, ×, Échap, clic ailleurs, Tab hors du sélecteur, second clic sur le bouton) ne crée jamais rien : une étiquette n'est créée que par la ligne « ＋ Créer « … » », proposée seulement pour un nom qui n'existe pas (sans majuscules ni accents) ;
  - à 12 étiquettes : les autres sont bloquées (`aria-disabled`), pas de « Créer », un message le dit ;
  - accessibilité : motif combobox (le focus reste dans le champ, ↑ ↓ et `aria-activedescendant`), liste `role="listbox"` multisélection, annonces dans une zone `aria-live`. Échap ne remonte pas (ne ferme ni la carte ni le panneau).
- `saisirEtiquette` (champ et menu « Étiquettes existantes ») ne sert plus qu'au bandeau : Créer une étiquette, Appliquer / Retirer une étiquette sur la sélection. 30 caractères par étiquette, 12 étiquettes par favori.
- Hors de « Mes favoris », `rafraichirEtiquettesCartes` (`mythiques.js`) pose en lecture seule les étiquettes d'un favori sur ses cartes (galeries, panneaux, listes, recherche) et se rafraîchit sur `kioske-favoris`. Style `.etiquettes-carte`, décalé à l'intérieur de la bordure.

### Notes des articles (`notes.js`)

- **Donnée** `kioske_notes` (hors `REGLAGES`) : `{lien d'origine: {texte, cree, modifie}}`, 5 000 caractères par note (`NOTE_MAX`). Rangée à part des favoris : retirer le ♡ ne perd pas la note, qui revient avec le favori ; « Effacer tous les favoris » ne l'efface pas. `nettoyerNotes` écarte toute valeur mal formée et la clé `__proto__`.
- **Écriture** : seulement par `enregistrerNote` (un texte vide supprime), qui envoie `kioske-notes`. Les cartes suivent sur place (`rafraichirNotesCartes` : le bouton qui a le focus n'est jamais remplacé) ; Mes favoris se réaffiche (filtre, compte, recherche). Un autre onglet suit par l'évènement `storage`.
- **Sur la carte** (`poserNote`) : bouton `.note-bouton` (« ＋ Note » sans note, « 📝 Note » avec, `aria-label` « Ajouter une note : … » ou « Lire la note : … », icône `aria-hidden`), en bas à gauche, sur la ligne du « + » sans jamais passer dessous ; aperçu `.note-apercu` (première ligne sans Markdown, `apercuNote`) juste après le lien, à la place de « Récupérer » ou au-dessus de lui. Seulement sur les cartes de `boiteCarte` (`data-notes`) : la liste partagée reçue n'en a pas. Caché en mode Sélectionner.
- **Fenêtre** (`ouvrirNote`) : une seule, posée dans `<body>` (jamais dans la grille, refaite à chaque changement), `role="dialog"` nommée par « Note · <titre> ». Ordinateur : contre le bouton, en coordonnées de la page (suit le défilement) ; téléphone (≤ 640 px) : panneau en bas de l'écran, au-dessus de la barre d'onglets (`--hauteur-onglets`).
  - Lecture : texte rendu, date de modification, Modifier, Supprimer (question « Oui, supprimer / Non » dans la fenêtre, focus sur « Non », jamais `confirm()`).
  - Écriture : onglets Écrire / Aperçu, champ (`maxlength` 5 000, compteur), aide Markdown ; Enregistrer (ou Ctrl+Entrée), Annuler. Annuler, Échap ou × avec un texte changé : « Abandonner les changements ? » dans la fenêtre.
  - Brouillon : `sessionStorage` (`kioske_note_brouillon`), repris et signalé à la réouverture ; un clic hors de la fenêtre la ferme sans rien perdre.
  - Échap ne remonte pas (carte ouverte, panneaux). Focus : titre (lecture) ou champ (écriture) à l'ouverture, bouton de la carte à la fermeture.
- **Markdown** (`rendreNote`) : jamais `innerHTML` ; éléments créés un par un, le texte ajouté comme texte (une note peut venir d'un fichier importé). Paragraphes et retours à la ligne, `**gras**`, `*italique*`, `` `code` ``, listes `-` et `1.` (`start` repris), `> citation`, `[texte](adresse)` : lien seulement pour http(s) (nouvel onglet, `noopener noreferrer`) ou un chemin du site (`cheminInterne`) ; toute autre adresse reste du texte. `# titre` devient `p.note-titre`, jamais un `h1`–`h6` (ordre des titres de la page). Pas d'images (elles feraient demander un autre site).
- **Bundle** : `notes.js` est placé avant `favoris.js` (ses `let` et `const` doivent exister avant tout appel de `boiteCarte`).
- Jamais dans un lien partagé : `favoris_partage.js` ne lit que `kioske_favoris`.
- Tests : `tests/test_notes.js`.

### Bordure et effet « shiny »

- Réservés aux articles en favori : `updateCartesFavorites()` (`favoris.js`, appelée par `updateHearts` et à chaque affichage de panneau) pose `carte-favori` / `galerie-favori`.
- Ne pas remettre de bordure sur les autres cartes (choix de l'utilisatrice, 2026-11-23 : bordure transparente, règle en tête de `style_favoris.css`).
- Un favori ordinaire a partout la même bordure : 4 px, dégradé fixe (`--degrade-fixe`, couleur du thème et blanc), sans reflet ni halo. L'enveloppe des galeries reste en `position: relative`.
- Animation du ♡ à l'ajout (`animerAjout()`, `favoris.js`) : pulsation et six étoiles. Rien au retrait, ni en mode sobre ni avec « réduire les animations ».

## 8. Partage et liens courts

### Partage des favoris par lien

- Code : `kioske/js/favoris_partage.js` (dans le bundle, après `etiquettes.js`). Adresse : `/menu/favoris/#liste=<code>`.
  - Préfixe `z` : deflate-raw (`CompressionStream`) puis base64url.
  - Préfixe `p` : JSON brut en base64url, pour un navigateur sans `CompressionStream`.
- **Le `#` n'est jamais envoyé au serveur** : ne pas déplacer la liste dans la requête.
- Contenu : `{v: 1, p: pseudo, c: création ms, x: expiration ms, f: [[lien ou identifiant court, titre, url, source, date, [étiquettes]], …]}`.
  - Article de l'index : son identifiant de 12 caractères seul (`idDe`, `ID_COURT`), cases 2 à 5 vides. Le destinataire le résout dans son index (`completerDepuisIndex`) ; un identifiant introuvable est compté (« N article(s) introuvable(s) ») et ignoré.
  - Article absent de l'index : lien complet et titre (coupé à 120 caractères) ; pas d'hôte, qui se déduit du lien ; `url` vide quand elle vaut le lien.
- Choix de l'utilisatrice (2026-11-22) : titre, source, date, adresse et étiquettes, sans images ni résumés ; 30 jours (`PARTAGE_DUREE_JOURS`).
- L'expiration est vérifiée par le navigateur du destinataire : ce n'est pas une révocation. Une révocation réelle demanderait un serveur, ce que le projet n'a pas.
- `validerCharge` n'accepte que des textes et des nombres, de longueur limitée : une liste reçue n'est jamais affichée en HTML.
- **Côté expéditeur** :
  - « Partager » ouvre directement le mode Sélectionner (`ouvrirPartage`), sans bouton Sélectionner / Terminé dans l'éditeur (choix de l'utilisatrice, 2026-11-23). Ce mode marche même sans étiquette (exception dans `afficherBarreEtiquettes`).
  - Chaque clic coche ou décoche une carte (`choisirCartePartagee`). « Tout sélectionner » : `toutSelectionnerPartage`.
  - Choix : `partage.portee` (`tous` / `choisis`) et `partage.avecEtiquettes`. Le lien est un instantané : changer un choix efface le lien affiché. `synchroniserPartage` garde le pseudo tapé quand la grille se réaffiche.
  - « Fermer » sort du partage et du mode (`fermerPartage`).
  - Pas de limite de longueur : le lien envoyé est toujours l'adresse courte. Le calcul de longueur prévue et la fenêtre `popupInformation` ont été retirés (2026-11-30).
  - Plus de téléchargement de fichier dans l'éditeur (choix de l'utilisatrice, 2026-11-23). « Charger des favoris » lit toujours les fichiers `kioske: "liste-partagee"` déjà envoyés (`ouvrirListeDepuisFichier`).
- **Côté destinataire** :
  - la grille et le bandeau sont ceux de la liste (`listePartagee`, `afficherListePartagee`), pas ses propres favoris ;
  - le menu « Importer » (`importerEtiquettes`) propose cartes et étiquettes (par défaut) ou cartes seules ; ce choix n'est jamais dans le lien ;
  - « Ajouter à mes favoris » fusionne : un favori déjà présent garde ses données, seules ses étiquettes sont complétées ;
  - « Fermer la liste » et l'ajout nettoient l'adresse ;
  - étiquettes affichées en lecture seule (`etiquettesDeLecture`), avec les mêmes couleurs ;
  - images prises dans l'index du site (`apercuDuSite`), jamais une image donnée par le lien (risque de spam ou de suivi) ;
  - pas d'onglets pour une liste reçue.
- Le statut mythique et le type n'entrent jamais dans un lien partagé.

### Partage d'un article

- Le bouton 📤 (`partage.js`) partage l'adresse de l'article. Si l'article est en favori avec des étiquettes, elles partent dans le `#` : `#etiquettes=<nom1>,<nom2>` (`adresseDePartage`).
- À l'ouverture, le bloc `.etiquettes-partagees` s'affiche (`montrerEtiquettesPartagees`) sous l'image et avant la ligne `.meta`, jamais en haut de la carte (« ← Retour » est dans ce coin). Il ne s'affiche pas si le destinataire a déjà l'article en favori avec ses étiquettes.
- « Ajouter à mes favoris avec ces étiquettes » crée le favori et ajoute les étiquettes. Test : `tests/test_partage_article.js`.

### Liens courts `/l/<code>`

- C'est la seule façon de créer un lien depuis « Mes favoris » (bouton « Créer le lien », choix de l'utilisatrice, 2026-11-23). Au clic, le navigateur envoie **seulement le fragment de la liste** en `POST /api/lien` (JSON). Le lien long reste dans un champ caché ; seule l'adresse courte est visible et copiable.
- **Service** `deploy/liens/liens_courts.py` : bibliothèque standard seulement, utilisateur `kioske-liens`, écoute sur 127.0.0.1:8790.
  - Il construit l'adresse lui-même (`https://<domaine>/menu/favoris/#liste=…`) : jamais de redirection vers une adresse venue du client.
  - Ses expressions (`REGEX_LISTE`, `REGEX_LIGNE`, `REGEX_DOMAINE`) s'emploient avec `fullmatch`, jamais `match` : en Python, `$` accepte un `\n` final, et une liste « z…\n » coupait sa ligne en deux dans la table.
  - Codes de 8 caractères sans ambiguïté. Une liste déjà présente garde son code, donc la date de sa première création.
- **Table** `/etc/nginx/kioske-liens.map` (`root:kioske-liens`, 640, sauvegardée avec `/etc/nginx`). `deploy/sauvegarder.sh` garde aussi l'état (`/var/lib/kioske-liens`) et les fichiers installés (`/usr/local/lib/kioske-liens`, `/usr/local/sbin/kioske-liens-recharger`) ; à la restauration, `deployer_liens.sh` d'abord, pour que le compte `kioske-liens` existe.
  - Lignes gérées : `    /l/<code> "<adresse>"; # aaaa-mm-jj`.
  - Retrait après 30 jours (`--purger`, chaque nuit). Les lignes sans date (ajoutées à la main) restent.
- **Écriture** :
  - le service écrit sa copie de travail `/var/lib/kioske-liens/liens.map` (fichier temporaire puis `os.replace`), et lit celle-ci si elle existe, sinon la table ;
  - il dépose `/var/lib/kioske-liens/demande`, surveillé par `kioske-liens-recharger.path` ;
  - le déclencheur root (`kioske-liens-recharger`) vérifie chaque ligne (`MOTIF_AUTORISE`, car la table est incluse dans la configuration lue en root), met la copie en place d'un seul coup (`mv`), teste nginx et recharge ;
  - deux sortes de liens : un lien daté (écrit par le service) ne mène qu'à `https://<domaine>/menu/favoris/#liste=z…|p…` (`MOTIF_LIEN_SERVICE`) ; un lien sans date (écrit à la main par root) peut mener à toute adresse https (`MOTIF_LIEN_MANUEL`), mais une copie venue du service (copie de travail, sauvegarde) ne peut que recopier ceux de la table en place, jamais en ajouter. Même compromis, le service ne peut donc pas rediriger `/l/<code>` vers un autre site ;
  - le domaine est posé dans le déclencheur à l'installation (`__DOMAINE__`, remplacé par `deployer_liens.sh`) ; copié tel quel, il refuse toute table et l'écrit au journal ;
  - si nginx refuse, l'ancienne table revient et la copie de travail est remise au contenu accepté ;
  - nginx ne lit donc jamais une table à moitié écrite. Une copie de travail en lien symbolique est refusée.
  - Le déclencheur est le seul composant qui a des droits sur nginx ; le service n'a aucun privilège. Journal : `journalctl -t kioske-liens`.
- **nginx** : `location = /api/lien` (POST seulement, 16 Ko, `limit_req` 2/min par IP, rafale 3 : à 6/min, une seule adresse épuisait en vingt minutes le quota global de 120 créations par heure du service) ; `location ~ ^/l/[a-z0-9-]+$` → 302 d'après la table, 404 si le code est absent.
- **Déploiement** : étape `liens` de `deploy/kioske.sh` (`deployer_liens.sh`). Elle crée le compte système, copie les fichiers avec une sauvegarde `.avant`, vérifie les unités (`systemd-analyze verify`) et contrôle le service sur 127.0.0.1:8790.
- **Ne jamais journaliser le corps des requêtes ni l'adresse du client** (`log_message` est vide dans le service).
- Tests : `tests/test_liens_courts.py` et `tests/test_lien_court.js`.

## 9. Top du jour et mythiques

### Top du jour et « Récupérer »

- `top_du_jour` (`kioske/construction.py`) prend la tête du classement des « Unes du Jour » (`classement_du_jour` : lectures depuis minuit, heure de Paris, `compter(..., depuis=)`). Il garde `top_jour_nombre` articles (10).
- Le build écrit `build/top-jour.json` et la clé `top_jour` de `donnees-accueil.json` et de `galeries.json`. Les cartes du top portent `data-top="1"` et gardent leur place dans les galeries (pas de déplacement en tête).
- Le bouton « Récupérer » est **réservé au top du jour**. Il est toujours à côté du lien, jamais dedans. `mythiques.js` le pose :
  - `decorerCarte` : galeries et listes, dans l'enveloppe `.galerie-carte-wrapper` ou `.carte-enveloppe` ; suit `top-jour.json` une fois chargé (`ensembleTop`), sinon `data-top`, même si la page en cache est plus ancienne ;
  - `preparerCartes` : listes ;
  - `preparerArticle(panneau)` : page d'article et carte ouverte (appelée par `afficherCarte`), sur toute la largeur, juste au-dessus du lien « Lire sur … », bordure de 4 px aux couleurs du type ;
  - `preparerCartesFavoris` : « Mes favoris » (`.bouton-recuperer-fav`, en bas de la carte, au-dessus du « + », hors du lien), aussi par le `MutationObserver`.
- Récupéré, l'article entre dans les favoris avec une carte mythique et une fête (`animerFete`, distincte de `animerAjout`).
- **Une seule récupération par article**, même après le retrait du favori. Données : `kioske_mythiques`, hors `REGLAGES`, dans la sauvegarde (clé `mythiques`), jamais dans un lien partagé.
- Un fichier de sauvegarde édité à la main peut ajouter une mythique : c'est accepté (2026-11-24), puisqu'il s'agit d'une donnée personnelle, sans serveur. Ne pas renforcer ce contrôle sans en reparler.
- Une carte récupérée reste mythique hors du top (`decorerCarte`), dans le navigateur qui l'a récupérée seulement.

### Types de mythiques (`kioske/mythiques.py`)

- Une section `[mythique.<nom>]` de `kioske.cfg` par type, dans l'ordre de priorité. Clés :
  - `libelle` : nom affiché ;
  - `mots` ;
  - `sites` (facultative ; au moins `mots` ou `sites`) ;
  - `coeur` et `halo` ;
  - `bordure` (facultative).
- Mythique sans type : section `[mythiques]`, obligatoire (`charger_sans_type`), en rouge (`#ff1a1a`, halo `#ff6666`) quel que soit le thème.
- **Mots** : sans majuscules ni accents, cherchés au début d'un mot dans le titre, le résumé et le texte (« palestin » trouve palestinien ; « gaza » ne trouve pas magazine). Entre guillemets, mot entier seulement, ce qui est indispensable pour les mots courts (`"trans"` ne trouve ni transport ni transition).
  - Limite connue : un mot entier suivi d'un trait d'union compte (« bi-hebdomadaire »), et « bi » est aussi un mot basque.
- **Sites** : ils sont comparés au lien de l'article et à l'adresse de son flux (`key`).
  - Un nom sans point est le nom de la source tel qu'il s'affiche, en entier.
  - Un domaine vaut aussi pour ses sous-domaines (`www.` ignoré).
  - Une entrée avec « / » est un début d'adresse, sans `https://` ni `www.` ; pour une chaîne YouTube, c'est l'adresse de son flux.
  - Un site passe avant les mots de tous les types (`type_du_site`, puis `type_du_texte`). Entre plusieurs types trouvés par les mots, le premier du fichier l'emporte.
- **Couleurs** :
  - chaque règle générée par `css_types` (ajoutée à `CSS_FAVORIS`) pose `--neon-coeur`, `--neon-halo` et `--mythique-bordure` ;
  - sans `bordure`, l'ordre est cœur, blanc, halo, blanc (`lire_couleurs`) ;
  - `egaliser` répète chaque drapeau en entier (`round(plus long / longueur)` fois), pour que les bandes aient à peu près la même largeur d'un type à l'autre ;
  - `style_favoris.css` n'a donc plus de couleur de repli (`conic-gradient(var(--mythique-bordure))`) ;
  - la mythique sans type a la règle `:is(.carte-mythique, .galerie-mythique, .carte-mythique-ouverte):not([data-mythique])`.
  - Aucune couleur de mythique n'est écrite en dur dans le CSS.
- **Validation** : le nom (`[a-z0-9-]`) et les couleurs (`#rrggbb`) sont validés, car ils entrent dans le CSS et dans un attribut. Une valeur invalide arrête le build.
- **Affichage** : le type se pose sur l'élément qui porte la classe mythique (`colorerMythique`, `colorerMythiques` ; `marquerCarteOuverte` pour la carte ouverte), et remplace `--neon-coeur` et `--neon-halo` sur cet élément seulement.
  - Le jour même, une carte du top encore récupérable porte aussi son type, sur l'enveloppe `.recuperable` ou sur `.bouton-recuperer-article` : bordure fixe de 4 px et bouton à ses couleurs, sans rotation, reflet ni halo. Le bloc de bordure fixe est partagé avec le favori ordinaire (`.carte.carte-favori:not(.carte-mythique)`). En contraste renforcé et en couleurs forcées, la bordure est simple.
  - Hors du top et non récupérée, la carte n'a plus de type.
- **Le type n'entre jamais dans les favoris, la sauvegarde ni un lien partagé** : il est recalculé à chaque build.
- `top-jour.json` : `{top, types, libelles, premier}`. `types` : `{identifiant: nom}`. `libelles` : `{nom: nom affiché, "": sans type}`. `premier` : la carte du n° 1, `[id, titre, image, adresse, source]` (`carte_du_premier`), écartée si elle n'est pas dans `top`. `lireTopJour` lit encore l'ancien format (une liste).
- L'éditeur graphique (`outils/kioske_gui.py`) ne montre pas ces sections : les modifier dans le fichier.
- Tests : `TypesDeMythiques` (`test_python.py`), `test_mythiques.js`, `test_mythiques_partage.js`, `test_top_jour.py`.

## 10. Historique, nouveautés, collection, article du jour

### Historique des lectures (`kioske/js/historique.js`)

- Dans le bundle, juste après `favoris.js`. Un écouteur `click` et `auxclick` (bouton du milieu) sur `.panel-article .article-lien`, dans la page d'article et la carte ouverte. Le lien s'ouvre normalement (pas de `preventDefault`).
- **Désactivé par défaut**. `kioske_historique_actif` = `'1'` est un réglage (dans `REGLAGES`). `kioske_historique` est une donnée (hors `REGLAGES`, dans la sauvegarde, jamais dans un lien partagé).
- Une entrée vaut `donneesArticle(panneau, lien)` (`favoris.js`, partagée avec `toggleFavorite`) + `lu` (ms). La clé est l'attribut `href` du lien, identique au `data-article-link` du ♡ (le lien d'origine) : un article lu sait ainsi s'il est en favori.
- `nettoyerHistorique` ignore les entrées sans `lien` texte ou sans `lu` nombre, trie du plus récent au plus ancien, retire les doublons (la lecture la plus récente reste), puis coupe à `HISTORIQUE_MAX` (200).
- **Onglets** :
  - `.onglets-favoris` (`role="tablist"`, flèches en boucle) est posé avant `#favoris` par `installerOngletLus`, après `installerPageFavoris` ; la section `#historique-lus` vient après ;
  - `ONGLETS_FAVORIS` décrit chaque onglet (panneau, ancre `#lus` / `#collection` / `#graphe`, titre, phrase), et `montrerOnglet(nom)` accepte encore `true` / `false` ;
  - dans l'onglet « Lus », `changerEntete` remplace le h1, la phrase `p.menu-description` et `document.title` (« Mon historique — … »), puis remet ceux des favoris, gardés en `data-texte-favoris` ;
  - l'ancre va dans l'adresse par `replaceState`, sans entrée d'historique du navigateur. Rien de tout cela quand l'adresse est `#liste=…`.
- « Effacer l'historique » se fait en deux clics (confirmation sur le bouton, 5 s).

### Nouveautés et « Reprendre » (`nouveautes.js`)

- `nouveautes.js` et `collection.js` sont dans le bundle après `flux_personnalise.js`. Les sections de l'accueil sont créées par JavaScript (`placerSurAccueil`), avec des titres en `h2.galerie-titre`.
- Ordre (choix de l'utilisatrice, 2026-12-07) : « Les Unes du Jour », « Les plus vus », « Depuis ta visite » (`.galerie-nouveautes`, avant `.galerie-derniers`), « Les derniers articles », « Reprendre où tu en étais » (`.reprendre`, avant `.groupes`).
- **Interrupteurs** : entrées de `GALERIES` (`static/theme.js`), donc des réglages : `kioske-nouveautes` (`data-nouveautes`), `kioske-reprendre` (`data-reprendre`), `kioske-article-jour` (`data-article-jour`). Leurs défauts sont dans `kioske.cfg` (`GALERIES_DEFAUT`).
- **Date de visite** : `kioske_visite` = `{reference, activite, sources}` (ms). C'est une donnée : hors `REGLAGES`, hors sauvegarde, jamais dans un lien partagé.
  - Une nouvelle visite commence quand `activite` a plus de 30 min (`PAUSE_VISITE`) : `reference` prend alors l'ancienne `activite`.
  - La date est notée sur toutes les pages, une fois par minute quand la page est visible, et en quittant la page.
  - Désactivées, les nouveautés n'écrivent rien.
- **Bienvenue** (`afficherBienvenue`, `aside.bienvenue`) : à la première visite (`kioske_visite` sans `reference`), une ligne en tête de l'accueil mène à « Comment ça marche ? » (`#ce-quest-kioske`). La fermer (×) ou suivre son lien appelle `marquerToutVu` : la visite reçoit sa référence et le bandeau ne revient plus. Aucune clé de plus. Nouveautés désactivées : pas de bandeau (il faudrait écrire dans `kioske_visite`). Après la fermeture, le focus va sur `#contenu`.
- **`build/nouveautes.json`** (`donnees_nouveautes`, `rendu.py`, écrit par `ecrire_page`) : `{sources: [clé], articles: [[id, arrivée en minutes, rang de la source, titre, image, adresse, source]]}`, de l'arrivée la plus récente à la plus ancienne.
  - Arrivée = `premier_vu` de `historique.db` ; l'article est publié et arrivé dans les 7 jours.
  - Environ 80 Ko compressés pour 800 arrivées.
- **« Depuis ta visite »** :
  - cartes faites par `creerCarteGalerie` : 12 tout de suite, puis par paquets de 24 (premier geste, puis près du bout), 300 au plus ;
  - branchée par `brancherGalerie` et `brancherBoucle`, filtrée par `appliquerFiltreAccueil`, et ajoutée aux sélecteurs `:is(…)` des galeries ;
  - un point marque chaque source qui a du nouveau (`span.point-nouveau`, `aria-hidden`, et `span.point-nouveau-texte.sr-only`) ; ouvrir l'étiquette note `sources[clé]` ;
  - « Tout marquer comme vu » remet le compte à zéro.
- **« Reprendre »** :
  - 6 cartes au plus, toujours faites par `boiteCarte`, dans une vraie galerie (`.galerie-slider`, flèches par `brancherGalerie`, sans boucle) ;
  - contenu : la dernière lecture et les favoris pas encore lus si l'historique est activé, sinon les derniers favoris ajoutés ;
  - colonnes de 161 px × `--echelle-galeries` (une demi-galerie sur téléphone), sans marge à gauche, pour tomber dans les colonnes des autres galeries. Ne pas lui remettre de grille à largeur propre.
  - Un favori est « lu » s'il est dans `kioske_historique` (même clé) : sans historique activé, on ne le sait pas.

### « L'article du jour » (`collection.js`)

- Ce n'est pas une section de la page (choix de l'utilisatrice, 2026-11-28), mais une pastille `button.etoile-du-jour` (« ★ Article du jour »), avec `aria-expanded`. Elle est dans `div.article-du-jour-coin`, sa propre ligne, la première de `main.panel` (juste après le `h1`), alignée à droite. Avant le 2026-12-01, c'était une étoile seule en position absolue dans le coin : elle se lisait comme « ajouter aux favoris », son nom n'apparaissait qu'au survol, et elle semblait appartenir à « Depuis ta visite ».
  - Contenu (`remplirPastilleDuJour`) : `.etoile-du-jour-icone` (★, `aria-hidden`), `.etoile-du-jour-libelle` (« Article du jour », visible) et `.etoile-du-jour-point` (`aria-hidden`). `aria-label` commence par le libellé visible : « Article du jour : à récupérer » ou « Article du jour (dans ta collection) ».
  - À récupérer (`etoile-a-recuperer`) : pastille cadrée, libellé, point plein ; l'étoile brille (animation coupée en mode sobre et avec « réduire les animations » : le libellé et le point restent). Récupéré : l'étoile seule, sans cadre.
  - Taille : 36 px de haut, zone cliquable portée à 44 px par `::after` (`inset: -.25rem`).
  - Au survol et au focus clavier, le fond s'allume et l'étoile grandit (`scale(1.25)`), sa brillance s'arrête.
- La pastille ouvre `section#article-du-jour` (fenêtre absolue, juste sous la pastille, `hidden` par défaut) : un titre, ×, la carte du n° 1 (`creerCarteGalerie` + `decorerCarte`, donc avec « Récupérer ») et une phrase. La carte vient de `premier` dans `top-jour.json` (`carteDuJour`).
- Fermeture : la pastille, ×, Échap (le focus revient à la pastille) ou un clic ailleurs.

### « Ma collection » (`collection.js`)

- Troisième onglet de Mes favoris (`#collection`), panneau `#collection-mythiques` créé par `creerSectionCollection`.
- Les mythiques récupérées y sont groupées par type, dans l'ordre de `libelles` de `top-jour.json`, « Sans type » à la fin. Un article que le site n'affiche plus n'a plus de type.
- Cartes `boiteCarte(…, { favori: true })`, pour garder l'allure mythique même sans favori. Une mythique dont le favori a été retiré reste : ses données viennent de `chargerIndexArticles`, appelé seulement s'il en manque.

## 11. La semaine du KiosKe (`kioske/semaine.py`)

- Moment : `dernier_moment_de_publication` (`construction.py`, vendredi 8 h), le même que `plus-lus.xml`. Ne pas créer un second rythme.
- `figer_semaine` écrit `data/semaines/<aaaa-ss>.json` une seule fois (ss : semaine ISO du vendredi de fin), seulement s'il y a un classement, donc un journal lisible (jamais sur le PC). **Une semaine figée n'est jamais réécrite ni effacée.**
- Contenu : les 3 plus vus de chaque catégorie, les éditos datés de la semaine, le n° 1 de chaque jour, les sources arrivées.
- Notes prises à chaque build :
  - `noter_top_du_jour` : `data/tops-du-jour.json`, n° 1 du jour avec son type, sur 21 jours ; appelée par `ecrire_page` ;
  - `noter_sources` : `data/sources-connues.json`. Au tout premier passage, les sources présentes sont notées sans date, pour ne jamais passer pour nouvelles.
- Pages `build/menu/semaine/` (la dernière semaine et la liste) et `/menu/semaine/<aaaa-ss>/`, écrites par `ecrire_pages_semaine` **après** `ecrire_menu` (qui reconstruit `build/menu/`). Un article qui n'a plus de page sur le site renvoie à son lien d'origine.
- Flux `rss-semaine.xml` (12 semaines, guid = adresse de la semaine) et `rss-editos.xml` (éditos datés de `menu/Éditos/`). Ils sont écrits avant `ecrire_page_rss`, listés sur `/rss.html`, dans la liste blanche nginx (les deux fichiers), et retirés quand ils seraient vides.
- Bot Mastodon : `publier_semaine` lit le premier élément de `rss-semaine.xml` (`adresse_flux_semaine`) ; sa mémoire est `semaine:<guid>`.
- Les chemins de données sont des variables du module (`DOSSIER_SEMAINES`, `TOPS_DU_JOUR`, `SOURCES_CONNUES`) : `outils/conditions_test.py` et les tests les redirigent.

## 12. Notifications (`kioske/js/notifications.js`)

- Désactivées par défaut. Elles arrivent pendant que le site est ouvert. La cloche est toujours visible, avec un point rouge tant qu'une notification n'est pas lue.
- Trois interrupteurs, tous dans `REGLAGES` :
  - `kioske_notifications` : les nouveaux flux (`notifierNouvellesSources()`) ;
  - `kioske_notif_site`, « Mises à jour du site » : seulement les points de la page Mise à jour (le changelog), relue sur `/menu/mise-a-jours/` (`verifierMisesAJour()`) ;
  - `kioske_notif_vie`, « Vie du site » : les nouveaux documents du Menu (`verifierMenu`). Sans cette clé (réglages d'avant), la vie du site suit `kioske_notif_site` (`vieNotifActive()`).
  - Ne pas remettre les documents du Menu sous l'interrupteur des mises à jour.
- Les notifications d'articles sont en pause (`NOTIF_ARTICLES = false`), avec le code gardé.
- La liste « Mes notifications » (`kioske_notifs`) garde tout jusqu'à « Tout effacer », qui n'efface que les notifications. Les identifiants effacés (`kioske_notifs_effacees`) ne reviennent pas. La première lecture est silencieuse.
- **Disposition du panneau** (`createNotificationsPanel`, refaite le 2026-12-04 : « Tout effacer » était sous la liste et les réglages, il fallait défiler pour l'atteindre) :
  - en-tête (titre, ×), puis la barre `.notif-actions`, **hors de la zone qui défile** : compte des non lues (`#notif-compte`) et « Tout effacer », toujours visibles. Le bouton est désactivé s'il n'y a rien à effacer (ni non lue, ni mise à jour affichée) : `majBarreNotifs`, appelée par la liste et par `afficherMisesAJour`. L'effacement est annoncé (`#notif-annonce`, `aria-live`) ;
  - dans `.panneau-defilant` : « Mes notifications » (un bloc par notification : type, sujet en lien, moment donné par `dateNotif` : « aujourd'hui à 14 h 10 », « hier à … », « le 02/12 à … »), « Mises à jour du site », puis les réglages dans un `<details id="notif-reglages">` ;
  - les réglages sont ouverts à l'ouverture du panneau seulement si aucun type n'est activé (sinon on ne trouve pas comment faire), repliés sinon. Décidé à l'ouverture, jamais en cochant une case (le bloc se replierait sous les doigts).
  - Ne pas remettre « Tout effacer » dans la zone qui défile.

## 13. Recherche, réglages, bouton précédent

### Réglages et données du navigateur

- **Réglage** : un choix d'affichage, effacé par « Tout remettre par défaut ». Il est listé dans `REGLAGES` (`static/theme.js`). **Un nouveau réglage stocké doit y être ajouté.**
- **Donnée** : ce que la personne a fait ou gardé (favoris, étiquettes, mythiques, historique, date de visite, notifications reçues). Elle n'entre jamais dans `REGLAGES`.
- **Tout remettre par défaut** (`[data-reglage="reinitialiser"]`) : deux clics, la confirmation se faisant sur le bouton (il revient à son texte après 5 s), puis la page se recharge. L'autorisation des notifications du navigateur reste : le site ne peut pas la retirer.
- **Mode sobre** (`kioske-sobre`, `1` ou `0`) : pas de pluie, de halo, d'animation ni de reflet. `theme.js` pose `data-sobre` sur `<html>` dès le `<head>` et ajoute `style_sobre.css` (source : `kioske/`, copiée par `copier_css_themes`), qui utilise `!important` pour passer devant les thèmes. L'effet vaut sur toutes les pages.
- **Taille des cartes des galeries** (Paramètres, 90 à 130 %) : clé `kioske_taille_galeries`, dans `REGLAGES`.
  - Depuis le 2026-11-28, la base est 15 % plus grande sur ordinateur (161 px). Sur téléphone, elle reste la demi-galerie, pour que deux colonnes entières tiennent à 100 %.
  - L'ancienne clé `kioske_echelle_galeries` est convertie une fois par `convertirAncienneEchelle` (valeur ÷ 1,15 au pas de 5, bornée à 90–130), puis effacée.
  - La valeur est posée par `appliquerEchelleGaleries` en `--echelle-galeries` sur `<html>`.

### Bouton précédent et historique du navigateur

- Un panneau ouvert par un clic ajoute une entrée (`history.pushState`, `{ panneau, empile: true }`) ; le bouton précédent le referme et retrouve le panneau d'avant.
- ×, Échap et le fond sombre font `history.back()`. Comme `history.back()` n'agit qu'un instant plus tard, le panneau est masqué avant l'appel : un second appel (double appui, écouteur en double) ne remonte pas une entrée de trop.
- Changer de page dans un panneau remplace l'entrée. Un panneau rouvert au chargement (`/#cat=…`) n'ajoute aucune entrée. Aucune fermeture ne remonte plus loin que l'accueil.
- App installée (`retour_app.js`, `display-mode: standalone`) : quand la page est la première de l'historique, une entrée « socle » est glissée dessous au premier geste ; y revenir ramène à l'accueil. Dans un navigateur ordinaire, le script ne fait rien.
  - Limite : Chrome saute les entrées ajoutées sans geste. Sans avoir touché l'écran, ou en appuyant deux fois sur précédent depuis l'accueil, l'app peut se fermer.
- `from` ne sert qu'au bouton « ← Retour » des pages d'article. Ce doit être une adresse du site, contrôlée par `cheminInterne` (`accueil_favoris.js`), qui compare l'origine de l'adresse résolue par le navigateur : un test sur les premiers caractères laissait passer `/%09/exemple.org` (le navigateur retire la tabulation, il reste `//exemple.org`). Sinon le retour mène à l'accueil. Exemples : `?from=%2Fcategories%2Fmedias%2F`, ou `/#source=<clé>&p=<page>`. Précédent/Suivant conservent `from`. Le bouton précédent du navigateur ne lit jamais `from`.

## 14. Thèmes et CSS

- Thèmes : `default`, `neon_bi`, `trans`, `palestine`, `lgbtqia` (sections `[theme.<nom>]` de `kioske.cfg`).
  - `red_neon` et `white_neon` ont été retirés le 2026-11-28, avec la règle `html[data-theme="white_neon"] #pluie`.
  - `prune_neon` est devenu `neon_bi`.
- `style_default.css` est la base, dans la feuille commune que chaque page appelle. Ses variables de thème et ses couleurs nommées (`--fond-sombre`, `--fond-sombre-relief`, `--fond-bouton`, `--texte-sur-couleur`, `--violet-favoris`) sont en tête.
- **Thèmes néon** : chaque feuille commence par `@import url("style_neon_commun.css");`, puis donne ses couleurs.
  - Le build remplace l'`@import` par la feuille commune (`themes.lire_css_theme`) : pour la copie dans `build/` (`copier_css_themes`), pour l'empreinte `?v=` (`url_css_versionnee`) et pour la page d'entrée.
  - **Lire une feuille de thème par `lire_css_theme`, jamais par `read_text`** : sinon l'`@import` part tel quel et le navigateur demande une feuille absente (404).
  - Une feuille importée absente ou un `@import` imbriqué arrête le build (test `ThemesNeonCommuns`).
- Tout dépend de `--neon-coeur` / `--neon-halo` (et leurs versions `-rgb`) et de `--panneau-fond`.
- `--drapeau` (un dégradé à arrêts nets) sert de `border-image` à la barre du haut et au filet du pied de page (3 px). Ces deux bordures n'ont pas de coin arrondi, car `border-image` les ignorerait.
- Couleurs des thèmes :

  | Thème | Cœur | Halo | Bande |
  | --- | --- | --- | --- |
  | Néon bi | `#FF4FA0` | `#5C8DFF` | rose `#D60270` 40 %, violet `#9B4F96` 20 %, bleu `#0038A8` 40 % |
  | Palestine | `#3DBE6E` | `#EE2A35` | rouge, noir, blanc, vert |
  | LGBTQIA+ | `#FF8C00` | `#B65FD6` (violet éclairci) | noir, brun, bleu, rose, blanc, puis l'arc-en-ciel |

- Un thème inconnu dans `localStorage` (`kioske-theme`) est ignoré par `theme.js`, qui affiche le thème par défaut. Un thème renommé passe par `THEMES_RENOMMES` (`lireChoix`) : `prune_neon` → `neon_bi`, réécrit dans `localStorage`.
- Procédures d'ajout et de suppression : README, « Ajouter un thème » et « Supprimer un thème ».
- **Règles CSS** :
  - jamais `transition: all` ;
  - `!important` seulement pour `[hidden]`, la porte (`style_porte.css`), le curseur d'attente, la réduction des animations et le mode sobre, avec un commentaire ;
  - pour retirer un `!important`, comparer les styles calculés dans Chromium à plusieurs largeurs : le test des styles, sous jsdom, ignore les media queries.

## 15. Serveur : nginx, service worker, fail2ban, timer

### nginx

- HTTPS seul avec HSTS, TLS 1.3, 0-RTT refusé, version masquée, méthodes `GET` et `HEAD` (`POST` seulement vers `/api/lien`). Politique de contenu `default-src 'none'`, puis `'self'` pour les styles (en ligne admis), polices, scripts, `connect-src`, manifest et service worker ; images : le site, `data:` et toute adresse https.
- **Liste blanche** : chaque famille d'adresses a son `location`. Tout le reste tombe dans `location /`, qui répond 404 et écrit dans `/var/log/nginx/<domaine>.hors-site.log`.
- **Deux fichiers à garder identiques** : `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh` (test `NginxAligne`).
- **Aucun `add_header` dans un `location`** (il annulerait ceux du `server`) : la durée de cache vient de la table `map $uri $kioske_cache_control`.
- **Deux compteurs de requêtes en cours par IP** :
  - `kioske_connexions` : 40, au niveau `server`, pour les pages, le JSON et les flux ;
  - `kioske_connexions_fichiers` : 200, pour les locations de fichiers (images, polices, CSS, JS).
  - Ne pas remettre un seul compteur : le 27/11, une rafale d'images d'une galerie a fait recevoir 429 à la page d'article cliquée, et `kioske-debit` compte chaque 429. Un navigateur ouvre au plus 128 requêtes à la fois par connexion HTTP/2.
- Débit : 10 pages par seconde (marge de 40) et 100 fichiers par seconde (marge de 300).
- Robots d'IA (`ROBOTS_IA`) : 403, sauf sur `/robots.txt` (maps `kioske_robot_interdit` et `kioske_refus_robot`). La zone `kioske_robots_ia` (6/min, comptée **par nom de robot** et non par IP, car certains changent d'adresse à chaque requête) ne joue donc plus que sur `/robots.txt`. Les autres robots déclarés : zone `kioske_robots`, 30/min par IP.
- Adresses de contact usuelles (`/contact`, `/about`, `/mentions-legales`…, sans tenir compte de la casse) : 301 vers `/menu/dispositions-legales/`.
- Pages du Menu : `try_files $uri $uri/index.html`. Il faut nommer l'index : `$uri/` seul donne une 404 dans un bloc `location ~`.
- En-têtes de cache :
  - `sw.js` et flux : `no-cache` ;
  - feuilles de thème : revérifiées à chaque chargement ;
  - manifest : 1 jour ;
  - icônes et polices : 1 an, `immutable` ;
  - images d'aperçu : 30 jours ;
  - fichiers à empreinte (`/js/kioske.…js`, `/js/theme.…js`, `/css/kioske.…css`) : 1 an, `immutable` ;
  - le reste : 30 min ;
  - les erreurs n'ont pas de `Cache-Control`.
- Compression : `gzip_static on;` sert les `.gz` écrits par le build (`compresser_fichiers`) ; la compression à la volée (niveau 5) reste pour ce qui n'en a pas.

### Service worker (`static/sw.js`)

- `CACHE_VERSION` (ligne 1) est remplacé au build par `kioske-<12 caractères>`, une empreinte SHA-256 des fichiers de `static/` (sauf `sw.js`), des feuilles `kioske/style_*.css` et du texte de `sw.js` (`version_service_worker`). Rien à incrémenter à la main.
- La ligne `// FICHIERS_VERSIONNES` de `ASSETS_TO_CACHE` est remplacée au build par les trois fichiers à empreinte (mis en cache dès l'installation, pour le hors-ligne) ; leurs noms entrent dans l'empreinte de `CACHE_VERSION`.
- Cache d'abord : fichiers à empreinte, polices, icônes. Réseau d'abord : toute navigation, pages, données JSON, flux, `/theme.js`, feuilles de thème ; leurs copies vont dans un cache à part (`CACHE_PAGES`), limité à 150 entrées (`garderPage`). Sans réseau, la copie la plus récente, sinon `hors-ligne.html`.
- Images du site (`/img/`) : non interceptées, le cache du navigateur suffit (nginx : 30 jours). Avant le 2026-11-30, elles passaient en réseau d'abord avec `cache: 'no-cache'` : un aller-retour par carte à chaque page, et un cache sans limite.
- Préchargement des navigations (`navigationPreload`, activé dans `activate`) : la page est demandée pendant le démarrage du service worker ; `reseauDAbord` prend `event.preloadResponse` quand il existe.
- Avec des options, `fetch(event.request, {...})` remettrait le référent au service worker : `referrer` et `referrerPolicy` sont donc recopiés de la requête d'origine.
- Les images de galerie n'envoient aucun référent (`no-referrer`, `creerCarteGalerie`) : le « - » dans le journal est voulu.

### Page « Tu es banni·e »

- `static/banni.html` est servie par le snippet nginx de `deploy/fail2ban/f2b.sh` : `/banni` → 403, `error_page` → `/banni.html`, `location = /banni.html { internal; }`.
- `/banni.html` est exemptée de la réécriture des IP bannies (`$f2b_banni`) : sinon, la redirection interne repartait vers `/banni` et nginx montrait sa page 403 par défaut.
- La page reprend le modèle de `static/404.html` : sans script ni ressource externe. Ne pas remettre de texte brut.

### fail2ban

- Jails du site : `kioske-scan`, `kioske-hors-site`, `kioske-interdit`, `kioske-debit` (banni par le pare-feu, pas par nginx), `kioske-useragent`. Chacune porte sa banaction.
- La jail `sans_pitie` de l'ancien serveur n'est plus requise : `f2b.sh` et `deploy/kioske.sh fail2ban` l'utilisent seulement si elle existe.
- `Script_VPS/admin/admin.sh` (sur le VPS) attendait les quatre premières jails : vérifier qu'il connaît aussi `kioske-useragent`.
- `ip_partagees` (Cloudflare, Google, Bing) ne sont pas bannies par les jails de sondes ; `kioske-debit` les bannit quand même si elles inondent le site. La jail générale `nginx-404` de Script_VPS ne lit plus le journal de kioske.fr (depuis le 2026-11-19).

### Timer

- `kioske-veille` lance `deploy/kioske.sh veille` à l'intervalle de `kioske.cfg`. Le service tourne sous le compte de la mainteneuse, avec `SupplementaryGroups=www-data` et `UMask=0002`. `ExecStartPost=+chown` remet la racine web à `www-data`.
- L'unité est durcie (`ProtectSystem=strict`, `ReadWritePaths` limité au projet et à la racine web, `ProtectHome=read-only`…). **Ne pas l'affaiblir sans le noter dans `TODO.md`.**
- Le journal nginx se lit par une ACL (la cible) ; le groupe `adm` est transitoire (voir `TODO.md`).

## 16. Référencement

- Accueil :
  - un titre de 50 à 60 caractères et une description de 100 à 130 (`TITRE_ACCUEIL`, `DESCRIPTION_ACCUEIL`) ;
  - un `<h1>` caché, une adresse canonique, Open Graph et Twitter (`preview.png`), JSON-LD `WebSite`.
  - La page d'entrée `/` porte les mêmes balises, avec `og:url` vers `/` : un lien vers la racine partagé sur Discord ou Mastodon affiche l'aperçu de l'accueil.
- `robots.txt` (`texte_robots()`) : seuls les robots des moteurs et des aperçus de liens sont autorisés (`ROBOTS_MOTEURS`, `ROBOTS_APERCUS`, `construction.py`). Tous les autres sont exclus, dont les robots d'IA (`ROBOTS_IA`).
- `sitemap.xml` : l'accueil, le code de conduite, les catégories et le Menu (sauf « Mes favoris »), avec `<lastmod>`.
- **Pages d'article** : leur `rel="canonical"` pointe vers l'article d'origine (choix de l'utilisatrice, 2026-11-20), car le KiosKe n'en publie qu'un résumé. Elles sont donc absentes du sitemap. Ne pas remettre un canonical vers la page du KiosKe. `og:url` reste la page du KiosKe ; elles portent `article:published_time`.
- Performance : la page d'accueil fait environ 27 Ko compressés (build local du 2026-12-07, sans journal donc sans « Les plus vus »), sans les panneaux (`donnees-accueil.json`, environ 860 Ko compressés, chargé au premier panneau ouvert) ni les listes des galeries (`galeries.json`, 140 à 300 Ko non compressés, chargé au premier geste sur une galerie).

## 17. Documentation PDF

- `outils/documentation_pdf.py` fabrique `docs/kioske-documentation.pdf` à partir de `docs/documentation/` :
  - Markdown → HTML par la bibliothèque `markdown` (extensions `tables`, `fenced_code`, `toc`) ;
  - schémas `figures/*.dot` dessinés par `dot` ;
  - PDF par la commande `weasyprint`.
- Les repères `{{date}}`, `{{nb_modules}}`, `{{nb_js}}`, `{{nb_tests_js}}`, `{{nb_tests_python}}`, `{{nb_documents_menu}}` sont comptés dans le dépôt ; un repère inconnu arrête la fabrication.
- Le schéma des imports (`imports_des_modules`, `ast`) est tiré du code.
- Les polices du site (`static/fonts/`) sont lues en fichiers locaux : rien n'est demandé au réseau.
- Le sommaire est fait à partir des titres de niveau 2, et les numéros de page par `target-counter`.
- Ne jamais éditer le PDF : des remarques annotées dessus se reportent dans `documentation.md`. Option `--html <dossier>` : garde la page et les schémas.
