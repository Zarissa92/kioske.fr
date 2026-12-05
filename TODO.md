# TODO — kioske.fr

Tâches et décisions en attente, rangées par sujet. Une tâche faite sort de ce fichier et passe dans `CHANGELOG.md`.
Le bot Mastodon a son propre fichier : `bot_mastodon/TODO.md`.

## À vérifier sur le serveur (par la mainteneuse)

- [ ] **Déployer l'audit de sécurité du 2026-12-04** (`CHANGELOG.md`) — après l'envoi du code, sur le serveur :
  1. `bash deploy/kioske.sh liens` : réinstalle le service, ses unités durcies et le déclencheur root avec le domaine. Sans cette étape, l'ancien déclencheur reste en place (il accepte toute adresse https).
  2. Vérifier que le déclencheur a bien le domaine (doit afficher `DOMAINE='kioske.fr'`) : `grep "^DOMAINE=" /usr/local/sbin/kioske-liens-recharger`.
  3. Avant l'étape nginx, chercher les liens sans date de la table : `sudo grep -vE '# [0-9]{4}-' /etc/nginx/kioske-liens.map | grep '/l/'`. Ils restent acceptés, mais le service ne peut plus en ajouter.
  4. Configuration nginx (`bash deploy/kioske.sh nginx`, ou `--certificat-ok nginx`), qui fait `nginx -t` avant de recharger.
  5. Essai : créer un lien court depuis « Mes favoris », l'ouvrir, puis `journalctl -t kioske-liens -n 5` (« table mise en place et rechargée »).

- [ ] **Retirer les anciennes cartes de partage v4 (avec photo)** — après l'envoi du code du 2026-12-03 (droits sur les contenus, `docs/analyse-juridique.md`) et **au moins un passage du timer** : les pages doivent d'abord pointer vers les cartes v5, sinon leur `og:image` renvoie 404. La publication ne nettoie pas `img/previews/` : sans ces étapes, les cartes avec photo restent accessibles à leur adresse. Sur le serveur, en bash :
  1. Vérifier que le timer est passé :
     ```bash
     journalctl -u kioske-veille.service -n 20 --no-pager
     ```
  2. Vérifier avant d'effacer (rien n'est modifié) :
     ```bash
     cd ~/kioske.fr
     ls build/img/previews/*-v5.jpg | wc -l                           # doit être > 0
     ls build/img/previews/*-v4.jpg | wc -l                           # cartes à retirer de build/
     sudo find /srv/kioske.fr/img/previews -name '*-v4.jpg' | wc -l   # cartes à retirer de la racine web
     grep -rl -- '-v4\.jpg' build/articles | head                     # doit ne rien afficher
     ```
     Si le `grep` affiche des pages : attendre le passage suivant du timer.
  3. Effacer (`build/` appartient à l'utilisatrice ; la racine web à `www-data`, d'où `sudo`) :
     ```bash
     find build/img/previews -name '*-v4.jpg' -delete
     sudo find /srv/kioske.fr/img/previews -name '*-v4.jpg' -delete
     ```
  4. Contrôler (doit afficher 0) :
     ```bash
     sudo find /srv/kioske.fr/img/previews -name '*-v4.jpg' | wc -l
     ```
  5. Ouvrir une page d'article d'un média (hors LinuxFr) : seul le résumé court s'affiche, sans mention de licence. Puis une page de LinuxFr : texte complet et « Texte repris : licence CC BY-SA 4.0 ».
  6. Vérifier sur les mentions légales de LinuxFr.org que ses contenus sont bien sous CC BY-SA 4.0 (seule source de `[sources_autorisees]`).
  7. Si `deploy/sauvegarder.sh` sauvegarde aussi `build/`, les cartes v4 y restent jusqu'au remplacement de ces sauvegardes.
- [ ] **Nom « KiosKe »** (`docs/analyse-juridique.md`, partie 2) : chercher « kiosk », « kiosque » et « kioske » sur data.inpi.fr et sur la base de l'EUIPO (eSearch), classes 38, 41 et 42.

- [ ] **Liens courts `/l/<code>`** :
  - une création depuis « Mes favoris » ouvre bien la liste ;
  - un code inconnu répond 404 ;
  - une requête `GET /api/lien` est refusée ;
  - une ligne invalide dans la table fait échouer `nginx -t`, et le déclencheur restaure alors la sauvegarde (journal `kioske-liens`).

## Sécurité

- [ ] **Compte dédié au timer** (`kioske`, sans shell ni sudo) : c'est le plus solide, mais il faut revoir les droits du projet, de `data/` et de la racine web. À décider.
- [ ] **Lecture du journal nginx par le timer** : elle passe aujourd'hui par le groupe `adm` ou par une ACL sur `/var/log/nginx` (voir `deploy/systemd/kioske-veille.service`). Choisir la solution à garder et la noter dans le README. L'ACL donne moins de droits.
- [ ] **Python du système pour le service des liens courts.** Le service tourne sous `/usr/bin/python3`, pas sous le venv du projet, pour deux raisons : il doit tourner sans accès au dossier personnel (`ProtectHome=yes`), et il n'utilise que la bibliothèque standard. C'est une exception à la règle « jamais le Python système » : la valider, ou la remplacer par une copie du venv.

## fail2ban : suites de l'assouplissement du 2026-11-19

- [ ] **Relais privé d'iCloud** : une partie passe par Akamai et Fastly, dont les plages, très larges, n'ont pas été ajoutées. Apple publie la liste des sorties (`https://mask-api.icloud.com/egress-ip-ranges.csv`) : à étudier si des iPhone se font bannir.
- [ ] **Plages Google, Bing et Cloudflare**, recopiées à la main dans `kioske.cfg` (`ip_partagees`) : elles changent rarement, mais il faut les revérifier de temps en temps d'après les listes publiées (Cloudflare : `https://www.cloudflare.com/ips/`).

## Décisions à prendre

- [ ] **Même liste, même code (liens courts).** Une liste déjà partagée reçoit son code existant, sans doublon. Conséquence : le lien court garde la date de sa première création, donc ses 30 jours courent depuis ce jour-là. À confirmer.
- [ ] **Flux RSS par catégorie** : retirés le 2026-11-17. Leur adresse (`rss/<slug>.xml`) dépendait du nom de la catégorie : un renommage la changeait, et l'abonnement disparaissait. Pour les remettre, il faudrait une adresse stable. Deux pistes :
  - un identifiant par catégorie, stocké dans `sources/` ou `kioske.cfg` et jamais recalculé depuis le nom ;
  - une redirection de l'ancienne adresse quand une catégorie est renommée.

## À voir

- [ ] **Place des images d'aperçu sur le disque** (estimation du 2026-11-30, `build/` local) :
  - une image d'aperçu v4 (`build/img/previews/<empreinte>-v4.jpg`, 1200 × 1600) pèse 140 Ko en moyenne ;
  - rythme mesuré du 16 au 29/11 sur les 80 sources : 118 articles par jour (150 à 200 en semaine, 25 à 70 le week-end) ;
  - sur un an : environ 43 000 images, **environ 6 Go** (10 Go à 200 articles par jour). Les pages d'articles ajoutent environ 0,9 Go (15 Ko + 5 Ko de `.gz` chacune) ;
  - rien ne retire les vieux articles (`articles_par_source = 0`) : ces chiffres s'additionnent d'année en année.
  - Pistes :
    - une durée de vie des articles (les images d'aperçu et les pages partiraient avec eux) ;
    - des images d'aperçu plus légères (WebP, ou une taille plus petite) ;
    - des vignettes locales pour les galeries (320 px, environ 15 Ko), les images d'aperçu ne servant plus qu'au partage.

## Idées (plus tard)

- [ ] **Notifications des nouveaux articles** : le code est gardé dans `kioske/js/notifications.js`, en pause (`NOTIF_ARTICLES = false`). À reprendre si on le souhaite.
- [ ] **Mode sobre par défaut** : il n'y a pas encore de réglage dans `kioske.cfg` pour l'activer d'office.
