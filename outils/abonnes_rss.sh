#!/usr/bin/env bash
# Abonné·es aux flux RSS du KiosKe, sans pistage : d'après le journal d'accès de nginx, déjà tenu par le serveur.
#
# À copier sur le serveur et lancer là-bas (outils/ n'est pas envoyé par kioske_update), en lecture seule :
#     bash outils/abonnes_rss.sh            (7 derniers jours)
#     bash outils/abonnes_rss.sh 30         (30 derniers jours)
# Le compte doit pouvoir lire le journal (ACL ou groupe adm, comme le timer) ; sinon : sudo bash outils/abonnes_rss.sh
#
# Deux sortes de lecteurs :
#  - les services en ligne (Feedly, Inoreader, NewsBlur, Feedbin, The Old Reader…) relèvent le flux pour tous leurs
#    abonné·es et l'annoncent dans leur nom de logiciel (« 12 subscribers ») : on garde le plus grand nombre vu
#    pendant la période, par service et par flux (le même nombre revient à chaque relève, on ne l'additionne pas) ;
#  - les autres (Thunderbird, Akregator, Miniflux, FreshRSS hébergé chez soi…) : une adresse IP distincte = environ
#    une personne (approximatif : une adresse partagée compte une fois, une adresse qui change compte plusieurs fois).
# Robots (bot, crawl, spider…) écartés. Rien n'est écrit : le résultat s'affiche, sans aucune adresse IP.
set -euo pipefail

# ----- Réglages (chemins système déclarés une seule fois) -----
DOMAINE="kioske.fr"
JOURNAL="${JOURNAL:-/var/log/nginx/${DOMAINE}.access.log}"   # journal du jour (ses archives .1, .2.gz… aussi) ; JOURNAL=… pour un essai
# Flux du site (adresses à la racine) : rss.xml, plus-lus.xml, rss-semaine.xml, rss-editos.xml, rss-menu.xml…
MOTIF_FLUX='^/(rss|plus-lus|rss-[a-z-]+)[.]xml([?].*)?$'   # sans barre oblique inverse : awk -v les interpréterait

DOSSIER_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JOURS="${1:-7}"
[[ "$JOURS" =~ ^[0-9]+$ ]] && (( JOURS >= 1 && JOURS <= 366 )) || { echo "Nombre de jours attendu (1 à 366), reçu : $JOURS" >&2; exit 2; }

fichiers=()
for f in "$JOURNAL" "$JOURNAL".[0-9]*; do
    [[ -e "$f" ]] && fichiers+=("$f")
done
(( ${#fichiers[@]} )) || { echo "Journal introuvable : $JOURNAL" >&2; exit 1; }
for f in "${fichiers[@]}"; do
    [[ -r "$f" ]] || { echo "Journal illisible : $f (droits : lancer avec sudo, ou voir l'ACL du timer)" >&2; exit 1; }
done

# Jours de la période, au format de nginx (28/Nov/2026), mois en anglais quelle que soit la langue du système
jours_admis="$(for ((i = 0; i < JOURS; i++)); do LC_ALL=C date -d "-$i day" +%d/%b/%Y; done | paste -sd' ')"

lire() {
    local f
    for f in "${fichiers[@]}"; do
        if [[ "$f" == *.gz ]]; then zcat -- "$f"; else cat -- "$f"; fi
    done
}

echo "Abonné·es aux flux RSS de ${DOMAINE}, ${JOURS} derniers jours (journal : ${#fichiers[@]} fichier(s))"
echo "(script : ${DOSSIER_SCRIPT}/$(basename "${BASH_SOURCE[0]}"))"
echo

lire | LC_ALL=C awk -v jours="$jours_admis" -v motif="$MOTIF_FLUX" '
BEGIN {
    n = split(jours, liste, " "); for (i = 1; i <= n; i++) admis[liste[i]] = 1
    FS = "\""
}
{
    # Format « combined » : ip - - [date] "GET /x HTTP/2.0" code taille "référent" "logiciel"
    split($1, debut, " "); ip = debut[1]; jour = substr(debut[4], 2, 11)
    if (!(jour in admis)) next
    split($2, requete, " "); if (requete[1] != "GET") next
    adresse = requete[2]; if (adresse !~ motif) next
    split($3, suite, " "); if (suite[1] != "200" && suite[1] != "304") next
    flux = adresse; sub(/\?.*/, "", flux); sub(/^\//, "", flux)
    ua = $6
    if (match(ua, /[0-9]+ (subscribers|subscriber|readers|abonnés)/)) {
        nombre = substr(ua, RSTART, RLENGTH); sub(/ .*/, "", nombre); nombre += 0
        nom = ua; sub(/[ ;(\/-].*/, "", nom)                     # « Feedly/1.0 (…) » → « Feedly »
        if (ua ~ /^NewsBlur/) nom = "NewsBlur"
        if (nom == "") nom = "(sans nom)"
        cle = flux SUBSEP nom
        if (nombre > service[cle]) service[cle] = nombre
        next
    }
    if (tolower(ua) ~ /bot|crawl|spider|slurp|preview|python|curl|wget|httpx|scrapy|monitor|uptime/) next
    if (!((flux SUBSEP ip) in vue)) { vue[flux SUBSEP ip] = 1; individuels[flux]++ }
    flux_vus[flux] = 1
}
END {
    # Sections triées ensuite par sort : 0 en-tête, 1 services et autres, 2 séparation, 3 totaux
    print "0\ta\t" sprintf("%-22s %-28s %12s", "Flux", "Lecteur", "Abonné·es")
    print "0\tb\t" sprintf("%-22s %-28s %10s", "----", "-------", "---------")
    for (cle in service) {
        split(cle, morceaux, SUBSEP)
        print "1\t" morceaux[1] "\t" sprintf("%-22s %-28s %10d", morceaux[1], morceaux[2], service[cle])
        total[morceaux[1]] += service[cle]; flux_vus[morceaux[1]] = 1
    }
    for (f in individuels) {
        print "1\t" f "~\t" sprintf("%-22s %-28s %10d", f, "autres (1 adresse = ~1)", individuels[f])
        total[f] += individuels[f]
    }
    print "2\ta\t"
    print "2\tb\t" "Total par flux, environ"
    for (f in flux_vus) print "3\t" f "\t" sprintf("%-22s %10d", f, total[f])
}' | sort -t "$(printf '\t')" -k1,1n -k2,2 | cut -f3-
