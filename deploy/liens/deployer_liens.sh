#!/usr/bin/env bash
# Installe le service des liens courts (/l/<code>) SUR LE SERVEUR (Debian 13). Appelé par « deploy/kioske.sh liens ».
# À lancer en utilisateur normal (<utilisateur>) : le script demande sudo pour chaque fichier système.
#
# Ce que fait le script, dans l'ordre :
#   1. crée le compte système kioske-liens (sans shell, sans dossier personnel) ;
#   2. copie le service (liens_courts.py) dans /usr/local/lib/kioske-liens/ et le déclencheur root dans /usr/local/sbin/ ;
#   3. crée la table /etc/nginx/kioske-liens.map si elle manque (vide), lisible par nginx et par kioske-liens (qui ne l'écrit pas : voir kioske-liens-recharger) ;
#   4. installe les unités systemd (service, déclencheur, purge nocturne), les teste, les active ;
#   5. vérifie que le service répond sur 127.0.0.1:8790.
# Avant de remplacer un fichier système, l'ancienne version est gardée à côté, avec le suffixe .avant.
# La table des liens n'est jamais écrasée. --desinstaller arrête les services et retire le code, pas la table.
#
# Usage :
#   bash deploy/liens/deployer_liens.sh
#   bash deploy/liens/deployer_liens.sh --desinstaller
set -euo pipefail

DOSSIER="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
source "$DOSSIER/deploy/lib_config.sh"
DOMAINE="$(cfg site domaine)"
UTILISATEUR_SERVICE="kioske-liens"
LIB=/usr/local/lib/kioske-liens
BIN=/usr/local/sbin/kioske-liens-recharger
ETAT=/var/lib/kioske-liens
TABLE=/etc/nginx/kioske-liens.map
UNITES=/etc/systemd/system
PORT=8790
SOURCE="$DOSSIER/deploy/liens"

info()   { printf '\033[1;34m[info]\033[0m %s\n' "$*"; }
avert()  { printf '\033[1;33m[attention]\033[0m %s\n' "$*"; }
erreur() { printf '\033[1;31m[erreur]\033[0m %s\n' "$*" >&2; exit 1; }

if [[ "$EUID" -eq 0 && -z "${SUDO_USER:-}" ]]; then
    erreur "Lance ce script en utilisateur normal (<utilisateur>), pas en root : il utilise sudo."
fi
[[ "$DOMAINE" =~ ^[a-z0-9.-]+$ ]] || erreur "domaine invalide dans kioske.cfg : $DOMAINE"

# Copie avec sauvegarde de l'existant : install <source> <cible> <mode>
installer() {
    local source="$1" cible="$2" mode="$3"
    if sudo test -f "$cible"; then sudo cp -p "$cible" "$cible.avant"; fi
    sudo install -m "$mode" "$source" "$cible"
}

if [[ "${1:-}" == "--desinstaller" ]]; then
    info "Arrêt et retrait du service des liens (la table $TABLE est conservée)"
    sudo systemctl disable --now kioske-liens-purge.timer kioske-liens-recharger.path kioske-liens.service 2>/dev/null || true
    sudo rm -f "$UNITES/kioske-liens.service" "$UNITES/kioske-liens-purge.service" "$UNITES/kioske-liens-purge.timer" \
        "$UNITES/kioske-liens-recharger.service" "$UNITES/kioske-liens-recharger.path" "$BIN"
    sudo rm -rf "$LIB"
    sudo systemctl daemon-reload
    avert "La configuration nginx mentionne encore la route /api/lien : relance deploy/kioske.sh nginx pour la retirer."
    info "Désinstallé."
    exit 0
fi

# 1. Compte système
if ! id "$UTILISATEUR_SERVICE" >/dev/null 2>&1; then
    info "Création du compte $UTILISATEUR_SERVICE"
    sudo useradd --system --no-create-home --shell /usr/sbin/nologin "$UTILISATEUR_SERVICE"
else
    info "Compte $UTILISATEUR_SERVICE déjà présent"
fi

# Python du système : le service n'a pas besoin du venv du projet (il n'utilise que la bibliothèque standard, et
# tourne sans accès au dossier personnel). Version minimale : 3.9.
/usr/bin/python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' \
    || erreur "/usr/bin/python3 est trop ancien (3.9 au moins)."

# 2. Code
sudo install -d -m 755 "$LIB"
installer "$SOURCE/liens_courts.py" "$LIB/liens_courts.py" 644
# Le déclencheur root reçoit le domaine (__DOMAINE__) : il n'accepte que des liens vers les favoris de ce site.
# Copié tel quel, il refuserait toute table (garde en tête du script). Domaine déjà contrôlé plus haut (a-z, 0-9, . -).
RECHARGEUR_REGLE="$(mktemp)"
trap 'rm -f "$RECHARGEUR_REGLE"' EXIT
sed "s|__DOMAINE__|$DOMAINE|g" "$SOURCE/kioske-liens-recharger" > "$RECHARGEUR_REGLE"
installer "$RECHARGEUR_REGLE" "$BIN" 755
info "Service et déclencheur installés"

# 3. Table : créée vide si elle manque (les scripts nginx la créent aussi), jamais écrasée
if ! sudo test -f "$TABLE"; then
    printf '%s\n' '# Liens courts : /l/<code> -> adresse. Lignes gérées par le service (datées) ; les autres sont à la main.' \
        'map $uri $kioske_lien {' '    default "";' '}' | sudo tee "$TABLE" >/dev/null
    info "Table créée (vide) : $TABLE"
fi
sudo chown root:"$UTILISATEUR_SERVICE" "$TABLE"
sudo chmod 640 "$TABLE"   # lecture seule pour le service : il écrit sa copie de travail, kioske-liens-recharger la met en place

# 4. Unités systemd, avec le domaine réglé dans kioske.cfg
for unite in kioske-liens.service kioske-liens-purge.service kioske-liens-purge.timer \
        kioske-liens-recharger.service kioske-liens-recharger.path; do
    sed "s|__DOMAINE__|$DOMAINE|g" "$SOURCE/$unite" | sudo tee "$UNITES/$unite.tmp" >/dev/null
    if sudo test -f "$UNITES/$unite"; then sudo cp -p "$UNITES/$unite" "$UNITES/$unite.avant"; fi
    sudo mv -f "$UNITES/$unite.tmp" "$UNITES/$unite"
    sudo chmod 644 "$UNITES/$unite"
done
sudo systemd-analyze verify "$UNITES/kioske-liens.service" "$UNITES/kioske-liens-purge.service" \
    "$UNITES/kioske-liens-recharger.service" "$UNITES/kioske-liens-recharger.path" "$UNITES/kioske-liens-purge.timer" \
    || avert "systemd-analyze signale des points à vérifier (voir ci-dessus)."
sudo systemctl daemon-reload
sudo systemctl enable --now kioske-liens.service kioske-liens-recharger.path kioske-liens-purge.timer
sudo systemctl restart kioske-liens.service
info "Services actifs"

# 5. Contrôle : le service répond, et refuse une requête vide (sans rien écrire)
command -v curl >/dev/null || erreur "curl est absent (sudo apt-get install curl) : contrôle impossible."
sleep 1
statut="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
    --data '{}' "http://127.0.0.1:$PORT/api/lien" || true)"
if [[ "$statut" == "400" ]]; then
    info "Le service répond (400 à une requête vide, comme prévu)"
else
    avert "Réponse inattendue du service : $statut. Voir : journalctl -u kioske-liens.service -n 50"
fi
info "Première création : depuis « Mes favoris », partage d'une liste longue, puis « Créer un lien court »."
