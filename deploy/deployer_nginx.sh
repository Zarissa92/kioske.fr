#!/usr/bin/env bash
# Déploie nginx pour le site SUR LE SERVEUR (Debian 13). À lancer en utilisateur normal (<utilisateur>).
# Domaine et racine web : lus dans kioske.cfg.
# Le script demande sudo pour apt, nginx et certbot.
#
# Usage :
#   ./deploy/deployer_nginx.sh --email toi@exemple.fr   # nginx + certificat Let's Encrypt + HTTPS
#   ./deploy/deployer_nginx.sh --sans-certificat        # HTTP seulement (pour tester ou avant le DNS)
#   ./deploy/deployer_nginx.sh --desinstaller           # retire le site de nginx
#
# Ce que fait le script, dans l'ordre :
#   1. installe nginx et certbot (apt) si besoin ;
#   2. vérifie que nginx peut lire la racine web (sinon il s'arrête avec la commande à lancer) ;
#   3. écrit une configuration HTTP seule (avec les protections ci-dessous) et la teste (nginx -t) ;
#   4. si le DNS du domaine pointe vers ce serveur, demande un certificat Let's Encrypt ;
#   5. écrit la configuration HTTPS, la teste, puis recharge nginx.
# En cas d'erreur à une étape, la configuration précédente est remise en place.
# Les autres sites nginx (ex. blog.zarisse.fr) ne sont pas modifiés.
#
# Protections écrites dans la configuration (voir README, « Sécurité nginx ») :
#   - HTTPS seul (HSTS), TLS 1.3 seul, courbes X25519/secp384r1, 0-RTT refusé ;
#   - version de nginx masquée, méthodes limitées à GET et HEAD, aucun envoi de données ;
#   - en-têtes de sécurité, politique de contenu : aucune image, script ou police venant d'un autre site ;
#   - liste blanche : seules les adresses que le build produit sont servies, le reste est noté dans
#     /var/log/nginx/<domaine>.hors-site.log pour fail2ban ; fichiers cachés refusés ;
#   - débit limité par adresse IP (réponse 429 au-delà) ;
#   - si la page de ban fail2ban est installée (deploy/fail2ban/), elle est incluse dans chaque site.
set -euo pipefail

DOSSIER="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$DOSSIER/deploy/lib_config.sh"  # cfg <section> <clé> : valeurs de kioske.cfg
DOMAINE="$(cfg site domaine)"
# Vérification de sécurité : ce script est destiné à kioske.fr seulement
if [[ "$DOMAINE" != "kioske.fr" ]]; then
    erreur "ERREUR : Ce script est configuré pour kioske.fr, pas pour $DOMAINE. Arrêt pour éviter les mélanges de domaines."
fi
# Répertoire public : par variable d'environnement ou demander
RACINE="$(demander_repertoire RACINE_WEB 'Répertoire public servi par nginx' "/srv/kioske.fr")" || erreur "Répertoire public requis"
DISPO="/etc/nginx/sites-available/$DOMAINE"
ACTIF="/etc/nginx/sites-enabled/$DOMAINE"
CERT_DIR="/etc/letsencrypt/live/$DOMAINE"
WEBROOT_ACME="/var/www/html"
SNIPPET_BAN="/etc/nginx/snippets/fail2ban-banni.conf"
EMAIL=""
SANS_CERT=0

# Politique de contenu : le site ne charge rien d'un autre site (images du KiosKe comprises,
# qui sont téléchargées par le build et servies depuis img/veille/ dans la racine web).
# Scripts : ceux écrits dans les pages et /theme.js ; connect-src pour fetch (recherche, carte ouverte,
# favoris) ; manifest-src et worker-src pour la PWA (manifest.json, sw.js).
CSP="default-src 'none'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"

# Tables et zones du niveau « http », écrites en tête du fichier généré.
CARTE_CACHE="$(cat <<'NGINX'
# Table des liens courts (/l/<code>), vit sur le serveur (sauvegardée avec le reste). Doit exister avant nginx -t :
# les scripts de déploiement la créent vide si elle manque, et ne l'écrasent jamais.
include /etc/nginx/kioske-liens.map;
# Méthodes : GET et HEAD partout, POST seulement vers l'adresse des liens courts (/api/lien, plus bas)
map "$request_method $uri" $kioske_methode_ok {
    default 0;
    "~^(GET|HEAD) " 1;
    "POST /api/lien" 1;
}
# Créations de liens courts : 2 par minute et par adresse IP, rafale de 3 (le service garde aussi une limite
# globale de 120 par heure). À 6 par minute, une seule adresse épuisait le quota global en une vingtaine de
# minutes et bloquait la création pour tout le monde (audit du 2026-12-04). 2 par minute suffit à un vrai usage.
limit_req_zone $binary_remote_addr zone=kioske_liens:10m rate=2r/m;

# Durée de cache selon le fichier demandé. Une seule variable, lue par un seul add_header au niveau
# « server » : dans nginx, un add_header placé dans un bloc « location » annule tous ceux du niveau
# « server » (HSTS, politique de contenu…). Aucun bloc « location » ne doit donc contenir d'add_header.
map $uri $kioske_cache_control {
    # Service worker : toujours revérifié
    /sw.js                            "no-cache, must-revalidate, max-age=0";
    # Manifest PWA : 1 jour
    /manifest.json                    "public, max-age=86400";
    # Articles des panneaux et des galeries de l'accueil : changent avec chaque build, comme la page qui les appelle
    /donnees-accueil.json             "no-cache, must-revalidate, max-age=0";
    /galeries.json                    "no-cache, must-revalidate, max-age=0";
    /top-jour.json                    "no-cache, must-revalidate, max-age=0";
    /nouveautes.json                  "no-cache, must-revalidate, max-age=0";
    # Icônes PWA : 1 an
    ~/icon-[0-9]+\.png$               "public, max-age=31536000, immutable";
    # Images de la veille : 30 jours
    ~/img/                            "public, max-age=2592000";
    # Feuilles de thème (style_<thème>.css) : le nom ne change pas à la mise à jour, donc revérifiées à chaque chargement
    ~^/style[A-Za-z0-9_-]*\.css$      "no-cache, must-revalidate, max-age=0";
    # Polices, favicon : 1 an
    ~\.(css|woff2|woff|ttf|svg|ico)$  "public, max-age=31536000, immutable";
    # Flux RSS/XML : toujours revérifiés
    ~\.xml$                           "no-cache, must-revalidate, max-age=0";
    # Page d'accueil : revérifiée à chaque visite (304 si elle n'a pas changé, donc léger)
    /                                 "no-cache, must-revalidate, max-age=0";
    /index.html                       "no-cache, must-revalidate, max-age=0";
    # Pages du Menu (statiques) : revérifiées, le contenu change à chaque publication
    ~^/menu(/|$)                      "no-cache, must-revalidate, max-age=0";
    # Pages HTML (articles, catégories, flux, dossiers) : revérifiées à chaque visite. Sinon une page en cache
    # garde l'ancien JavaScript (notifications, thèmes) jusqu'à 30 min, et Ctrl+Maj+R ne suffit pas toujours.
    # Fichiers à empreinte (bundle /js/kioske.<empreinte>.js, script des thèmes /js/theme.<empreinte>.js, feuille
    # commune /css/kioske.<empreinte>.css) : le nom change avec le contenu, donc cache longue durée
    ~^/(js/(kioske|theme)\.[0-9a-f]+\.js|css/kioske\.[0-9a-f]+\.css)$  "public, max-age=31536000, immutable";
    ~\.html$                          "no-cache, must-revalidate, max-age=0";
    ~/$                               "no-cache, must-revalidate, max-age=0";
    # theme.js, index des articles, autres : 30 min (durée du timer de mise à jour)
    default                           "public, max-age=1800, must-revalidate";
}

# Langue du site : en-tête Content-Language sur les pages HTML seulement. Une valeur vide n'envoie pas
# l'en-tête (images, scripts, flux…). Lu par un seul add_header au niveau « server », comme le cache.
map $sent_http_content_type $kioske_langue {
    ~^text/html                       "fr";
    default                           "";
}

# Débit par adresse IP. Deux compteurs : les pages (HTML, JSON, flux), qu'un visiteur demande une à une,
# et les fichiers (images, polices, scripts, icônes), qu'une seule page demande par dizaines.
# Au-delà : réponse 429, que la jail fail2ban kioske-debit compte.
limit_req_zone  $binary_remote_addr zone=kioske_pages:10m      rate=10r/s;
limit_req_zone  $binary_remote_addr zone=kioske_fichiers:10m   rate=100r/s;
limit_conn_zone $binary_remote_addr zone=kioske_connexions:10m;
# Compteur à part pour les fichiers (images, polices, scripts) : une galerie en charge des dizaines à la fois ;
# partagé avec les pages, il dépassait les 40 des pages et la page d'article cliquée recevait 429 (journal du 27/11).
limit_conn_zone $binary_remote_addr zone=kioske_connexions_fichiers:10m;

# Robots : limite basse (30 pages/min, rafale 10) pour les clients qui se présentent comme des robots ou des scripts.
# Clé = adresse IP pour eux, vide pour les autres : une clé vide n'est pas comptée, les navigateurs ne sont pas freinés.
# Au-delà : 429, compté par la jail fail2ban kioske-debit comme les autres.
map $http_user_agent $kioske_cle_robot {
    default "";
    ""      $binary_remote_addr;
    ~*(bot|crawl|spider|slurp|scrapy|python-requests|python-urllib|aiohttp|httpx|curl|wget|go-http-client|java/|libwww|okhttp|axios|node-fetch|headless|phantomjs|gptbot|claudebot|ccbot|bytespider|amazonbot|perplexitybot|meta-externalagent|petalbot|semrush|ahrefs|mj12bot|dotbot) $binary_remote_addr;
}
limit_req_zone $kioske_cle_robot zone=kioske_robots:10m rate=30r/m;

# Robots d'IA : exclus par robots.txt (liste ROBOTS_IA dans kioske/construction.py). Ceux qui passent quand même
# reçoivent 403 (map kioske_robot_interdit, plus bas). Ceux qui ne sont pas listés restent limités comme les robots.
# Limite pour les robots d'IA qui passent malgré tout : 6 pages/min, soit une toutes les 10 secondes.
# S'ajoute à la limite des robots (30/min) : la plus stricte joue.
# Clé = le nom du robot (capture $1), pas l'adresse IP : Amazonbot et d'autres changent d'IP (AWS) à chaque requête,
# une limite par IP ne les freinait jamais. Toutes les IP d'un même robot partagent donc le même compteur.
# Les 429 restent rares par IP : kioske-debit (60 en 10 min par IP) ne bannit pas toutes les plages du robot.
map $http_user_agent $kioske_cle_robot_ia {
    default "";
    "~*(gptbot|chatgpt-user|claudebot|claude-web|anthropic-ai|ccbot|bytespider|perplexitybot|perplexity-user|amazonbot|meta-externalagent|meta-externalfetcher|facebookbot|cohere-ai|cohere-training-data-crawler|diffbot|omgilibot|omgili|imagesiftbot|youbot|ai2bot|timpibot|mistralai-user|img2dataset|duckassistbot|pangubot|kangaroo bot|webzio-extended|velenpublicwebcrawler)" $1;
}
limit_req_zone $kioske_cle_robot_ia zone=kioske_robots_ia:10m rate=6r/m;

# Robots d'IA exclus (même liste que la map ci-dessus) : 403, avant les limites.
map $http_user_agent $kioske_robot_interdit {
    default 0;
    "~*(gptbot|chatgpt-user|claudebot|claude-web|anthropic-ai|ccbot|bytespider|perplexitybot|perplexity-user|amazonbot|meta-externalagent|meta-externalfetcher|facebookbot|cohere-ai|cohere-training-data-crawler|diffbot|omgilibot|omgili|imagesiftbot|youbot|ai2bot|timpibot|mistralai-user|img2dataset|duckassistbot|pangubot|kangaroo bot|webzio-extended|velenpublicwebcrawler)" 1;
}

# 403 des robots d'IA exclus, sauf sur /robots.txt : ils doivent pouvoir lire le Disallow qui les vise
# (sinon beaucoup considèrent le site comme sans restriction et reviennent). Une valeur exacte l'emporte
# sur une expression régulière dans une map : « 1:/robots.txt » vaut 0, toute autre adresse vaut 1.
map "$kioske_robot_interdit:$uri" $kioske_refus_robot {
    default         0;
    "1:/robots.txt" 0;
    "~^1:"          1;
}
NGINX
)"

# Blocs « location » communs aux configurations HTTP et HTTPS : la liste des adresses du site.
# Aucun add_header ici (voir CARTE_CACHE). __DOMAINE__ est remplacé plus bas.
EMPLACEMENTS="$(cat <<'NGINX'
    # ---------------------------------------------------------------------------------------------
    # Le site est statique : seules les adresses que le build produit sont servies. Tout le reste
    # tombe dans « location / » tout en bas (404, et une ligne dans le journal hors-site que lit
    # fail2ban). En ajoutant un fichier ou un dossier à la racine du site, l'ajouter ici aussi.
    # ---------------------------------------------------------------------------------------------

    # Page 404 du site (static/404.html, publiée à la racine). Le code reste 404 : le journal et fail2ban
    # comptent toujours la requête comme une adresse inexistante. « internal » : la page n'est pas
    # servie directement, seulement comme réponse à une 404.
    error_page 404 /404.html;
    location = /404.html {
        internal;
        try_files /404.html =404;
    }

    # Fichiers cachés (.git, .env, .obsidian…) : refusés (la jail kioske-scan bannit à la première demande).
    # Première des règles « location ~ » : nginx essaie les expressions dans l'ordre du fichier et garde la première
    # qui répond. Placée plus bas, elle laissait passer /menu/.dossier/image.png (règle des images du Menu, plus
    # haut) : un .obsidian/ copié par erreur aurait été servi (audit du 2026-12-04).
    location ~ /\. {
        return 404;
    }

    # Accueil
    location = / {
        access_log /var/log/nginx/__DOMAINE__.racine.access.log;
        access_log /var/log/nginx/__DOMAINE__.access.log;
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        try_files /index.html =404;
    }

    # /site sans slash : redirigé vers /site/ (301), au lieu d'un 404 compté par fail2ban
    location = /site {
        return 301 /site/;
    }

    # KiosKe complet (build/site/index.html), derrière la page d'entrée. Ses journaux : le
    # journal « kiosque » du bloc server (kioske.fr.kiosque.access.log).
    location ~ ^/site/(index\.html)?$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        try_files /site/index.html =404;
    }

    # Pages et données à la racine : accueil, page des flux, flux RSS, plan du site, index de recherche
    location ~ ^/(index\.html|rss\.html|hors-ligne\.html|code-de-conduite\.html|rss\.xml|plus-lus\.xml|rss-menu\.xml|rss-semaine\.xml|rss-editos\.xml|rss-mises-a-jour\.xml|sitemap\.xml|robots\.txt|articles-index\.json|donnees-accueil\.json|galeries\.json|top-jour\.json|nouveautes\.json)$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        try_files $uri =404;
    }

    # Pages d'article et de catégorie : /articles/<id>-<titre>/ et /categories/<nom>/
    # Icônes cherchées à côté de la page d'article (/articles/<id>/favicon.svg) : elles sont à la racine.
    # Redirigées vers la racine, au lieu de 404 comptés par fail2ban (kioske-hors-site) pour un vrai visiteur.
    location ~ ^/(?:articles|categories)/[^/]+/(?<icone>favicon\.svg|apple-touch-icon\.png)$ {
        return 301 /$icone;
    }

    location ~ ^/(articles|categories)/[a-z0-9-]+(/|/index\.html)?$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        try_files $uri $uri/ =404;
    }

    # Images des documents du Menu (copiées au build, à côté des documents : menu/img/, image.png…)
    location ~* ^/menu/.+\.(png|jpe?g|gif|webp|avif)$ {
        limit_req zone=kioske_fichiers burst=300 nodelay;
        limit_conn kioske_connexions_fichiers 200;   # HTTP/2 : chaque fichier en cours compte pour une connexion ; compteur à part, les pages gardent leurs 40
        try_files $uri =404;
    }

    # Pages du Menu (statiques, produites par le build) : /menu/ (index) et un dossier par document,
    # /menu/<catégorie>/[<sous-catégorie>/]<document>/index.html. Segments limités aux caractères des
    # slugs (a-z, 0-9, -) et trois niveaux au plus. Pas d'accolades dans cette expression (nginx les
    # prendrait pour un bloc).
    # index.html nommé : dans un bloc « location ~ », « $uri/ » seul ne sert pas l'index du dossier (404).
    location ~ ^/menu(/[a-z0-9-]+)?(/[a-z0-9-]+)?(/[a-z0-9-]+)?/?$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        try_files $uri $uri/index.html =404;
    }

    # Adresses qu'on tente souvent (contact, à propos, mentions) : elles sont dans les Dispositions légales.
    # Insensible à la casse (~*). 301 : pas de 404 comptés par fail2ban.
    location ~* ^/(contact|aboutme|about|a-propos|apropos|mentions-legales|mentions|legal)/?$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        return 301 /menu/dispositions-legales/;
    }

    # Anciens flux RSS par catégorie (/rss/<nom>.xml, supprimés) : redirection vers le flux unique.
    # Gardée : les lecteurs RSS interrogent ces adresses d'eux-mêmes, et un 404 serait compté par fail2ban.
    location ~ ^/rss/[a-z0-9-]+\.xml$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        return 301 /rss.xml;
    }

    # Manifest PWA : type MIME des manifestes
    location = /manifest.json {
        limit_req zone=kioske_fichiers burst=300 nodelay;
        limit_conn kioske_connexions_fichiers 200;   # HTTP/2 : chaque fichier en cours compte pour une connexion ; compteur à part, les pages gardent leurs 40
        types { }
        default_type application/manifest+json;
    }

    # Fichiers à empreinte des pages (bundle /js/kioske.<empreinte>.js, script des thèmes /js/theme.<empreinte>.js,
    # feuille commune /css/kioske.<empreinte>.css) : sans cette règle, la liste blanche les renvoie en 404.
    # Le cache longue durée vient de la table map (immutable), comme le reste.
    location ~ ^/(js/(kioske|theme)\.[0-9a-f]+\.js|css/kioske\.[0-9a-f]+\.css)$ {
        limit_req zone=kioske_fichiers burst=300 nodelay;
        limit_conn kioske_connexions_fichiers 200;   # HTTP/2 : chaque fichier en cours compte pour une connexion ; compteur à part, les pages gardent leurs 40
        try_files $uri =404;
    }

    # Scripts, icônes et image de partage à la racine
    location ~ ^/(theme\.js|entree\.js|pluie\.js|sw\.js|favicon\.svg|favicon\.ico|preview\.png|apple-touch-icon\.png|icon-[0-9]+\.png)$ {
        limit_req zone=kioske_fichiers burst=300 nodelay;
        limit_conn kioske_connexions_fichiers 200;   # HTTP/2 : chaque fichier en cours compte pour une connexion ; compteur à part, les pages gardent leurs 40
        try_files $uri =404;
    }

    # Feuilles de style des thèmes (style_<thème>.css, chargées par theme.js à chaque page).
    # Sans cette règle, elles tombent dans « location / » : 404 comptés par fail2ban (kioske-hors-site),
    # et trois pages suffisent pour bannir le visiteur (page « Tu es banni » sur tout le site).
    location ~ ^/style[A-Za-z0-9_-]*\.css$ {
        limit_req zone=kioske_fichiers burst=300 nodelay;
        limit_conn kioske_connexions_fichiers 200;   # HTTP/2 : chaque fichier en cours compte pour une connexion ; compteur à part, les pages gardent leurs 40
        try_files $uri =404;
    }

    # Images de la veille et polices
    location ~ ^/(img/veille|img/previews|fonts)/[A-Za-z0-9._-]+$ {
        limit_req zone=kioske_fichiers burst=300 nodelay;
        limit_conn kioske_connexions_fichiers 200;   # HTTP/2 : chaque fichier en cours compte pour une connexion ; compteur à part, les pages gardent leurs 40
        try_files $uri =404;
    }

    # Fichiers que navigateurs et robots demandent d'eux-mêmes et que le site n'a pas : 404 ordinaire,
    # sans passer par le journal hors-site (un visiteur ne doit pas être banni pour un favicon.png). favicon.ico est servi : static/favicon.ico,
    # demandé par les navigateurs sur les pages sans <link rel="icon"> (flux XML) et par les lecteurs RSS.
    location ~ ^/(favicon\.png|apple-touch-icon[a-z0-9-]*\.png|browserconfig\.xml|ads\.txt|app-ads\.txt|humans\.txt|security\.txt|fonts/?)$ {
        return 404;
    }
    location ^~ /.well-known/ {
        return 404;
    }


    # Liens courts : création d'une adresse courte depuis « Mes favoris ». POST seulement, JSON seulement.
    # Transmis au service local liens_courts.py (127.0.0.1:8790) ; le corps est limité ici.
    location = /api/lien {
        limit_except POST { deny all; }
        limit_req zone=kioske_liens burst=3 nodelay;
        client_max_body_size 16k;
        proxy_pass http://127.0.0.1:8790;
        proxy_set_header Host $host;
        proxy_read_timeout 10s;
    }

    # Liens courts : /l/<code> -> adresse de la table /etc/nginx/kioske-liens.map (sur le serveur). 302 : une
    # correction de la table prend effet tout de suite. Code inconnu : 404 simple.
    location ~ ^/l/[a-z0-9-]+$ {
        limit_req zone=kioske_pages burst=40 nodelay;
        limit_req zone=kioske_robots burst=10 nodelay;
        limit_req zone=kioske_robots_ia burst=3 nodelay;
        if ($kioske_lien = "") { return 404; }
        return 302 $kioske_lien;
    }

    # Tout le reste n'existe pas sur ce site
    location / {
        access_log /var/log/nginx/__DOMAINE__.access.log;
        access_log /var/log/nginx/__DOMAINE__.hors-site.log;
        return 404;
    }
NGINX
)"
EMPLACEMENTS="${EMPLACEMENTS//__DOMAINE__/$DOMAINE}"

info()    { printf '\033[1;34m[info]\033[0m %s\n' "$*"; }
avert()   { printf '\033[1;33m[attention]\033[0m %s\n' "$*"; }
erreur()  { printf '\033[1;31m[erreur]\033[0m %s\n' "$*" >&2; exit 1; }

# Saisie manuelle de l'adresse pour Let's Encrypt : redemandée tant que le format n'est pas bon.
demander_email() {
    local saisie=""
    while true; do
        read -r -p "Adresse e-mail (nom@domaine.tld) : " saisie
        if [[ "$saisie" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; then
            printf '%s' "$saisie"
            return 0
        fi
        echo "  Format invalide. Exemple : alias@domaine.tld" >&2
    done
}

# Acceptation explicite des conditions de Let's Encrypt (remplace l'acceptation implicite).
confirmer_conditions_letsencrypt() {
    local reponse=""
    read -r -p "Acceptes-tu les conditions d'utilisation de Let's Encrypt ? (o/N) " reponse
    [[ "$reponse" =~ ^[oOyY]$ ]]
}

if [[ "$EUID" -eq 0 && -z "${SUDO_USER:-}" ]]; then
    erreur "Lance ce script en utilisateur normal (<utilisateur>), pas en root : il utilise sudo."
fi

MODE="installer"
while (( $# > 0 )); do
    case "$1" in
        --email) EMAIL="${2:-}"; shift 2 ;;
        --sans-certificat) SANS_CERT=1; shift ;;
        --desinstaller) MODE="desinstaller"; shift ;;
        *) erreur "Option inconnue : $1" ;;
    esac
done

# Écrit un fichier de configuration à partir de stdin, le teste, puis l'active.
# En cas d'échec de nginx -t, restaure l'ancien fichier (ou le supprime).
appliquer_config() {
    local tmp sauvegarde
    tmp="$(mktemp)"
    cat > "$tmp"
    sauvegarde="$(mktemp -u)"
    if [[ -f "$DISPO" ]]; then sudo cp -p "$DISPO" "$sauvegarde"; fi
    sudo install -m 644 "$tmp" "$DISPO"
    sudo ln -sfn "$DISPO" "$ACTIF"
    rm -f "$tmp"
    if ! sudo nginx -t 2>/tmp/nginx-test.$$; then
        cat /tmp/nginx-test.$$ >&2; rm -f /tmp/nginx-test.$$
        if [[ -f "$sauvegarde" ]]; then sudo cp -p "$sauvegarde" "$DISPO"; else sudo rm -f "$DISPO" "$ACTIF"; fi
        erreur "Configuration nginx invalide : l'état précédent a été rétabli."
    fi
    rm -f /tmp/nginx-test.$$
    sudo systemctl reload nginx
}

if [[ "$MODE" == "desinstaller" ]]; then
    info "Retrait du site $DOMAINE de nginx (les certificats sont conservés)"
    sudo rm -f "$ACTIF" "$DISPO"
    sudo nginx -t && sudo systemctl reload nginx
    info "Désinstallé."
    exit 0
fi

# 1. Paquets
manquants=()
for p in nginx certbot; do dpkg -s "$p" >/dev/null 2>&1 || manquants+=("$p"); done
if (( ${#manquants[@]} > 0 )); then
    info "Installation des paquets : ${manquants[*]}"
    sudo apt-get update
    sudo apt-get install -y "${manquants[@]}"
else
    info "nginx et certbot déjà installés"
fi

# 2. nginx (www-data) doit pouvoir lire la racine web
[[ -d "$RACINE" ]] || erreur "$RACINE absent : lance d'abord l'installation serveur (installer_serveur.sh)."
if ! sudo -u www-data test -x "$RACINE" || ! sudo -u www-data test -r "$RACINE"; then
    erreur "nginx (www-data) ne peut pas lire $RACINE. Relance deploy/installer_serveur.sh (il crée ce dossier avec les bons droits)."
fi
[[ -f "$RACINE/index.html" ]] || avert "$RACINE/index.html n'existe pas encore : le site sera vide jusqu'à la première publication."

sudo mkdir -p "$WEBROOT_ACME/.well-known/acme-challenge"

# Blocs communs aux deux configurations (HTTP et HTTPS), écrits dans les heredocs ci-dessous.
# Si la page de ban fail2ban existe, elle est incluse : sinon nginx -t échouerait.
if [[ -f "$SNIPPET_BAN" ]]; then
    INCLUDE_BAN="    include $SNIPPET_BAN; # fail2ban-banni"
else
    INCLUDE_BAN="    # page de ban fail2ban absente : lancer deploy/kioske.sh fail2ban, puis relancer ce script"
fi
PROTECTIONS="$(cat <<'NGINX'
    # Ne pas annoncer la version de nginx
    server_tokens off;

    # Compression : le HTML de l'accueil (3 Mo) et des articles passe en gzip (texte seulement).
    gzip              on;
    gzip_vary         on;
    gzip_comp_level   5;
    gzip_min_length   1024;
    gzip_types        text/css application/javascript text/javascript application/json application/rss+xml application/xml image/svg+xml text/plain;
    # Copies déjà compressées (<fichier>.gz, niveau 9, écrites par le build : construction.compresser_fichiers) :
    # servies telles quelles, sans calcul à chaque requête. Sans .gz (images, petits fichiers), la compression à la
    # volée ci-dessus reste. Module présent dans le nginx de Debian (nginx -V : --with-http_gzip_static_module).
    gzip_static       on;

    # Robots d'IA exclus : 403, sauf sur /robots.txt (voir la map kioske_refus_robot)
    if ($kioske_refus_robot) {
        return 403;
    }

    # Site statique : seules les lectures sont acceptées
    if ($kioske_methode_ok = 0) {
        return 405;
    }

    # Site statique : aucun envoi de données, connexions courtes, peu de connexions par adresse IP
    client_max_body_size 1k;
    client_body_timeout 5s;
    client_header_timeout 10s;
    send_timeout 15s;
    keepalive_timeout 30s;
    # 40 requêtes en cours par adresse pour les pages ; les fichiers statiques (images, polices, CSS, JS) ont 200, sur
    # leur propre compteur (kioske_connexions_fichiers : sinon les images en cours bloquaient les pages) :
    # en HTTP/2 chaque requête en cours compte pour une connexion, et une page demande des dizaines d'images d'un coup
    # (sinon 429 en rafale, et fail2ban kioske-debit bannit un vrai visiteur).
    limit_conn kioske_connexions 40;
    limit_conn_status 429;
    limit_req_status 429;

    # En-têtes de sécurité (always : aussi sur les réponses d'erreur)
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
    add_header Content-Security-Policy "__CSP__" always;
    # Durée de cache : voir la table « map » en tête de fichier. Sans « always » : pas sur les erreurs.
    add_header Cache-Control $kioske_cache_control;
    # Langue des pages (français) : voir la table « map » en tête de fichier.
    add_header Content-Language $kioske_langue;
NGINX
)"
PROTECTIONS="${PROTECTIONS//__CSP__/$CSP}"

# Table des liens courts : sur le serveur, jamais écrasée par ce script. Créée vide si absente.
LIENS_COURTS=/etc/nginx/kioske-liens.map
if ! sudo test -f "$LIENS_COURTS"; then
    printf '%s\n' '# Liens courts : /l/<code> -> adresse complète, une ligne par lien.' 'map $uri $kioske_lien {' '    default "";' '}' | sudo tee "$LIENS_COURTS" >/dev/null
    sudo chmod 644 "$LIENS_COURTS"
    info "Table des liens courts créée (vide) : $LIENS_COURTS"
fi

# 3. Configuration HTTP seule : sert le site directement, sans redirection
info "Configuration HTTP seule"
appliquer_config <<EOF
# Généré par deploy/deployer_nginx.sh : ne pas éditer à la main (relancer le script).
$CARTE_CACHE

server {
    listen 80;
    listen [::]:80;
    server_name $DOMAINE;

$INCLUDE_BAN

$PROTECTIONS

    root $RACINE;
    index index.html;

    location ^~ /.well-known/acme-challenge/ {
        root $WEBROOT_ACME;
    }

$EMPLACEMENTS

    access_log /var/log/nginx/$DOMAINE.access.log;
    access_log /var/log/nginx/$DOMAINE.kiosque.access.log;
    error_log  /var/log/nginx/$DOMAINE.error.log;
}
EOF
info "Site HTTP en ligne"

# 4. Certificat
IP_SERVEUR="$(hostname -I 2>/dev/null | awk '{print $1}')"  # IP locale, indicative seulement
IP_DNS="$(getent ahostsv4 "$DOMAINE" 2>/dev/null | awk 'NR==1{print $1}' || true)"  # vide si le DNS ne répond pas
if sudo test -d "$CERT_DIR"; then
    info "Certificat déjà présent dans $CERT_DIR"
elif (( SANS_CERT == 1 )); then
    info "Option --sans-certificat : pas de HTTPS pour l'instant"
elif [[ -z "$EMAIL" && ! -t 0 ]]; then
    avert "Pas d'adresse e-mail (--email) et pas de terminal pour la demander : pas de certificat. Relance le script depuis un terminal, ou avec --email."
elif [[ -z "$IP_DNS" ]]; then
    avert "Le DNS de $DOMAINE ne répond pas : certificat non demandé. Relance le script quand il est en place."
else
    # Derrière une box, le DNS donne l'IP publique et le serveur n'en connaît que l'IP locale :
    # on ne compare pas. On tente directement, et certbot dira si le domaine atteint le serveur.
    info "DNS de $DOMAINE : $IP_DNS (IP locale du serveur : $IP_SERVEUR, normal derrière une box)"
    if [[ -z "$EMAIL" ]]; then
        # Saisie manuelle. Un pseudo ne suffit pas : Let's Encrypt envoie ses alertes d'expiration à cette adresse.
        info "Let's Encrypt demande une adresse e-mail qui reçoit du courrier (elle n'est pas publiée sur le site)."
        info "Un alias dédié convient ; un pseudo seul n'est pas accepté."
        EMAIL="$(demander_email)"
        confirmer_conditions_letsencrypt || { avert "Certificat non demandé : conditions refusées."; EMAIL=""; }
    fi
    if [[ -z "$EMAIL" ]]; then
        avert "Pas de certificat demandé. Le site reste en HTTP."
    else
    info "Demande du certificat Let's Encrypt"
    if sudo certbot certonly --webroot -w "$WEBROOT_ACME" \
        -d "$DOMAINE" \
        --email "$EMAIL" --agree-tos --no-eff-email -n \
        --deploy-hook "systemctl reload nginx"; then
        info "Certificat obtenu"
    else
        avert "Échec de certbot : le site reste en HTTP. Voir /var/log/letsencrypt/letsencrypt.log"
    fi
    fi
fi

# 5. Configuration HTTPS, si le certificat existe
if sudo test -d "$CERT_DIR"; then
    info "Configuration HTTPS"
    appliquer_config <<EOF
# Généré par deploy/deployer_nginx.sh : ne pas éditer à la main (relancer le script).
$CARTE_CACHE

server {
    listen 80;
    listen [::]:80;
    server_name $DOMAINE;

$INCLUDE_BAN

    server_tokens off;

    location ^~ /.well-known/acme-challenge/ {
        root $WEBROOT_ACME;
    }

    location / {
        return 301 https://$DOMAINE\$request_uri;
    }

    # Même journal que le HTTPS : les sondes faites en HTTP comptent aussi pour fail2ban
    access_log /var/log/nginx/$DOMAINE.access.log;
    error_log  /var/log/nginx/$DOMAINE.error.log;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $DOMAINE;

$INCLUDE_BAN

    ssl_certificate     $CERT_DIR/fullchain.pem;
    ssl_certificate_key $CERT_DIR/privkey.pem;
    # TLS 1.3 seul : TLS 1.0, 1.1 et 1.2 sont refusés. (Pour réaccepter 1.2, ajouter « TLSv1.2 » ici.)
    ssl_protocols       TLSv1.3;
    # Courbes elliptiques modernes uniquement ; pas de DH classique, pas de reprise de session par ticket.
    ssl_ecdh_curve      X25519:secp384r1;
    ssl_prefer_server_ciphers off;
    ssl_session_tickets off;
    ssl_session_cache   shared:SSL:10m;
    ssl_session_timeout 10m;
    # 0-RTT (early data) refusé : pas de rejeu possible.
    ssl_early_data      off;

    # HTTPS seul, pendant un an
    add_header Strict-Transport-Security "max-age=31536000" always;

$PROTECTIONS

    root $RACINE;
    index index.html;

$EMPLACEMENTS

    access_log /var/log/nginx/$DOMAINE.access.log;
    access_log /var/log/nginx/$DOMAINE.kiosque.access.log;
    error_log  /var/log/nginx/$DOMAINE.error.log;
}
EOF
    info "HTTPS actif sur https://$DOMAINE"
else
    info "Site en HTTP seulement pour l'instant : http://$DOMAINE"
fi

info "État : sudo nginx -t && systemctl status nginx --no-pager"
