# kioske.fr — 1.5.0

> Spécifications techniques (architecture, données, comportements) : `docs/specifications-techniques.md`.

**Version 1.5.0** (2026-11-19). Changements principaux depuis la 1.2.0 :

- **Menu** (`/menu/`, ex-« Ressources ») : documents Markdown, sommaire, Paramètres, mises à jour du site, dispositions légales ; une adresse par document, Markdown avec sous-puces, images centrées et légendées, espaces conservés.
- **Accueil** : galerie « Les plus vus des 7 derniers jours » (classement d'après les cartes ouvertes, sans suivi) et « Les derniers articles » (tirage au hasard sur les 6 dernières heures, au plus 3 articles par source ; un flux arrivé d'un coup ne remplit plus la galerie) ; réglages par défaut dans `kioske.cfg` ; recherche en direct.
- **Charger des favoris** : un fichier de sauvegarde, ou un lien partagé à coller (adresse longue `#liste=…` ou adresse courte `/l/…` du même site). Un autre lien est refusé.
- **Favoris** : animation du ♡ à l'ajout ; étiquettes (sur les cartes et les articles), filtres par étiquette et par média, tri, sauvegarde avec les étiquettes, **partage par lien** (bouton « Partager », valable 30 jours : la liste est dans l'adresse après le `#`, rien n'est envoyé au site ; le destinataire choisit les favoris à ajouter aux siens, avec ou sans leurs étiquettes ; pour un article du site, le titre et l'adresse viennent de l'index ; le lien envoyé est toujours l'adresse courte `/l/…`, sans limite de longueur ; une liste reçue en fichier `liste-partagee` s'ouvre toujours avec « Charger des favoris »).
- **Paramètres** : bouton « Tout remettre par défaut » (les favoris sont gardés).
- **PWA** : raccourcis de l'app installée, page hors connexion.
- **Cartes de partage** : police du site, image de l'article, version 3.
- **Sécurité et serveur** : bundle JavaScript sans script en ligne, CSP stricte, jails fail2ban assouplies (adresses partagées, bans plus courts), noms de comptes retirés des fichiers suivis.

Le détail jour par jour est dans `CHANGELOG.md`.

Le **KiosKe** : une veille automatique des médias indépendants, des luttes et des voix LGBTQIA+.
Pages HTML statiques (HTML5, CSS, JavaScript sans dépendance) générées toutes les 30 minutes sur le serveur
à partir de flux RSS et de chaînes Twitch. Une page d'accueil + une page par catégorie + une page par article
(plus de mille pages). Les images des articles sont chargées depuis le site d'origine de chaque source (l'adresse de l'image,
sans copie chez nous) ; les cartes de partage sont composées et stockées sur le site. Pas de publicité. Le JavaScript sert à la navigation (panneaux, cartes, recherche, favoris) ; sans
lui, les pages statiques d'articles et de catégories restent lisibles par leurs liens.

**Langue** : le site et le projet sont en français — pages (`lang="fr"`), flux RSS, code, commentaires
et documentation.

**Mots-clés** : kioske, veille, médias indépendants, LGBTQIA+, RSS, Twitch, informatique libre.


Projet autonome depuis le 2026-11-11, réorganisé depuis : code dans le paquet `kioske/`, site généré dans `build/`, réglages dans `kioske.cfg`. Voir l'historique git pour les modifications détaillées.

<p align="center"><img src="docs/img/kioske-accueil.png" width="640" alt="Page d'accueil, thème par défaut : titre, recherche, et étiquettes des sources rangées par catégorie"></p>

Les réglages (thèmes, mode sobre, taille des cartes des galeries de 90 à 130 % (100 % : 161 px de large sur ordinateur), galeries de l'accueil, galeries par catégorie, personnalisation des flux, installation, flux RSS) sont dans la page Paramètres, à l'intérieur du Menu (`/menu/parametres/`). La page est découpée en menus dépliants (`<details>` dans `menu/Parametres.md`) : Thème (ouvert), Affichage (avec les galeries), Flux, Installation, Notifications, Réinitialiser. Un bouton dont l'option est active (`aria-pressed="true"`) prend la couleur de survol, comme le thème choisi (règle dans `kioske/style_default.css`). Discord, Mastodon, le code de conduite et les dispositions légales sont aussi dans le Menu, accessible par le bouton Menu de la barre.

<p align="center"><img src="docs/img/kioske-parametres.png" width="640" alt="Page Paramètres : choix du thème, puis les sections Affichage, Flux, Installation, Notifications, Historique et Réinitialiser"></p>

Cliquer sur une étiquette ouvre le panneau de la source, avec une carte par article. Cliquer sur une
carte ouvre l'article par-dessus la page, au format « carte à jouer » (texte du flux, lien vers l'original).

Chaque panneau de source ou de catégorie a le même bandeau que « Mes favoris ». **Sélectionner** choisit des
articles du panneau (un clic sur une carte) ; « Appliquer une étiquette » ou « Retirer une étiquette » agit sur
ceux-là (un article sans favori en reçoit un, avec son lien d'origine). **+ Créer une étiquette**, **Trier**
(date de l'article ou par média) et **Média** (filtre sur les médias du panneau) sont sur le bandeau. Ranger et
Modifier une étiquette renvoient à la page « Mes favoris ». Télécharger, Charger et Effacer forment un groupe
aligné à droite, qui renvoie aussi à « Mes favoris ». Dans « Mes favoris », un curseur du bandeau règle la taille des cartes de 80 % à 120 %. Le menu « Cartes par page » montre 20 (par défaut), 50 ou 100 favoris par page, avec « ← Page précédente » et « Page suivante → » sous la grille ; changer le tri, un filtre ou la recherche ramène à la page 1, et « Tout sélectionner » choisit les favoris de toutes les pages.
Fermer le panneau arrête la sélection en cours. Un article sans image (ni aperçu, ni flux) prend la carte générée « carte Pokémon » comme image, dans les panneaux, la recherche, les galeries et les catégories. Bordure et reflet « shiny » : seulement sur les articles en favori (partout : cartes, galeries, panneaux). Sur grand écran, les panneaux affichent 4 cartes par rangée (`.categorie-panneau > .grille`, `kioske/style_default.css`).

<p align="center"><img src="docs/img/kioske-cartes.png" width="640" alt="Fenêtre d'une source : une carte par article, avec image, date, titre et extrait"></p>

Sur téléphone, la mise en page s'adapte, et chaque thème a ses couleurs.

### Aperçu : effet shiny

Seuls les articles en favori (cartes des favoris, cartes des panneaux, vignettes des galeries) ont un **effet shiny**, et la carte ouverte aussi ; les autres cartes n'ont pas de bordure colorée : un halo aux couleurs du thème, une bordure en dégradé qui tourne et un reflet qui balaie la carte en continu (4 s). Il est défini dans `kioske/style_favoris.css`, et il se coupe avec « réduire les animations ».

<p align="center"><img src="docs/img/kioske-shiny.svg" width="640" alt="Deux cartes au halo bleu et rose, avec une bordure en dégradé et un reflet diagonal : une carte de favori et une vignette de galerie"></p>

L'image est une capture figée : l'animation se voit dans la page.

## Sommaire

1. [Structure](#structure)
2. [Réglages : `kioske.cfg`](#réglages--kioskecfg)
3. [Tests](#tests)
4. [Construire et publier](#construire-et-publier)
5. [Sources de la veille](#sources-de-la-veille)
6. [La page](#la-page)
7. [Données, caches et images](#données-caches-et-images)
8. [Déploiement sur le serveur](#déploiement-sur-le-serveur)
9. [Référencement](#référencement)
10. [PWA (Progressive Web App)](#pwa-progressive-web-app)
11. [Limites](#limites)
12. [Licences](#licences)

## Structure

| Fichier / dossier | Rôle |
| --- | --- |
| `kioske.cfg` | **Tous les réglages** : domaine, thèmes, veille, serveur. Lu par Python et par les scripts bash. |
| `menu/` | **Les documents de la page Menu**, en Markdown (`.md`). Un dossier = une catégorie, un sous-dossier = une sous-catégorie. Écrit à la main, suivi par git. Voir « Page Menu ». |
| `sources/` | Ce que la veille suit : `RSS_feeds.txt`, `Twitch_feeds.txt`, `flux_corrige_main.txt`, et `francaises.txt` (sources françaises, prioritaires dans les galeries). Écrits à la main. |
| `static/` | Fichiers publiés tels quels : `404.html` (page d'erreur, servie par nginx pour toute adresse inexistante), `hors-ligne.html` (page du service worker sans réseau), `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, `preview.png`, `fonts/` (Russo One pour les titres et la navigation, Inter pour le texte courant ; chemins absolus `/fonts/…` dans les CSS, pour que les pages d'article et de catégorie les trouvent), `theme.js` (thème choisi par le visiteur, pluie matricielle et mode sobre, sur toutes les pages), `style_sobre.css` (feuille du mode sobre, chargée seulement quand il est activé), `sw.js` et `manifest.json` (PWA), icônes `icon-*.png`. |
| `kioske/` | Le code (paquet Python), la feuille de style `style.css`, les squelettes HTML des pages (`gabarits/`) et leur JavaScript (`js/`). Voir ci-dessous. |
| `tests/` | Tests du site, lancés sur le PC par `bash tests/lancer.sh` (voir « Tests »). |
| `outils/` | Outils locaux, jamais envoyés au serveur. `kioske_gui.py` : application graphique en onglets (tkinter, bibliothèque standard). Lancement : `venv_blog/bin/python outils/kioske_gui.py` (l'ancienne commande `outils/parametres_gui.py` ouvre la même application). Onglet **Réglages** (`parametres_gui.py`, logique dans `cfg_editeur.py`) : `kioske.cfg` par section (site, veille, serveur, panneaux, thèmes ; les `[mythique.<nom>]` se règlent dans le fichier), commentaires du fichier conservés, copie `kioske.cfg.bak` avant chaque enregistrement. Onglet **Éditos** (`editos_gui.py`, logique dans `edito_editeur.py`) : liste des éditos de `menu/Éditos/` (le plus récent en haut), titre, date `jj/mm/aaaa`, description, nom du fichier (`27nov26.md` proposé) et texte Markdown ; barre d'outils Markdown au-dessus du texte et mêmes balises au clic droit (titres 2 et 3, gras `Ctrl+B`, italique `Ctrl+I`, code, lien `Ctrl+K`, image depuis un fichier, copiée dans `menu/Éditos/img/` avec le lien `img/<nom>`, ou depuis une adresse web, listes à puces et numérotées, citation, bloc de code, tableau, séparateur ; le clic droit ajoute couper, copier, coller, annuler, rétablir) ; bouton « Aperçu » (`F5`, `edito_apercu.py`) : la page telle que le build l'écrira (rendu de `kioske/menu.py`, gabarit et styles du site), écrite dans le dossier temporaire du système (`kioske-apercu/apercu-edito.html`) et ouverte dans le navigateur par défaut, sans le JavaScript du site ; si `kioske` ne s'importe pas, rendu Markdown simple. Le bloc de tête est écrit avec les clés du build (`titre`, `date`, `description` ; l'ancienne clé `title`, ignorée par le build, est relue puis réécrite en `titre`) ; copie `<nom>.md.bak` avant de modifier un édito. Rien n'est écrit avant « Enregistrer » ; en quittant, l'application prévient s'il reste des modifications. Logique testée par `tests/test_python.py` (`EditeurCfg`, `EditeurEditos`). `ban.sh` (à copier sur le serveur et lancer là-bas) : bannit par la jail `kioske-scan` les IP qui dépassent `SEUIL` réponses 404 dans le journal nginx (100 par défaut ; `SEUIL=50 bash outils/ban.sh --simulation` pour lister sans bannir). `analyse_robots.sh` (à copier sur le serveur et lancer là-bas) : analyse en lecture seule le journal nginx, tous fichiers `.gz` compris, et liste les adresses qui demandent des pages sans jamais charger une ressource du site (`theme.js`, CSS, polices, images, JS). Répartition par nombre de pages ; `SEUIL` (3 par défaut), `MAX` (50), `IP_EXCLUES` (adresses à ignorer). N'écrit rien et ne bannit rien : indice à vérifier à la main. `abonnes_rss.sh` (à copier sur le serveur et lancer là-bas, lecture seule ; `bash abonnes_rss.sh [jours]`, 7 par défaut) : abonné·es aux flux RSS du site d'après le journal nginx : le plus grand « N subscribers » annoncé par chaque service (Feedly, Inoreader, NewsBlur…) et par flux, et pour les autres lecteurs une adresse IP distincte ≈ une personne ; robots écartés, aucune adresse affichée ; `JOURNAL=…` pour lire un autre fichier. `conditions_test.py` (PC seulement) : voir « Conditions de test ». |
| `bin/` | Points d'entrée : `build_site.py`, `publier_public.py`. Quelques lignes chacun. |
| `deploy/` | Scripts du serveur : `kioske.sh` (point d'entrée), `installer_serveur.sh`, `deployer_nginx.sh`, `verifier_serveur.sh`, `lib_config.sh`, `systemd/`, `fail2ban/`, `sauvegarder.sh` (sauvegarde quotidienne dans `~/kioske-sauvegardes` : projet sans `build/`, venv ni `tests/node_modules`, racine web, certificats et configuration ; un `tar` qui signale seulement un fichier modifié pendant la lecture garde l'archive, un vrai échec supprime le dossier daté incomplet). |
| `data/` | `historique.db`, `cache/`, `build.lock` ; `semaines/` (La semaine du KiosKe, une semaine figée par fichier, jamais effacée), `tops-du-jour.json` (n° 1 du top de chaque jour, 21 jours), `sources-connues.json` (date d'arrivée de chaque source) ; `conditions-test/` (faux journal et données de `outils/conditions_test.py`, PC seulement). Locaux, jamais publiés. |
| `build/` | **Le site généré**, complet : `index.html` (page d'entrée, `/`), `site/index.html` (le KiosKe, `/site/`), `rss.html` (découverte des flux RSS), `articles/{id}-{slug}/index.html` (une page par article), `categories/{slug}/index.html` (une page par catégorie), `articles-index.json` (index de tous les articles : recherche et favoris), `donnees-accueil.json` (articles des panneaux de l'accueil, rangés par source ; les catégories et panneaux n'y sont que des références `[rang de la source, rang de l'article]`, remplacées par les articles au chargement (`categoriesDepuisReferences`) ; téléchargé au premier panneau ouvert, pas avec la page), `rss.xml` (flux général), `rss-semaine.xml` et `rss-editos.xml` (La semaine du KiosKe, les éditos), `nouveautes.json` (arrivées de la semaine pour « Depuis ta visite »), `top-jour.json` (top du jour, types et noms des mythiques, carte de l'article du jour), `menu/semaine/` (pages de La semaine), `img/previews/` (cartes de partage ; les images des articles restent chez leur source), copie de `static/`, CSS des thèmes (copiés depuis `kioske/`), `robots.txt`, `sitemap.xml`. Hors git, jamais édité à la main. Sur le serveur, il est reconstruit toutes les 30 minutes par le timer (`deploy/kioske.sh veille`) et copié dans la racine web ; le build du PC sert aux tests et n'est jamais envoyé. |
| `requirements.txt` | Dépendances Python (`feedparser`, `yt-dlp`, `legacy-cgi`). |
| `apercu/preview.svg` | Source de `static/preview.png` (image de partage social) : générer avec `rsvg-convert -w 1200 -h 630 apercu/preview.svg -o static/preview.png`. |
| `docs/img/` | Captures de ce README. |
| `docs/specifications-techniques.md` | Spécifications techniques (architecture, données, comportements). |
| `docs/documentation/`, `docs/kioske-documentation.pdf` | Documentation technique en PDF (16 chapitres, 7 schémas) et sa source : `documentation.md` (Markdown, tableaux ; repères `{{nb_modules}}`, `{{nb_tests_js}}`… remplacés par les chiffres du dépôt), `style.css` (mise en page A4), `figures/*.dot` (schémas Graphviz). Le schéma des imports entre modules est tiré du code à chaque fois. PDF refait par `venv_blog/bin/python outils/documentation_pdf.py` (demande `dot` et `weasyprint` sur le système ; `--html <dossier>` garde la page et les schémas). |

Le paquet `kioske/` :

| Module | Rôle |
| --- | --- |
| `config.py` | Chemins du projet et valeurs de `kioske.cfg`. Aucun autre module n'écrit de chemin en dur. |
| `sources.py` | Lecture des fichiers de `sources/` (flux, chaînes, réglages locaux, catégories). |
| `flux.py`, `twitch.py`, `apercus.py`, `reseau.py` | Récupération : flux RSS, vidéos Twitch (yt-dlp), aperçus Open Graph. Un flux qui répond 429 met son site en pause (`charger_flux`, voir « Données, caches et images »). |
| `images.py` | Adresses des images (https, telles quelles), et téléchargement en mémoire pour composer les cartes de partage. |
| `historique.py` | Base SQLite de tout ce qui a été récupéré. |
| `mythiques.py` | Types de mythiques : lit les sections `[mythique.<nom>]` de `kioske.cfg`, cherche les mots-clés dans chaque article (type écrit dans `top-jour.json`) et produit le CSS de leurs couleurs (ajouté à `CSS_FAVORIS`). Clé facultative `libelle` : nom affiché du type (groupes de « Mon KiosKe », `libelles_types`). |
| `semaine.py` | La semaine du KiosKe : notes prises à chaque build (n° 1 du top du jour, sources arrivées), semaine figée le vendredi 8 h dans `data/semaines/`, pages `build/menu/semaine/` et flux `rss-semaine.xml`, `rss-editos.xml`. |
| `themes.py`, `style_default.css`, `style_<thème>.css` | Thèmes et CSS. `themes.py` lit les thèmes de `kioske.cfg` et prépare ce que chaque page reprend (attributs de `<html>`, liste des thèmes pour `static/theme.js`, boutons de choix). `style_default.css` est la base de tout le CSS du site, inséré dans chaque page. Chaque autre thème est une surcouche (`style_<thème>.css`), chargée après la base. Les quatre thèmes néon ne contiennent que leurs couleurs et leur drapeau, et commencent par `@import url("style_neon_commun.css");` : la partie commune (variables, néons de la barre, des titres et des panneaux) est écrite une seule fois. Le build remplace cet `@import` par le contenu de la feuille commune (`themes.lire_css_theme`) et écrit chaque surcouche d'un seul tenant dans `build/` (pas de requête de plus ; `style_neon_commun.css` n'est jamais servie seule). Les variables de thème, et les fonds et textes fixes communs à tous les thèmes (`--fond-sombre`, `--fond-sombre-relief`, `--fond-bouton`, `--texte-sur-couleur`, `--violet-favoris`), sont définies en tête de `style_default.css`.|
| `style_favoris.css` | Halo et reflet des cartes de favoris (classe `carte-favori`) des vignettes de la grande galerie (section `galerie-principale`) et de la carte d'article ouverte (`.carte-ouverte .panel-article`). Fichier partagé : `rendu.py` l'ajoute à la page d'accueil seule, tous thèmes confondus. Couleurs prises dans les variables du thème ; animation coupée pour « réduire les animations », effets retirés en contraste renforcé. |
| `rendu.py`, `rss.py`, `texte.py` | Contenu de la page d'accueil et de `rss.html` (étiquettes, galeries, données ; le squelette est dans `gabarits/` ; toutes les galeries partagent `_html_carte` pour une carte et `_html_galerie` pour le cadre à flèches), flux RSS produits, outils de texte (slugs, IDs, échappement HTML). |
| `menu.py` | Page Menu : lit `menu/`, rend le Markdown (bibliothèque `markdown`), écrit `build/menu/` : `index.html` (liste et sommaire) et une page par document. Le sommaire est du HTML rendu au build (`sommaire_html()`). |
| `rendu_statique.py` | Contenu des pages statiques d'articles et de catégories (image, navigation, cartes ; le squelette est dans `gabarits/`). Aucun CSS (il est dans `style.css`) ni JavaScript (il est dans `js/`). |
| `gabarits.py`, `gabarits/` | Squelettes des pages : `accueil.html`, `article.html`, `categorie.html`, `rss.html`, et `robots.txt` (le texte, rempli par `texte_robots()` avec la liste des moteurs et l'adresse du site). `${nom}` marque l'endroit d'une valeur ; ni boucle ni condition dans un gabarit. `gabarits.py` fournit `remplir("page.html", nom=valeur, …)` : une valeur manquante arrête le build, et le texte est échappé par Python (`esc()`) avant d'être passé. Un vrai signe dollar s'écrit `$$`. Pour modifier le HTML fixe d'une page, éditer son gabarit ; pour y ajouter une valeur, écrire `${nom}` dans le gabarit et passer `nom=…` dans l'appel `remplir()` de `rendu.py` ou `rendu_statique.py`. |
| `gabarits/menu.html`, `gabarits/texte.html`, `gabarits/partiels/`, `style_menu.css` | Pages statiques : `menu.html` (index et documents, un seul gabarit), `texte.html` (code de conduite). `partiels/` : en-tête commun (`tete_page.html`), barre du haut et panneaux communs (`barre_haut.html`, `panneaux_communs.html`), remplis par `barre_et_panneaux()` et `valeurs_barre()` (`rendu.py`). `style_menu.css` : sommaire, document, menu ≡ sur petit écran. |
| `javascript.py`, `js/` | Tout le JavaScript écrit dans les pages. `js/` : un fichier par rôle — `accueil_personnalisation.js` (masquages de l'accueil : `appliquerMasquesAccueil()`, appelée par `flux_personnalise.js`), `accueil_*.js` (l'accueil, découpé en sept fichiers concaténés dans cet ordre : `accueil_historique` panneaux et adresse, `accueil_clavier`, `accueil_cartes`, `accueil_panneaux`, `accueil_recherche`, `accueil_adresse`, `accueil_favoris` ; la liste est dans `javascript.py`), `notifications.js` (cloche et notifications des flux personnalisés, désactivées par défaut ; elles arrivent pendant que le site est ouvert ; aujourd'hui seuls les **nouveaux flux** notifient (`notifierNouvellesSources()`) ; si « Me prévenir des changements du site » est activé, les nouveaux points de la page Mise à jour et les nouveaux documents de Menu notifient aussi (`verifierMisesAJour()`, `verifierMenu()`) ; les notifications d'**articles** sont en pause (`NOTIF_ARTICLES = false`, code gardé pour plus tard) ; la cloche est toujours visible ; point rouge en haut à droite tant qu'une notification est non lue ; les notifications restent dans la liste « Mes notifications » jusqu'à « Tout effacer » (qui n'efface que les notifications) ; la page Mise à jour est relue (`/menu/mise-a-jours/`) : un nouveau point déclenche une notification « Mise à jour du site »), `rafraichissement.js` (l'accueil se recharge seul quand une nouvelle version est publiée, sauf si un panneau est ouvert), `favoris.js` (♡ et favoris enregistrés dans le navigateur, sur toutes les pages qui montrent un article ; `donneesArticle` lit l'article affiché, pour un favori comme pour l'historique), `historique.js` (historique des lectures : « Lire sur … » noté si l'interrupteur est activé, onglet « Lus » de Mes favoris ; onglets de Mes favoris, `ONGLETS_FAVORIS`), `nouveautes.js` (date de visite, galerie « Depuis ta visite », points des sources, bandeau « Reprendre où tu en étais »), `collection.js` (onglet « Collection » de Mes favoris, « L'article du jour » sur l'accueil), `etiquettes.js` (étiquettes des favoris : stockage, saisie et menu des étiquettes existantes, bouton 🏷 des cartes d'article), `partage.js` (bouton 📤), `galerie.js` (flèches des galeries), `carte_ouverte.js` (carte d'article par-dessus la page), `retour_app.js` (bouton précédent dans l'app installée), `installation_pwa.js`, `donnees_accueil.js` (lit le JSON de la page : métadonnées des sources ; `chargerDonneesAccueil()` et `avecDonneesAccueil()` téléchargent `/donnees-accueil.json` au premier panneau ouvert, `window.sourcesData`/`window.categoriesData` valent `null` d'ici là), `service_worker.js`, `page_article.js`, `page_categorie.js`, `page_rss.js`. `javascript.py` les lit (constantes `JS_…`) et fournit `json_pour_page()` pour les données. Pour ajouter un script : créer le fichier dans `js/`, ajouter sa constante dans `javascript.py` et l'inscrire dans `ORDRE_BUNDLE`. Tout le JavaScript des pages est dans un seul bundle, `build/js/kioske.<empreinte>.js`, chargé en `defer` par chaque page ; les pages n'ont plus de script en ligne. |
| `verrou.py` | Un seul build ou une seule publication à la fois. |
| `construction.py`, `publication.py` | Le build (`build/`) et la copie vers la racine web. `construction.py` regroupe ses écritures dans quelques outils : `ecrire_fichier` (de `menu.py`, partagé par tout le build : fichier temporaire puis renommage, pour que nginx ne serve jamais un fichier à moitié écrit), `ecrire_si_change` (la date d'un fichier inchangé ne bouge pas), `ecrire_flux` (un flux RSS du site, retiré plutôt qu'écrit vide). |

**Conventions de code (Python et JavaScript)** : du code lisible avant du code court (noms en français et parlants, pas de variable d'une lettre hors index de boucle, une fonction = un rôle) ; chaque choix qui ne se devine pas à la lecture est commenté : *pourquoi* ce choix, et ce qui casserait sans lui (incident d'origine, limite de nginx ou d'un navigateur, ordre imposé entre deux étapes). Un commentaire qui répète le code n'a pas sa place. En JavaScript, tous les fichiers de `kioske/js/` forment un seul script (le bundle) : chaque fonction et variable de haut niveau est visible des autres fichiers, il faut donc chercher ses usages (`grep -rw nom kioske/js static tests`) avant de la renommer.

**Conventions CSS** : pas de `transition: all` ; les boutons et liens prennent `transition: var(--transition-survol)` (`kioske/style_default.css`, `:root` : couleurs, contour, lueur, filtre, opacité, mouvement), une transition propre s'écrit propriété par propriété. `!important` seulement quand rien d'autre ne peut garantir le résultat, avec un commentaire qui dit pourquoi : `[hidden]`, la porte sans JavaScript (`style_porte.css`), le curseur d'attente du chargement, la réduction des animations et le mode sobre. Ailleurs, régler la priorité par le sélecteur ou par l'ordre des règles (une règle de petit écran s'écrit après la règle de base qu'elle remplace). Une couleur fixe répétée devient une variable nommée par son rôle, en tête de `style_default.css` (`--fond-sombre`, `--fond-sombre-relief`, `--fond-bouton`, `--texte-sur-couleur`, `--violet-favoris`) ; une valeur unique (ciel étoilé, pluie, texte blanc d'une carte) reste écrite en clair.

## Réglages : `kioske.cfg`

Format INI, commenté dans le fichier. Une valeur manquante ou invalide arrête le build avec un message.

| Section | Clés |
| --- | --- |
| `[site]` | `domaine`, `nom`, `theme` (thème par défaut), `taille_defaut` (zoom de l'accueil en %, min 75, max 125, défaut 90 ; réglage du site, pas des visiteurs), `largeur_carte_ouverte` (largeur max du panneau article, ex: `min(600px, 85vw)`), `hauteur_carte_ouverte` (zoom de la hauteur des cartes, min 75, max 125, défaut 115), `bordure_panneau_epaisseur` (défaut 8), `espacement_panneau_vertical` (défaut `2.4rem`), `espacement_panneau_horizontal` (marge intérieure gauche et droite des panneaux, défaut `0.5rem`), `galerie_panneau` (1 = galeries des blocs de l'accueil, 0 = masquer ; les panneaux ouverts n'ont jamais de galerie, défaut 1). |
| `[site]` (suite) | `priorite_francais_heures` : avance accordée aux articles des sources françaises dans les galeries, en heures (défaut 6 ; 0 = tri par date seul). `grande_galerie_fenetre_heures` : fenêtre du tirage au hasard de « Les derniers articles », en heures (défaut 6). `grande_galerie_par_source` : nombre maximal d'articles d'une même source dans ce tirage (défaut 3). |
| `[panneaux]` | `ordre` : noms des panneaux (comme dans `sources/RSS_feeds.txt`), séparés par des virgules ; ils passent en tête, les autres gardent leur ordre à la suite. Vide = ordre actuel. Un nom inconnu est signalé au build et ignoré. |
| `[veille]` | `articles_flux_rss` (100), `videos_par_chaine` (15), `articles_par_source` (0 = tous), `delai_nouvel_essai_heures` (24), `pause_429_minutes` (60, facultatif), `pause_429_max_heures` (24, facultatif). |
| `[serveur]` | `ip_jamais_bannies` (adresses que fail2ban ne bannit jamais : serveur et réseau local), `intervalle_timer` (`30min`). La racine web et l'IP publique ne sont plus dans ce fichier : elles sont demandées au terminal par les scripts de `deploy/`. |
| `[mythiques]` | Couleurs d'une mythique sans type : `coeur`, `halo`, `bordure` (rouge : `#ff1a1a`, `#ff6666`). Obligatoire : le build s'arrête si elle manque. |
| `[mythique.<nom>]` | Un type de mythique par section, dans l'ordre de priorité : `mots` (virgules ; au début d'un mot, ou mot entier entre guillemets, sans majuscules ni accents), `coeur` et `halo` (`#rrggbb`), `bordure` (couleurs `#rrggbb` d'un drapeau, sans répéter la première : la boucle se ferme d'elle-même ; facultative, sinon cœur, blanc, halo, blanc ; tous les types livrés en ont une), `sites` facultative (nom de source tel qu'il s'affiche, comme `paint`, domaine comme `paint.fr`, sous-domaines compris, ou début d'adresse : l'article de ces sites prend le type, avant tout mot-clé ; au moins `mots` ou `sites`). Types : `palestine`, `trans`, `lgbtqia`, `feminisme`. Non modifiables dans l'application `outils/kioske_gui.py` : éditer le fichier. |
| `[theme.<nom>]` | `nom`, `fond` (`noir`, seul fond disponible), `pluie` (`oui` ou `non`), `opacite_panneau` (0 à 100, en %), `css` (fichier CSS optionnel, défaut `style.css`). |

Thèmes disponibles : `default` (Défaut, sans pluie), `neon_bi` (Néon bi : cœur rose, halo bleu, bande du drapeau bisexuel), `trans` (Néon trans), `palestine` (Palestine : cœur vert, halo rouge, bande du drapeau palestinien) et `lgbtqia` (LGBTQIA+ : cœur orange, halo violet, bande du drapeau progressiste, Progress Pride). Les thèmes néon ont la pluie matricielle et un fond noir. Ajouter une section `[theme.<nom>]` ajoute un bouton de choix sur la page. Les thèmes Néon rouge (`red_neon`) et Néon blanc (`white_neon`) ont été retirés le 2026-11-28 ; Néon prune (`prune_neon`) est devenu Néon bi (`neon_bi`) le même jour.

### Ajouter un thème

1. **La feuille de style** : `kioske/style_<nom>.css`. Le plus simple est de copier `kioske/style_palestine.css` (ou `style_lgbtqia.css`) : elle commence par `@import url("style_neon_commun.css");` (la partie commune des thèmes néon, à ne pas recopier), puis donne ses couleurs. Tout le thème dépend de deux couleurs, `--neon-coeur` (texte, titres, néons) et `--neon-halo` (halo, bordures, favoris), avec leur version `--neon-coeur-rgb` / `--neon-halo-rgb` (mêmes couleurs en `r, g, b`). La variable `--drapeau` donne la bande sous la barre du haut et au-dessus du pied de page (dégradé à arrêts nets, comme dans ces deux fichiers). La feuille ne contient que ce qui est propre au thème : une retouche commune aux thèmes néon va dans `style_neon_commun.css`. Choisir des couleurs assez claires pour rester lisibles sur le fond noir (le vert et le violet des drapeaux sont éclaircis pour cette raison).
2. **La section** `[theme.<nom>]` dans `kioske.cfg` : `nom` (texte du bouton), `fond = noir`, `pluie = oui` ou `non`, `opacite_panneau` (0 à 100), `css = /style_<nom>.css`, et pour la pluie `pluie_tete`, `pluie_haut`, `pluie_moyen`, `pluie_bas` (`#rrggbb`, du haut de la colonne vers le bas). Le nom de la section donne l'identifiant (lettres, chiffres, `_`) : il est gardé dans le navigateur du visiteur (`kioske-theme`).
3. **Rien à faire côté nginx** : la règle `location ~ ^/style[A-Za-z0-9_-]*\.css$` sert toutes les feuilles de thème (`deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh`). Le build copie la feuille dans `build/` et le service worker change de version tout seul.
4. **Les tests** : un build (`bin/kioske simple`), puis recopier `build/style_<nom>.css` dans `tests/fixtures/` (voir `tests/fixtures/README.md`), puis `node tests/test_styles.js --mettre-a-jour` et `bash tests/lancer.sh`. Les captures de `tests/visuel.spec.js` prennent tous les `build/style_*.css` : les créer avec `--update-snapshots` pour le nouveau thème.
5. **Mettre en ligne** : `kioske_update`, puis le timer (ou `deploy/kioske.sh veille`) sur le serveur.

### Supprimer un thème

1. Retirer sa section `[theme.<nom>]` de `kioske.cfg`. Si c'est le thème par défaut (`theme` dans `[site]`), en choisir un autre : le build s'arrête sinon.
2. Supprimer `kioske/style_<nom>.css` et chercher son identifiant dans `kioske/` (`grep -rn <nom> kioske`) : une règle propre au thème dans `style_default.css` (`html[data-theme="<nom>"]…`) part avec lui.
3. Tests : supprimer `tests/fixtures/style_<nom>.css` et les captures `tests/captures/<nom>-*.png`, retirer `build/style_<nom>.css` (le build ne l'efface pas), remplacer le thème dans `tests/test_python.py` s'il y sert d'exemple, puis `node tests/test_styles.js --mettre-a-jour` et `bash tests/lancer.sh`.
4. Sur le serveur, la publication ne purge pas la racine du site : l'ancienne feuille y reste (sans danger). On peut la retirer à la main (`rm <racine web>/style_<nom>.css`).
5. Un visiteur qui avait choisi ce thème retombe sur le thème par défaut (`static/theme.js` ignore un thème inconnu).

**Renommer un thème** (ou le remplacer) : comme une suppression suivie d'un ajout, plus une entrée `ancien: 'nouveau'` dans `THEMES_RENOMMES` (`static/theme.js`) : le choix gardé dans le navigateur passe au nouveau nom au lieu de retomber sur le thème par défaut. Exemple : `prune_neon: 'neon_bi'`. Les captures de Playwright remplacent `_` par `-` dans les noms de fichiers (`neon-bi-…png`).

Les scripts bash lisent les mêmes valeurs avec `cfg <section> <clé>` (`deploy/lib_config.sh`).
Après un changement de `intervalle_timer` ou de la racine web (`RACINE_WEB`), relancer `deploy/installer_serveur.sh`.

## Tests

Les tests se lancent sur le PC, jamais sur le serveur :

```bash
cd tests && npm install      # une seule fois : installe jsdom dans tests/node_modules/ (hors git)
bash tests/lancer.sh         # depuis la racine du projet : tout
bash tests/lancer.sh --sans-build   # garde le build/ déjà là
```

**Captures d'écran (Playwright)**, à lancer à la main, pas par `lancer.sh` : elles ouvrent un vrai navigateur.

```bash
python3 -m http.server 8000 -d build     # dans un terminal, depuis la racine
cd tests && npm run visuel:maj          # après une modification voulue : réécrit les captures de référence (tests/captures/)
npm run visuel                           # ensuite : compare à la référence, écart = échec
node captures_readme.js                  # captures du README (docs/img/ : accueil, Paramètres, panneau d'une source)
```

Navigateur : le Chromium du système (`/usr/bin/chromium`, paquet « chromium »), pris d'office par `playwright.config.js` et `captures_readme.js` (`KIOSKE_CHROMIUM=<chemin>` pour en choisir un autre). Sans lui seulement : `npx playwright install chromium`.

`visuel.spec.js` : 6 pages (accueil, article, catégorie, Menu, Paramètres, code de conduite) et le panneau d'une catégorie ouvert, × 5 thèmes × 3 largeurs (320, 768, 1100 px) : 105 captures. La pluie est masquée (aléatoire), les images des sources remplacées par une image fixe. Une capture qu'aucun test ne produit plus (page ou état retirés) se supprime à la main de `tests/captures/`.

`lancer.sh` vérifie la syntaxe des fichiers JavaScript, lance les tests Python (`tests/test_python.py`,
`unittest`, sans dépendance), reconstruit le site sans réseau (`bin/build_site.py --simple`), puis joue les
parcours des visiteurs dans jsdom, sans navigateur, sur les pages de `build/` :

| Fichier | Ce qu'il vérifie |
|---|---|
| `test_python.py` | Gabarits (valeur manquante, valeur insérée telle quelle), JSON des données, galerie des blocs, chaque fichier de `js/` utilisé, Menu (front matter, arborescence, sommaire, pages statiques), code de conduite, ordre du menu (`[menu] ordre`). `PausesDes429` : pause d'un site après un 429 (Retry-After, fichier des pauses). `TypesDeMythiques` : mots-clés (accents, mot entier entre guillemets, priorité), sites (nom de source, domaine, sous-domaine, adresse du flux, priorité sur les mots), couleurs et bordure validées, CSS produit. `DocumentationPdf` : chiffres tirés du dépôt, repère inconnu refusé, imports tirés du code, source cohérente (repères et figures), remarques du 23/11 appliquées. |
| `test_styles.js` | Non-régression des styles : style calculé de chaque élément de l'accueil et d'un article (figés dans `tests/fixtures/`, voir son README), dans tous les thèmes, comparé à `tests/reference/styles.json`. Après une modification voulue : `node tests/test_styles.js --mettre-a-jour`. Ne voit ni les cartes créées par JavaScript, ni `:hover`, ni les largeurs d'écran. |
| `test_partage_menu.js` | Bouton 📤 des pages du Menu : partage de l'adresse (sans paramètre) et du titre de la page. |
| `test_accueil_personnalisation.js` | Accueil : catégorie et panneau masqués, titre conservé, galerie choisie gardée ; bouton 👁 des titres. |
| `test_mythiques.js` | Top du jour : bouton « Récupérer » sur les galeries et les listes, sur la page d'article et la carte ouverte (pleine largeur, au-dessus du lien « Lire sur … »), dans « Mes favoris », carte mythique après récupération, une seule fois par article (même après retrait du favori), sauvegarde des récupérés, identifiants invalides écartés, fête et bouton qui disparaît après l'animation. Types de mythiques : `data-mythique` sur la carte mythique, et le jour même sur l'enveloppe du top non récupéré (passe à la carte après récupération), nom invalide écarté, ancien format de `top-jour.json` (liste) encore lu, cartes de « Mes favoris ». |
| `test_top_jour.py` | Comptage du top du jour depuis minuit (heure de Paris), classement du plus lu (le top ne passe pas en tête des galeries). |
| `test_parametres.js` | `/?flux=personnaliser` ouvre le panneau de personnalisation sur l'accueil ; page Paramètres : lien de personnalisation, interrupteurs des galeries (affichage et mémorisation), boutons des galeries par catégorie (rangés sous le titre de leur panneau, masqués par défaut, activation qui allume l'interrupteur général), curseur de taille des cartes des galeries (90 à 130 %, mémorisé, variable `--echelle-galeries`). |
| `test_coeur.js` | Ajout d'un favori : le ♡ pulse et six étoiles jaillissent ; pas au retrait, ni en mode sobre, ni avec « réduire les animations ». |
| `test_reinitialiser.js` | Bouton « Tout remettre par défaut » des Paramètres : confirmation au premier clic, réglages effacés au second ; favoris, notifications reçues et éléments vus gardés. |
| `test_menu.js` | Barre : bouton Menu vers `/menu/`, absence du menu ⚙️ et de son bouton. |
| `test_sobre.js` | Mode sobre : activation, mémorisation, feuille de style, pluie retirée. |
| `test_menu_pages.js` | Pages statiques : index et document du Menu (sommaire, document actif, retour), code de conduite, barre du haut identique à l'accueil. |
| `test_mythiques_partage.js` | « Récupérer » depuis un lien partagé : liste partagée (bouton sur la carte et dans la carte ouverte, couleurs du type) et article partagé avec étiquettes. |
| `test_theme_renomme.js` | Thème renommé : un ancien choix `prune_neon` affiche `neon_bi` et garde le nouveau nom ; un thème supprimé (`red_neon`) laisse le thème par défaut |
| `test_historique.js` | Historique des lectures : rien de noté si désactivé ; activé : « Lire sur … » noté (titre, adresse du site, date), relu sans doublon, clic du milieu compté, clic droit ignoré, 200 au plus ; interrupteur de Paramètres ; onglets de Mes favoris, `#lus`, ×, « Effacer » en deux clics ; sauvegarde (entrées abîmées ignorées, réunion) ; « Récupérer » et carte mythique sur les cartes « Lus » |
| `test_favoris_pages.js` | « Mes favoris » : menu « Cartes par page » (20, 50, 100 ; 20 par défaut, valeur invalide ramenée à 20), découpage en pages, navigation sous la grille, page gardée après le retrait d'un favori, retour à la page 1 quand le nombre par page ou la recherche change, réglage mémorisé. |
| `test_favoris_voisins.js` | Carte ouverte depuis « Mes favoris » : Précédent et Suivant parcourent les favoris dans l'ordre de la grille, pas de Précédent au premier ni de Suivant au dernier, lien créé s'il manquait. |
| `test_fermeture.js` | ×, double appui, Échap, fond sombre, bouton précédent : aucune fermeture ne remonte plus loin que l'accueil. |
| `test_galeries.js` | Panneaux ouverts sans galerie ; galerie des blocs de l'accueil : contenu, flèches, cartes sans image : le titre à la place de la vignette. |
| `test_pages.js` | Favoris, partage, données et recherche (champ sans bouton, `type="search"`, `enterkeyhint`, envoi du formulaire) sur l'accueil, une page d'article, une page de catégorie et `rss.html` ; le lien vers le code de conduite. |
| `test_panneau_bandeau.js` | Bandeau des panneaux de catégorie : Sélectionner (articles du panneau), fermer le panneau arrête la sélection, Appliquer une étiquette ajoute l'article aux favoris. |
| `test_partage_favoris.js` | Partage des favoris par lien : création (pseudo obligatoire), ouverture chez une autre personne, choix de favoris et de contenu, ajout sans remplacer les favoris existants (étiquettes complétées), adresse nettoyée, lien expiré et lien abîmé, titre repris de l'index, liste en fichier (ouverture et téléchargement). |
| `test_recherche_favoris.js` | Recherche dans Mes favoris : titre, résumé, média (source ou hôte), sans majuscules ni accents ; message « aucun résultat » ; le champ garde le focus pendant la frappe ; en mode Sélectionner, « Terminé » est rouge et « Tout sélectionner » ne prend que les cartes affichées. |
| `test_etiquettes.js` | Étiquettes des favoris : tuiles hors du lien, saisie (Entrée, Échap), doublons et texte piégé écartés, filtre, retrait, rangement (◀ ▶, A → Z), suppression ; bandeau (créer, sélectionner les cartes, appliquer ou retirer une étiquette, supprimer les favoris choisis, trier, filtres Média et Étiquette) ; menu des étiquettes existantes ; bouton 🏷 de la carte d'article ; panneau mis à jour depuis une carte ouverte ; sauvegarde et chargement (formats 1 et 2). |
| `test_securite.js` | Un titre ou un résumé contenant du HTML reste du texte ; un fichier de favoris trafiqué ne passe pas d'adresse `javascript:`. |
| `test_mises_a_jour.js` | Changements du site : première lecture silencieuse, point nouveau notifié, panneau qui affiche la mise à jour, liste qui garde les notifications jusqu'à « Tout effacer » (qui ne touche pas au flux), effacées qui ne reviennent pas. |
| `test_notifications.js` | Cloche selon le flux, notifications désactivées par défaut, articles en pause (rien n'est envoyé), notification d'un nouveau flux seulement si activées, arrêt à la désactivation (API Notification simulée). |
| `test_rafraichissement.js` | Nouvelle version détectée : rechargement si rien n'est ouvert, bannière sinon. |
| `test_nouveautes.js` | Date de visite (première visite, même visite, nouvelle visite après 30 min), galerie « Depuis ta visite » (place, résumé, 12 cartes puis le reste au premier geste), points des sources (nombre lu par les lecteurs d'écran, éteint à l'ouverture, gardé dans la visite), « Tout marquer comme vu », désactivation (rien d'écrit) ; « Reprendre où tu en étais » (sans et avec historique, favori retiré, désactivé) ; interrupteurs de Paramètres. |
| `test_flux_personnalise.js` | Une source ajoutée après le choix reste visible ; une source décochée reste masquée ; un ancien choix garde son comportement ; bandeau « nouveau flux » qui revient tant qu'il n'est pas fermé, puis ne revient plus ; « Mon flux personnalisé » trié par date « jj/mm/aaaa » (`articlesDuFluxPersonnalise`). |

### Conditions de test (serveur local)

Pour voir les nouveautés, la collection, l'article du jour et La semaine du KiosKe dans un vrai navigateur :

```bash
venv_blog/bin/python outils/conditions_test.py   # build local + faux journal + page de test
python3 -m http.server 8000 -d build             # ou : bin/kioske serveur
# puis http://localhost:8000/conditions-test.html
```

Le script fait un build `--simple`, écrit un faux journal nginx (`data/conditions-test/acces.log` : un top du jour avec un article de chaque type de mythique, des lectures sur la semaine), refait le build avec ce journal, refige la semaine passée avec un n° 1 par jour et deux sources « nouvelles » (données dans `data/conditions-test/`, le vrai `data/` n'est pas touché), puis écrit `build/conditions-test.html`. Cette page prépare le navigateur en un clic : visite passée (référence au milieu des arrivées, ou 6 h, un jour, 3 jours avant la dernière arrivée de la base locale), 8 favoris, historique avec deux lectures, collection (deux mythiques par type, deux sans type, une sans favori), interrupteurs, et « Tout effacer ». La page n'existe que dans le `build/` local (jamais envoyé, et nginx ne la servirait pas). `bash tests/lancer.sh` refait un build sans faux journal : relancer le script ensuite.

`tests/outils.js` charge une page de `build/` dans jsdom et simule `fetch`. Le build local n'a souvent
aucune image : les tests de galerie en posent de factices. Ce que ces tests ne voient pas : le rendu
visuel (CSS, tailles, thèmes), à vérifier à l'écran. Le dossier `tests/` n'a pas besoin d'être sur le
serveur ; `tests/node_modules/` est à exclure de la synchronisation.

## Construire et publier

Un venv par environnement : `venv_blog/` sur le PC (test), `venv/` sur le serveur (live). Le Python est toujours celui du venv de l'environnement, jamais le Python système.

**Raccourci : `bin/kioske`.** Il choisit lui-même le venv (`venv_blog/` puis `venv/`) et marche depuis
n'importe quel dossier, sur le PC comme sur le serveur :

```bash
bin/kioske simple              # build local sans réseau
bin/kioske build [options]     # build complet ; options transmises (--no-twitch, --no-previews, --no-cache)
bin/kioske test [--sans-build] # tous les tests (tests/lancer.sh), sur le PC
bin/kioske publier [options]   # construit puis copie dans la racine web (--simple, --sans-build), sur le serveur
bin/kioske serveur [port]      # sert build/ sur http://localhost:8000/
bin/kioske aide
```

Les commandes complètes, sans le raccourci :

```bash
python3 -m venv venv_blog && venv_blog/bin/pip install -r requirements.txt   # une fois

venv_blog/bin/python bin/build_site.py                 # build complet : flux, Twitch, aperçus, images, page, flux RSS
venv_blog/bin/python bin/build_site.py --simple        # page seule, sans réseau (base et caches), flux RSS non réécrits
venv_blog/bin/python bin/build_site.py --no-twitch     # sans Twitch
venv_blog/bin/python bin/build_site.py --no-previews   # sans visiter les pages (rapide)
venv_blog/bin/python bin/build_site.py --no-cache      # ignore les caches
```

Le résultat est dans `build/`. 

**Tester en local** : ouvrir `build/index.html` directement montre l'accueil, mais les cartes, la
recherche et les pages d'article utilisent des adresses absolues (`/articles/…`, `/articles-index.json`).
Pour les essayer, servir le dossier :

```bash
cd build && python3 -m http.server 8000    # ou: venv_blog/bin/python -m http.server 8000
```

Puis ouvrir `http://localhost:8000/` dans le navigateur. Appuyer sur Ctrl+C pour arrêter le serveur.

Un build local sans réseau (`--simple`) n'a pas les images.

La publication copie `build/` dans la racine web (`RACINE_WEB`, `/srv/kioske.fr` par défaut). Elle se lance **sur le serveur** :

```bash
venv/bin/python bin/publier_public.py                # construit, puis copie (ce que fait le timer)
venv/bin/python bin/publier_public.py --simple       # construit sans réseau, puis copie
venv/bin/python bin/publier_public.py --sans-build   # copie build/ tel quel
```

- Seuls les fichiers dont le contenu a changé sont copiés ; la dernière ligne donne le compte.
- Les images qui ne sont plus dans `build/` (`img/veille`) sont retirées de la racine web. Pour `js/`, les deux anciens bundles les plus récents restent servis (`BUNDLES_GARDES` dans `kioske/publication.py`) : une page encore en cache au moment d'une mise en ligne garde son JavaScript ; les plus vieux sont retirés.
- Le build et la publication partagent un verrou (`data/build.lock`) : un lancement manuel pendant le
  passage du timer attend la fin de l'autre au lieu d'écrire les mêmes fichiers.

**Changer le thème ou la mise en page sans toucher aux articles** : `kioske_update` depuis le PC, puis
sur le serveur `bin/kioske publier --simple` (ou `venv/bin/python bin/publier_public.py --simple`). Un build seul ne publie rien.

## Sources de la veille

Dans `sources/`. `francaises.txt` liste, un nom par ligne et tel qu'il s'affiche sur le site, les sources françaises : elles passent en premier dans les galeries de l'accueil. Un nom absent de la liste ne bloque rien, il passe après. Une ligne `[Nom]` seule ouvre une catégorie ; les flux ou chaînes qui suivent y vont,
jusqu'à la ligne `[…]` suivante. Une source sans catégorie tombe dans le bloc « Des Liens », en dernier.

```text
[Médias d'enquête]
"https://portail.basta.media/spip.php?page=backend"
[Twitch]
"ostpolitik"
```

- Commentaires : tout ce qui suit un `#` hors guillemets est ignoré, sur une ligne seule ou après une
  source ou un en-tête `[…]` (`"https://…" # note`). Un `#` entre guillemets fait partie de l'URL.
  `kioske/sources.py` (`retirer_commentaire`) gère ça pour tous les fichiers de `sources/`.
- `RSS_feeds.txt` est une **copie** de la liste du bot Discord : si l'une des deux change, recopier l'autre.
- `Twitch_feeds.txt` est **propre à ce projet** (même format que celle du bot, mais indépendante).
- `flux_corrige_main.txt` : réglages locaux. `!"URL"` ignore un flux, `"URL" | Nom` change son nom
  affiché (flux RSS seulement). Un flux qui ne fournit pas de
  titre donne une étiquette vide (seulement « ×10 ») : lui donner un nom ici, comme pour
  `agauche.org` (« À gauche »). Le nom apparaît au build complet suivant, pas avec `--simple`.
- Un panneau mêle des sources « à sous-titre » et des sources directes (sans `[Panneau: …: Sous-titre]`) :
  elles forment des blocs séparés, espacés par le CSS (`.groupe .sous-categorie + …`, dans tous les thèmes).
- Une source présente dans deux catégories garde la première. Les étiquettes sont regroupées par URL :
  un flux renommé n'apparaît qu'une fois.

## La page

### Accueil

- **Pied de page** (`<footer class="pied-page">`, partiel commun `kioske/gabarits/partiels/pied_page.html`, inséré par `${pied_page}` dans tous les gabarits visibles ; `pied_de_page()` dans `kioske/rendu.py`, et `valeurs_barre()` le fournit) :  mention des sources, puis sur une ligne GitHub · Dispositions légales · date de mise à jour, sous un filet de la couleur du thème. Le bouton « Réafficher les catégories et panneaux masqués » reste dans la page, sous les catégories.
- **Barre du haut** (fixe en haut de l'écran) : le nom « kioske.fr » (lien vers l'index) avec le nombre d'articles et de sources (sous le nom, au-dessus de 900 px), champ de recherche, lien ♡ vers la page « Mes favoris » (`/menu/favoris/`), bouton 🔔 (notifications, point rouge en cas de notification non lue) et bouton Menu (menu sandwich, lien vers `/menu/`). Le bouton ⚙️ et le menu déroulant ont été retirés ; les réglages sont dans la page Paramètres. Sur petit écran, les compteurs sont masqués. À côté du flux RSS, un bouton Mastodon mène au compte @kioske (adresse : `[site] mastodon` dans `kioske.cfg`). Les deux icônes (RSS et logo Mastodon) sont celles de l'en-tête du blog zarisse.fr (`overrides/partials/header.html` de ce projet), remplies d'un dégradé aux couleurs du drapeau trans (`<linearGradient>` `rss-trans` et `mastodon-trans` dans `kioske/gabarits/partiels/barre_haut.html`). Après Mastodon, un bouton Discord (`.navbar-discord`, dégradé `discord-trans`, icône dessinée pour le site) mène à la page Discord du Menu (`/menu/discord/`), qui donne l'invitation et le code de conduite : l'invitation n'est pas écrite dans la barre. Toutes les icônes de la barre ont la même taille (`--icone-barre` sur `.kioske-navbar` : 1,5 rem, 1,3 rem à 480 px et moins, 1,1 rem sous 360 px), et les cases RSS, Mastodon et Discord ont celle des boutons (2,6 rem, puis 2,4 et 2 rem). La maison, le ♡, la cloche et le menu sandwich sont aussi des SVG au même dégradé (`maison-trans`, `coeur-trans`, `cloche-trans`, `menu-trans`) ; au survol, un liseré sombre (`drop-shadow`, `kioske/style_default.css`) garde le blanc lisible sur le fond clair du bouton. Entre la marque et les boutons, une **phrase d'accroche** (« Veille des médias indépendants, des luttes et des voix LGBTQIA+, mise à jour toutes les 30 minutes. ») : texte fixe dans le HTML, sans lien ni script ; `ACCROCHE_BARRE` dans `kioske/rendu.py`. Les mots-clés `TAGS_BANDEAU` (même fichier) ne sont plus affichés ; ils restent dans la balise `keywords` de l'accueil (référencement). La barre a **deux lignes**, à toutes les largeurs : la marque (avec les compteurs, cachés à 900 px et moins) et la phrase d'accroche (centrée sur la barre au-dessus de 900 px), puis `.navbar-droite` : la maison (retour à l'accueil, `/site/`, même allure que ♡ et la cloche), la recherche, ♡, cloche et Menu, dans cet ordre. Les icônes RSS, Mastodon et Discord sont au bout de la première ligne, à droite (`.navbar-reseaux`, depuis le 2026-11-30) ; à 600 px et moins, elles restent à droite du nom et la phrase passe dessous, sur toute la largeur. La recherche est flexible (`flex: 1`) : elle prend toute la place libre, et un bouton ajouté la raccourcit sans déformer le reste. À 480 px et moins, la recherche passe sur sa propre ligne, sous les boutons.
  Le nom du site et le drapeau sont agrandis par `style_menu.css`, avec des sélecteurs `.kioske-navbar` pour passer devant les feuilles de thème : 1,85 rem et 2,3 rem sur ordinateur, 1,6 et 2 rem jusqu'à 768 px, 1,45 et 1,75 rem jusqu'à 480 px (agrandis le 2026-11-30). Au-dessus de 900 px, le compteur « articles · sources » est sous le nom (le drapeau à gauche des deux, grille dans `.navbar-brand`), et la marque n'est jamais plus étroite que son contenu (`.navbar-marque { min-width: max-content }`) : sinon le nom et le compteur passaient par-dessus la phrase d'accroche, de 901 à 1440 px. La phrase reste centrée sur la barre à partir de 1440 px ; plus étroit, elle commence après la marque.
- **Thème au choix du visiteur** : boutons `.theme-bouton`, gérés par `static/theme.js`. Le choix est gardé
  dans `localStorage` (clé `kioske-theme`, aucun cookie) et s'applique à toutes les pages. Le build pose le
  thème par défaut sur `<html>` (`data-fond`, `data-pluie`, `--panneau-opacite`) : sans JavaScript, c'est
  lui qui s'affiche, sans pluie. Les règles sont dans la section « Thèmes » de `kioske/style.css`.
- **Pluie matricielle** : colonnes créées par `static/pluie.js`, chargé par `theme.js` seulement pour un thème avec `pluie = oui` (et hors mode sobre). Signes affichés par CSS depuis un attribut ; les règles CSS restent dans les feuilles de thème.
  La page ne contient aucun texte japonais (les navigateurs ne proposent plus de la traduire).
- **Markdown des documents du Menu** (`kioske/menu.py`) : sous-puces écrites à 2, 3 ou 4 espaces (`_sous_listes()`, ramenées à 4 par niveau) ; images seules centrées en figure avec leur texte alternatif dessous (`_figures_images()`, `figure.menu-image` dans `style_menu.css`) ; tests des fonctions dans `FonctionsDuMarkdown`.
- **Mise en forme des documents du Menu** (`_html_du_markdown()` dans `kioske/menu.py`, `.menu-texte p` dans `style_menu.css`) : chaque ligne vide en trop devient un espace visible (`<p class="menu-espace">`) ; les espaces répétés dans une phrase et le retrait après un saut de ligne sont gardés (`white-space: pre-wrap` sur les paragraphes). Les listes et les blocs de code ne changent pas.
- **Animation du ♡** : à l'ajout d'un favori, le cœur pulse et six étoiles violettes jaillissent autour de lui (`animerAjout()` dans `kioske/js/favoris.js`, styles dans `kioske/style_favoris.css`). Rien au retrait. Désactivée par le mode sobre et par « réduire les animations » du système.
- **Page des flux RSS** (`/rss.html`) : le flux général, puis une section « Autres flux » avec les flux présents dans le build (les plus lus, le Menu).
- **Flux RSS du Menu** (`/rss-menu.xml`) : les documents du Menu qui ont une ligne `date:` dans leur en-tête (`jj/mm/aaaa`), du plus récent au plus ancien. Sans date, un document n'entre pas dans le flux.
- **Notifications** (cloche, `kioske/js/notifications.js`) : deux interrupteurs indépendants, désactivés par défaut. « Mises à jour du site » : seulement les points de la page Mise à jour (le changelog) ; clé `kioske_notif_site`. « Vie du site » : les nouveaux documents du Menu ; clé `kioske_notif_vie`. Sans cette clé (réglages d'avant), la vie du site suit l'ancien interrupteur. Les deux sont dans `REGLAGES` (`static/theme.js`).
- **Tout remettre par défaut** (page Paramètres, bouton `[data-reglage="reinitialiser"]`, `static/theme.js`) : efface les réglages de ce navigateur (liste `REGLAGES` : thème, mode sobre, galeries, taille des cartes des galeries, flux personnalisé et sources connues avec lui, interrupteurs des notifications), puis recharge la page. Deux clics : le premier demande confirmation sur le bouton (pas de fenêtre de dialogue), sinon il revient à son texte après 5 s. **Gardés** : favoris, notifications reçues, éléments vus ou effacés, sources déjà annoncées. L'autorisation des notifications du navigateur reste (le site ne peut pas la retirer). Un nouveau réglage stocké doit être ajouté à `REGLAGES`.
- **Mode sobre** (page Paramètres, bouton `[data-reglage="sobre"]`, clé `localStorage` `kioske-sobre` : `1` activé, `0` coupé) :
  pas de pluie, pas de halo (`text-shadow`, `box-shadow`), pas d'animation, pas de reflet des favoris. `theme.js`
  pose `data-sobre` sur `<html>` dès le `<head>` et ajoute la feuille `static/style_sobre.css` (désactivable,
  `!important` pour passer par-dessus les feuilles de thème). Le bouton n'existe que sur l'accueil ; l'effet
  vaut sur toutes les pages. Pas encore de réglage par défaut dans `kioske.cfg`. Test : `tests/test_sobre.js`.
- **`theme.js` est mis en cache** par le service worker : sa version change toute seule au build (voir ci-dessous).
- **Recherche** : en direct pendant la frappe (dès 2 caractères, après 300 ms sans frappe), ou tout de suite
  avec Entrée (sur téléphone, la touche « Rechercher » du clavier : `type="search"`, `enterkeyhint="search"`). Pas
  de bouton : la loupe est un dessin dans le champ, à gauche (`.champ-recherche`). Le script charge `/articles-index.json` une fois par page (au premier clic dans le
  champ) et cherche dans les titres, les résumés et les noms de sources ; les résultats s'affichent en cartes
  dans un panneau ouvert sous la barre du haut, pour que le champ reste visible. Aucun résultat : un message dans
  le panneau (plus d'alerte). Champ vidé : le panneau se ferme. Depuis une page d'article ou de catégorie, la
  recherche renvoie vers l'accueil (`/?q=…`), qui l'exécute. Test : `tests/test_recherche_directe.js`.
- **Top du jour, « Récupérer » et carte mythique** (`kioske/js/mythiques.js`, `kioske/construction.py` : `top_du_jour`) : les 10 articles les plus lus entre 00h00 et 24h (heure de Paris) ont un bouton « Récupérer » partout où on les lit (galeries, panneaux, catégories, recherche, page d'article, carte ouverte, « Mes favoris »). Récupéré, l'article entre dans « Mes favoris » avec une carte mythique (bordure épaisse aux couleurs du thème, animation) et une fête à l'écran. Une seule fois par article ; le statut mythique ne part pas dans les liens partagés, elle suit la sauvegarde des favoris. Le build écrit `top-jour.json` (à la racine : liste blanche nginx dans `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh`). Réglage : `top_jour_nombre` dans `kioske.cfg`. Les articles du top gardent leur place dans les galeries. Un fichier de sauvegarde édité à la main peut ajouter une mythique : accepté, c'est une donnée personnelle sans serveur. « Récupérer » se voit partout où c'est possible (2026-11-27) : sur la page d'article et dans la carte ouverte, sur toute la largeur, juste au-dessus du lien « Lire sur … » ; dans « Mes favoris », en bas de la carte d'un favori du top pas encore récupéré, au-dessus du « + » des étiquettes. Les galeries suivent `top-jour.json` une fois chargé, même si la page en cache est plus ancienne. Article partagé avec des étiquettes : leur bandeau est sous l'image, avant la ligne date · source, pour ne plus passer sous « ← Retour ». Un favori ordinaire a la même bordure partout (galeries, panneaux, catégories, recherche, « Mes favoris ») : 4 px en dégradé fixe, couleur du thème et blanc. Dans « Mes favoris », la carte ouverte a des boutons Précédent et Suivant qui parcourent les favoris affichés (ordre de la grille, tri et filtres compris) au lieu de la catégorie de l'article.
- **Mythiques** (2026-11-24) : une carte récupérée reste mythique dans les galeries et les listes, dans le navigateur qui l'a récupérée. « Mes favoris » a un tri « mythiques ». Les favoris étiquetés montrent leurs étiquettes sur leur carte, partout où elle apparaît (lecture seule). La carte d'article ouverte n'a son effet brillant que pour un article mythique.
- **Types de mythiques** (2026-11-26, `kioske/mythiques.py`) : une section `[mythique.<nom>]` de `kioske.cfg` par type, avec ses mots-clés (`mots`, séparés par des virgules) et deux couleurs (`coeur` pour la bordure, `halo`, au format `#rrggbb`). Une carte mythique dont l'article contient un des mots (titre, résumé ou texte) prend ces couleurs ; sans type, elle est rouge (`#ff1a1a`, halo `#ff6666`), quel que soit le thème (2026-11-27, section `[mythiques]` de `kioske.cfg`). Types livrés, dans cet ordre : `palestine` (vert), `trans` (bleu, blanc, rose du drapeau), `lgbtqia` (bordure aux onze couleurs du drapeau progressiste), `feminisme` (violet prune). Mots de `lgbtqia` : lgbt, queer, homophob, lesbien, "gay", "gays", "bi", bisexu, pansexu, non-binaire et non-binary (trois écritures chacun), intersex, asexu, aromanti, polyamo, demisexu, genderfluid (trois écritures). Limite connue : un mot entier suivi d'un trait d'union compte (« bi-hebdomadaire »), et « bi » est aussi un mot basque. Recherche sans majuscules ni accents, au début d'un mot (« palestin » trouve palestinien, « gaza » ne trouve pas magazine) ; entre guillemets, mot entier seulement (`"trans"` ne trouve ni transport ni transition). Clé facultative `bordure` : couleurs d'un drapeau pour le tour de la carte (`--mythique-bordure`, `style_favoris.css`), le cœur et le halo restant les lueurs. Clé facultative `sites` (2026-11-27) : sites dont les articles prennent le type quels que soient leurs mots ; un nom sans point (`paint`) est le nom de la source tel qu'il s'affiche, en entier, sans majuscules ni accents ; un domaine (`paint.fr`) vaut aussi pour ses sous-domaines, « www. » ignoré, et une entrée avec un « / » est un début d'adresse sans `https://` ni `www.` (pour une chaîne YouTube, l'adresse de son flux : les liens de ses vidéos sont sur youtube.com). Comparés à l'adresse de l'article et à celle de son flux. `lgbtqia` a les sources `paint` (chaîne YouTube PAINT) et `problematik` (Problematik). Uniformisation (2026-11-27) : chaque type a son drapeau (Palestine : noir, blanc, vert, rouge ; trans : bleu, rose, blanc, rose ; féminisme : prune, violet clair, blanc, violet clair ; sans type : rouges), et le build répète chaque drapeau en entier pour approcher le nombre de couleurs du plus long (`egaliser`) : les bandes ont à peu près la même largeur et l'effet est le même d'un type à l'autre. Les couleurs d'une mythique sans type sont dans `[mythiques]` (`kioske.cfg`), générées comme celles des types. Plusieurs types trouvés : un site l'emporte sur les mots, sinon le premier dans l'ordre du fichier. Le build écrit le type de chaque article concerné dans `top-jour.json` (`{"top": [...], "types": {identifiant: nom}}`) et les couleurs dans le CSS (`css_types`, ajouté à `CSS_FAVORIS`) ; `mythiques.js` pose `data-mythique` sur la carte mythique (galeries, listes, « Mes favoris », carte ouverte). Le jour même, avant récupération, une carte du top du jour porte déjà son type : `data-mythique` sur son enveloppe `.recuperable` (et sur le bouton « Récupérer » de la page d'article), bordure fixe de 4 px et bouton à ses couleurs, sans rotation, reflet ni halo. Le lendemain, une carte non récupérée sort du top et perd ces couleurs ; une carte récupérée les garde (carte mythique). Un nom ou une couleur invalide arrête le build avec un message clair. L'éditeur graphique de `kioske.cfg` ne montre pas ces sections : les modifier dans le fichier.
- **Galerie « Les plus vus des 7 derniers jours »** (`kioske/plus_lus.py`, `render_galerie_plus_lus()` dans `kioske/rendu.py`) :
  sur l'accueil, sous la grande galerie, avec son titre visible. Les 10 articles les plus consultés
  ces 7 derniers jours, du plus vu au moins vu, recalculés à chaque build (toutes les 30 min avec le timer).
  - Source : le journal d'accès de nginx que le serveur tient déjà (aucun pistage ajouté au site). **Toute page
    d'article servie compte** : une carte ouverte depuis l'accueil (`carte_ouverte.js` la charge par
    `/articles/<id>-<titre>/?carte=1`) comme une visite directe (lien partagé, moteur de recherche, adresse tapée).
    Réponse 200 ou 304 (déjà en cache) ; une adresse IP compte une fois par article ; robots déclarés et
    adresses de `ip_jamais_bannies` retirés ; seuls les articles encore affichés sont gardés. Journal du jour et
    archives tournées (`.1`, `.gz`) lus ; dates de nginx lues sans dépendre de la langue du système.
  - Flux RSS `plus-lus.xml` (ce même classement) : figé chaque vendredi à 8 h (heure de Paris), à partir de l'instantané `data/plus-lus-semaine.json` ; le bot Mastodon (`bot_mastodon/publier_plus_lus.py`) et l'édito hebdomadaire le lisent. La galerie, elle, reste à jour à chaque build.
  - Réglages (`kioske.cfg`, `[site]`) : `plus_lus_journal` (vide : `/var/log/nginx/<domaine>.access.log`),
    `plus_lus_jours` (7, la période ; la galerie montre tout ce qui a été vu sur cette période), `plus_lus_nombre`
    (20 : seulement le nombre d'articles du flux `plus-lus.xml`).
  - Sans journal lisible (poste de développement, droits manquants) : galerie non écrite, une ligne dans le
    journal de build. Sur le serveur, le compte du timer lit le journal par une ACL sur `/var/log/nginx` (ou, avant, par le groupe `adm` : voir `TODO.md`, « Sécurité du compte du timer »). L'unité `kioske-veille` est durcie (`deploy/systemd/kioske-veille.service`).
  - Mêmes vignettes que la grande galerie (halo de `style_favoris.css`) ; un article sans image montre son titre.
  - Tests : classe `PlusLus` de `tests/test_python.py`.
- **Galerie horizontale** (grande galerie) : les articles de la semaine (7 derniers jours) ayant une image, dans l'ordre du tirage (`_ordre_galerie` : au hasard sur les `grande_galerie_fenetre_heures` dernières heures, `grande_galerie_par_source` au plus par source, puis le reste du plus récent au plus ancien). Plus de nombre de cartes à régler. Les 12 premières cartes sont dans la page (`CARTES_DANS_LA_PAGE`, `render_galerie`) ; la liste complète et les données des cartes sont dans `donnees-accueil.json` (clé `galeries`), chargé au premier geste sur une galerie (flèche, doigt, molette, clavier : `completerGalerie`, `kioske/js/galerie.js`). Le filtre du flux personnalisé (`filtrerGaleriePrincipale`) cache les cartes des sources non cochées, sans nombre maximal. Les sources françaises de `sources/francaises.txt` passent en premier. Toutes les galeries bouclent vers la droite seulement (copies des 40 cartes qui suivent les originales) ; vers la gauche, elles s'arrêtent au premier article. Quand on ferme un panneau pour revenir à l'accueil, elles repartent de leur début (`remettreGaleriesAuDebut`) ; fermer une carte d'article ne change rien. Les flèches < et > font
  défiler au survol ; la molette de la souris fait défiler la galerie de côté (`brancherMolette`, `kioske/js/galerie.js`), sauf vers le haut au début de la galerie, où la page remonte. Titre visible « Les derniers articles ». En haut de l'accueil, affichée par défaut, au-dessus de « Les plus vus » ; les deux se
  masquent dans les Paramètres, et leur affichage par défaut se règle dans `kioske.cfg` (`galerie_plus_lus`,
  `grande_galerie`, `galeries_blocs`).
  Les flèches prennent les couleurs du thème (fond, bordure, survol) : règle `.galerie-arrow-left/right` de `kioske/style_default.css`, par les variables du thème.
- **Barre du haut sur petit écran** : deux lignes à toutes les largeurs (marque, phrase et icônes RSS, Mastodon, Discord, puis maison, boutons et recherche) ; à 600 px et moins, la phrase passe sous la marque ; à 480 px et moins, la recherche a sa propre ligne, sous les boutons. Règles de `.kioske-navbar` dans `kioske/style_default.css` (blocs 901 px et plus, 900 px et moins, 480 px et moins).
- **Accueil personnalisé** : sur chaque titre de panneau et de catégorie de l'accueil, un bouton 👁 : l'œil se ferme quand le contenu est masqué ; un second clic le réaffiche, avec effet immédiat. Le titre masqué reste visible, grisé (`.accueil-masque`). Clé `kioske_accueil_masques` (`{panneaux, categories}`). Un bandeau « Réafficher » apparaît dès qu'un élément est masqué. Une catégorie masquée sort des galeries : la grande galerie est recomplétée avec les cartes restantes (`filtrerGaleriePrincipale`).
- **Galeries par catégorie** : chaque catégorie a son interrupteur dans Paramètres (`#galeries-categories`, rempli par `static/theme.js` à partir de `categories` dans le JSON `kioske-themes`, produit par `kioske/themes.py` : `CATEGORIES_GALERIE`, lues depuis `sources/`). Chaque galerie est **masquée par défaut** ; le choix est mémorisé (`kioske-galerie-cat-<slug>`), et la galerie porte `data-categorie="<slug>"`. Activer une catégorie allume aussi l'interrupteur général « Galeries des catégories » (sans lui, aucune galerie de catégorie ne s'affiche). Les boutons sont groupés sous le titre de leur panneau (`LGBT`, `Médias Libre`…), d'après `sources/RSS_feeds.txt`. « Tout remettre par défaut » efface aussi ces choix.
- **Galerie des blocs de catégorie** : dans chaque bloc de l'accueil, entre le titre et les étiquettes, une
  galerie des articles de la semaine de la catégorie (12 dans la page, le reste au défilement, comme la grande galerie). Sources françaises en premier. Flèches < et >
  comme sur la grande galerie ; elle défile aussi au doigt ou à la barre de défilement. Un clic ouvre la
  carte de l'article.
- **Galeries** : seulement sur la page d'accueil, dans chaque bloc de catégorie. Les articles sont triés du plus récent au plus ancien, mais un article des sources françaises de `sources/francaises.txt` est classé comme s'il était `priorite_francais_heures` heures plus récent (6 par défaut, `kioske.cfg` ; 0 = pas de priorité). Un article anglais plus récent que le français de plus de ce délai passe donc devant. Fonction `_ordre_avec_priorite()` dans `kioske/rendu.py` ; réglage `PRIORITE_FRANCAIS_HEURES` dans `kioske/config.py`. Un article sans image (ou dont l'image ne charge pas) garde sa carte, avec son titre à la place de la vignette. Les panneaux ouverts par une tuile, un tag ou un titre n'ont pas de galerie.
- **Étiquettes** : une par source, dans un bloc par catégorie. Un clic ouvre le panneau de la source
  (30 cartes par page, pagination). Le bouton « + » d'un titre de catégorie ouvre le panneau de la catégorie,
  toutes sources mélangées, du plus récent au plus ancien.
- **Favoris** : cœur ♡ dans la carte ouverte, violet quand l'article est en favori. Stockage dans le
  navigateur (`localStorage`), sans serveur ni pistage. Le ♡ de la barre est un lien vers la **page « Mes favoris »**,
  `/menu/favoris/` (écrite par `render_page_favoris`, `kioske/rendu.py`, via `ecrire_page_favoris` après le Menu ;
  hors du Menu : ni sommaire ni entrée dans la liste ; absente du sitemap ; une seule colonne, gabarit
  `texte.html`). Le panneau `#favoris` de `panneaux_communs.html` y est posé dans `<div id="page-favoris">`
  (`installerPageFavoris`, `accueil_favoris.js`) ; une carte s'y ouvre par-dessus la page. Contenu :
  cartes des favoris, export et import en JSON, effacement. Les favoris enregistrés par une ancienne version
  (lien du site d'origine seul) sont complétés à l'ouverture du panneau à partir de `articles-index.json` ;
  un article qui n'est plus dans l'index garde son lien d'origine.
- **Étiquettes des favoris** (`kioske/js/etiquettes.js` : stockage, règles, saisie, bouton 🏷 des cartes d'article ;
  `kioske/js/accueil_favoris.js` : panneau ; styles dans `kioske/style_favoris.css`). Tuiles dans le coin en haut
  à droite de chaque carte de « Mes favoris », une par ligne (× retire, clic filtre ; le « + » d'ajout est en bas au
  centre de la carte ; au-delà de 65 % de la hauteur de la carte, la colonne défile). Au-dessus
  de la grille : la barre (« Tous », puis chaque étiquette avec son nombre de favoris, 0 compris, et un ×
  pour la **supprimer** de la liste et de tous les favoris, après la question « Supprimer « X » de tous les
  favoris ? Oui / Non » posée dans la tuile ; focus sur « Non », Échap annule ; les favoris restent), puis le
  **bandeau** : un champ « Rechercher dans mes favoris » (titre, résumé, média ; sans majuscules ni accents ; il se combine avec les étiquettes, le média et le tri ; le texte n'est pas gardé d'une visite à l'autre), « Sélectionner » (un clic sur une carte la choisit ou la retire, sans ouvrir l'article ; le bandeau
  propose « Tout sélectionner », « Tout désélectionner », « Appliquer une étiquette », « Retirer une étiquette » aux
  favoris choisis, et « Supprimer » ces favoris, confirmé dans le bandeau ; les étiquettes restent), « + Créer une étiquette » (elle existe sans favori, jusqu'à sa
  suppression), « ✎ Modifier une étiquette » (clic sur une étiquette : nouveau nom, couleur dans une palette ou couleur libre, Supprimer ; le renommage suit dans tous les favoris, un nom déjà pris est refusé ; couleurs dans `kioske_couleurs_etiquettes`, dans la sauvegarde), trois sélecteurs côte à côte : « Trier » (date de l'article, le plus récent d'abord, par défaut ; date d'ajout aux favoris, le plus récent d'abord ; par média, de A à Z, « Sans
  média » à la fin ; par étiquettes, dans l'ordre de la barre, sans étiquette à la fin ; choix dans
  `kioske_tri_favoris`, effacé par « Tout remettre par défaut »), « Média » (filtre ; média = `source`, sinon
  `host`, majuscules et accents ignorés) et « Étiquette » (filtre, le même que la barre, avec « Sans étiquette » pour les favoris sans étiquette) ; les filtres
  s'additionnent, « Ranger »
  (◀ ▶, ×, « A → Z »). **Saisie** (« + » d'une carte, 🏷 d'un article) : un menu « Étiquettes existantes »
  s'ouvre avec le champ (tuiles, sauf celles déjà posées ; filtré par le texte tapé ; clic = ajout ; ↓ ↑ au
  clavier). **Carte d'article** (ouverte ou page `/articles/…`) : bouton 🏷 (`.etiquette-btn`) juste
  après 📤, même style que ♡ et 📤 ; un article pas encore en favori y est ajouté (comme ♡). Ses étiquettes sont
  sur une ligne posée au-dessus de la barre (cachée s'il n'y en a pas) ; la barre Précédent / ♡ / 📤 / 🏷 /
  Suivant reste toujours sur une seule ligne (tailles réduites sous 480 px et 340 px). Couleur des tuiles : celle du ♡ du thème
  (`--color-fav-heart`). **Sauvegarde** (« Télécharger mes favoris ») : `{kioske: "favoris", version: 2, favoris,
  etiquettes}` (étiquettes dans l'ordre, celles sans favori comprises) ; « Charger des favoris » lit aussi
  l'ancien format (favoris à plat) et ne perd rien (étiquettes réunies, ordre local gardé). Majuscules
  et accents ne comptent pas (une seule écriture gardée). 30 caractères par étiquette, 12 par favori. Stockage :
  `favorites[clé].etiquettes` (part avec l'export, réunie à l'import), liste et ordre dans `kioske_etiquettes`.
  `saveFavorites` envoie l'évènement `kioske-favoris` : les cartes d'article et le panneau « Mes favoris », s'il est ouvert, se mettent à jour. La carte est un
  lien : les tuiles (boutons) sont posées à côté, dans `div.carte-fav`, jamais dans le `<a>`.
- **Historique des lectures** (2026-11-28, `kioske/js/historique.js`) : les articles ouverts à la source (clic, Entrée,
  Ctrl+clic ou clic du milieu sur « Lire sur … », page d'article et carte ouverte). **Désactivé par défaut** :
  interrupteur `[data-reglage="historique"]` dans Paramètres (menu « Historique ») et dans l'onglet ; clé
  `kioske_historique_actif` (`'1'`), dans `REGLAGES` (« Tout remettre par défaut » le désactive). La liste
  `kioske_historique` est une **donnée** (hors `REGLAGES`, gardée par la réinitialisation) : tableau du plus récent au
  plus ancien, 200 au plus (`HISTORIQUE_MAX`), clé `lien` (lien d'origine, comme les favoris), un article relu remonte
  en tête ; chaque entrée = `donneesArticle` (`favoris.js`, les mêmes champs qu'un favori) + `lu` (date de lecture, ms).
  Affichage : onglet **« Lus »** de la page Mes favoris (`/menu/favoris/#lus`, onglets `role="tablist"`, flèches ←
  → ; pas d'onglets pour une liste reçue `#liste=…`). Les cartes sont faites par **`boiteCarte`**
  (`accueil_favoris.js`), la même fabrique que les favoris : bouton « Récupérer » du top du jour et carte mythique
  viennent de `mythiques.js` sans code à part (`preparerCartesFavoris`). Dans cet onglet, le titre de la page devient « Mon historique » (h1 et onglet du navigateur) et la phrase des favoris est remplacée par celle de l'historique (`changerEntete`). Ligne du haut : « Lu le jj/mm/aaaa à hh:mm ·
  source » ; × retire un article, « Effacer l'historique » en deux clics (confirmation sur le bouton, 5 s). Un article
  lu aussi en favori garde l'allure de favori. Sauvegarde des favoris : clé `historique` (facultative, réunie à
  l'import en gardant la lecture la plus récente) ; jamais dans un lien partagé.
- **Code de conduite** : page statique `/code-de-conduite.html`, ouverte depuis la page Menu.
- **Heures en Paris** : toutes les dates affichées sont en heure de Paris (CET/CEST). L'attribut HTML
  `datetime` reste en UTC.
- **Page de découverte des flux** : `rss.html` propose le flux général (`rss.xml`), avec une icône RSS aux couleurs du drapeau trans. Les flux sont aussi déclarés dans l'en-tête de l'accueil. Il n'y a plus de flux par catégorie : leur adresse dépendait du nom de la catégorie et disparaissait à chaque réorganisation.
- **Lien GitHub** : en bas de la page, avec la licence (GPL v3).

### Faire revenir : nouveautés, reprendre, article du jour, La semaine

Tout se passe dans le navigateur, sans pistage ; trois interrupteurs dans Paramètres › Affichage › Galeries de
l'accueil (actifs par défaut : `[site] galerie_nouveautes`, `reprendre`, `article_du_jour` dans `kioske.cfg`).
Sur l'accueil :

- **L'article du jour** (`kioske/js/collection.js`) : une étoile ★ dans le coin en haut à droite du grand panneau
  (elle brille tant que l'article n'est pas récupéré). Un clic ouvre une petite fenêtre avec le n° 1 du top du jour
  (`top-jour.json`, clé `premier`) et son bouton « Récupérer » ; elle se ferme par l'étoile, la ×, Échap ou un clic
  ailleurs.
- Puis, dans cet ordre : **Depuis ta visite**, « Les derniers articles », « Les plus vus », **Reprendre où tu en
  étais** (dernière galerie, juste avant les blocs des catégories).
- **Reprendre où tu en étais** (`kioske/js/nouveautes.js`) : une galerie (flèches, mêmes colonnes que les autres galeries), 6 cartes au plus, faites par `boiteCarte` : la
  dernière lecture et les favoris pas encore lus si l'historique est activé, sinon les derniers favoris ajoutés.
- **Depuis ta visite** (`nouveautes.js`) : les articles arrivés depuis la dernière visite (`build/nouveautes.json` :
  arrivée = `premier_vu` de la base, publication dans les 7 jours). Une nouvelle visite commence après 30 minutes
  sans activité sur le site ; la date reste dans le navigateur (`kioske_visite`). Un point marque l'étiquette de
  chaque source qui a du nouveau ; il s'éteint quand on ouvre la source. « Tout marquer comme vu » remet à zéro.

**Mon KiosKe** : onglet « ✦ Mon KiosKe » de Mes favoris (`/menu/favoris/#collection`) : les mythiques
récupérées, rangées par type (nom affiché : `libelle` des sections `[mythique.<nom>]`). Une mythique dont le favori
a été retiré reste dans la collection (ses données viennent alors de l'index des articles).

**La semaine du KiosKe** (`kioske/semaine.py`) : chaque vendredi 8 h (le moment où `plus-lus.xml` se fige), la
semaine finie est figée dans `data/semaines/<aaaa-ss>.json` : plus vus par catégorie (3 chacune), éditos datés de
la semaine, n° 1 de chaque jour, sources arrivées. Pages `/menu/semaine/` (la dernière et la liste) et
`/menu/semaine/<aaaa-ss>/`, flux `rss-semaine.xml` (lu par le bot Mastodon : `publier_semaine`) et
`rss-editos.xml`. Rien n'est figé sans journal d'accès lisible (le PC).

### Carte d'article

- **Format** : « carte à jouer » (ratio 2.5:3.5), image fixe en haut (35 % de la hauteur), texte
  défilant au milieu, boutons en bas (Précédent, ♡, 📤 partage, Suivant). Plein écran sur téléphone.
- **Petit écran** : sous ~375 px, les quatre boutons ne tiennent pas en une ligne (`.fav-heart` et `.share-btn`
  ont des marges de 0,8 rem). La barre reste sur une ligne ; à 480 px puis à 340 px et moins, ses marges et sa police sont
  réduites. Règles de `kioske/style_default.css`, après `:where(.panel-article) .article-nav`.
- **Ouverture en JavaScript** (accueil et pages de catégorie) : un clic simple sur une carte charge la
  page statique de l'article (`fetch`), en extrait `main.panel-article` et l'affiche par-dessus la page,
  dans `.carte-ouverte`. Le style (section « Carte d'article ouverte » de `kioske/style.css`) et le script
  (`kioske/js/carte_ouverte.js`) sont partagés avec la page statique. La page qui inclut le script
  inclut aussi `kioske/js/favoris.js` et `kioske/js/partage.js`, et ferme la carte sur Échap.
- **Adresse** : à l'ouverture, `history.pushState` met l'adresse de la page statique de l'article (lien
  partageable, rechargement possible). `popstate` referme ou rouvre la carte.
- **Fermeture** : « ← Retour », Échap, clic sur le fond sombre ou bouton précédent du navigateur. On
  retrouve le panneau ou la page de catégorie d'où l'on vient.
- **Précédent/Suivant** : article voisin dans l'ordre chronologique de tous les articles, chargé dans la
  même carte sans nouvelle entrée d'historique.
- **Lien normal conservé** : Ctrl+clic, Maj+clic, clic molette et navigation sans JavaScript ouvrent la
  page statique. Si le chargement échoue, le navigateur ouvre aussi la page statique.
- **Taille** : l'accueil est agrandi par `taille_defaut` (`kioske.cfg`, écrit au build dans le `style` de
  `<html>`, non modifiable par les visiteurs) ; ce zoom est annulé sur la carte ouverte pour qu'elle ait
  la taille de la page statique.

### Page Menu et code de conduite (pages statiques)

- **Adresses** : `/menu/` (index, avec le sommaire) et `/menu/<catégorie>/[<sous-catégorie>/]<document>/` : une page HTML par document, produite au build (comme les articles). `/code-de-conduite.html` : page statique, comme la page RSS.
- **Partage** : chaque page Menu (index et documents) a un bouton 📤 en bas de page, centré, avec « Partager » sous l'icône (`BOUTON_PARTAGE` dans `kioske/menu.py`, géré par `partage.js` comme sur les articles) : partage système, ou copie de l'adresse.
- **Accès** : le bouton Menu (menu sandwich) de la barre mène à `/menu/`, sur toutes les pages. Le code de conduite, Discord, Mastodon et les dispositions légales (`menu/Dispositions-legales.md`, à la racine du Menu, liées aussi en bas de l’accueil) sont dans le Menu, au thème choisi par le visiteur. Ce sont des liens, pas des panneaux.
- **Mise en page** : sommaire à gauche (catégories et sous-catégories repliables, document courant surligné), document à droite. Sur téléphone, le sommaire passe au-dessus du document.
- **Écrire un document** : un fichier `.md` dans `menu/<catégorie>/` (ou `menu/<catégorie>/<sous-catégorie>/`). En tête, un bloc facultatif :

  ```
  ---
  titre: Titre affiché
  description: Une phrase sous le titre
  ordre: 10
  ---
  ```

  Sans `titre`, le nom du fichier sert de titre. Sans `ordre`, l'ordre est alphabétique, après les éléments qui ont un `ordre` (plus petit = plus haut). Un fichier `_dossier.md` dans un dossier donne le `titre`, la `description` et l'`ordre` de la catégorie ou sous-catégorie (son corps est ignoré). Les fichiers et dossiers qui commencent par `.` ou `_` sont ignorés ; un dossier plus profond que la sous-catégorie est ignoré, avec un avertissement au build. Un fichier `.md` à la racine de `menu/` est une catégorie comme un dossier : son titre et son ordre viennent de son bloc de tête (sinon, son nom, avec « _ » et « - » remplacés par des espaces), son contenu est son unique document (`/menu/<nom>/`) ; dans le sommaire, c'est un simple lien. `menu/index.md` n'est pas une catégorie : son corps est le texte de la page d'index, mis en forme comme un document (titre et description du bloc de tête, sinon « Menu »).
- **Contenu** : Markdown avec les tableaux, le code délimité, les listes et les sauts de ligne simples (extensions `extra`, `sane_lists`, `nl2br`). Le HTML écrit dans un `.md` passe tel quel : n'y mettre que du contenu de confiance. Les images : une adresse `https://…` ; un chemin relatif ne marche pas.
- **Build** : `build/menu/` est reconstruit à chaque fois (un document supprimé ne reste pas en ligne). `build --simple` aussi.
- **Petit écran** : pas de menu déroulant. La barre garde le nom et les boutons ♡, 🔔, Menu sur une ligne ; les compteurs sont masqués sous 900 px.
- **Barre du haut** : la même partout (marque et compteurs, recherche, ♡, 🔔, bouton Menu). Elle vient de `valeurs_barre()` (`kioske/rendu.py`) et des fragments `kioske/gabarits/partiels/`.
- **Serveur** : nginx sert les pages du Menu comme des fichiers (`try_files $uri $uri/index.html`, nommer l'index : `$uri/` seul donne une 404 dans un bloc `location ~`) et `code-de-conduite.html` comme les autres pages à la racine. Règles dans `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh`.
- **Tests** : `MenuDuDossier` (tests/test_python.py) et `tests/test_menu_pages.js` (pages statiques, barre comparée à celle de l'accueil).
### Bouton précédent et historique

- **Panneaux de l'accueil** : un panneau ouvert par un clic ajoute une entrée d'historique
  (`history.pushState`, état `{ panneau, empile: true }`). Le bouton précédent du téléphone ou du
  navigateur le referme : on retrouve le panneau d'avant (par exemple la catégorie ouverte avant les
  favoris), sinon l'accueil. ×, Échap et le clic sur le fond sombre font `history.back()` : pas d'entrées
  qui s'empilent. `history.back()` n'agit qu'un instant plus tard : le panneau (ou la carte) est masqué
  avant l'appel, pour qu'un second appel (double appui, écouteur en double) ne remonte pas une entrée de
  trop. Changer de page dans un panneau remplace l'entrée, sans en ajouter.
- **Panneau rouvert au chargement** (adresse `/#cat=…`, retour depuis une page d'article) : aucune entrée
  ajoutée ; × referme sur place.
- **App installée** (`display-mode: standalone`), script `kioske/js/retour_app.js` inclus dans l'accueil, les pages
  d'article et les pages de catégorie : quand la page est la première de l'historique, une entrée « socle »
  est glissée dessous au premier geste (toucher, touche). Y revenir par le bouton précédent ramène à
  l'accueil ; sur l'accueil, on y reste. Dans un navigateur ordinaire, le script ne fait rien : précédent
  quitte le site normalement.
- **`from` ne sert qu'aux boutons** : le bouton précédent du navigateur ou du téléphone ne lit jamais le
  paramètre `from`, il suit l'historique. Seul le bouton « ← Retour » des pages d'article l'utilise.
- **Limite** : Chrome saute les entrées d'historique ajoutées sans geste. Sans avoir touché l'écran
  (défilement seul), ou en appuyant deux fois de suite sur précédent depuis l'accueil, l'app peut se fermer.

### Pages statiques

- **Architecture** : le build écrit une page d'accueil (`index.html`), une page par article
  (`articles/{id}-{slug}/index.html`) et une page par catégorie (`categories/{slug}/index.html`). Ce sont
  elles que voient les moteurs de recherche et les visiteurs sans JavaScript.
- **Bouton retour** (en haut à gauche) :
  - **Article** → l'adresse donnée par `from` (« ← Retour », ou « ← Retour à la catégorie »), sinon l'accueil ;
  - **Catégorie** → l'accueil (« ← Accueil »).
- **Paramètre `from`** : les liens vers un article disent d'où l'on vient. Depuis une page de catégorie :
  `/articles/abc123-titre/?from=%2Fcategories%2Fmedias%2F`. Depuis un panneau de l'accueil : `from` vaut
  `/#source=<clé>&p=<page>` ou `/#cat=<nom>&p=<page>`. L'accueil écrit cette ancre dans son adresse quand un
  panneau est ouvert, et la lit au chargement pour rouvrir le panneau à la bonne page. `from` doit être une
  adresse du site (commençant par un seul `/`), sinon le retour mène à l'accueil. Précédent/Suivant
  conservent `from`.
- **Identifiants persistants** : chaque article a un ID (12 caractères du hash SHA256 du lien) et un slug
  lisible (titre + 8 caractères du hash). Les catégories ont un slug issu du nom.

### Mise en page

- **Panneaux** : fond noir semi-transparent (70 %) autour du panneau, cliquable pour fermer ; croix × ;
  Échap. La croix de l'en-tête (`.fermer-entete`) est une barre pleine largeur, × au centre, sur ordinateur comme sur téléphone ; les tailles réduites des `@media` ne visent que la croix carrée (`.categorie-fermer:not(.fermer-entete)`), dont le × est centré par une grille. Un panneau remplit tout l'écran, au-dessus de la barre du haut (taille en % de son conteneur fixe, pour rester juste quand la page est agrandie) ; il se ferme par la croix × ou Échap, et ses cartes défilent à l'intérieur. Pour les sources et les
  catégories, la zone défilante est créée par le script ; pour les favoris et les résultats de recherche,
  c'est la grille elle-même (`.categorie-panneau > .grille` dans `kioske/style.css`).
- **Téléphone** (640 px et moins) : deux cartes par ligne, image en haut, seul le titre est affiché.
- **Écrans plus larges** : trois cartes par ligne jusqu'à 960 px, quatre au-delà ; blocs de catégories sur
  deux colonnes dès 900 px.
- **Lisibilité** : cartes et panneaux opaques ; seul le grand panneau principal est translucide
  (`opacite_panneau`).

Le CSS est dans `kioske/style.css`, inséré dans la page au build.

## Données, caches et images

- **`data/historique.db`** (SQLite, table `articles`) : tout ce qui a été récupéré. Rien n'y est effacé
  automatiquement. La page affiche les articles des sources **encore listées** : retirer une ligne de
  `sources/` cache ses articles sans les supprimer. `articles_par_source` limite l'affichage sans
  toucher à la base. Un flux injoignable ne fait rien disparaître.
- **`data/cache/`** : `previews_cache.json` (aperçus), `twitch_cache.json`, `images_echecs.json`. Une
  page ou une image en échec est réessayée après `delai_nouvel_essai_heures`.
- **`data/cache/pauses_flux.json`** : sites en pause après un **429** (trop de requêtes) sur un de leurs flux RSS,
  ou un 503 avec `Retry-After`. Tant que la pause dure, aucun flux de ce site n'est lu (la limite d'un site
  vaut pour tous ses flux ; `www.` ignoré), au lieu de le redemander toutes les 30 minutes. Durée : l'en-tête
  `Retry-After` (secondes ou date HTTP), sinon `pause_429_minutes` ; jamais plus de `pause_429_max_heures`. Les
  articles déjà en base restent affichés. Le journal du timer montre chaque pause (`site … en pause jusqu'à …`).
  Les pauses finies et les sites retirés des sources sont effacés du fichier à chaque build ; supprimer le
  fichier lève toutes les pauses. Les aperçus et Twitch n'en ont pas besoin : un aperçu en échec attend déjà
  `delai_nouvel_essai_heures`, et Twitch passe par yt-dlp.
- **Images des articles** : jamais copiées. Le navigateur les charge depuis le site d'origine (chaque
  visite envoie donc l'adresse du visiteur à ce site). Une image qui ne charge pas laisse la lettre de
  repli (cartes, pages d'article) ou disparaît de la galerie. Seules les adresses https sont gardées.
- **Cartes de partage** (`build/img/previews/<empreinte>-v4.jpg`, `kioske/previews.py`) : composées au build à
  partir de l'image d'origine, lue en mémoire et jamais écrite ; seule la carte est stockée, en JPEG progressif
  (qualité 82, `QUALITE_JPEG`) : 200 à 300 Ko, contre 1 à 2 Mo en PNG jusqu'à la v3. Les robots lisent `og:image`
  pour chaque article : le poids des cartes fait l'essentiel de leur trafic.
  - **Police** : Inter, celle du site (`static/fonts/inter.woff2`, variable : titre en gras, date en normal).
    Aucune dépendance aux polices de la machine (sur le serveur, DejaVu manquait : texte minuscule). Couvre le
    français et l'Europe de l'Ouest ; les lettres d'Europe centrale (ł, č, ő…) sortent en carré vide.
    Fichier illisible : police de Pillow à la même taille, avec un avertissement dans le journal.
  - **Sans image** : la première lettre du nom de la source, en grand (avant : toujours « H », de `https`).
    Une image fournie mais inutilisable laisse `[preview] image non utilisée … : raison` dans le journal.
  - **Version** (`VERSION_PREVIEW`) : elle fait partie du nom du fichier (`<empreinte>-v4.jpg`). Une carte est
    composée si elle n'existe pas dans la version actuelle ; le build ne lit ni ne retire les cartes des autres
    versions. Les cartes v1 à v3 ont été refaites et retirées du serveur (2026-11-24) ; si on augmente la version,
    il faudra refaire les cartes (une carte absente est recomposée à chaque build) et retirer les anciennes à la
    main, car la publication ne les supprime pas.
- L'ancien dossier `build/img/veille/` (copies d'images d'avant la bascule) est vidé à chaque build (`purger_images`).
  Une adresse `/img/veille/…` encore gardée dans le navigateur (favoris, historique, sauvegarde) est ignorée à
  l'affichage (`adresseImage`, `kioske/js/accueil_cartes.js`) : la carte prend la lettre de repli au lieu de demander
  le fichier (404).
- **Flux RSS produit** : `build/rss.xml` (les 100 articles les plus récents), avec le texte complet de chaque article. Pas de flux par catégorie (les anciens `rss/<nom>.xml` ont été retirés le 2026-11-24).

## Déploiement sur le serveur

**Vérifier le site après une mise en ligne** (depuis le PC, lecture seule) :

```bash
bash deploy/verifier_production.sh
```

Contrôle HTTPS et sa redirection, l'absence des anciens flux RSS (404), l'icône, la version du service worker (comparée à `build/sw.js`) et quelques fichiers clés. Code de sortie 1 en cas d'écart.


Le site est construit et servi par le serveur (Debian 13, nginx). Le projet vit dans
`~/kioske.fr`, la racine servie est la racine `/srv/kioske.fr` (demandée au terminal à l'installation, défaut : `/srv/kioske.fr`). L'IP publique est demandée par `deploy/verifier_serveur.sh`.

**Variable d'environnement `RACINE_WEB`** : chemin absolu du répertoire public où le site est publié
(défaut : `/srv/kioske.fr`). `deploy/kioske.sh` la demande une seule fois et la transmet aux scripts qu'il lance ;
lancé seul, chaque script la demande s'il ne la reçoit pas. Le timer systemd la reçoit de son unité.
Elle n'est pas dans `kioske.cfg`.

**Depuis le PC** : la fonction fish `kioske_update` (rsync avec `--delete`).

```bash
kioske_update --dry-run    # ce qui serait envoyé
kioske_update              # envoi vers <utilisateur>@<ip-du-serveur>:~/kioske.fr/
```

Elle fonctionne par **liste blanche** : elle n'envoie que ce qui sert au déploiement, à savoir `bin/`,
`kioske/`, `accueil/`, `sources/`, `static/`, `menu/`, `deploy/`, `kioske.cfg` et
`requirements.txt`. Tout le reste est exclu, notamment `build/` (le site généré reste sur le serveur),
`data/` (historique, caches, verrou), `tests/`, `docs/`, les venvs, `README.md`,
`TODO.md`, `.git/`, `CLAUDE.md`, `CHANGELOG.md`. Avec `--delete`, les fichiers exclus côté serveur ne sont pas retirés.
Une copie de l'ancienne fonction reste dans `~/.config/fish/functions/kioske_update.fish.avant-liste-blanche`.

**Sur le serveur**, en utilisateur normal (`<utilisateur>`) :

### Déploiement simple (nginx + fail2ban, certificats existants)

```bash
cd ~/kioske.fr
deploy/kioske.sh --certificat-ok nginx    # appelle deploy/deployer_nginx_simple.sh
deploy/kioske.sh fail2ban
```

Copie `deploy/kioske-nginx.conf`, teste et recharge nginx sans toucher aux certificats (idéal pour les mises à jour).

### Déploiement complet (veille + nginx + fail2ban + statut)

```bash
cd ~/kioske.fr
deploy/kioske.sh                          # tout, dans l'ordre
deploy/kioske.sh                          # tout, et demande l'adresse e-mail du certificat (Let's Encrypt)
deploy/kioske.sh veille                   # seulement la mise à jour (ce que lance le timer)
deploy/kioske.sh --simulation             # affiche sans rien lancer
```

| Étape | Ce qu'elle fait |
| --- | --- |
| `serveur` | `installer_serveur.sh` : venv, racine web, unités systemd, premier passage. |
| `veille` | `publier_public.py` : construit `build/` puis le copie dans la racine web. |
| `nginx` | `deployer_nginx.sh` : HTTP, puis HTTPS si le certificat existe. L'adresse e-mail est demandée au terminal (ou passée par `--email`). Option `--sans-certificat`. |
| `fail2ban` | Page « Tu es banni », filtres et jails du site (`kioske-scan`, `kioske-hors-site`, `kioske-interdit`, `kioske-debit`, `kioske-useragent`). Ignorée si la jail `sans_pitie` manque ; demande que l'étape `nginx` soit à jour. |
| `liens` | `deploy/liens/deployer_liens.sh` : compte `kioske-liens`, service des liens courts (127.0.0.1:8790), déclencheur root de rechargement nginx, purge nocturne, table `/etc/nginx/kioske-liens.map` (créée vide si absente, jamais écrasée ; lecture seule pour le service, qui écrit sa copie de travail dans `/var/lib/kioske-liens/` : le déclencheur root la met en place). |
| `statut` | `verifier_serveur.sh` : DNS, nginx, HTTPS, certificat, timer, âge de la dernière publication. |

**Service** : le timer `kioske-veille` lance `deploy/kioske.sh veille` à l'intervalle de `kioske.cfg`.
Les modèles sont dans `deploy/systemd/` ; `installer_serveur.sh` y remplace l'utilisateur, le dossier,
la racine web et l'intervalle. Le service tourne sous `<utilisateur>` (`Group` = son groupe principal, calculé
par `id -gn "$UTILISATEUR"`), avec `SupplementaryGroups=www-data`, `UMask=0002` et
`ExecStartPost=+chown -R www-data:www-data` sur la racine web.

```bash
systemctl list-timers kioske-veille.timer
journalctl -u kioske-veille.service -n 50
sudo systemctl start kioske-veille.service   # publier tout de suite
```

**Droits** : la racine web est en `www-data:www-data`, dossiers `2775`, fichiers `664`. `data/` et
`build/` appartiennent à l'utilisateur du service.

**nginx** : HTTPS seul avec HSTS, **TLS 1.3 seul**, 0-RTT refusé, version masquée, méthodes `GET` et `HEAD`, aucun envoi de données, en-têtes de sécurité, politique de contenu `default-src 'none'` puis, pour le site seulement (`'self'`) : images, styles, polices, scripts (ceux écrits dans les pages et `/theme.js`), `fetch` (`connect-src` : recherche, carte ouverte, favoris), `manifest.json` et `sw.js`. Rien ne peut être chargé depuis un autre site. Compression gzip du texte (HTML, CSS, JS, JSON, flux, SVG) : la page d'accueil fait environ 3 Mo non compressée.

**Liste blanche** : le site est statique, nginx ne sert donc que les adresses que le build produit. Chaque famille d'adresses a son bloc `location` ; tout le reste tombe dans `location /`, qui répond 404 et écrit une ligne dans `/var/log/nginx/<domaine>.hors-site.log` (en plus du journal d'accès). **En ajoutant un fichier ou un dossier à la racine du site (`static/`, ou une nouvelle sortie du build), l'ajouter aussi à cette liste**, dans `deploy/deployer_nginx.sh` (variable `EMPLACEMENTS`) et dans `deploy/kioske-nginx.conf`, sinon il sera refusé et ses visiteurs comptés comme des sondes.

| Adresse | Réponse |
|---|---|
| `/`, `/index.html`, `/rss.html`, `/hors-ligne.html`, `/rss.xml`, `/sitemap.xml`, `/robots.txt`, `/articles-index.json`, `/donnees-accueil.json` | servie (débit « pages ») ; `donnees-accueil.json` en `no-cache` comme les pages |
| `/articles/<id>-<titre>/`, `/categories/<nom>/` | servie, ou 404 ordinaire si la page a disparu |
| `/menu/`, `/menu/<catégorie>/[<sous-catégorie>/]<document>/` | servie (débit « pages ») |
| `/contact`, `/aboutme`, `/about`, `/a-propos`, `/apropos`, `/mentions-legales`, `/mentions`, `/legal` (adresses tentées, sans tenir compte de la casse ni du `/` final) | redirection 301 vers `/menu/dispositions-legales/` (règle `location ~*` dans `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh`) |
| `/l/<code>` | redirection 302 vers la liste partagée (table `/etc/nginx/kioske-liens.map`) ; code inconnu : 404 |
| `/api/lien` | `POST` seulement (JSON, 16 Ko au plus) : création d'un lien court, transmise au service local ; autre méthode : 403 ou 405 |
| `/manifest.json`, `/theme.js`, `/pluie.js`, `/sw.js`, `/favicon.svg`, `/favicon.ico`, `/preview.png`, `/apple-touch-icon.png`, `/icon-<taille>.png`, `/img/previews/<fichier>`, `/fonts/<fichier>` | servie (débit « fichiers ») |
| `/favicon.ico`, `/apple-touch-icon-….png`, `/browserconfig.xml`, `/ads.txt`, `/humans.txt`, `/security.txt`, `/.well-known/…` | 404 ordinaire : navigateurs et robots les demandent d'eux-mêmes |
| fichier ou dossier caché (`/.env`, `/.git/…`) | 404 (et ban immédiat par `kioske-scan`) |
| tout le reste | 404 et une ligne dans le journal hors-site |

**Débit** : par adresse IP, 10 pages par seconde (marge de 40) et 100 fichiers par seconde (marge de 300) ; 40 requêtes en cours à la fois pour les pages, 200 pour les fichiers statiques (images, polices, CSS, JS), chacun sur son compteur (`kioske_connexions` et `kioske_connexions_fichiers`). Au-delà : réponse 429. Avec un seul compteur, une galerie qui chargeait des dizaines d'images d'un coup (molette rapide) le faisait dépasser 40, et la page d'article cliquée recevait 429 (journal du 27/11). En HTTP/2, chaque requête en cours compte pour une connexion : avec la limite de 40 partout, une page qui demande des dizaines d'images d'un coup recevait des 429 en rafale, et fail2ban (`kioske-debit`, 60 réponses 429 en 10 minutes) pouvait bannir un vrai visiteur. Un navigateur ouvre au plus 128 requêtes à la fois par connexion HTTP/2 : il n'atteint pas 200.

**Règle à respecter dans la configuration** : aucun `add_header` dans un bloc `location`. Dans nginx, un `add_header` placé dans un `location` annule tous ceux du niveau `server` pour ce `location`. La durée de cache est donc choisie par une table `map $uri $kioske_cache_control` en tête de fichier et envoyée par un seul `add_header Cache-Control` au niveau `server`. Deux scripts de déploiement, qui écrivent **la même configuration** (à modifier ensemble ; le test `NginxAligne` de `tests/test_python.py` échoue si leurs blocs `location` divergent) :
- **`deploy/deployer_nginx.sh`** : complet, gère les certificats Let's Encrypt (appelle certbot) et déploie nginx. À utiliser lors de l'installation initiale ou pour renégocier les certificats.
- **`deploy/deployer_nginx_simple.sh`** : copie la configuration nginx depuis `deploy/kioske-nginx.conf`, teste, et recharge nginx sans toucher aux certificats. La racine (`root`) n'est pas écrite en dur : le marqueur `__RACINE_WEB__` de la configuration est remplacé par la racine demandée au terminal (défaut `/srv/kioske.fr`, ou `RACINE_WEB` si elle est passée). À utiliser pour mettre à jour la configuration si les certificats sont déjà en place (`deploy/kioske.sh --certificat-ok nginx`).

Les deux scripts testent la configuration et restaurent l'ancienne version si le test échoue. Le certificat couvre le domaine seul, sans `www`. Les anciennes variantes (`deployer-nginx-simple.sh` avec des tirets, `kioske-nginx-simple.conf`, `kioske.nginx.conf`) ont été supprimées le 2026-11-19.

**fail2ban** (`deploy/fail2ban/`) : `f2b.sh` (copie de `~/fail2ban_hardened/f2b.sh`) installe la page « Tu es banni » et l'action `nginx-geo-ban` ; le ban est appliqué par nginx (sauf `kioske-debit`, banni par le pare-feu avec `iptables-multiport` sur http et https : le robot n'atteint plus nginx), le SSH n'est pas concerné. Cinq filtres et leurs jails (`kioske.jail.conf`, installé dans `/etc/fail2ban/jail.d/kioske.local`) :

| Jail | Ce qui compte | Seuil | Premier ban |
|---|---|---|---|
| `kioske-scan` | sonde connue : fichier caché, extension étrangère au site (`.php`, `.sql`, `.zip`, `.env`…), installation WordPress (`install.php`, `wp-admin/install.php`, `setup-config.php`, avec ou sans `?step=`), dossier ou fichier de scanner (`/wp-…`, `/phpmyadmin`, `/admin`, `/api`, `/cgi-bin`, `/secrets.json`, `/credentials`, `/appsettings.json`…), en HTTP comme en HTTPS | 1 demande | 7 jours |
| `kioske-hors-site` | chaque ligne du journal hors-site | 3 en 10 minutes | 1 heure |
| `kioske-interdit` | requête illisible (400), autre méthode que GET/HEAD (405), envoi de données (413, 414) | 2 en un jour | 7 jours |
| `kioske-debit` | réponse 429 (débit dépassé) | 60 en dix minutes | 1 heure (doublée à chaque récidive, 52 semaines au plus) |
| `kioske-useragent` | user-agent contenant « RootEvidence », « ShapBot » ou « RiverBot » (casse ignorée), ou faux navigateurs à adresses tournantes : « iPhone OS 13_2_3 », et Chrome 142 sur Mac (user-agent exact seulement) | 1 requête | 7 jours (doublés à chaque récidive, 52 semaines au plus) |

La durée double à chaque récidive (`bantime.increment`), jusqu'à un an. **Adresses partagées** (`ip_partagees`, `kioske.cfg`, section `[serveur]`) : les plages de Cloudflare (app 1.1.1.1 et WARP, une partie du relais privé d'iCloud) et des robots de Google et Bing ne sont jamais bannies par `kioske-scan`, `kioske-hors-site` et `kioske-interdit`, car un seul scanner derrière une adresse partagée ferait bannir tous ses utilisateurs, et les robots d'indexation font le référencement ; `kioske-debit` les bannit quand même si elles inondent le site. La jail générale `nginx-404` de Script_VPS ne lit plus le journal de kioske.fr (depuis le 2026-11-19). Ne comptent jamais : une réponse 200, une page d'article ou de catégorie disparue, le texte d'une recherche (ce qui suit le `?`), `sitemap.xml.gz`, et les adresses de `ip_jamais_bannies` (`kioske.cfg`, section `[serveur]` : le serveur et le réseau local par défaut).

```bash
sudo fail2ban-client status kioske-scan      # bans en cours d'une jail
sudo fail2ban-client unban <IP>              # débannir une adresse, dans toutes les jails
sudo bash deploy/fail2ban/debannir_jail.sh kioske-debit   # débannir toutes les adresses d'une jail (kioske-debit par défaut)
sudo tail /var/log/nginx/kioske.fr.hors-site.log   # ce que les robots cherchent
```

Pour assouplir une jail : augmenter `maxretry` ou réduire `bantime` dans `deploy/fail2ban/kioske.jail.conf`, puis relancer `deploy/kioske.sh fail2ban`. Risque connu : un moteur de recherche qui redemande trois anciennes adresses du site en dix minutes est banni un jour (pour l'adresse IP utilisée) ; si le référencement en souffre, monter le seuil de `kioske-hors-site`.

**Mettre en ligne cette configuration** (certificats déjà en place) : envoyer le projet, puis sur le serveur `bash deploy/kioske.sh --certificat-ok nginx fail2ban`. L'étape nginx doit passer avant fail2ban : c'est elle qui crée le journal hors-site.

### Après la réorganisation du 2026-11-11

1. `kioske_update --dry-run`, puis `kioske_update`.
2. Sur le serveur : `bash deploy/installer_serveur.sh`. Il déplace l'ancien `img/` dans `build/img/`,
   réinstalle les unités systemd et lance un passage.
3. Vérifier : `bash deploy/verifier_serveur.sh`.
4. Retirer ensuite l'exclusion `/img/` de `kioske_update`.

## Référencement

Accueil (`render_page`, `kioske/rendu.py`) : titre de 50 à 60 caractères (`nom` de `kioske.cfg` suivi de
« veille des médias indépendants et des luttes »), description de 100 à 130 caractères (au-delà, les moteurs
la coupent), et un `<h1>` du même texte, caché à l'écran (`sr-only`) mais lu par les moteurs et les lecteurs
d'écran. Titres sans niveau sauté : `h1` > `h2` (galeries, panneaux, catégories hors panneau) > `h3` (catégories
d'un panneau). Le CSS et le JS repèrent ces titres par leur rôle (`titre-du-panneau`, `titre-categorie`), pas par
la balise. La page a une adresse canonique, des balises Open
Graph et Twitter (image `preview.png`). La page d'entrée (`/`, `render_entree()` et `kioske/gabarits/entree.html`), qui demande JavaScript, porte le même titre, la même description et les mêmes balises Open Graph et Twitter (`TITRE_ACCUEIL`, `DESCRIPTION_ACCUEIL` dans `kioske/rendu.py`, `og:url` vers `/`) : un lien vers https://kioske.fr/ partagé sur Discord ou Mastodon affiche l'aperçu de l'accueil, et non « KiosKe.fr : entrée ». Il y a aussi un `robots.txt` (généré par `texte_robots()` : seuls les robots des moteurs de recherche et des aperçus de liens sont autorisés, listes `ROBOTS_MOTEURS` et `ROBOTS_APERCUS` dans `kioske/construction.py` ; tous les autres robots sont exclus par `Disallow: /`, dont les robots d'IA de la liste `ROBOTS_IA` ; nginx répond 403 à ces robots d'IA, sauf sur `/robots.txt` pour qu'ils puissent lire leur exclusion (maps `kioske_robot_interdit` et `kioske_refus_robot`, même liste dans `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh`) et limite les autres robots par la zone `kioske_robots_ia`, comptée **par nom de robot** et non par IP, car Amazonbot et d'autres changent d'adresse AWS à chaque requête) et un `sitemap.xml` (accueil, catégories, Menu, avec `<lastmod>` : date du fichier). Données structurées schema.org (`WebSite`, JSON-LD) sur l'accueil. **Pages d'article** : leur `<link rel="canonical">` pointe vers l'article d'origine (le KiosKe n'en publie qu'un résumé : les moteurs créditent la source, pas de contenu dupliqué) ; `og:url` reste la page du KiosKe pour le partage ; elles ne sont donc pas dans le sitemap. Elles portent `article:published_time`. **Performance de l'accueil** : la page ne contient plus les articles des panneaux (`donnees-accueil.json`, chargé à la demande) : 56 Ko compressés au lieu de 1,5 Mo, et le fichier de données 481 Ko compressés (les articles n'y sont qu'une fois) ; les 5 premières cartes de la grande galerie se chargent sans attendre (la première en `fetchpriority="high"`), les suivantes en différé. Chaque flux RSS est
déclaré dans l'en-tête.

## PWA (Progressive Web App)

Le site est compatible PWA : il peut être installé sur un téléphone ou un ordinateur comme une
application native, et fonctionne partiellement hors ligne.

**Fichiers PWA** :
- `static/manifest.json` : métadonnées de l'application (nom, description, icônes en 5 tailles, screenshots, theme colors).
- `static/sw.js` : service worker pour le caching des assets statiques et la résilience hors ligne.
- `static/icon-96.png` … `icon-512.png`, `apple-touch-icon.png` (180 px), `favicon.svg` : icône de l'application, une pluie matricielle aux couleurs du thème trans. Source : `apercu/icone.svg` (tirage fixe, graine 92). Régénérer avec `rsvg-convert -w N -h N apercu/icone.svg -o static/icon-N.png`.
- `static/favicon.ico` (16, 32 et 48 px) : pour les pages sans `<link rel="icon">` (flux XML) et les lecteurs RSS. Tiré de `static/favicon.svg` : `rsvg-convert` en 16, 32 et 48 px, puis Pillow (`Image.save("static/favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)], append_images=[…])`, venv du projet). À régénérer si le dessin change.

**Service Worker** (`static/sw.js`). Sa version (`CACHE_VERSION`) est calculée au build : empreinte SHA-256 des fichiers de `static/` (sauf `sw.js`), des feuilles `kioske/style_*.css` et du texte de `sw.js`. Elle ne change que si l'un d'eux change ; `build/sw.js` reçoit `kioske-<12 caractères>`. Rien à faire à la main :
- **Cache-first** : assets statiques (CSS, JS, fonts, icônes). Se chargent depuis le cache si disponibles.
- **Network-first** : toutes les pages (accueil, `/articles/…/`, `/categories/…/`, `.html`), flux RSS, images. Vérifient le réseau d'abord, cache en fallback si hors ligne.
- **Page hors ligne** : sans réseau, une page qui n'est pas en cache affiche `static/hors-ligne.html` (préchargée à l'installation, sans script, liens vers l'accueil et le Menu). Les autres fichiers absents du cache échouent normalement.

**Installation** :
- **Bouton « ⬇ Installer l'app »** : dans la page Paramètres (attribut `data-reglage="installer"`, géré par `kioske/js/installation_pwa.js`). Le panneau d'infos a été supprimé.
- **Via le navigateur** :
  - **Téléphone** (Chrome, Firefox, Edge) : visiter le site, puis « Installer » dans le menu du navigateur.
  - **Ordinateur** (Chrome, Edge) : visiter le site, cliquer sur l'icône « Installer » dans la barre d'adresse.
- **Raccourcis de l'app** (`shortcuts` du manifest, appui long ou clic droit sur l'icône) : Rechercher (`/?recherche`, curseur dans le champ), Mes favoris (`/menu/favoris/`), Personnaliser mon flux (`/?flux=personnaliser`), Menu (`/menu/`). `/?recherche` et `/?favoris` sont lues par `kioske/js/accueil_adresse.js`.

**Cache headers** (nginx) :
- Service worker (`sw.js`) : `no-cache, max-age=0` (toujours vérifier les mises à jour).
- Manifest (`manifest.json`) : `max-age=86400` (1 jour).
- Feuilles de thème (`style_<thème>.css`) : `no-cache, must-revalidate, max-age=0` (revérifiées à chaque chargement : le nom ne change pas quand le contenu change).
- Icônes PWA, polices, `favicon.svg`, `favicon.ico` : `max-age=31536000, immutable` (1 an).
- Cartes de partage (`/img/`) : `max-age=2592000` (30 jours).
- Flux RSS/XML : `no-cache, max-age=0` (pas de cache, rafraîchir régulièrement).
- Tout le reste (pages, `articles-index.json`) : `max-age=1800` (30 min, durée du timer).
- Les réponses d'erreur n'ont pas de `Cache-Control`.

**Mise à jour du cache** :
Le cache est versionné par empreinte (voir « Service Worker »). Un changement dans `static/` ou dans une feuille de thème donne une nouvelle version ; les anciens caches sont supprimés au chargement suivant.

## Limites

- **Configuration nginx à déployer et à vérifier** : la correction des en-têtes (voir « Déploiement ») n'a
  pas pu être testée avec nginx sur le PC. Après `bash deploy/deployer_nginx_simple.sh` sur le serveur, contrôler que
  `curl -sI https://kioske.fr/` affiche `content-security-policy`, `strict-transport-security`,
  `cache-control` et `content-language: fr`, puis essayer la recherche et l'ouverture d'une carte. La CSP est appliquée aux pages
  pour la première fois : si un élément ne s'affiche plus, la console du navigateur indique la règle en cause.
- **Titres et résumés des flux** : insérés tels quels dans le HTML des panneaux par le JavaScript de
  l'accueil ; un flux malveillant pourrait y injecter du code.
- Un flux injoignable est ignoré avec un message `[flux] …` ; la page est construite sans lui.
- Twitch passe par yt-dlp. Une vidéo réservée aux abonnés ou supprimée est ignorée avec un message.
- Les aperçus viennent de la page de l'article ; certains sites ne fournissent pas d'image.
- La base n'est jamais purgée : sans `articles_par_source`, la page grossit avec le temps.

- **Pages du Menu et code de conduite : règles nginx dans `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh` (les deux ensemble).** Elles se déploient avec `deploy/kioske.sh nginx` sur le serveur, à refaire après chaque modification de ces fichiers.

## Licences

**kioske.fr** : GNU General Public License v3 (`LICENSE`). Vous pouvez copier, modifier et distribuer ce projet
sous les termes de la GPL v3.

Articles et vidéos de la veille : leurs auteur.ice.s et sites respectifs. Police Russo One (titres, marque,
navigation) : SIL Open Font License (`static/fonts/OFL.txt`). Police Inter (texte courant, sous-ensemble latin
`static/fonts/inter.woff2`) : SIL Open Font License (`static/fonts/OFL-Inter.txt`).
