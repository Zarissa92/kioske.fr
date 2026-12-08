# KiosKe.fr

Documentation technique de la version 2.0 : architecture, dépendances, logigrammes, exploitation

État du dépôt au {{date}} (copie de travail). Dépôt : `~/kioske.fr` sur le PC, envoyé sur le serveur (Debian 13) par `kioske_update`.

Rédigé à partir du code et des fichiers du projet (README, CLAUDE.md, TODO.md, CHANGELOG.md, `docs/specifications-techniques.md`). Source de ce document : `docs/documentation/` ; PDF refait par `venv_blog/bin/python outils/documentation_pdf.py`. Les chiffres (modules, fichiers, tests) et le schéma des imports sont tirés du dépôt à chaque fabrication. Le PDF ne charge rien d'externe.

## 1. En bref

KiosKe.fr est un agrégateur de médias indépendants, de luttes et de voix LGBTQIA+. Un programme Python récupère les flux RSS et les chaînes Twitch suivis, puis produit un site statique : des pages HTML, du JavaScript, du CSS et des fichiers JSON. Un serveur nginx sert ces fichiers. Le visiteur n'a rien à installer.

- Pas de base de données, pas de PHP, pas de framework côté site. La seule base est un fichier SQLite côté veille (`data/historique.db`), jamais servi.
- Pas de pistage, pas de publicité, pas de service tiers pour la page elle-même : polices, scripts et feuilles de style sont hébergés sur le serveur.
- Le serveur reconstruit le site toutes les 30 minutes (timer systemd) : la veille, la construction et la publication tournent sur la même machine que nginx.
- L'adresse `/` est une page d'entrée ; le KiosKe lui-même est à `/site/`.
- Chaque jour, les articles les plus lus forment le top du jour : on peut les « récupérer » en version **mythique**, aux couleurs de leur sujet.
- Les favoris, les mythiques et l'historique des lectures restent dans le navigateur. Une liste partagée par lien court est gardée 30 jours sur le serveur, et seulement dans ce cas.

## 2. Principes du projet

Ces principes viennent des consignes de la mainteneuse (CLAUDE.md, README). Ils expliquent beaucoup de choix techniques.

| Principe | Conséquence concrète |
| --- | --- |
| Logiciel libre, auto-hébergement | Le site tourne sur un serveur virtuel (VPS) loué chez un hébergeur (Ionos) et administré par la mainteneuse. |
| Pas de dépendance aux géants | Polices (Russo One, Inter), scripts et CSS servis par le site. Aucun CDN, aucune police Google. |
| Sobriété | Site statique, JavaScript limité, page d'accueil compressée, images d'aperçu en JPEG, mode sobre (sans pluie, halo ni animation). |
| Lisibilité et accessibilité | Titres h1 à h3 sans niveau sauté, lecteurs d'écran (copies des galeries masquées), réduction des animations et contraste renforcé respectés. |
| Pas de mesure d'audience | « Les plus vus » et le top du jour sont calculés à partir du journal nginx, sans rien ajouter côté visiteur. |
| Uniformité | Un même élément a la même allure partout : un favori a la même bordure dans les galeries, les panneaux et « Mes favoris » ; toutes les mythiques tournent sur leur drapeau. |

## 3. Architecture

La figure 1 montre les composants et leurs échanges. Le PC sert à écrire et tester ; seul le serveur publie.

![Figure 1. Vue d'ensemble : sources, veille, publication, nginx, liens courts et navigateur.](figures/architecture.dot)

### Les quatre temps d'une mise à jour

1. **Veille** (`bin/build_site.py`) : lit `sources/`, interroge les flux et Twitch, enregistre les articles dans `data/historique.db`, puis écrit `build/`.
2. **Publication** (`bin/publier_public.py`) : copie dans la racine web `/srv/kioske.fr` les seuls fichiers qui ont changé.
3. **nginx** sert la racine web en HTTPS, n'accepte que les adresses connues, limite le débit, passe les liens courts au service `kioske-liens`, et envoie les erreurs aux journaux que lit fail2ban.
4. **Navigateur** : charge la page, puis le bundle JavaScript ; les images viennent directement des sites d'origine.

## 4. Dépendances

Ce chapitre reprend `docs/dependances.md` (même contenu, schémas en Mermaid), à mettre à jour en même temps.

> En bref : 5 bibliothèques Python pour le site, plus `apprise` pour le robot Mastodon (toutes dans `requirements.txt`) ; aucune bibliothèque JavaScript dans le site ; sur le serveur, seulement python3, nginx, certbot et fail2ban à installer. Aucun CDN, aucun service tiers.

### 4.1 Dépendances internes (modules Python)

La figure 2 montre quel module importe quel autre. Elle est tirée du code à chaque fabrication de ce document. `construction.py` est le chef d'orchestre du build ; `config.py` est importé presque partout : toute valeur y est lue une seule fois depuis `kioske.cfg`. Le paquet compte {{nb_modules}} modules.

![Figure 2. Imports entre les modules du paquet kioske/ (tirés du code). En jaune : bibliothèques externes.](figures/imports.dot)

`semaine` et `construction` s'importent l'un l'autre : `construction` importe `semaine` en tête de fichier, mais `semaine` n'importe `construction`, `menu`, `rendu` et `sources` qu'à l'intérieur de ses fonctions, ce qui évite la boucle au chargement. `historique`, `plus_lus`, `reseau`, `sources` et `texte` n'importent aucun autre module du paquet.

### 4.2 Dépendances externes (Python)

`requirements.txt` est écrit pour le serveur : `deploy/installer_serveur.sh` l'installe dans `venv/`. Le PC installe le même fichier dans `venv_blog/` (`apprise` y est inutile, mais sans effet). Les versions sont figées.

| Bibliothèque | Version | Rôle | Utilisée par |
| --- | --- | --- | --- |
| feedparser | 6.0.10 | Lecture des flux RSS et Atom | `flux.py` |
| sgmllib3k | 1.0.0 | Installée avec feedparser | indirecte |
| legacy-cgi | 2.6.4 | Module `cgi` absent de Python 3.13 (celui de Debian 13), nécessaire à feedparser | indirecte |
| yt-dlp | 2026.10.26 | Liste des vidéos des chaînes Twitch | `twitch.py` |
| Pillow | 11.0.0 | Composition des images d'aperçu (JPEG) | `previews.py` |
| markdown | 3.7 | Rendu des documents du Menu, des éditos et de ce document | `menu.py`, `outils/edito_apercu.py`, `outils/documentation_pdf.py` |
| apprise | 2.3.0 | Envoi des messages du robot Mastodon (la simulation et les tests du robot s'en passent) | `bot_mastodon/publier_mastodon.py` |

Tout le reste n'utilise que la bibliothèque standard. Modules à connaître : `tkinter` (outils graphiques du PC, paquet `tk` sous Arch), `zoneinfo` (fuseau `Europe/Paris`, données `tzdata` du système), `sqlite3` (historique des articles, articles déjà publiés par le robot), `fcntl` (verrous, Linux seulement), `http.server` (service des liens courts). Le Python système n'est utilisé que par le service des liens courts (bibliothèque standard seule).

### 4.3 Outils locaux et robot Mastodon

La figure 3 montre les imports des outils du PC (`outils/`) et du robot Mastodon (`bot_mastodon/`). Les outils graphiques n'utilisent que tkinter ; `documentation_pdf.py` lance deux commandes du système.

![Figure 3. Outils du PC et robot Mastodon. En jaune : bibliothèques externes ; cadres à onglets : commandes du système.](figures/outils_robot.dot)

### 4.4 Dépendances système (serveur)

| Paquet Debian | Rôle | Installé par |
| --- | --- | --- |
| python3, python3-venv | Build de la veille (dans `venv/`), service des liens courts (Python du système) | `deploy/installer_serveur.sh` |
| nginx | Serveur web HTTPS, liste blanche, débit, redirections, relais de `/api/lien` | `deploy/deployer_nginx.sh` |
| certbot (Let's Encrypt) | Certificat HTTPS | `deploy/deployer_nginx.sh` |
| fail2ban | Bannissement des sondes et des abus (5 jails) | paquet à la main (`apt-get install fail2ban`), jails par `deploy/kioske.sh fail2ban` |
| systemd | Minuteurs et services (figure 4) | présent ; unités posées par `installer_serveur.sh`, `deploy/liens/deployer_liens.sh`, `bot_mastodon/deploy_bot.sh` |

Commandes du système utilisées par les scripts (toutes dans une Debian 13 de base, sauf parfois `curl`) : `bash` (jamais `sh`, qui est `dash`), `systemctl` et `journalctl`, `curl` (vérifications, `abonnes_rss.sh`), `openssl` (dates des certificats), `tar` (sauvegarde), `gzip` et `zcat` (journaux), `dpkg`, `awk`, `sed`, `find`.

![Figure 4. Minuteurs et services systemd du serveur, et ce qu'ils lancent.](figures/services.dot)

La figure 5 donne l'ordre d'installation : chaque étape a besoin de celle qui la précède.

![Figure 5. Ordre d'installation sur le serveur.](figures/installation.dot)

### 4.5 Dépendances du navigateur

CSS : une feuille commune (`style_default.css`, `style_porte.css`, `style_favoris.css` et `style_menu.css` réunies, appelée par chaque page) et une surcouche par thème ; `style_sobre.css` s'y ajoute en mode sobre. Pas de `transition: all` (`--transition-survol` pour les boutons et liens) ; `!important` réservé à quelques cas commentés (`[hidden]`, porte sans JavaScript, curseur d'attente, réduction des animations, mode sobre) ; les fonds et textes fixes répétés sont des variables (`--fond-sombre`, `--fond-bouton`, `--texte-sur-couleur`…).

Aucune bibliothèque JavaScript externe. Le JavaScript est un bundle unique (`build/js/kioske.<empreinte>.js`) fait de {{nb_js}} fichiers de `kioske/js/`, assemblés dans l'ordre fixé par `ORDRE_BUNDLE` (`kioske/javascript.py`). Son nom change avec son contenu, ce qui permet un cache de longue durée sans risque. La politique de contenu nginx (CSP) n'autorise que `'self'` ; les images restent la seule exception, car elles viennent des sites d'origine. À part du bundle : `theme.js` (nom à empreinte), `sw.js` (service worker), `entree.js` (page d'entrée) et `pluie.js`.

Tous les fichiers du bundle partagent la même portée : un fichier dépend d'un autre quand il utilise un nom (fonction, variable) que l'autre déclare au premier niveau. Un fichier peut appeler un fichier placé après lui dans le bundle : les appels se font après le chargement complet. La figure 6 regroupe les fichiers par rôle ; le tableau qui suit donne le détail.

![Figure 6. Appels entre les fichiers du bundle. En jaune : le cœur (favoris et données) ; flèches en pointillé : le cœur qui rappelle l'accueil.](figures/js_appels.dot)

| Fichier | Utilise des noms de |
| --- | --- |
| `favoris` | `mythiques` |
| `mythiques` | `favoris`, `etiquettes`, `favoris_partage`, `accueil_recherche` |
| `etiquettes` | `favoris` |
| `favoris_partage` | `favoris`, `etiquettes`, `accueil_favoris`, `accueil_cartes` |
| `historique` | `favoris`, `mythiques`, `collection`, `graphe`, `accueil_favoris`, `accueil_historique`, `barre` |
| `notes` | `accueil_favoris` (`cheminInterne`) |
| `accueil_favoris` | `etiquettes` (≈30 noms), `favoris_partage` (≈16), `favoris`, `historique`, `mythiques`, `notes`, `accueil_cartes`, `barre` |
| `accueil_panneaux` | `etiquettes`, `galerie`, `favoris`, `accueil_cartes`, `accueil_favoris`, `accueil_historique`, `mythiques`, `donnees_accueil`, `accueil_recherche`, `mon_kioske`, `barre` |
| `accueil_historique` | `accueil_adresse`, `accueil_favoris`, `favoris`, `galerie` |
| `accueil_recherche` | `accueil_cartes`, `accueil_historique`, `accueil_panneaux` |
| `accueil_adresse` | `accueil_panneaux`, `accueil_recherche`, `accueil_cartes`, `accueil_historique`, `donnees_accueil` |
| `accueil_clavier` | `carte_ouverte`, `accueil_historique` |
| `accueil_personnalisation` | `flux_personnalise`, `galerie`, `mon_kioske`, `barre` |
| `galerie` | `donnees_accueil`, `favoris`, `flux_personnalise`, `mythiques` |
| `mon_kioske` | `flux_personnalise`, `accueil_personnalisation`, `galerie`, `nouveautes`, `accueil_cartes`, `barre` |
| `flux_personnalise` | `mon_kioske`, `barre`, `notifications`, `accueil_personnalisation`, `accueil_favoris`, `accueil_historique`, `accueil_panneaux`, `donnees_accueil`, `galerie` |
| `notifications` | `flux_personnalise`, `accueil_historique`, `barre` |
| `nouveautes` | `galerie`, `accueil_favoris`, `favoris`, `historique`, `flux_personnalise`, `mythiques`, `mon_kioske`, `barre` |
| `collection` | `accueil_favoris` (`boiteCarte`), `mythiques`, `favoris`, `galerie`, `nouveautes`, `accueil_recherche`, `barre` |
| `graphe` | `accueil_favoris` (`boiteCarte`), `etiquettes`, `favoris`, `mythiques`, `notes`, `barre` |
| `carte_ouverte` | `favoris`, `mythiques`, `etiquettes` |
| `page_article` | `accueil_favoris` (`cheminInterne`) |
| `retour_app` | `barre` |
| `page_categorie` | `carte_ouverte` (`fermerCarte`) |
| `partage` | `favoris_partage` (`adresseDePartage`) |

Aucun nom emprunté : `accueil_cartes`, `donnees_accueil`, `barre`, `images_repli`, `service_worker`, `installation_pwa`, `rafraichissement`, `page_rss`. Renommer une fonction de premier niveau demande donc de chercher ses usages dans tout `kioske/js/`, `static/` et `tests/`.

### 4.6 Poste de travail

Rien de ceci ne va sur le serveur. Paquets Arch (Garuda) : `python` (avec `venv_blog/`), `nodejs` et `npm` (tests du JavaScript : jsdom 26 et Playwright 1.49 dans `tests/node_modules/`, figés par `tests/package-lock.json`), `chromium` (captures Playwright), `graphviz` et `python-weasyprint` (ce document), `tk` (`outils/kioske_gui.py`). L'envoi du projet passe par rsync et la fonction fish `kioske_update`.

## 5. Organisation du dépôt

« Envoyé » : copié sur le serveur par `kioske_update` (liste blanche de la fonction fish). « En ligne » : ce qui finit dans le site public, toujours à travers le build.

> Le fichier `.rsync-filter` n'est pas utilisé par `kioske_update` : la liste blanche est dans la fonction fish elle-même.

| Dossier | Contenu | Envoyé au serveur | En ligne |
| --- | --- | --- | --- |
| `kioske.cfg` | Tous les réglages : domaine, thèmes, veille, serveur, panneaux, mythiques | Oui | Non (lu par Python et par les scripts bash) |
| `sources/` | `RSS_feeds.txt` (copie de la liste du bot Discord), `Twitch_feeds.txt`, `francaises.txt` (sources prioritaires), `flux_corrige_main.txt` (noms et exclusions) | Oui | Non (lu au build) |
| `menu/` | Documents Markdown de la page Menu ({{nb_documents_menu}} documents) et éditos (`menu/Éditos/`), écrits à la main | Oui | Converti en pages |
| `kioske/` | Paquet Python ({{nb_modules}} modules), gabarits HTML, feuilles CSS des thèmes, {{nb_js}} fichiers JavaScript | Oui | Non (le build en tire les pages, le CSS et le bundle) |
| `static/` | Fichiers publiés tels quels : 404, hors-ligne, page de ban, polices, icônes, `sw.js`, `manifest.json`, `theme.js`, `pluie.js` | Oui | Oui |
| `accueil/` | Texte du code de conduite | Oui | Converti en page |
| `bin/` | Points d'entrée : `build_site.py`, `publier_public.py`, raccourci `kioske` | Oui | Non |
| `deploy/` | Scripts serveur : `kioske.sh`, `installer_serveur.sh`, `deployer_nginx.sh`, `deployer_nginx_simple.sh`, `verifier_serveur.sh`, `verifier_production.sh`, `sauvegarder.sh`, `systemd/`, `fail2ban/`, `liens/` | Oui | Non |
| `bot_mastodon/` | Robot Mastodon (son `README.md`) | À part (rsync à la main, `Deploiement.md`) | Non |
| `data/` | Historique SQLite, caches, verrou de build, instantané des plus lus, semaines figées | Non | Non (sauvegardé sur le serveur) |
| `requirements.txt` | Dépendances Python | Oui | Non |
| `tests/` | {{nb_tests_js}} fichiers de tests jsdom, tests Python ({{nb_tests_python}} tests), styles de référence, captures visuelles | Non | Non |
| `outils/` | Application graphique `kioske_gui.py` (réglages et éditos), `conditions_test.py`, `ban.sh`, `analyse_robots.sh`, `abonnes_rss.sh`, ce générateur de PDF | Non | Non |
| `build/` | Le site généré (hors git, jamais édité à la main) | Non (construit sur le serveur) | Copié dans la racine web |
| `docs/`, `README.md`, `CLAUDE.md`, `CHANGELOG.md`, `TODO.md` | Documentation, journal des modifications, chantiers | Non | Non |

## 6. Construction du site (build)

Lancée par `bin/build_site.py`, puis par le timer sur le serveur. Un seul build à la fois : le suivant attend la fin du précédent (verrou `data/build.lock`, `verrou.py`).

![Figure 7. Logigramme du build. Options : --simple (sans réseau), --no-twitch, --no-previews, --no-cache.](figures/build.dot)

| Étape | Ce qu'elle produit | Module principal |
| --- | --- | --- |
| 1. Sources | Liste des flux et des chaînes actifs | `sources.py` |
| 2. Articles | Articles des flux RSS, vidéos Twitch, enregistrement dans `historique.db` ; un site qui répond 429 est mis en pause | `flux.py`, `twitch.py`, `historique.py`, `reseau.py` |
| 3. Aperçus | Titre et image lus sur la page de chaque article (Open Graph) | `apercus.py` |
| 4. Images | Seules les adresses https sont gardées, telles quelles | `images.py` |
| 5. Catégories | Catégories et panneaux de l'accueil | `sources.py` |
| 6. Pages d'articles et de catégories | Images d'aperçu JPEG manquantes (`build/img/previews/`, version `VERSION_PREVIEW` dans le nom), puis `build/articles/<id>-<titre>/index.html` et `build/categories/<nom>/index.html` | `previews.py`, `rendu_statique.py`, `gabarits/` |
| 7. Index | `articles-index.json` (recherche et favoris) | `construction.py` |
| 8. Pages principales | Classements d'après le journal nginx (« Les Unes du Jour », « Les plus vus », top du jour) ; KiosKe (`/site/`) et ses données : `donnees-accueil.json` (panneaux), `galeries.json` (listes des galeries), `top-jour.json` (top du jour et types de mythiques), `nouveautes.json` ; flux `rss.xml` (sauf `--simple`), `plus-lus.xml`, `rss-menu.xml`, `rss-semaine.xml`, `rss-editos.xml`, `rss-mises-a-jour.xml` ; entrée (`/`), code de conduite, Menu (éditos compris), « Mes favoris », La semaine | `construction.py`, `rendu.py`, `plus_lus.py`, `mythiques.py`, `menu.py`, `rss.py`, `semaine.py` |
| 9. Fichiers statiques | Copie de `static/`, CSS des thèmes (partie commune des thèmes néon, `style_neon_commun.css`, insérée à la place de leur `@import`), du mode sobre et des mythiques, fichiers à empreinte (`build/js/kioske.<empreinte>.js`, `build/js/theme.<empreinte>.js`, `build/css/kioske.<empreinte>.css`), `robots.txt`, `sitemap.xml`, service worker, puis copies `.gz` de tous les fichiers texte | `javascript.py`, `themes.py`, `construction.py` |

> Le build et la publication écrivent un fichier temporaire, puis le renomment (`ecrire_fichier`, `menu.py` ; `copier_si_change`, `construction.py`). nginx sert la racine web pendant la copie ; un visiteur reçoit l'ancien fichier ou le nouveau, jamais un fichier à moitié écrit.

> Le build `--simple` ne lit ni flux, ni chaîne, ni page d'article : il repart de la base et des caches, et ne réécrit pas `rss.xml`. Il compose quand même les images d'aperçu manquantes (seul accès réseau possible : la photo d'une source autorisée). Il sert aux tests et à la mise en page (`bin/kioske publier --simple` pour un changement de thème) ; il ne remplace pas un build complet.

## 7. Publication sur le serveur

`bin/publier_public.py` construit le site (sauf `--sans-build`), puis copie `build/` dans la racine web. Le timer lance ensuite un `chown` pour que les fichiers appartiennent à `www-data`.

![Figure 8. Logigramme de la publication. Options : --simple, --sans-build.](figures/publication.dot)

> Seuls les fichiers modifiés sont copiés. Une page d'article ou de catégorie disparue de `build/` n'est pas retirée de la racine web : seuls `img/veille/`, `js/` et `css/` y sont nettoyés. Le bundle JavaScript, le script des thèmes et la feuille de style commune portent une empreinte de leur contenu dans leur nom ; pour chacun, les deux versions précédentes restent servies (`BUNDLES_GARDES`), pour qu'une page encore en cache garde son JavaScript et son style. Le service worker reçoit une version calculée à partir du contenu du build.

## 8. Serveur : nginx, liste blanche, débit, fail2ban

### 8.1 Parcours d'une requête

![Figure 9. Décisions de nginx pour une requête. Les mentions « compté » indiquent la jail fail2ban qui lit la réponse.](figures/nginx.dot)

### 8.2 Liste blanche

Le site est statique : nginx ne sert que les adresses que le build produit. Chaque famille a son bloc `location` dans `deploy/kioske-nginx.conf` et dans `deploy/deployer_nginx.sh` (les deux doivent rester identiques ; le test `NginxAligne` le vérifie). Tout le reste tombe dans `location /` : 404 et une ligne dans `hors-site.log`.

> Quand on ajoute un fichier ou un dossier à la racine du site, il faut l'ajouter aux deux fichiers de configuration. Sans cela, il répond 404 et ses visiteurs sont comptés comme des sondes.

### 8.3 En-têtes, cache, débit

- HTTPS seul, HSTS un an, TLS 1.3 seul, 0-RTT refusé, version de nginx masquée.
- Méthodes : GET et HEAD ; POST seulement vers `/api/lien` (liens courts). Tout autre verbe répond 405 (compté).
- Politique de contenu (CSP) : `default-src 'none'`, puis `'self'` pour les scripts, styles, polices, `fetch`, manifest et service worker (styles en ligne admis). Images : le site, `data:` et toute adresse https. Aucun script ni feuille de style venu d'un autre site.
- Cache : une table `map` choisit la durée selon le fichier. Pas de `add_header` dans un `location` (il annulerait les en-têtes du niveau `server`).
- Débit par adresse IP : 10 pages par seconde (marge 40), 100 fichiers par seconde (marge 300), 40 requêtes en cours pour les pages et 200 pour les fichiers, sur deux compteurs séparés (des images en cours ne bloquent jamais une page), 2 créations de lien court par minute (marge 3). Robots déclarés : 30 pages par minute. Robots d'IA : refusés (403), sauf sur `/robots.txt`, qui n'autorise que les moteurs de recherche et les aperçus de liens.
- Compression gzip pour le texte (HTML, CSS, JS, JSON, flux, SVG) : copies `.gz` préparées par le build (niveau 9, `gzip_static`), compression à la volée pour le reste.
- Fichiers à empreinte (feuille commune, script des thèmes, bundle) : cache d'un an, `immutable`.

### 8.4 Adresses particulières

| Adresse | Réponse |
| --- | --- |
| `/` (page d'entrée), `/site/` (le KiosKe), `/rss.xml`, `/sitemap.xml`, `/robots.txt`, `/articles-index.json`, `/donnees-accueil.json`, `/galeries.json`, `/top-jour.json`, `/nouveautes.json` et les autres flux (`plus-lus.xml`, `rss-….xml`) | Servie |
| `/articles/…`, `/categories/…`, `/menu/…` (dont `/menu/favoris/`) | Servie, ou 404 si la page a disparu |
| `/l/<code>` | 302 vers la liste partagée ; code inconnu : 404 |
| `/api/lien` | POST seulement, vers le service `kioske-liens` (127.0.0.1:8790) |
| `/contact`, `/aboutme`, `/mentions-legales` … | 301 vers les dispositions légales |
| `/favicon.ico`, `/.well-known/…`, `/ads.txt` … | 404 ordinaire (demandés par les navigateurs, sans être comptés) |
| `/.env`, `/.git/…`, `/wp-admin/…`, `*.php` | 404 et ban immédiat (jail `kioske-scan`) |

### 8.5 fail2ban : les cinq jails du site

Filtres dans `deploy/fail2ban/`, jails dans `kioske.jail.conf`, installés par `deploy/kioske.sh fail2ban`. Le ban est appliqué par nginx (page « Tu es banni·e ») ; `kioske-debit` est appliqué par le pare-feu. Pour toutes les jails, la durée double à chaque récidive, jusqu'à 52 semaines.

| Jail | Ce qu'elle compte | Seuil | Premier ban |
| --- | --- | --- | --- |
| `kioske-scan` | Sonde connue : fichier caché, extension étrangère (`.php`, `.sql`, `.env`…), installation WordPress, dossiers de scanners | 1 demande | 7 jours |
| `kioske-hors-site` | Chaque ligne du journal hors-site | 3 en 10 minutes | 1 heure |
| `kioske-interdit` | Requête illisible (400), méthode interdite (405), données ou adresse trop longues (413, 414), hors `/api/lien` | 2 en un jour | 7 jours |
| `kioske-debit` | Réponse 429 | 60 en 10 minutes | 1 heure |
| `kioske-useragent` | User-agent de scanners connus, faux navigateurs à adresses tournantes | 1 requête | 7 jours |

> Adresses partagées (`ip_partagees`, `kioske.cfg`) : plages de Cloudflare et robots de Google et Bing. Elles ne sont jamais bannies par les quatre autres jails, car une seule d'entre elles représente de nombreux utilisateurs ou robots. Seule `kioske-debit` les bannit, si elles inondent le site. Adresses jamais bannies : celles de `ip_jamais_bannies` (le serveur lui-même).

## 9. Navigateur : visite, favoris, mythiques, partage

![Figure 10. Ce que fait le navigateur pendant une visite.](figures/navigateur.dot)

### 9.1 Pages et scripts

- Feuille de style commune (`/css/kioske.<empreinte>.css`) : la même pour toutes les pages, gardée par le navigateur d'une page à l'autre (avant le 2026-11-30, 135 Ko recopiés dans chaque page).
- `theme.js` (chargé sur toutes les pages, sous le nom `/js/theme.<empreinte>.js`) : thème choisi, pluie matricielle, mode sobre, réglages dans `localStorage`.
- Le bundle ({{nb_js}} fichiers JavaScript, un par rôle, dans `kioske/js/`) est chargé en `defer`. Il n'y a pas de script en ligne.
- `donnees-accueil.json` (articles des panneaux, 3 Mo, environ 860 Ko compressés) n'est chargé qu'au premier panneau ouvert ; `galeries.json` (listes des galeries, 140 à 300 Ko) au premier geste sur une galerie. Les galeries ne gardent dans la page que leurs douze premières cartes ; le reste arrive par paquets de 24, quand on approche du bout.
- Galeries (`galerie.js`) : défilement au survol des flèches par déplacements instantanés (la molette de la souris fait défiler la page, pas les galeries), aimantage coupé pendant le geste (classe `galerie-anime`) : Chromium bloquait une galerie qui avançait par petits pas en `smooth` avec l'aimantage actif.
- Blocs des catégories : une seule colonne à toutes les largeurs, avec ou sans galerie de catégorie. En deux colonnes, le navigateur équilibrait les hauteurs, et une galerie faisait passer les panneaux suivants dans l'autre colonne (ordre changé à l'écran).
- **Mon KiosKe** (`mon_kioske.js`, `/site/?vue=mon-kioske`) : la même page que l'accueil, réglée par la personne. Les sources cochées et les blocs masqués n'agissent que là ; l'Accueil est le même pour tout le monde. Première ouverture : choix par catégories. Flèches ↑ ↓ pour ranger les blocs ; bouton « ＋ Mon KiosKe » dans le panneau de chaque source.
- Flux personnalisé (`flux_personnalise.js`) : les sources cochées restent dans le navigateur (`kioske_flux_personnalise`) ; une source ajoutée au site après le choix reste visible et est cochée une fois. « Tous mes articles » montre leurs articles du plus récent au plus ancien : la date « jj/mm/aaaa » est lue par `horodatageArticle`, jamais par `new Date()`, qui la lit à l'américaine.
- Service worker (`sw.js`) : PWA installable, page hors ligne (`hors-ligne.html`), cache versionné par une empreinte du contenu du build. Préchargement des navigations ; pages gardées pour le hors-ligne limitées à 150 ; images laissées au cache du navigateur.
- Barre du haut, en deux éléments : l'en-tête (marque, phrase, icônes RSS, Mastodon, Discord), qui défile avec la page, et la navigation (maison, Mon KiosKe, recherche, ♡, cloche, Menu), seule partie collée en haut. Sur téléphone (600 px et moins), seul le champ de recherche reste en haut ; Accueil, Mon KiosKe, Favoris, Notifs et Menu forment une barre d'onglets en bas de l'écran, à portée de pouce (sauf sur une page d'article, qui a déjà sa barre en bas).
- Page d'aide « Comment ça marche ? » (`menu/Fonctionnement.md`, `/menu/fonctionnement/`) : premier document du Menu, lien dans le pied de page de toutes les pages, lisible hors ligne, sommaire « Sur cette page » (`sommaire: oui`). Des liens d'aide (`lienAide`, `barre.js`) mènent à la bonne section depuis l'endroit où l'on bloque : favoris ou « Lus » vides, mythiques, « Depuis ta visite », notifications, Paramètres. Le test `LiensAide` vérifie que chaque ancre existe.
- Le bouton de la page où l'on se trouve s'allume (`aria-current`, `barre.js`). Un lien « Aller au contenu » apparaît au premier Tab. La recherche annonce le nombre d'articles ; la touche `/` y place le curseur, Échap la vide.

### 9.2 Favoris et étiquettes

Les favoris (`kioske_favoris`) et les étiquettes sont dans le `localStorage` de chaque navigateur. Ils ne sont jamais envoyés au site. Un favori conserve le lien, le titre, la source, la date d'ajout et ses étiquettes. Une sauvegarde se fait par fichier JSON (`kioske: "favoris"`, format 2).

- La page « Mes favoris » (`/menu/favoris/`) trie, filtre (étiquette, média, notes, recherche) et montre 20, 50 ou 100 cartes par page. Depuis une carte ouverte, Précédent et Suivant parcourent les favoris affichés.
- Le 🏷 d'un article et le « + » d'une carte ouvrent le sélecteur d'étiquettes, contre le bouton (toute la largeur sur téléphone) : « Fréquentes » puis toutes les étiquettes de A à Z. Un clic coche ou décoche, le sélecteur reste ouvert pour en poser plusieurs, chaque changement est enregistré tout de suite. Une étiquette ne se crée que par la ligne « ＋ Créer « … » » : fermer le sélecteur ne crée jamais rien.
- Un favori ordinaire a la même bordure partout : 4 px en dégradé fixe, couleur du thème et blanc.
- Notes (`notes.js`) : un texte en Markdown attaché à un article enregistré, dans `kioske_notes` (5 000 caractères au plus), à part des favoris : retirer le ♡ ne perd pas la note. Bouton « ＋ Note » ou « 📝 Note » et aperçu d'une ligne sur chaque carte faite par `boiteCarte` ; la fenêtre (lecture, Modifier, Supprimer confirmé dans la page, brouillon gardé) est posée dans `<body>`. Le Markdown est rendu élément par élément, jamais par `innerHTML` (une note peut venir d'un fichier importé) ; liens http(s) et chemins du site seulement. Les notes suivent la sauvegarde (la plus récente gagne à l'import), jamais un lien partagé.
- Historique des lectures (`historique.js`, désactivé par défaut, interrupteur dans Paramètres) : chaque « Lire sur … » ouvert est noté dans `kioske_historique` (200 au plus, un article relu remonte en tête). Onglet « Lus » de Mes favoris (`/menu/favoris/#lus`) ; cartes faites par `boiteCarte`, comme les favoris (« Récupérer » et mythiques compris). Il suit la sauvegarde des favoris, jamais un lien partagé.
- Graphe des étiquettes (`graphe.js`) : onglet « Graphe » de Mes favoris (`/menu/favoris/#graphe`). Une bulle par étiquette, un trait entre deux étiquettes posées sur la même carte ; toucher une bulle ou un trait montre ses cartes. Dessin SVG sans bibliothèque, calculé dans le navigateur ; rien n'est enregistré.

### 9.3 Top du jour et mythiques

![Figure 11. Du top du jour à la carte mythique.](figures/mythiques.dot)

- **Top du jour** : les 10 articles les plus lus depuis minuit (heure de Paris), d'après le journal nginx (`top_jour_nombre`). Ils ont un bouton « Récupérer » partout où on les lit : galeries, panneaux, catégories, recherche, page d'article, carte ouverte, « Mes favoris », et depuis un lien partagé.
- **Récupérer** ajoute l'article aux favoris en version mythique (`kioske_mythiques`), une seule fois par article. Une carte mythique a une bordure de 6 px qui tourne, un halo et un reflet.
- **Types** : la couleur vient du sujet. `[mythique.<nom>]` dans `kioske.cfg` donne des mots-clés (`mots`), des sources (`sites` : nom affiché, domaine ou début d'adresse ; un site passe avant les mots) et des couleurs (`coeur`, `halo`, `bordure`). Types livrés : Palestine, trans, LGBTQIA+ (dont Paint et Problematik), féminisme. Sans type : la section `[mythiques]`, rouge.
- **Uniformité** : chaque type tourne sur son drapeau ; le build répète chaque drapeau en entier pour approcher le nombre de couleurs du plus long (`egaliser`), l'effet est donc le même pour tous.
- Le type est recalculé à chaque build (`top-jour.json`) : il n'entre jamais dans les favoris, la sauvegarde ni un lien partagé. Le statut mythique suit la sauvegarde, jamais un lien partagé.

- **L'article du jour** : une pastille « ★ Article du jour » en haut à droite de l'accueil (l'étoile seule une fois l'article récupéré) ouvre le n° 1 du top avec son bouton (`collection.js`, clé `premier` de `top-jour.json`).
- **Ma collection** : onglet « ✦ Ma collection » de Mes favoris (`/menu/favoris/#collection`), les mythiques rangées par type ; nom affiché du type : clé `libelle` de `[mythique.<nom>]` (`libelles` dans `top-jour.json`).

### 9.4 Revenir sur le site

- **Depuis ta visite** (`nouveautes.js`) : la date de visite reste dans le navigateur (`kioske_visite`) ; une nouvelle visite commence après 30 minutes sans activité. L'accueil montre la galerie des articles arrivés depuis (`nouveautes.json` : arrivée sur le site d'après `premier_vu` de la base) et un point sur les sources qui ont du nouveau.
- **Bienvenue** : à la toute première visite (`kioske_visite` sans référence), une ligne en tête de l'accueil mène à « Comment ça marche ? ». Fermée ou suivie, elle ne revient plus (`marquerToutVu`), sans clé de plus.
- **Les Unes du Jour** : les articles les plus vus depuis minuit (heure de Paris), d'après le journal nginx ; galerie placée juste avant « Les plus vus ». Ses premiers articles sont le top du jour.
- **Reprendre où tu en étais** : les derniers favoris pas encore lus (et la dernière lecture si l'historique est activé), cartes par `boiteCarte`. Dernière galerie de l'accueil.
- **La semaine du KiosKe** (`kioske/semaine.py`) : chaque vendredi 8 h, la semaine finie est figée (`data/semaines/`) : plus vus par catégorie, éditos, mythique de chaque jour, nouvelles sources. Pages `/menu/semaine/`, flux `rss-semaine.xml` (repris par le bot Mastodon) et `rss-editos.xml`.
- **Abonné·es RSS** : `outils/abonnes_rss.sh`, sur le serveur, compte les abonné·es d'après le journal nginx (nombre annoncé par les services de lecture, sinon une adresse ≈ une personne), sans rien écrire.
- Trois interrupteurs dans Paramètres (galeries de l'accueil), actifs par défaut.
- **Notifications** (`notifications.js`, la cloche) : désactivées par défaut, elles n'arrivent que pendant que le site est ouvert (aucun serveur ne pousse rien). Trois types : mises à jour du site (points de la page Mise à jour), vie du site (nouveaux documents du Menu), nouveaux flux du flux personnalisé. La liste (`kioske_notifs`, 100 au plus) garde tout jusqu'à « Tout effacer » ; fermer le panneau marque les notifications affichées comme lues.
- Panneau de la cloche (refait le 2026-12-04) : sous le titre, une barre qui ne défile pas, avec le nombre de non lues et « Tout effacer » (avant, le bouton était sous la liste et les réglages : il fallait défiler pour l'atteindre) ; puis les notifications (type, sujet en lien, moment : « aujourd'hui à 14 h 10 »), les mises à jour du site, et les réglages, repliés dès qu'un type est activé.

### 9.5 Partage d'une liste

- Le lien long contient la liste dans son fragment (`/menu/favoris/#liste=…`). Le fragment n'est jamais envoyé au serveur.
- La liste est compressée (deflate-raw, préfixe `z`) ou brute (préfixe `p`) si le navigateur ne compresse pas. Un article présent dans l'index du site ne part que par son identifiant court (12 caractères) et ses étiquettes : le destinataire retrouve le reste dans son index.
- Pas de limite de longueur : le lien envoyé est toujours l'adresse courte.
- Durée de validité : 30 jours, vérifiée par le navigateur du destinataire.
- « Créer le lien » envoie la liste au serveur (`/api/lien`) et n'affiche que l'adresse courte (`/l/<code>`). Le serveur la garde 30 jours, puis la retire (purge chaque nuit). Ni le corps des requêtes ni l'adresse du client ne sont journalisés.
- Un article partagé peut emporter ses étiquettes dans le fragment (`#etiquettes=…`) : elles s'affichent sous l'image, avec un bouton pour les ajouter à ses favoris.

## 10. Configuration : kioske.cfg

Format INI commenté. Une valeur manquante ou invalide arrête le build avec un message. Les scripts bash lisent les mêmes valeurs avec `cfg <section> <clé>` (`deploy/lib_config.sh`). L'application `outils/kioske_gui.py` (onglet Réglages) modifie les sections courantes, avec une copie de sauvegarde avant chaque enregistrement ; les sections des mythiques se modifient dans le fichier.

| Section | Clés principales |
| --- | --- |
| `[site]` | `domaine`, `nom`, `theme` (défaut), `mastodon`, galeries (`grande_galerie`, `galerie_unes`, `galerie_plus_lus`, `galeries_blocs`, `galerie_panneau`, `galerie_nouveautes`, `reprendre`, `article_du_jour`, `grande_galerie_fenetre_heures`, `grande_galerie_par_source`), `plus_lus_journal`, `plus_lus_jours`, `plus_lus_nombre`, `top_jour_nombre`, `priorite_francais_heures` |
| `[veille]` | `articles_flux_rss`, `videos_par_chaine`, `articles_par_source` (0 = tous), `delai_nouvel_essai_heures`, pauses après un 429 |
| `[serveur]` | `ip_jamais_bannies`, `ip_partagees`, `intervalle_timer` (30 min) |
| `[sources_autorisees]` | `domaine = mention` : sources dont le texte complet et la photo peuvent être repris (chapitre 11) |
| `[panneaux]` | `ordre` : noms de panneaux qui passent en tête |
| `[theme.<nom>]` | `nom`, `fond`, `pluie` (oui/non), `opacite_panneau`, `css`, couleurs de la pluie ; cinq thèmes : default, neon_bi, trans, palestine, lgbtqia |
| `[mythiques]` | Couleurs d'une mythique sans type : `coeur`, `halo`, `bordure` (rouge) ; `libelle` (« Sans type ») |
| `[mythique.<nom>]` | Un type de mythique : `mots`, `sites`, `coeur`, `halo`, `bordure` (drapeau), `libelle` (nom affiché) ; dans l'ordre de priorité |

La racine web n'est pas dans ce fichier : elle est demandée au terminal par les scripts de `deploy/` (variable `RACINE_WEB`, défaut `/srv/kioske.fr`).

## 11. Données et vie privée

| Donnée | Où | Durée | Remarque |
| --- | --- | --- | --- |
| Articles récupérés | `data/historique.db` (PC et serveur, jamais servie) | Pas effacée automatiquement | La page n'affiche que les sources encore listées |
| Caches (aperçus, Twitch, échecs d'images, pauses) | `data/cache/` | Réessai après 24 h en cas d'échec | Jamais publiés |
| Journal d'accès nginx | `/var/log/nginx/kioske.fr.access.log` | 31 jours, puis jusqu'à deux semaines dans les archives hebdomadaires (`Script_VPS`) | Adresses IP : utilisées pour fail2ban, « Les plus vus » et le top du jour (une adresse ne compte qu'une fois par article, robots exclus) |
| Favoris, étiquettes, notes, mythiques, notifications, préférences, date de la dernière visite | `localStorage` du navigateur | Jusqu'à effacement | Jamais envoyés au site |
| La semaine du KiosKe | `data/semaines/`, `data/tops-du-jour.json`, `data/sources-connues.json` (serveur) | Semaines gardées ; n° 1 du jour : 21 jours | Titres et liens d'articles, aucune donnée de visiteur·ice |
| Listes partagées, lien long | Dans le lien (fragment d'adresse) | 30 jours (vérifié par le navigateur) | Le serveur ne les voit pas |
| Listes partagées, lien court | Service `kioske-liens` sur le serveur | 30 jours, purge chaque nuit | Envoyées au clic sur « Créer le lien » ; ni corps ni adresse journalisés ; décrit dans les Dispositions légales |
| Images des articles | Chez les sites d'origine | — | Chaque image chargée envoie l'adresse du visiteur à son site d'origine ; décrit dans les Dispositions légales |

> Aucun outil d'analyse, aucun cookie, aucune police ni script tiers. Les images restent la seule exception : le navigateur les charge depuis les sites qui les publient.

### Droits sur les contenus repris

Depuis le 3 décembre 2026 (`kioske/droits.py`), la page d'article et les flux RSS du KiosKe ne montrent que le résumé court d'un article (280 caractères au plus), et les images d'aperçu (`og:image`) portent la lettre de la source au lieu de la photo. Exception : les sources de la section `[sources_autorisees]` de `kioske.cfg` (licence libre ou accord écrit), qui gardent le texte complet, avec la mention de leur licence sous le texte, et leur photo. Raison : republier un article ou recopier une photo demande l'accord de l'auteur·ice (droit d'auteur, L.122-4) et, pour la presse, de l'éditeur (droit voisin, L.218-2) ; seuls les liens et les très courts extraits sont libres. Les images des pages restent des liens vers le site d'origine. Analyse complète (licence GPL, nom, contenus) : `docs/analyse-juridique.md`.

## 12. Déploiement et exploitation

### 12.1 Envoyer le projet depuis le PC

```
kioske_update --dry-run      # ce qui serait envoyé
kioske_update                # envoi par liste blanche (rsync --delete)
```

Envoyés : `bin/`, `kioske/`, `accueil/`, `sources/`, `static/`, `menu/`, `deploy/`, `kioske.cfg`, `requirements.txt`. Tout le reste est exclu : `build/`, `data/`, `tests/`, `docs/`, `outils/`, les venvs, la documentation et `.git/`.

### 12.2 Sur le serveur : le point d'entrée deploy/kioske.sh

Un seul script pour toutes les étapes, dans cet ordre : `serveur`, `veille`, `nginx`, `liens`, `fail2ban`, `statut`. Chaque étape s'arrête à sa première erreur. `--simulation` affiche sans rien lancer.

| Commande | Effet |
| --- | --- |
| `deploy/kioske.sh` | Tout, dans l'ordre (première installation) |
| `deploy/kioske.sh --certificat-ok nginx` | Configuration nginx seule, certificats inchangés |
| `deploy/kioske.sh liens` | Service des liens courts : compte, unités systemd, table nginx |
| `deploy/kioske.sh fail2ban` | Page de ban, filtres et jails |
| `deploy/kioske.sh veille` | Construit et publie (ce que lance le timer) |
| `deploy/kioske.sh statut` | Contrôle : DNS, nginx, HTTPS, certificat, timer, âge de la dernière publication |
| `deploy/kioske.sh --simulation` | Affiche ce qui serait fait |

### 12.3 Services et timers

| Unité | Déclencheur | Rôle |
| --- | --- | --- |
| `kioske-veille.timer` / `.service` | Toutes les 30 minutes (`intervalle_timer`) | `deploy/kioske.sh veille` sous le compte du projet, avec `www-data` comme groupe supplémentaire, umask 0002 ; unité durcie |
| `kioske-sauvegarde.timer` / `.service` | Chaque jour à minuit | `deploy/sauvegarder.sh` : projet sans `build/`, venvs ni `node_modules`, racine web, certificats, configuration (nginx, fail2ban), service des liens courts (`/var/lib/kioske-liens` et fichiers installés), toutes les unités `kioske-*` et `mastodon-*` ; quatre sauvegardes gardées. Restauration des liens courts : `deployer_liens.sh` d'abord (compte `kioske-liens`) |
| `kioske-liens.service` | Permanent | Service des liens courts (127.0.0.1:8790), compte `kioske-liens` |
| `kioske-liens-purge.timer` | Chaque nuit à 3 h 30 | Retire les listes de plus de 30 jours |
| `mastodon-articles.timer` / `.service` | À :05 et :35 | Robot Mastodon : nouvelles sources, La semaine (nouveaux articles désactivés dans `publications.cfg`) |
| `mastodon-plus-lus.timer` / `.service` | Chaque jour à 16 h 30 | Robot Mastodon : les plus lus des 24 heures |
| `kioske-liens-recharger.path` | Demande du service (`/var/lib/kioske-liens/demande`) | Recharge nginx avec la nouvelle table, après un `nginx -t` réussi (sinon, restaure la sauvegarde). N'accepte du service que des liens vers les favoris du site |

```
systemctl list-timers kioske-veille.timer
journalctl -u kioske-veille.service -n 50
sudo systemctl start kioske-veille.service           # publier tout de suite
```

### 12.4 Droits

La racine web appartient à `www-data`, dossiers en 2775, fichiers en 664. `data/` et `build/` appartiennent au compte du service. Le compte du timer est dans le groupe `adm` (lecture des journaux nginx) : voir les points d'attention.

### 12.5 Vérifications après une mise en ligne

```
bash deploy/verifier_production.sh          # depuis le PC, lecture seule : HTTPS, redirections, service worker
bash deploy/verifier_serveur.sh             # sur le serveur : DNS, nginx, timer, âge de la publication
```

## 13. Tests

`bash tests/lancer.sh`, sur le PC uniquement. Si le build local échoue, les tests JavaScript ne sont pas lancés. Sinon, tous les tests tournent et le nombre d'échecs est affiché à la fin.

| Étape | Contenu |
| --- | --- |
| 1. Syntaxe JavaScript | `node --check` sur `kioske/js/` et `static/` |
| 2. Tests Python | {{nb_tests_python}} tests : `test_python.py` (gabarits, données, galeries, mythiques, sécurité nginx, cohérence des scripts), `test_liens_courts.py`, `test_top_jour.py`, `test_images_affichables.py` |
| 3. Build local | `bin/build_site.py --simple` |
| 4. Tests JavaScript (jsdom) | {{nb_tests_js}} fichiers `tests/test_*.js` : pages, Mon KiosKe, favoris, pages de favoris, graphe, étiquettes, partage, mythiques et « Récupérer », galeries, notifications, paramètres, sobriété… |
| 5. Non-régression des styles | `tests/test_styles.js` compare les styles calculés à `tests/reference/styles.json`, pour chaque thème, à partir de pages figées (`tests/fixtures/`) |

> Les captures d'écran (`tests/visuel.spec.js`, Playwright) ne sont pas dans `lancer.sh` : elles se lancent à la main, avec le site servi sur `http://127.0.0.1:8000`.

## 14. Procédures courantes

| Je veux… | Faire |
| --- | --- |
| Vérifier une modification en local | `bin/kioske simple`, puis `bin/kioske serveur` et ouvrir `http://localhost:8000/site/` |
| Lancer tous les tests | `bin/kioske test` (ou `bash tests/lancer.sh`) |
| Envoyer une modification du site | PC : `kioske_update --dry-run`, puis `kioske_update`. Serveur : rien si le timer tourne ; sinon `deploy/kioske.sh veille` |
| Changer la configuration nginx | Modifier `deploy/kioske-nginx.conf` et `deploy/deployer_nginx.sh` (les deux), puis sur le serveur : `deploy/kioske.sh --certificat-ok nginx` |
| Ajouter un fichier à la racine du site | L'ajouter à la liste blanche des deux fichiers nginx, sinon il répond 404 |
| Ajouter une source | `sources/RSS_feeds.txt` (ou `Twitch_feeds.txt`). Si c'est une source française, l'ajouter aussi à `sources/francaises.txt` |
| Classer une source dans un type de mythique | Ajouter son nom affiché à la clé `sites` du type (`kioske.cfg`), puis un build |
| Ajouter un thème | `kioske/style_<nom>.css` (copie de `style_palestine.css` : `@import` de la partie commune `style_neon_commun.css`, puis `--neon-coeur`, `--neon-halo`, `--drapeau`) et une section `[theme.<nom>]` (`kioske.cfg`). nginx sert déjà toute feuille `style_*.css`. Recopier la feuille dans `tests/fixtures/`, puis `node tests/test_styles.js --mettre-a-jour` (détail : README, « Ajouter un thème ») |
| Supprimer un thème | Retirer la section `[theme.<nom>]` et `kioske/style_<nom>.css`, ses règles `html[data-theme="<nom>"]`, sa fixture et ses captures, puis mettre à jour la référence des styles. Le visiteur qui l'avait choisi retombe sur le thème par défaut |
| Ajouter un type de mythique | Une section `[mythique.<nom>]` : `mots` ou `sites`, `coeur`, `halo`, `bordure` (drapeau) |
| Écrire un édito | `outils/kioske_gui.py`, onglet Éditos (bloc de tête `titre`, `date` en jj/mm/aaaa) |
| Ajouter une page au Menu | Créer un `.md` dans `menu/`. Une ligne `date:` dans l'en-tête l'ajoute au flux `rss-menu.xml` |
| Modifier un réglage | `kioske.cfg` ou `outils/kioske_gui.py`, puis un build |
| Refaire ce document | `venv_blog/bin/python outils/documentation_pdf.py` (source : `docs/documentation/`) |
| Débannir une adresse | `sudo fail2ban-client unban <IP>` |
| Voir ce que cherchent les robots | `sudo tail /var/log/nginx/kioske.fr.hors-site.log` |
| Sauvegarder à la main | `deploy/sauvegarder.sh` (sauvegarde quotidienne automatique à minuit) |

## 15. Chantiers ouverts et points d'attention

### 15.1 Chantiers (TODO.md)

- **Liens courts** : contrôles à faire sur le serveur (création depuis « Mes favoris », code inconnu en 404, `GET /api/lien` refusé, restauration de la table si `nginx -t` échoue). Décisions à confirmer : le service tourne sous le Python système (sans accès au dossier personnel, bibliothèque standard seule) ; une même liste reçoit le même code, donc garde la date de sa première création.
- **fail2ban** : relais privé d'iCloud (plages Akamai et Fastly non ajoutées) ; plages Google et Bing à revérifier de temps en temps.
- **Flux par catégorie** : retirés le 17 novembre 2026, car leur adresse dépendait du nom de la catégorie ; à reprendre avec un identifiant stable.
- **Compte dédié au timer** (sans shell ni sudo) : le plus solide, à décider plus tard.
- **Lecture du journal nginx par le timer** : groupe `adm` aujourd'hui, ou une ACL sur `/var/log/nginx`, qui donne moins de droits ; à choisir.
- **Idées** : remettre les notifications des nouveaux articles (code en pause, `NOTIF_ARTICLES`) ; un réglage pour activer le mode sobre par défaut.

### 15.2 Points d'attention

> **Compte du timer dans le groupe adm.** Le build lit le journal nginx. Ce groupe donne aussi la lecture de tout `/var/log`. Le build traite du contenu venu de tiers (flux, pages, images décodées par Pillow) ; une faille donnerait ces journaux à un attaquant. L'unité `kioske-veille` est durcie ; ne pas l'affaiblir sans le noter dans `TODO.md`.

> **Images chargées chez les sites d'origine.** Le visiteur envoie son adresse IP à ces sites. Ce choix est décrit dans les Dispositions légales.

> **Expiration des listes partagées par lien long.** Elle est vérifiée par le navigateur du destinataire. Un lien déjà envoyé reste lisible s'il est modifié à la main. Le lien court, lui, disparaît du serveur après 30 jours.

> **Réseau et bans.** Un moteur de recherche qui redemande trois anciennes adresses en dix minutes est banni (adresse IP utilisée). Si le référencement en souffre, monter le seuil de `kioske-hors-site`.

## 16. Règles de travail du projet

Extrait des consignes du projet (CLAUDE.md), utiles à qui intervient dans le code :

- Le README et le CLAUDE.md du projet sont mis à jour à chaque modification, même mineure ; le CHANGELOG.md reçoit une entrée en tête.
- Code lisible et choix commentés, en Python comme en JavaScript : noms parlants en français, une fonction par rôle, le *pourquoi* de chaque choix qui ne se devine pas. Un refactor de lisibilité ne change jamais le comportement (tests avant et après). En JavaScript, tout `kioske/js/` forme un seul script : chercher les usages d'un nom avant de le renommer.
- Les dossiers générés (`build/`) ne s'éditent pas à la main : le build les réécrit.
- Scripts bash : toujours `bash`, jamais `sh` (dash sur Debian).
- Scripts pour le serveur : copiés sur le serveur et lancés là-bas. Aucun chemin personnel en dur ; le dossier vient de `BASH_SOURCE`, le compte de `SUDO_USER`.
- Modifier un outil système (nginx, fail2ban, systemd) : sauvegarder le fichier avant, dire où est la sauvegarde, demander confirmation.
- `rsync` : toujours un `--dry-run` d'abord.
- Python : le venv du projet, jamais le Python système (exception à valider : le service des liens courts).
- Secrets : aucun `.env` ni jeton dans le dépôt.
- Git : les commits sont faits par la mainteneuse, jamais par un outil.
- Toutes les couleurs des mythiques viennent de `kioske.cfg` ; la page « Mise à jour » est rédigée à la main par la mainteneuse.

Ce document ne remplace pas le README, ni CLAUDE.md, ni les spécifications techniques (`docs/specifications-techniques.md`, le détail de chaque comportement) : en cas d'écart, ce sont eux qui font foi.
