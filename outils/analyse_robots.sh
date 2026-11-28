#!/usr/bin/env bash
# Analyse EN LECTURE SEULE du journal nginx du site. Ne bannit rien, n'écrit nulle part.
#
# Repère les adresses qui demandent des pages sans jamais charger les ressources du site
# (theme.js, pluie.js, CSS des thèmes, polices, images, JavaScript). Un vrai navigateur charge au moins
# une ressource pendant une visite ; un robot « une page par adresse » non. C'est un indice à vérifier
# à la main, pas une règle : un visiteur qui a tout en cache, ou une adresse partagée, peut apparaître.
#
# À copier sur le serveur et lancer là-bas (jamais sur le poste de travail) :
#   bash analyse_robots.sh                          seuil 3 pages, 50 adresses listées
#   SEUIL=5 MAX=100 bash analyse_robots.sh          autres réglages
#   IP_EXCLUES="1.2.3.4 5.6.7.8" bash analyse_robots.sh   adresses à ne pas lister (ip_jamais_bannies)
#   JOURNAL_DIR=/chemin bash analyse_robots.sh      autre dossier de journaux (test)
set -euo pipefail

JOURNAL_DIR="${JOURNAL_DIR:-/var/log/nginx}"
DOMAINE="${DOMAINE:-kioske.fr}"
SEUIL="${SEUIL:-3}"          # pages minimum pour qu'une adresse sans ressource soit listée
MAX="${MAX:-50}"             # nombre d'adresses listées
IP_EXCLUES="${IP_EXCLUES:-}" # adresses à ignorer, séparées par des espaces

[[ "$SEUIL" =~ ^[0-9]+$ ]] || { echo "SEUIL doit être un nombre entier : $SEUIL" >&2; exit 1; }
[[ "$MAX" =~ ^[0-9]+$ ]]   || { echo "MAX doit être un nombre entier : $MAX" >&2; exit 1; }

shopt -s nullglob
journaux=("$JOURNAL_DIR/$DOMAINE.access.log"*)
(( ${#journaux[@]} > 0 )) || { echo "Aucun journal trouvé : $JOURNAL_DIR/$DOMAINE.access.log*" >&2; exit 1; }
echo "Journaux lus : ${#journaux[@]} fichier(s) dans $JOURNAL_DIR (fichiers .gz compris)"
echo

# zcat -f lit aussi bien les fichiers compressés que les fichiers simples.
# Format « combined » : champ 1 = adresse, 6 = « méthode, 7 = chemin, 9 = code HTTP.
zcat -f -- "${journaux[@]}" | awk -v seuil="$SEUIL" -v max="$MAX" -v exclues=" $IP_EXCLUES " '
  # Une ligne autre que GET ou HEAD (sondes, POST…) ne compte pas ici.
  $6 != "\"GET" && $6 != "\"HEAD" { next }

  {
    ip = $1
    chemin = $7
    sub(/\?.*/, "", chemin)          # le texte après « ? » (recherche) ne compte pas
    code = $9
    lignes++
    total[ip]++

    # Ressources du site : un vrai navigateur en charge au moins une pendant la visite
    if (chemin ~ /(theme\.js|pluie\.js|\/style[A-Za-z0-9_-]*\.css|^\/fonts\/|^\/img\/|^\/js\/|^\/favicon|^\/icon-|^\/apple-touch|\.(png|jpe?g|webp|gif|svg|ico|woff2?|css|js)$)/) {
      res[ip]++
      next
    }

    # Pages du site (accueil, articles, catégories, Menu, pages .html) réussies ou redirigées
    if ((code == 200 || code == 301 || code == 304) &&
        (chemin == "/" || chemin ~ /^\/(articles|categories|menu)\// || chemin ~ /(\/|\.html)$/)) {
      pages[ip]++
    }
  }

  END {
    # Premier passage : résumé (répartition des adresses sans ressource)
    for (ip in total) {
      n_ip++
      if (ip in res) { avec_res++; continue }
      sans_res++
      p = (ip in pages) ? pages[ip] : 0
      if (p == 0)      b0++
      else if (p == 1) b1++
      else if (p == 2) b2++
      else if (p <= 4) b34++
      else             b5++
      if (p >= seuil && index(exclues, " " ip " ") == 0) suspectes++
    }
    printf "Requêtes GET/HEAD lues          : %d\n", lignes
    printf "Adresses vues                   : %d\n", n_ip
    printf "  avec au moins une ressource   : %d\n", avec_res
    printf "  sans aucune ressource         : %d\n", sans_res
    printf "    0 page (sondes, 404…)       : %d\n", b0
    printf "    1 page                      : %d\n", b1
    printf "    2 pages                     : %d\n", b2
    printf "    3 ou 4 pages                : %d\n", b34
    printf "    5 pages et plus             : %d\n", b5
    printf "\nSans ressource et au moins %d pages : %d adresse(s)", seuil, suspectes
    if (suspectes > max) printf " (%d affichées)", max
    printf "\n(triées par nombre de pages ; à vérifier avant tout ban)\n\n"
    printf "%6s %9s  %s\n", "pages", "requêtes", "adresse"
    fflush()

    # Second passage : la liste, triée, via sort
    for (ip in total) {
      if (ip in res) continue
      p = (ip in pages) ? pages[ip] : 0
      if (p >= seuil && index(exclues, " " ip " ") == 0)
        printf "%6d %9d  %s\n", p, total[ip], ip | "sort -rn | head -n " max
    }
    close("sort -rn | head -n " max)
  }
'
