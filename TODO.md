# TODO — kioske.fr

Tâches à implémenter dans les prochaines sessions.

## fail2ban : suites de l'assouplissement du 2026-11-19

- [ ] **Relais privé d'iCloud** : une partie passe aussi par Akamai et Fastly (plages très larges, non ajoutées). Apple publie la liste des sorties (`https://mask-api.icloud.com/egress-ip-ranges.csv`) : à étudier si des iPhone se font bannir.
- [ ] **Plages Google et Bing** recopiées à la main dans `kioske.cfg` : elles changent rarement, mais à revérifier de temps en temps (listes publiées par Google et Bing). Les plages de Cloudflare : `https://www.cloudflare.com/ips/`.

## Sécurité du compte du timer

- [ ] **Compte dédié au timer** (`kioske`, sans shell ni sudo) : le plus solide, mais demande de revoir les droits du projet, de `data/` et de la racine web. À décider plus tard.

## Flux RSS par catégorie : adresse instable

- **Problème constaté** : les flux par catégorie étaient écrits à `rss/<slug>.xml`, où le slug vient du nom de la catégorie. Renommer ou réorganiser une catégorie changeait l'adresse, et un flux créé par un abonné pour suivre le site disparaissait. Les flux par catégorie ont été retirés (2026-11-17) : seul le flux général `rss.xml` est proposé, et son adresse ne change pas.
- **À décider si on les remet** : une adresse qui ne dépend pas du nom affiché. Pistes : un identifiant stable par catégorie, stocké dans `sources/` ou `kioske.cfg` et jamais recalculé à partir du nom ; ou garder l'ancienne adresse en redirection quand une catégorie est renommée.

## Liens courts (`/l/<code>`) : contrôles et décisions

### À faire sur le serveur (par la mainteneuse)

- [ ] Contrôles : une création depuis « Mes favoris » ouvre la liste ; un code inconnu répond 404 ; une requête `GET /api/lien` est refusée ; une ligne invalide dans la table fait échouer `nginx -t` et le déclencheur restaure la sauvegarde (journal `kioske-liens`).

### Décisions à confirmer

- [ ] **Python du système pour le service.** Le service tourne sous `/usr/bin/python3`, et non sous le venv du projet : il doit tourner sans accès au dossier personnel (`ProtectHome=yes`) et n'utilise que la bibliothèque standard. C'est une exception à la règle « jamais le Python système » : à valider, ou à remplacer par une copie du venv.
- [ ] **Même liste, même code.** Une liste déjà présente reçoit son code existant (pas de doublon). Conséquence : le lien court garde la date de sa première création, donc sa durée de 30 jours.
