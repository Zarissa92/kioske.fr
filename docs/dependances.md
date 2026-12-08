# Dépendances du KiosKe

État au 8 décembre 2026. Ce document liste ce dont le KiosKe a besoin pour fonctionner, côté **Python**,
**JavaScript** et **Debian** (le serveur), avec des graphes pour voir qui dépend de quoi.

Les graphes sont écrits en [Mermaid](https://mermaid.js.org/) : ils s'affichent directement dans Obsidian,
sur GitHub et dans VS Code. Ailleurs, le texte reste lisible tel quel.

> À retenir : le projet a **5 bibliothèques Python** externes pour le site, plus `apprise` pour le robot Mastodon (toutes dans
> `requirements.txt`), **aucune bibliothèque JavaScript** dans le site
> (tout le JS est écrit dans le dépôt) et, sur le serveur, seulement **python3, nginx, certbot et fail2ban**
> comme paquets à installer. Pas de CDN, pas de service tiers : polices, images et scripts sont servis par le
> serveur lui-même.

## Sommaire

1. [Vue d'ensemble](#1-vue-densemble)
2. [Python](#2-python)
3. [JavaScript](#3-javascript)
4. [Debian (serveur)](#4-debian-serveur)
5. [Poste de travail (outils locaux)](#5-poste-de-travail-outils-locaux)
6. [Mettre ce document à jour](#6-mettre-ce-document-à-jour)

---

## 1. Vue d'ensemble

Qui fait tourner quoi, et où.

```mermaid
flowchart LR
    subgraph PC["Poste de travail (Garuda)"]
        venvpc["venv_blog/<br>Python + 5 bibliothèques"]
        nodejs["Node.js + npm<br>jsdom, Playwright"]
        outilspc["dot (Graphviz), weasyprint,<br>tkinter, Chromium"]
    end
    subgraph VPS["Serveur (Debian 13)"]
        systemd["systemd<br>timers kioske-veille,<br>sauvegarde, liens, Mastodon"]
        venvsrv["venv/<br>requirements.txt<br>(5 bibliothèques + apprise)"]
        pysys["python3 du système<br>(service des liens courts)"]
        nginx["nginx<br>+ certbot (Let's Encrypt)"]
        f2b["fail2ban"]
    end
    navigateur["Navigateur des lecteurs<br>bundle JS, service worker"]
    sources["Flux RSS, Twitch"]
    masto["Instance Mastodon"]

    systemd --> venvsrv
    systemd --> pysys
    venvsrv -- "lit" --> sources
    venvsrv -- "écrit build/ puis la racine web" --> nginx
    venvsrv -- "apprise" --> masto
    nginx -- "journal d'accès" --> f2b
    f2b -- "bannissements" --> nginx
    nginx -- "pages, /js/, /css/, /api/lien" --> navigateur
    nginx -- "/api/lien" --> pysys
    venvpc -. "même code" .-> venvsrv
    nodejs -. "teste build/" .-> venvpc
```

---

## 2. Python

### 2.1 Bibliothèques externes

Fichier de référence : `requirements.txt`, écrit pour le serveur (installé dans `venv/` par
`deploy/installer_serveur.sh`), versions figées. Tout le reste du code n'utilise que la bibliothèque standard.

| Bibliothèque | Version | Importée par | Rôle | Où |
|---|---|---|---|---|
| `feedparser` | 6.0.10 | `kioske/flux.py` | Lecture des flux RSS et Atom de la veille | PC, serveur |
| `sgmllib3k` | 1.0.0 | (par `feedparser`) | Dépendance de `feedparser`, installée avec lui | PC, serveur |
| `legacy-cgi` | 2.6.4 | (par `feedparser`) | Remet le module `cgi`, retiré de Python 3.13, dont `feedparser` 6.0 a besoin | PC, serveur |
| `yt-dlp` | 2026.10.26 | `kioske/twitch.py` | Lecture des chaînes Twitch (directs, vidéos) | PC, serveur |
| `Pillow` | 11.0.0 | `kioske/previews.py` (et `tests/test_python.py`) | Images d'aperçu pour les réseaux sociaux (cartes) | PC, serveur |
| `markdown` | 3.7 | `kioske/menu.py`, `outils/edito_apercu.py`, `outils/documentation_pdf.py` | Rendu des pages du Menu, des éditos et de la documentation PDF | PC, serveur |
| `apprise` | 2.3.0 | `bot_mastodon/publier_mastodon.py` | Envoi des messages du robot Mastodon | serveur (inutile sur le PC) |

Seul le vrai envoi du robot a besoin d'`apprise` ; la simulation et les tests du robot s'en passent. Ses propres
dépendances ne sont pas listées ici : `venv/bin/pip show apprise` sur le serveur les donne.

```mermaid
flowchart LR
    subgraph ext["Bibliothèques externes (venv)"]
        feedparser --> sgmllib3k
        feedparser --> legacycgi["legacy-cgi"]
        ytdlp["yt-dlp"]
        pillow["Pillow"]
        markdown
        apprise["apprise<br>(robot, serveur)"]
    end
    flux["kioske/flux.py"] --> feedparser
    twitch["kioske/twitch.py"] --> ytdlp
    previews["kioske/previews.py"] --> pillow
    menu["kioske/menu.py"] --> markdown
    apercu["outils/edito_apercu.py"] --> markdown
    docpdf["outils/documentation_pdf.py"] --> markdown
    bot["bot_mastodon/publier_mastodon.py"] --> apprise
```

### 2.2 Bibliothèque standard notable

Pas besoin de l'installer, mais certains modules demandent un paquet système ou une version de Python :

| Module | Utilisé par | À savoir |
|---|---|---|
| `tkinter` | `outils/kioske_gui.py`, `editos_gui.py`, `parametres_gui.py` | Interface locale. Paquet `tk` sous Arch, `python3-tk` sous Debian (jamais utilisée sur le serveur) |
| `zoneinfo` | build, semaine, RSS, robot | Fuseau `Europe/Paris` ; demande les données `tzdata` du système (présentes sur Debian) |
| `sqlite3` | `kioske/historique.py`, `bot_mastodon/module_rss.py` | Base locale (historique des articles, articles déjà publiés) |
| `fcntl` | `kioske/verrou.py`, `deploy/liens/liens_courts.py` | Verrous de fichiers : Linux seulement |
| `http.server` | `deploy/liens/liens_courts.py` | Service des liens courts (`/api/lien`), sans bibliothèque externe |
| `concurrent.futures` | `kioske/flux.py`, `kioske/apercus.py` | Lecture des flux et des aperçus en parallèle |

### 2.3 Imports entre les modules de `kioske/`

`construction.py` est le chef d'orchestre : il appelle presque tous les autres. `config.py` et `texte.py` sont
à la base de tout. Les flèches vont de l'importateur vers le module importé.

```mermaid
flowchart TD
    build["bin/build_site.py"] --> construction
    publier["bin/publier_public.py"] --> publication

    publication --> construction
    publication --> javascript
    publication --> themes
    publication --> verrou

    construction --> apercus & flux & twitch & rss & sources
    construction --> rendu & rendu_statique & gabarits & javascript & themes
    construction --> menu & semaine
    construction --> images & previews & mythiques & plus_lus & historique & verrou & texte
    rendu_statique --> droits
    rss --> droits
    previews --> droits

    semaine -. "dans une fonction" .-> construction & menu & rendu & sources
    semaine --> texte

    rendu_statique --> rendu & gabarits & images & texte & themes
    rendu --> gabarits & images & javascript & sources & texte & themes
    menu --> rendu & texte & themes
    gabarits --> javascript
    themes --> mythiques & sources & texte
    mythiques --> texte
    previews --> images
    flux --> reseau & texte
    apercus --> reseau & texte
    images --> reseau
    rss --> texte

    classDef base fill:#eef,stroke:#669
    classDef sansdep fill:#efe,stroke:#696
    class config,texte base
    class historique,plus_lus,sources,reseau sansdep
```

Non dessiné pour garder le graphe lisible : **tous** les modules sauf `historique`, `plus_lus`, `reseau`,
`sources` et `texte` importent aussi `config`. `droits` (droits sur les contenus repris, voir
`docs/analyse-juridique.md`) n'importe que `config`. Les modules en vert n'importent aucun autre module du paquet.

`semaine` et `construction` s'importent l'un l'autre : `construction` importe `semaine` en tête de fichier,
mais `semaine` n'importe `construction`, `menu`, `rendu` et `sources` qu'à l'intérieur de ses fonctions
(flèches en pointillé), ce qui évite la boucle au chargement.

La documentation PDF contient la même figure, tirée du code à chaque fabrication
(`outils/documentation_pdf.py`, figure « imports ») : elle fait foi en cas d'écart.

### 2.4 Outils locaux (`outils/`)

```mermaid
flowchart LR
    gui["kioske_gui.py<br>(tkinter)"] --> editos_gui & parametres_gui
    parametres_gui --> cfg_editeur
    parametres_gui -. "constantes" .-> gui
    editos_gui --> edito_apercu & edito_editeur
    edito_apercu --> edito_editeur
    edito_apercu --> k_menu["kioske.menu"] & k_themes["kioske.themes"]
    edito_apercu --> md["markdown"]
    conditions["conditions_test.py"] --> k_constr["kioske.construction"] & k_sem["kioske.semaine"] & k_conf["kioske.config"]
    docpdf["documentation_pdf.py"] --> md
    docpdf --> dot[["dot (Graphviz)"]] & weasy[["weasyprint"]]
```

Les doubles cadres sont des commandes du système, lancées par `subprocess`.

### 2.5 Robot Mastodon (`bot_mastodon/`)

```mermaid
flowchart LR
    t1["mastodon-articles.timer<br>:05 et :35"] --> pm["publier_mastodon.py"]
    t2["mastodon-plus-lus.timer<br>16 h 30"] --> ppl["publier_plus_lus.py"]
    ppl --> pm
    pm --> messages & module_rss
    ppl --> messages & module_rss
    pm --> apprise
    module_rss --> sqlite3[("sqlite3")]
```

---

## 3. JavaScript

### 3.1 Bibliothèques externes

**Dans le site : aucune.** Pas de framework, pas de CDN, pas de bibliothèque tierce : les 33 fichiers de
`kioske/js/` et les scripts de `static/` sont écrits dans le dépôt.

**Pour les tests seulement** (`tests/package.json`, installées dans `tests/node_modules/`, hors git, par
`cd tests && npm install`) :

| Paquet | Version demandée | Installée | Rôle |
|---|---|---|---|
| `jsdom` | ^26.0.0 | 26.1.0 | Faux navigateur pour les tests du JS (`bash tests/lancer.sh`) |
| `@playwright/test` | ^1.49.1 | 1.49.1 | Captures d'écran (`npm run visuel`) avec le Chromium du système |

Ces deux paquets tirent leurs propres dépendances (`tests/package-lock.json` les fige) ; rien de tout cela
n'arrive sur le serveur ni dans les pages.

### 3.2 Ce que reçoit le navigateur

```mermaid
flowchart LR
    subgraph depot["Dépôt"]
        js["kioske/js/*.js<br>(33 fichiers)"]
        st_theme["static/theme.js"]
        st_sw["static/sw.js"]
        st_entree["static/entree.js"]
        st_pluie["static/pluie.js"]
    end
    javascript_py["kioske/javascript.py<br>ORDRE_BUNDLE"]
    js --> javascript_py
    javascript_py --> bundle["/js/kioske.&lt;empreinte&gt;.js<br>(un seul fichier, defer)"]
    st_theme --> theme["/js/theme.&lt;empreinte&gt;.js"]
    st_sw --> sw["/sw.js<br>(service worker)"]
    st_entree --> entree["/entree.js<br>(page d'entrée)"]
    st_pluie --> pluie["/pluie.js"]
    bundle & theme & sw & entree & pluie --> nav(["Navigateur"])
```

Le bundle est la concaténation des fichiers de `kioske/js/`, **dans un ordre fixe** (`ORDRE_BUNDLE` de
`kioske/javascript.py`) : un fichier peut utiliser ce qu'un fichier précédent a déclaré. Les sept fichiers
`accueil_*.js` sont eux-mêmes collés dans l'ordre de `FICHIERS_ACCUEIL`.

Ordre du bundle :

1. `donnees_accueil` · `service_worker` · `barre` · `images_repli` · `galerie`
2. `notes` · `favoris` · `historique` · `mythiques` · `etiquettes` · `favoris_partage` · `partage` (`notes` avant
   `favoris` : ses constantes, `let` et `const`, doivent exister avant tout appel de `boiteCarte`)
3. `accueil_historique` · `accueil_clavier` · `accueil_cartes` · `accueil_panneaux` · `accueil_recherche` ·
   `accueil_adresse` · `accueil_favoris`
4. `accueil_personnalisation` · `mon_kioske` · `flux_personnalise` · `nouveautes` · `collection` · `graphe` · `notifications` ·
   `rafraichissement` · `carte_ouverte`
5. `retour_app` · `installation_pwa` · `page_article` · `page_categorie` · `page_rss`

### 3.3 Qui appelle qui dans le bundle

Tous les fichiers partagent la même portée : un fichier « dépend » d'un autre quand il appelle une fonction
ou lit une variable que l'autre déclare au premier niveau. Graphe obtenu en cherchant, dans chaque fichier,
les noms déclarés par les autres (méthode en partie 6) ; les fonctions les plus appelées sont notées sur les
flèches principales.

```mermaid
flowchart TD
    subgraph coeur["Cœur : favoris et données"]
        favoris
        notes
        mythiques
        etiquettes
        favoris_partage
        historique
        donnees_accueil
    end
    subgraph acc["Accueil"]
        accueil_cartes
        accueil_historique
        accueil_panneaux
        accueil_recherche
        accueil_adresse
        accueil_favoris
        accueil_clavier
        accueil_personnalisation
    end
    subgraph fonctions["Fonctions de l'accueil"]
        galerie
        mon_kioske
        flux_personnalise
        notifications
        nouveautes
        collection
        graphe
        carte_ouverte
    end
    subgraph pages["Autres pages"]
        page_article
        page_categorie
        partage
        retour_app
    end
    subgraph seuls["Autonomes"]
        barre
        images_repli
        service_worker
        installation_pwa
        rafraichissement
        page_rss
    end

    favoris -- "estMythique" --> mythiques
    mythiques --> etiquettes & favoris_partage & accueil_recherche
    mythiques -- "getFavorites" --> favoris
    etiquettes -- "saveFavorites" --> favoris
    favoris_partage -- "saveFavorites" --> favoris
    favoris_partage --> etiquettes & accueil_favoris & accueil_cartes
    historique --> favoris & mythiques & collection & graphe & accueil_favoris & accueil_historique & barre
    notes -- "cheminInterne" --> accueil_favoris

    accueil_favoris -- "≈30 noms" --> etiquettes
    accueil_favoris --> favoris_partage & favoris & historique & mythiques & accueil_cartes & barre
    accueil_favoris -- "poserNote, lireNotes" --> notes
    accueil_panneaux --> etiquettes & galerie & favoris & accueil_cartes & accueil_favoris & accueil_historique & mythiques & donnees_accueil & accueil_recherche & mon_kioske & barre
    accueil_historique --> accueil_adresse & accueil_favoris & favoris & galerie
    accueil_recherche --> accueil_cartes & accueil_historique & accueil_panneaux
    accueil_adresse --> accueil_panneaux & accueil_recherche & accueil_cartes & accueil_historique & donnees_accueil
    accueil_clavier --> carte_ouverte & accueil_historique
    accueil_personnalisation --> flux_personnalise & galerie & mon_kioske & barre

    galerie --> donnees_accueil & favoris & flux_personnalise & mythiques
    mon_kioske --> barre & flux_personnalise & accueil_personnalisation & galerie & nouveautes & accueil_cartes
    flux_personnalise --> mon_kioske & barre & notifications & accueil_personnalisation & accueil_favoris & accueil_historique & accueil_panneaux & donnees_accueil & galerie
    notifications --> flux_personnalise & accueil_historique & barre
    nouveautes --> galerie & accueil_favoris & favoris & historique & flux_personnalise & mythiques & mon_kioske & barre
    collection -- "boiteCarte" --> accueil_favoris
    collection --> mythiques & favoris & galerie & nouveautes & accueil_recherche & barre
    graphe -- "boiteCarte" --> accueil_favoris
    graphe --> etiquettes & favoris & mythiques & notes & barre
    carte_ouverte --> favoris & mythiques & etiquettes

    page_categorie -- "fermerCarte" --> carte_ouverte
    partage -- "adresseDePartage" --> favoris_partage
    page_article -- "cheminInterne" --> accueil_favoris
    retour_app -- "VUE_MON_KIOSKE" --> barre
```

Lecture du graphe :

- **`favoris.js`, `mythiques.js` et `etiquettes.js`** sont les fichiers dont le plus de monde dépend : toute
  écriture des favoris passe par `saveFavorites` (`favoris.js`), toute carte enregistrée par `boiteCarte`
  (`accueil_favoris.js`).
- **Huit fichiers n'empruntent aucun nom** : `accueil_cartes`, `donnees_accueil`, `barre`, `images_repli`,
  `service_worker`, `installation_pwa`, `rafraichissement`, `page_rss`.
- Les flèches dans les deux sens (`favoris` ↔ `mythiques`, `flux_personnalise` ↔ `notifications`…) ne posent
  pas de problème : les appels se font après le chargement complet du bundle, pas pendant.
- Renommer une fonction de premier niveau : chercher ses usages dans tout `kioske/js/`, `static/` et `tests/`
  (règle de `CLAUDE.md`).

### 3.4 Tests JavaScript

```mermaid
flowchart LR
    lancer["bash tests/lancer.sh"] --> check["node --check<br>(syntaxe)"]
    lancer --> pyt["tests Python<br>(venv)"]
    lancer --> buildsimple["bin/build_site.py --simple"]
    buildsimple --> buildd[("build/")]
    lancer --> tjs["tests/test_*.js"]
    tjs --> jsdom
    tjs --> buildd
    visuel["npm run visuel"] --> pw["@playwright/test"]
    pw --> chromium[["/usr/bin/chromium"]]
    pw --> serveur["serveur local :8000"]
    serveur --> buildd
```

---

## 4. Debian (serveur)

### 4.1 Paquets à installer

Paquets que les scripts de `deploy/` installent eux-mêmes (`apt-get install`, après avoir demandé `sudo`) ou
dont ils ont besoin :

| Paquet Debian | Installé par | Rôle |
|---|---|---|
| `python3` | `deploy/installer_serveur.sh` | Build de la veille (dans `venv/`) et service des liens courts (Python du système) |
| `python3-venv` | `deploy/installer_serveur.sh` | Création de `venv/` (le venv du serveur) |
| `nginx` | `deploy/deployer_nginx.sh` | Sert le site, `gzip_static`, limites de connexion, relais vers `/api/lien` |
| `certbot` | `deploy/deployer_nginx.sh` | Certificats Let's Encrypt |
| `fail2ban` | paquet à la main (`sudo apt-get install fail2ban`), jails par `deploy/kioske.sh fail2ban` | Bannissements (jails `deploy/fail2ban/`) ; `kioske.sh` saute l'étape si le paquet manque |

Les bibliothèques Python (partie 2) vont dans `venv/` par `venv/bin/pip install -r requirements.txt`, jamais
dans le Python du système. Le service des liens courts (`/usr/local/lib/kioske-liens/liens_courts.py`) tourne
avec `/usr/bin/python3` et n'a besoin que de la bibliothèque standard.

### 4.2 Commandes du système utilisées par les scripts

Toutes présentes dans une Debian 13 de base (sauf celles de la table précédente) :

| Commande | Paquet | Utilisée par |
|---|---|---|
| `systemctl`, `journalctl` | `systemd` | installation des unités, vérifications |
| `curl` | `curl` | `verifier_serveur.sh`, `verifier_production.sh`, `deployer_nginx.sh`, `outils/abonnes_rss.sh` |
| `openssl` | `openssl` | `verifier_serveur.sh` (dates des certificats) |
| `tar` | `tar` | `sauvegarder.sh` |
| `gzip`, `zcat` | `gzip` | `deployer_nginx.sh`, `outils/abonnes_rss.sh`, `outils/analyse_robots.sh` |
| `dpkg` | `dpkg` | vérifie si un paquet est installé |
| `awk`, `sed`, `find` | `gawk`/`mawk`, `sed`, `findutils` | partout |
| `bash` | `bash` | tous les scripts (jamais `sh` : sur Debian c'est `dash`) |
| `tzdata` | `tzdata` | fuseau `Europe/Paris` pour `zoneinfo` |

`curl` n'est pas toujours installé sur une Debian minimale : `sudo apt-get install curl` si une vérification
le signale.

### 4.3 Services, minuteurs et ce qu'ils lancent

```mermaid
flowchart TD
    subgraph timers["Minuteurs systemd"]
        tv["kioske-veille.timer<br>toutes les N minutes (kioske.cfg)"]
        ts["kioske-sauvegarde.timer<br>minuit"]
        tp["kioske-liens-purge.timer<br>3 h 30"]
        tma["mastodon-articles.timer<br>:05 et :35"]
        tmp["mastodon-plus-lus.timer<br>16 h 30"]
    end
    subgraph services["Services"]
        sv["kioske-veille.service<br>(durci)"]
        ss["kioske-sauvegarde.service"]
        sl["kioske-liens.service<br>(permanent)"]
        sp["kioske-liens-purge.service"]
        sr["kioske-liens-recharger<br>.path + .service"]
        sma["mastodon-articles.service"]
        smp["mastodon-plus-lus.service"]
    end
    tv --> sv --> ksh["deploy/kioske.sh veille"]
    ksh --> venv["venv/bin/python publier_public.py<br>(construit, puis copie)"]
    ts --> ss --> sauv["deploy/sauvegarder.sh"] --> tar[["tar"]]
    tp --> sp --> lc["liens_courts.py --purger"]
    sl --> lc2["liens_courts.py<br>/usr/bin/python3"]
    lc2 -- "demande" --> sr
    sr -- "recharge" --> nginx
    tma --> sma --> pm["publier_mastodon.py<br>(venv + apprise)"]
    tmp --> smp --> ppl["publier_plus_lus.py"]

    venv --> web[("racine web")]
    nginx[["nginx"]] --> web
    nginx --> lc2
    nginx -- "journal" --> f2b[["fail2ban"]]
    certbot[["certbot"]] --> nginx
```

### 4.4 Ordre d'installation

Chaque étape a besoin de celle qui la précède (même schéma que la figure 5 de la documentation PDF) :

```mermaid
flowchart LR
    a["1. installer_serveur.sh<br>python3, python3-venv, venv/,<br>pip install -r requirements.txt,<br>timer de veille"] --> c["2. deployer_nginx.sh<br>nginx, certbot, certificats"]
    c --> d["3. deployer_liens.sh<br>service des liens courts"]
    c --> e["4. fail2ban (apt, à la main),<br>puis kioske.sh fail2ban (jails)"]
    a --> f["5. deploy_bot.sh<br>robot Mastodon (apprise du venv)"]
```

Le détail de chaque script est dans `README.md` (« Mise en ligne et serveur ») et `Deploiement.md`.

---

## 5. Poste de travail (outils locaux)

Rien de ceci n'est nécessaire sur le serveur. Noms des paquets sous Arch (Garuda) :

| Outil | Paquet Arch | Sert à |
|---|---|---|
| Python + `venv_blog/` | `python` | build local, tests, outils |
| Node.js, npm | `nodejs`, `npm` | tests JS (`tests/lancer.sh`), captures |
| Chromium | `chromium` | captures Playwright (`/usr/bin/chromium`, ou `KIOSKE_CHROMIUM`) |
| `dot` | `graphviz` | schémas de la documentation PDF |
| `weasyprint` | `python-weasyprint` | fabrication du PDF |
| `tkinter` | `tk` | `outils/kioske_gui.py` |

---

## 6. Mettre ce document à jour

Le chapitre 4 de la documentation PDF (`docs/documentation/documentation.md`, schémas
`docs/documentation/figures/outils_robot.dot`, `services.dot`, `installation.dot`, `js_appels.dot`) reprend ce
document : les mettre à jour ensemble, puis refaire le PDF (`venv_blog/bin/python outils/documentation_pdf.py`).

À refaire quand une bibliothèque, un paquet ou un fichier JS s'ajoute, change de version ou disparaît.

- **Python** : `venv_blog/bin/pip list` pour les versions ; les imports se relisent avec `ast` (comme le fait
  `imports_des_modules` dans `outils/documentation_pdf.py`).
- **JavaScript (bibliothèques)** : `tests/package.json` et `tests/package-lock.json`.
- **JavaScript (graphe d'appels)** : pour chaque fichier de `kioske/js/`, relever les noms déclarés au premier
  niveau (`function`, `const`, `let`, `var` en début de ligne), puis chercher ces noms dans les autres
  fichiers (hors commentaires). Les noms très courts (`visible`, `placer`, `partage`) peuvent donner une
  fausse flèche : à vérifier à la main.
- **Debian** : les listes `for p in …` des scripts de `deploy/` (paquets installés) et les unités de
  `deploy/systemd/`, `deploy/liens/`, `bot_mastodon/systemd/`.
