#!/usr/bin/env bash
# Débannit toutes les adresses d'une jail fail2ban, et seulement de celle-là (les autres jails ne bougent pas).
# À lancer sur le serveur : sudo bash deploy/fail2ban/debannir_jail.sh [jail]
# Sans argument : kioske-debit. Exemple : sudo bash deploy/fail2ban/debannir_jail.sh kioske-scan
set -euo pipefail

JAIL="${1:-kioske-debit}"
F2B="fail2ban-client"

if [[ $EUID -ne 0 ]]; then
    echo "À lancer avec sudo : sudo bash ${BASH_SOURCE[0]} ${JAIL}" >&2
    exit 1
fi
if ! [[ $JAIL =~ ^[A-Za-z0-9_-]+$ ]]; then
    echo "Nom de jail invalide : « ${JAIL} »" >&2
    exit 1
fi
if ! "$F2B" status "$JAIL" >/dev/null 2>&1; then
    echo "La jail « ${JAIL} » n'existe pas ou n'est pas active (sudo fail2ban-client status : liste des jails)." >&2
    exit 1
fi

# Adresses bannies : dernière ligne de « status », après « Banned IP list: »
mapfile -t ADRESSES < <("$F2B" status "$JAIL" | sed -n 's/.*Banned IP list:[[:space:]]*//p' | tr -s ' \t' '\n' | sed '/^$/d')

if [[ ${#ADRESSES[@]} -eq 0 ]]; then
    echo "${JAIL} : aucune adresse bannie."
    exit 0
fi

echo "${JAIL} : ${#ADRESSES[@]} adresse(s) à débannir :"
printf '  %s\n' "${ADRESSES[@]}"
"$F2B" set "$JAIL" unbanip "${ADRESSES[@]}" >/dev/null
echo "Fait. Il reste : $("$F2B" status "$JAIL" | sed -n 's/.*Currently banned:[[:space:]]*//p') adresse(s) bannie(s)."
