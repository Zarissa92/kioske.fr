# kioske.fr — version 2.0

Le **KiosKe** est une veille automatique des médias indépendants, des luttes et des voix LGBTQIA+.

Le serveur construit le site toutes les 30 minutes à partir de flux RSS et de chaînes Twitch. Le résultat est un site statique (HTML, CSS, JavaScript sans dépendance) : un accueil, une page par catégorie et une page par article, soit plus de mille pages. Il n'y a ni publicité ni pistage. Les images des articles restent chez leur source : le navigateur les charge depuis le site d'origine. Seules les images d'aperçu (l'image d'un lien partagé) sont composées et stockées sur le site. Le JavaScript sert à la navigation (panneaux, cartes, recherche, favoris) et il est nécessaire : sans lui, le site n'affiche qu'un message (les flux RSS restent lisibles).

- **Langue** : le site et le projet sont en français (pages, flux, code, commentaires, documentation).
- **Historique** : `CHANGELOG.md`, une entrée datée par modification.
- **Détail technique** : `docs/specifications-techniques.md` (comportements, données, pièges connus) et la documentation PDF `docs/kioske-documentation.pdf`.
- **Consignes de travail** : `CLAUDE.md`. Mise en ligne pas à pas : `Deploiement.md`.
- `CHANGELOG.md`, `CLAUDE.md`, `Deploiement.md` et `bot_mastodon/` restent sur le PC : ils ne sont pas dans le dépôt git.

<p align="center"><img src="docs/img/kioske-accueil.png" width="640" alt="Page d'accueil, thème par défaut : barre du haut, galeries et étiquettes des sources rangées par catégorie"></p>

## Sommaire

1. [Ce que propose le site](#ce-que-propose-le-site)
2. [Structure du dépôt](#structure-du-dépôt)
3. [Réglages : `kioske.cfg`](#réglages--kioskecfg)
4. [Thèmes](#thèmes)
5. [Construire et tester](#construire-et-tester)
6. [Sources de la veille](#sources-de-la-veille)
7. [Écrire dans le Menu](#écrire-dans-le-menu)
8. [Données, caches et images](#données-caches-et-images)
9. [Mise en ligne et serveur](#mise-en-ligne-et-serveur)
10. [Limites](#limites)
11. [Licences](#licences)

## Ce que propose le site

Le détail de chaque fonction (fichiers, clés, cas limites) est dans `docs/specifications-techniques.md`.

- **Accueil** (`/site/`, la racine `/` y renvoie) : dans cet ordre, la pastille « ★ Article du jour » sur sa propre ligne en haut à droite du grand panneau, puis « Les Unes du Jour » (les plus vus depuis minuit), « Les plus vus des 7 derniers jours », « Depuis ta visite », « Les derniers articles » et « Reprendre où tu en étais ». Viennent ensuite les blocs des catégories, chacun avec ses étiquettes de sources : sur une seule colonne à toutes les largeurs, avec ou sans galerie de catégorie (en deux colonnes, une galerie faisait changer les panneaux de colonne, donc d'ordre à l'écran). Un clic sur une étiquette ouvre le panneau de la source, un clic sur une carte ouvre l'article par-dessus la page, au format « carte à jouer ». Les galeries défilent avec leurs flèches, au doigt ou au pavé tactile ; la molette de la souris fait défiler la page, pas les galeries.
- **Mon KiosKe** (`/site/?vue=mon-kioske`, à côté d'Accueil dans la barre) : la même page, avec seulement les sources choisies et sans les blocs masqués, dans l'ordre voulu (flèches ↑ ↓). Le bouton « ＋ Mon KiosKe » d'une source l'y ajoute. L'Accueil reste le même pour tout le monde.
- **Barre du haut**, sur deux lignes à toutes les largeurs :
  - en haut (l'en-tête, qui défile avec la page), la marque, la phrase d'accroche et les icônes RSS, Mastodon et Discord, discrètes, à droite ;
  - en dessous (la navigation, seule partie collée en haut), la maison, Mon KiosKe, la recherche (en direct, sans bouton ; touche `/` pour y aller, Échap pour la vider), ♡ (Mes favoris), la cloche (notifications) et Menu. Le bouton de la page où l'on est s'allume. Sur grand écran (1100 px et plus), la recherche est centrée sous la phrase d'accroche, 40 rem au plus.
  - À 600 px et moins, la phrase passe sous la marque ; en haut, seul le champ de recherche reste collé, et Accueil, Mon KiosKe, Favoris, Notifs et Menu forment une barre d'onglets en bas de l'écran (sauf sur une page d'article, qui a déjà sa barre en bas).
  - Un lien « Aller au contenu » apparaît au premier Tab.
- **Favoris** (`/menu/favoris/`) : enregistrés dans le navigateur, sans compte ni serveur. Ils ont des étiquettes (posées par le sélecteur du 🏷 d'un article ou du « + » d'une carte : plusieurs d'un coup, création seulement par « ＋ Créer »), un tri, des filtres, une recherche et des pages. Chaque favori peut porter une note en Markdown (bouton « ＋ Note » de la carte, aperçu d'une ligne, filtre « Notes », recherche dans les notes), qui reste dans le navigateur et ne part jamais dans un lien partagé. On peut les sauvegarder dans un fichier (notes comprises) ou les partager par lien court `/l/…`, valable 30 jours. Trois onglets s'y ajoutent : « Lus » (historique des lectures, désactivé par défaut), « ✦ Ma collection » (la collection des mythiques) et « Graphe » (les étiquettes reliées quand elles sont sur la même carte).
- **Notifications** (la cloche 🔔, désactivées par défaut, seulement pendant que le site est ouvert) : mises à jour du site, nouvelles pages du Menu, nouveaux flux. En haut du panneau, toujours visibles sans défiler : le nombre de non lues et « Tout effacer » ; puis les notifications (type, sujet, moment), les mises à jour du site, et les réglages, repliés une fois un type activé.
- **Top du jour et mythiques** : les 10 articles les plus lus du jour ont un bouton « Récupérer ». Récupéré, l'article devient une carte mythique aux couleurs de son type (Palestine, trans, LGBTQIA+, féminisme, ou rouge sans type).
- **La semaine du KiosKe** (`/menu/semaine/`) : chaque vendredi à 8 h, un résumé de la semaine (les plus vus, les éditos, le n° 1 de chaque jour, les nouvelles sources).
- **Menu** (`/menu/`) : documents Markdown (« Comment ça marche ? », la page d'aide, en tête du Menu et dans le pied de page ; Mises à jour, Éditos, Discord, code de conduite, dispositions légales) et la page **Paramètres** : thème, mode sobre, galeries, taille des cartes, sources de Mon KiosKe, notifications, historique, installation de l'app, remise à zéro.
- **Flux RSS** (`/rss.html`) : le flux général `rss.xml`, les plus lus, La semaine, les éditos, le Menu et les mises à jour.
- **PWA** : installable sur téléphone ou ordinateur, avec des raccourcis et une page hors connexion.
- **Thèmes** : Défaut, Néon bi, Néon trans, Palestine et LGBTQIA+, au choix du visiteur.

<p align="center"><img src="docs/img/kioske-parametres.png" width="640" alt="Page Paramètres : choix du thème, puis les sections Affichage, Flux, Installation, Notifications, Historique et Réinitialiser"></p>

<p align="center"><img src="docs/img/kioske-cartes.png" width="640" alt="Panneau d'une source : une carte par article, avec image, date, titre et extrait"></p>

<p align="center"><img src="docs/img/kioske-shiny.svg" width="640" alt="Deux cartes au halo bleu et rose, avec une bordure en dégradé et un reflet diagonal : une carte de favori et une vignette de galerie"></p>

Les favoris et les mythiques ont un **effet « shiny »** (halo, bordure en dégradé qui tourne, reflet). L'image ci-dessus est figée : l'animation se voit dans la page, et elle se coupe avec « réduire les animations » ou le mode sobre.

## Structure du dépôt

| Fichier / dossier | Rôle |
| --- | --- |
| `kioske.cfg` | **Tous les réglages** : site, galeries, veille, serveur, thèmes, mythiques. Lu par Python et par les scripts bash (`cfg <section> <clé>`, `deploy/lib_config.sh`). |
| `kioske/` | Le code : paquet Python, feuilles de style, gabarits HTML (`gabarits/`) et JavaScript (`js/`). Voir ci-dessous. |
| `bin/` | Points d'entrée : `build_site.py`, `publier_public.py`, et le raccourci `kioske`. |
| `sources/` | Ce que la veille suit : `RSS_feeds.txt`, `Twitch_feeds.txt`, `flux_corrige_main.txt`, `francaises.txt`. Écrits à la main. |
| `menu/` | Les documents de la page Menu, en Markdown. Écrits à la main. |
| `accueil/` | `code-de-conduite.html` : le texte du code de conduite, lu au build. |
| `static/` | Fichiers publiés tels quels : `theme.js`, `pluie.js`, `entree.js`, `sw.js`, `manifest.json`, `404.html`, `banni.html`, `hors-ligne.html`, icônes, `preview.png`, polices (`fonts/`). |
| `deploy/` | Scripts du serveur : `kioske.sh` (point d'entrée), `installer_serveur.sh`, `deployer_nginx.sh` et `deployer_nginx_simple.sh`, `kioske-nginx.conf`, `verifier_serveur.sh`, `verifier_production.sh` (depuis le PC), `sauvegarder.sh`, `systemd/`, `fail2ban/`, `liens/` (service des liens courts). |
| `bot_mastodon/` | Bot qui publie les plus lus et La semaine sur Mastodon. Il a son propre `README.md` et son propre `TODO.md`. |
| `outils/` | Outils du PC, jamais envoyés au serveur. Voir « Outils ». |
| `tests/` | Tests, lancés sur le PC (`bash tests/lancer.sh`). |
| `docs/` | Spécifications techniques, liste des dépendances Python, JavaScript et Debian avec leurs graphes (`dependances.md`), analyse juridique (licence, nom, droits sur les contenus repris : `analyse-juridique.md`), documentation PDF et sa source (`documentation/`), captures du README (`img/`). |
| `apercu/` | Sources SVG de `static/preview.png` et des icônes. |
| `data/` | Données locales, jamais publiées : `historique.db` (tous les articles récupérés), `cache/`, `build.lock`, `semaines/`, `tops-du-jour.json`, `sources-connues.json`, `conditions-test/` (PC seulement). |
| `build/` | **Le site généré.** Hors git, jamais édité à la main. Le build du PC sert aux tests, jamais à la publication. |
| `Deploiement.md` | L'ordre à suivre pour mettre en ligne une modification. |
| `TODO.md` | Tâches et décisions en attente. |

### Le paquet `kioske/`

| Module | Rôle |
| --- | --- |
| `config.py` | Chemins du projet et valeurs de `kioske.cfg`. Aucun autre module n'écrit de chemin en dur. |
| `sources.py` | Lecture des fichiers de `sources/`. |
| `flux.py`, `twitch.py`, `apercus.py`, `reseau.py` | Récupération : flux RSS, vidéos Twitch (yt-dlp), aperçus Open Graph. Pause d'un site après un 429. |
| `images.py`, `previews.py` | Adresses des images (https, telles quelles) et images d'aperçu (l'image d'un article partagé). |
| `historique.py` | Base SQLite de tout ce qui a été récupéré. |
| `construction.py` | Le build : écrit `build/`. Les écritures passent par `ecrire_fichier` (`menu.py` ; fichier temporaire puis renommage, pour que nginx ne serve jamais un fichier à moitié écrit), `ecrire_si_change` et `ecrire_flux`. |
| `publication.py`, `verrou.py` | Copie de `build/` dans la racine web ; un seul build ou publication à la fois. |
| `rendu.py`, `rendu_statique.py`, `rss.py`, `texte.py` | Contenu de l'accueil, des pages d'articles et de catégories, des flux RSS ; outils de texte. |
| `menu.py` | Page Menu : lit `menu/`, rend le Markdown, écrit `build/menu/`. |
| `plus_lus.py`, `mythiques.py`, `semaine.py` | Les plus vus (journal nginx), les types de mythiques, La semaine du KiosKe. |
| `themes.py` | Thèmes lus dans `kioske.cfg`, et assemblage des feuilles néon (`lire_css_theme`). |
| `gabarits.py`, `gabarits/` | Squelettes des pages. `${nom}` marque une valeur (`$$` pour un vrai dollar), sans boucle ni condition ; `remplir()` arrête le build si une valeur manque. `partiels/` : en-tête, barre du haut, panneaux communs, pied de page. |
| `javascript.py`, `js/` | Le JavaScript : un fichier par rôle, réunis dans un seul bundle `build/js/kioske.<empreinte>.js` (ordre dans `ORDRE_BUNDLE`), chargé en `defer`. Aucun script en ligne dans les pages. |
| `style_default.css` | La base de tout le CSS, dans la feuille commune `build/css/kioske.<empreinte>.css` (avec `style_porte.css`, `style_favoris.css`, `style_menu.css` : `themes.CSS_SITE`) que chaque page appelle ; variables de thème et couleurs nommées en tête. |
| `style_neon_commun.css`, `style_<thème>.css` | Partie commune des thèmes néon, et une surcouche par thème. |
| `style_favoris.css`, `style_menu.css`, `style_porte.css` | Favoris et mythiques ; pages du Menu ; porte sans JavaScript. |
| `style_sobre.css` | Mode sobre : copiée dans `build/`, chargée par `theme.js` seulement s'il est activé. |

**Ajouter un script** : créer le fichier dans `kioske/js/`, ajouter sa constante dans `javascript.py` et l'inscrire dans `ORDRE_BUNDLE`. Tous les fichiers de `js/` forment un seul script : avant de renommer une fonction ou une variable de haut niveau, chercher ses usages (`grep -rw nom kioske/js static tests`).

### Conventions

- **Code (Python et JavaScript)** : du code lisible avant du code court. Noms en français et parlants, une fonction pour un rôle. Chaque choix qui ne se devine pas est commenté : *pourquoi*, et ce qui casserait sans lui.
- **CSS** :
  - jamais `transition: all` (utiliser `var(--transition-survol)` ou lister les propriétés) ;
  - `!important` seulement pour `[hidden]`, la porte, le curseur d'attente, la réduction des animations et le mode sobre ;
  - ailleurs, la priorité vient du sélecteur ou de l'ordre des règles ;
  - une couleur fixe répétée devient une variable nommée par son rôle, en tête de `style_default.css`.

### Outils

Lancés sur le PC avec le venv du projet, sauf les scripts shell, qui se copient sur le serveur et se lancent là-bas.

- **`kioske_gui.py`** : application graphique (tkinter). Lancement : `venv_blog/bin/python outils/kioske_gui.py`.
  - Onglet **Réglages** : `kioske.cfg` par section. Les commentaires sont gardés, et une copie `kioske.cfg.bak` est faite avant chaque enregistrement. Les sections `[mythique.<nom>]` se modifient dans le fichier.
  - Onglet **Éditos** : les éditos de `menu/Éditos/`, avec une barre d'outils Markdown et un aperçu (`F5`). Le bloc de tête est écrit avec `titre` et `date` (`jj/mm/aaaa`), et une copie `.bak` est faite avant chaque modification.
- **`conditions_test.py`** : prépare le build local pour voir les nouveautés, la collection et La semaine (voir « Construire et tester »).
- **`documentation_pdf.py`** : refait `docs/kioske-documentation.pdf` depuis `docs/documentation/documentation.md`. Il demande `dot` et `weasyprint`.
- **Sur le serveur, en lecture seule** :
  - `analyse_robots.sh` : adresses qui demandent des pages sans jamais charger de ressource ;
  - `abonnes_rss.sh` : nombre d'abonné·es aux flux, sans afficher d'adresse.
- **Sur le serveur, `ban.sh`** : bannit par `kioske-scan` les adresses qui dépassent un seuil de 404. `--simulation` pour lister sans bannir.

## Réglages : `kioske.cfg`

Format INI, commenté dans le fichier. Une valeur manquante ou invalide arrête le build avec un message.

| Section | Clés |
| --- | --- |
| `[site]` | `domaine`, `nom`, `theme` (thème par défaut), `mastodon` (adresse du compte). Galeries affichées par défaut (1 ou 0) : `grande_galerie`, `galerie_unes`, `galerie_plus_lus`, `galeries_blocs`, `galerie_nouveautes`, `reprendre`, `article_du_jour`, `galerie_panneau`. Tirage de « Les derniers articles » : `grande_galerie_fenetre_heures`, `grande_galerie_par_source`. Les plus vus : `plus_lus_journal` (vide : journal nginx du domaine), `plus_lus_jours`, `plus_lus_nombre`. Top du jour : `top_jour_nombre`. Avance des sources françaises dans les galeries : `priorite_francais_heures` (0 = tri par date seul). |
| `[veille]` | `articles_flux_rss`, `videos_par_chaine`, `articles_par_source` (0 = tous), `delai_nouvel_essai_heures` ; facultatifs : `pause_429_minutes`, `pause_429_max_heures`. |
| `[serveur]` | `ip_jamais_bannies` (jamais bannies par fail2ban, jamais comptées dans les plus vus), `ip_partagees` (plages de Cloudflare, Google et Bing : pas bannies par les jails de sondes), `intervalle_timer`. La racine web et l'IP publique sont demandées au terminal par les scripts de `deploy/`. |
| `[sources_autorisees]` | `domaine = mention` : sources dont le texte complet et la photo peuvent être repris (`docs/analyse-juridique.md`). |
| `[panneaux]` | `ordre` : noms de panneaux qui passent en tête, séparés par des virgules. Vide = ordre de `sources/RSS_feeds.txt`. |
| `[theme.<nom>]` | `nom`, `fond` (`noir`), `pluie` (`oui`/`non`), `opacite_panneau` (0 à 100), `css` (`/style_<nom>.css`), couleurs de la pluie `pluie_tete`, `pluie_haut`, `pluie_moyen`, `pluie_bas`. |
| `[mythiques]` | Mythique sans type : `libelle`, `coeur`, `halo`, `bordure`. Obligatoire. |
| `[mythique.<nom>]` | Un type de mythique par section, dans l'ordre de priorité : `libelle`, `mots`, `sites`, `coeur`, `halo`, `bordure`. Règles détaillées dans les spécifications. |

Après un changement de `intervalle_timer` ou de la racine web, relancer `deploy/installer_serveur.sh` sur le serveur.

## Thèmes

Cinq thèmes : `default` (sans pluie), puis quatre thèmes néon avec pluie matricielle : `neon_bi`, `trans`, `palestine`, `lgbtqia`. Le choix du visiteur est gardé dans son navigateur (`kioske-theme`), sans cookie.

Un thème néon ne contient que ses couleurs : `--neon-coeur` (texte, titres, néons), `--neon-halo` (halo, bordures, favoris), leurs versions `-rgb`, et `--drapeau` (bande sous la barre et au-dessus du pied de page). Il commence par `@import url("style_neon_commun.css");`, que le build remplace par la partie commune (`themes.lire_css_theme`) : `build/style_<nom>.css` est d'un seul tenant.

### Ajouter un thème

1. **La feuille** `kioske/style_<nom>.css` : copier `style_palestine.css` ou `style_lgbtqia.css`, puis changer les couleurs. Elles doivent rester lisibles sur le fond noir. Une retouche commune à tous les thèmes néon va dans `style_neon_commun.css`.
2. **La section** `[theme.<nom>]` dans `kioske.cfg` (voir le tableau). Le nom de la section est l'identifiant gardé dans le navigateur.
3. **nginx** : rien à faire. La règle `location ~ ^/style[A-Za-z0-9_-]*\.css$` sert toutes les feuilles, et le service worker change de version tout seul.
4. **Les tests** :
   - faire un build (`bin/kioske simple`) ;
   - recopier `build/style_<nom>.css` dans `tests/fixtures/` (voir `tests/fixtures/README.md`) ;
   - lancer `node tests/test_styles.js --mettre-a-jour`, puis `bash tests/lancer.sh` ;
   - créer les captures du nouveau thème (`npm run visuel:maj`).
5. **Mettre en ligne** (voir « Mise en ligne et serveur »).

### Supprimer un thème

1. Retirer sa section de `kioske.cfg`. S'il s'agit du thème par défaut, en choisir un autre dans `[site] theme`, sinon le build s'arrête.
2. Supprimer `kioske/style_<nom>.css` et chercher son identifiant dans `kioske/` (`grep -rn <nom> kioske`).
3. **Tests** :
   - supprimer `tests/fixtures/style_<nom>.css`, les captures `tests/captures/<nom>-*.png` et `build/style_<nom>.css` ;
   - le remplacer dans `tests/test_python.py` s'il y sert d'exemple ;
   - mettre à jour la référence des styles, puis lancer les tests.
4. **Serveur** : l'ancienne feuille reste dans la racine web, sans danger. On peut la retirer à la main.
5. Un visiteur qui avait choisi ce thème retombe sur le thème par défaut.

**Renommer un thème** : c'est une suppression suivie d'un ajout, plus une entrée `ancien: 'nouveau'` dans `THEMES_RENOMMES` (`static/theme.js`), pour que le choix gardé suive. Exemple : `prune_neon: 'neon_bi'`. Dans les noms des captures Playwright, `_` devient `-`.

## Construire et tester

Le Python est toujours celui du venv : `venv_blog/` sur le PC, `venv/` sur le serveur (`python3 -m venv venv_blog && venv_blog/bin/pip install -r requirements.txt` la première fois). `requirements.txt` est écrit pour le serveur : il contient aussi `apprise` (robot Mastodon), inutile sur le PC.

**Raccourci `bin/kioske`** : il choisit le venv tout seul et marche depuis n'importe quel dossier.

```bash
bin/kioske simple              # build local depuis la base et les caches (aucun flux lu, rss.xml pas réécrit)
bin/kioske build [options]     # build complet ; --no-twitch, --no-previews, --no-cache
bin/kioske test [--sans-build] # tous les tests (PC)
bin/kioske publier [options]   # construit puis copie dans la racine web (serveur) ; --simple, --sans-build
bin/kioske serveur [port]      # sert build/ sur http://localhost:8000/
```

Sans le raccourci : `venv_blog/bin/python bin/build_site.py [--simple|--no-twitch|--no-previews|--no-cache]`. Pour essayer le site, il faut le servir (`bin/kioske serveur`) : les pages utilisent des adresses absolues.

### Tests

```bash
cd tests && npm install             # une fois : jsdom et Playwright dans tests/node_modules/ (hors git)
bash tests/lancer.sh                # tout ; reconstruit build/ sans réseau ni journal d'accès
bash tests/lancer.sh --sans-build   # garde le build/ déjà là
```

`lancer.sh` vérifie la syntaxe du JavaScript et lance les tests Python (`test_python.py`, `test_liens_courts.py`, `test_top_jour.py`, `test_images_affichables.py`). Il fait ensuite un build `--simple`, puis joue les parcours des visiteurs dans jsdom, sans navigateur (`tests/test_*.js`, avec `tests/outils.js`). Chaque fichier de test décrit en tête ce qu'il vérifie. Ces tests ne voient pas le rendu visuel.

- **Styles** : `test_styles.js` compare le style calculé de l'accueil et d'un article, dans tous les thèmes, à `tests/reference/styles.json`. Il lit `tests/fixtures/` (figé), pas `build/`. Après une modification voulue, recopier les fixtures (`tests/fixtures/README.md`), puis lancer `node tests/test_styles.js --mettre-a-jour`. Il ne voit ni les largeurs d'écran ni `:hover`.
- **Captures (Playwright)**, à lancer à la main, avec le serveur local ouvert :

  ```bash
  bin/kioske serveur                 # dans un autre terminal
  cd tests && npm run visuel:maj     # après une modification voulue : réécrit tests/captures/
  npm run visuel                     # compare à la référence
  node captures_readme.js            # captures du README (docs/img/)
  ```

  `visuel.spec.js` fait 105 captures : 6 pages et un panneau ouvert, dans les 5 thèmes et à 3 largeurs (320, 768 et 1100 px). Il utilise le Chromium du système (`/usr/bin/chromium` ; `KIOSKE_CHROMIUM=<chemin>` pour un autre). Une capture qu'aucun test ne produit plus se supprime à la main.

### Conditions de test

Pour voir dans un vrai navigateur les nouveautés, la collection, l'article du jour et La semaine :

```bash
venv_blog/bin/python outils/conditions_test.py   # build local + faux journal + page de test
bin/kioske serveur                               # puis http://localhost:8000/conditions-test.html
```

Le script écrit ses données dans `data/conditions-test/` (le vrai `data/` n'est pas touché). La page de test prépare le navigateur en un clic : visite passée, favoris, historique, collection. `bash tests/lancer.sh` refait un build sans ce faux journal : relancer le script ensuite.

## Sources de la veille

Dans `sources/`. Une ligne `[Panneau: Nom]` ouvre un panneau de l'accueil, et `[Nom du panneau: Catégorie]` une catégorie de ce panneau. Les flux qui suivent y vont jusqu'à la ligne `[…]` suivante. Une source placée directement sous `[Panneau: …]` va dans une catégorie du nom du panneau. L'ancien format, `[Catégorie]` seul, est encore lu. Une source sans catégorie va dans le bloc « Des Liens », en dernier.

```text
[Panneau: Vidéo et radio]
[Vidéo et radio: Youtube]
"https://www.youtube.com/feeds/videos.xml?channel_id=…"
[Vidéo et radio: Twitch]
"ostpolitik"
```

- Commentaires : tout ce qui suit un `#` hors guillemets est ignoré (`retirer_commentaire`, `kioske/sources.py`).
- `RSS_feeds.txt` est une **copie** de la liste du bot Discord : si l'une change, recopier l'autre. `Twitch_feeds.txt` est propre à ce projet.
- `flux_corrige_main.txt` : `!"URL"` ignore un flux ; `"URL" | Nom` change le nom affiché (utile pour un flux sans titre). Le nom apparaît au build complet suivant.
- `francaises.txt` : les sources françaises, un nom par ligne, tel qu'il s'affiche. Elles passent en premier dans les galeries. À compléter quand une source française s'ajoute.
- Une source présente dans deux catégories garde la première. Retirer une source cache ses articles sans les effacer de la base.

## Écrire dans le Menu

Un fichier `.md` dans `menu/<catégorie>/` (ou `menu/<catégorie>/<sous-catégorie>/`) donne une page `/menu/<catégorie>/<document>/`. Un fichier `.md` à la racine de `menu/` est une catégorie à un seul document. `menu/index.md` est le texte de la page `/menu/`.

```
---
titre: Titre affiché
description: Une phrase sous le titre
ordre: 10
date: 30/11/2026
---
```

- **Bloc de tête** : `titre` (pas `title`), `description`, `ordre` (plus petit = plus haut ; sans ordre, alphabétique après les autres), `date` en `jj/mm/aaaa` (le document entre alors dans `rss-menu.xml`). Un `_dossier.md` donne le titre et l'ordre d'un dossier. Les noms qui commencent par `.` ou `_` sont ignorés.
- **Contenu** : Markdown avec tableaux, code, sous-listes et sauts de ligne simples. Les espaces écrits sont gardés. Une image seule dans un paragraphe est centrée, avec sa légende dessous. Le HTML passe tel quel : n'y mettre que du contenu de confiance.
- **Page Paramètres** (`menu/Parametres.md`) : un repère `[[…]]` seul dans un `<p>`, et pas de Markdown dans un `<details>`.
- **Éditos** (`menu/Éditos/`) : de préférence avec `outils/kioske_gui.py`.
- **Page Mise à jour** (`menu/Mise_à_jours.md`) : rédigée à la main par la mainteneuse.
- `build/menu/` est reconstruit à chaque build : un document supprimé disparaît du site.

## Données, caches et images

- **`data/historique.db`** (SQLite) : tout ce qui a été récupéré, jamais purgé automatiquement. Un flux injoignable ne fait rien disparaître. `articles_par_source` limite l'affichage sans toucher à la base.
- **`data/cache/`** : aperçus, Twitch, images en échec (réessayées après `delai_nouvel_essai_heures`), et `pauses_flux.json`. Après un 429 (ou un 503 avec `Retry-After`), le site est mis en pause pour tous ses flux. La durée vient de l'en-tête, sinon `pause_429_minutes`, au plus `pause_429_max_heures`. Supprimer le fichier lève toutes les pauses.
- **Images des articles** : jamais copiées, seulement en https. Chaque visite envoie donc l'adresse du visiteur au site d'origine de l'image. Une image qui ne charge pas laisse la lettre de repli.
- **Droits sur les contenus** (`kioske/droits.py`, section `[sources_autorisees]` de `kioske.cfg`) : la page d'article et les flux RSS du KiosKe ne montrent que le résumé court (280 caractères au plus), et les images d'aperçu n'ont pas de photo, sauf pour une source sous licence libre ou qui a donné son accord (texte complet, mention de la licence sous le texte, photo). Pourquoi, et comment ajouter une source : `docs/analyse-juridique.md`.
- **Images d'aperçu** (l'image d'un lien partagé, `og:image` ; `build/img/previews/<empreinte>-v5.jpg`, `kioske/previews.py`) : composées au build avec la police Inter, en JPEG (200 à 300 Ko) ; lettre de la source à la place de la photo, sauf source autorisée. Si `VERSION_PREVIEW` augmente, les images sont refaites ; les anciennes sont à retirer du serveur à la main.
- **Fichiers produits pour le navigateur** : `articles-index.json` (recherche, favoris), `donnees-accueil.json` (panneaux, chargé au premier panneau ouvert), `galeries.json` (listes complètes des galeries, chargé au premier geste sur une galerie ; cartes ajoutées par paquets de 24), `nouveautes.json`, `top-jour.json`.
- **Flux produits** : `rss.xml` (les 100 derniers articles ; résumé court, texte complet seulement pour une source autorisée), `plus-lus.xml`, `rss-semaine.xml`, `rss-editos.xml`, `rss-menu.xml`, `rss-mises-a-jour.xml`. Pas de flux par catégorie (voir `TODO.md`).

## Mise en ligne et serveur

Le serveur (Debian 13, nginx) construit et publie le site ; le PC écrit, construit et teste, mais n'envoie jamais `build/`. L'ordre détaillé, avec les vérifications, est dans `Deploiement.md`.

1. **Envoyer le projet depuis le PC** : la fonction fish `kioske_update` (rsync en liste blanche, `--dry-run` d'abord). Elle envoie seulement `bin/`, `kioske/`, `accueil/`, `sources/`, `static/`, `menu/`, `deploy/`, `kioske.cfg` et `requirements.txt`. `build/` et `data/` restent ceux du serveur.
2. **Sur le serveur**, dans `~/kioske.fr`, avec `deploy/kioske.sh` :

   | Étape | Ce qu'elle fait |
   | --- | --- |
   | `serveur` | `installer_serveur.sh` : venv, racine web, unités systemd, premier passage. |
   | `veille` | Construit puis publie (ce que lance le timer). |
   | `nginx` | `deployer_nginx.sh` : configuration et certificat. `--certificat-ok nginx` : `deployer_nginx_simple.sh`, sans toucher au certificat. |
   | `liens` | Service des liens courts (`deploy/liens/`). Pose le domaine dans le déclencheur root, qui n'accepte du service que des liens vers les favoris du site : à relancer après toute modification de `deploy/liens/`. |
   | `fail2ban` | Page « Tu es banni » et jails du site (après l'étape `nginx`). |
   | `statut` | `verifier_serveur.sh` : DNS, nginx, HTTPS, certificat, timer, âge de la dernière publication. |

   Sans argument, `kioske.sh` fait tout dans l'ordre ; `--simulation` affiche sans rien lancer.
3. **Vérifier depuis le PC** : `bash deploy/verifier_production.sh` (lecture seule).

**Changer le thème ou la mise en page sans toucher aux articles** : `kioske_update`, puis `bin/kioske publier --simple` sur le serveur.

**Racine web** : `RACINE_WEB` (défaut `/srv/kioske.fr`), demandée une fois par `kioske.sh` et transmise à ses scripts. Elle n'est pas dans `kioske.cfg`. La publication ne copie que les fichiers changés, garde les deux bundles JavaScript précédents (`BUNDLES_GARDES`) et partage un verrou avec le build (`data/build.lock`).

**Timer** : `kioske-veille` lance `deploy/kioske.sh veille` toutes les 30 minutes. L'unité est durcie (`deploy/systemd/kioske-veille.service`) : ne pas l'affaiblir sans le noter dans `TODO.md`. Une sauvegarde quotidienne passe par `kioske-sauvegarde` (`deploy/sauvegarder.sh`, dans `~/kioske-sauvegardes`, les quatre dernières gardées) : projet (sans `build/`, venvs ni `node_modules`), racine web, et une archive système (certificats, nginx avec la table des liens courts, fail2ban, état et fichiers installés du service des liens courts, toutes les unités `kioske-*` et `mastodon-*`, relevées par motif). Restaurer le service des liens courts : `deploy/liens/deployer_liens.sh` d'abord (il crée le compte `kioske-liens`), puis l'archive système.

```bash
systemctl list-timers kioske-veille.timer
journalctl -u kioske-veille.service -n 50
```

### nginx

- HTTPS seul avec HSTS, TLS 1.3, méthodes `GET` et `HEAD` seulement (`POST` pour `/api/lien`). Politique de contenu stricte : scripts, styles et polices viennent du site (`'self'`) ; seules les images peuvent venir d'un autre domaine. Robots d'IA refusés (403). Compression gzip du texte : copies `.gz` écrites par le build (`gzip_static`), à la volée pour le reste. Fichiers à empreinte (`/css/kioske.…css`, `/js/theme.…js`, `/js/kioske.…js`) : cache d'un an.
- **Liste blanche** : nginx ne sert que les adresses produites par le build. Tout le reste répond 404 et s'écrit dans le journal hors-site. **Un nouveau fichier à la racine du site** s'ajoute dans `deploy/kioske-nginx.conf` **et** dans `deploy/deployer_nginx.sh` (le test `NginxAligne` vérifie qu'ils restent alignés).
- **Aucun `add_header` dans un `location`** (il annulerait ceux du `server`) : la durée de cache vient de la table `map $uri $kioske_cache_control`.
- **Débit par adresse IP** : 10 pages par seconde et 100 fichiers par seconde. Deux compteurs de requêtes en cours : `kioske_connexions` (pages, 40) et `kioske_connexions_fichiers` (images, polices, CSS, JS : 200). Une location de fichiers prend toujours le second, sinon une galerie qui charge des images ferait recevoir 429 aux pages.
- Les adresses usuelles de contact et de mentions légales (`/contact`, `/mentions-legales`…) redirigent vers `/menu/dispositions-legales/`. `/l/<code>` redirige vers une liste partagée ; `/api/lien` n'accepte que `POST`.

### fail2ban

Le ban est appliqué par nginx (page « Tu es banni »), sauf pour `kioske-debit`, banni par le pare-feu. La durée double à chaque récidive, jusqu'à un an.

| Jail | Ce qui compte | Seuil | Premier ban |
|---|---|---|---|
| `kioske-scan` | sonde connue : fichier caché, extension étrangère (`.php`, `.env`…), WordPress, dossiers de scanner | 1 | 7 jours |
| `kioske-hors-site` | ligne du journal hors-site | 3 en 10 min | 1 heure |
| `kioske-interdit` | requête illisible, autre méthode que GET/HEAD, envoi de données | 2 en un jour | 7 jours |
| `kioske-debit` | réponse 429 | 60 en 10 min | 1 heure |
| `kioske-useragent` | user-agents de robots connus | 1 | 7 jours |

Les adresses de `ip_partagees` ne sont bannies que par `kioske-debit` ; celles de `ip_jamais_bannies` ne le sont jamais. Pour assouplir une jail : modifier `deploy/fail2ban/kioske.jail.conf`, puis `deploy/kioske.sh fail2ban`.

```bash
sudo fail2ban-client status kioske-scan
sudo fail2ban-client unban <IP>
sudo bash deploy/fail2ban/debannir_jail.sh kioske-debit
```

## Limites

- Un flux injoignable est ignoré avec un message `[flux] …` ; le site est construit sans lui.
- Twitch passe par yt-dlp : une vidéo réservée aux abonné·es ou supprimée est ignorée.
- Certains sites ne fournissent pas d'image ; la carte prend alors la lettre de repli ou son titre.
- La base n'est jamais purgée : sans `articles_par_source`, le site grossit avec le temps.
- Les images d'aperçu ne couvrent que les lettres d'Europe de l'Ouest (police Inter réduite).
- Les plus vus et La semaine demandent le journal d'accès de nginx : ils sont vides sur le PC, sauf avec `outils/conditions_test.py`.

## Licences

**kioske.fr** : GNU General Public License v3 (`LICENSE`).

Articles et vidéos de la veille : leurs auteur·ices et sites respectifs. Polices Russo One (titres, marque, navigation) et Inter (texte courant) : SIL Open Font License (`static/fonts/OFL.txt`, `static/fonts/OFL-Inter.txt`).
