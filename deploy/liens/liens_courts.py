#!/usr/bin/env python3
# liens_courts.py : liens courts /l/<code> pour les listes partagées de « Mes favoris ».
#
# Un seul fichier, bibliothèque standard uniquement (Python 3.9 ou plus). Il écoute sur 127.0.0.1 : nginx ne
# transmet que « POST /api/lien » (deploy/kioske-nginx.conf). Pour une liste, il ajoute une ligne à sa copie de la
# table (<état>/liens.map), puis dépose un fichier « demande » : un service root séparé (kioske-liens-recharger)
# vérifie la copie, la met en place d'un seul coup dans /etc/nginx/kioske-liens.map, teste nginx et le recharge.
# Ce service-ci n'écrit pas dans /etc/nginx, n'a aucun droit sur nginx et ne lance aucune commande.
#
# Sécurité :
#   - l'adresse de la liste est construite ici, à partir du domaine réglé par le déploiement : le client ne fournit
#     que le fragment « z… » ou « p… » en base64url, contrôlé par une expression stricte (aucun guillemet, aucun « ; »,
#     aucun retour à la ligne : fullmatch) ;
#   - jamais de redirection vers une adresse venue du client ;
#   - corps limité à 16 Ko, JSON seulement, GET/HEAD/autres verbes refusés ;
#   - nombre de créations par heure et de liens dans la table bornés ; les liens de plus de 30 jours sont retirés ;
#   - le corps de la requête et l'adresse du client ne sont jamais journalisés.
#
# Usage : python3 liens_courts.py            (le service)
#         python3 liens_courts.py --purger   (retire les liens de plus de 30 jours, puis demande le rechargement)
#
# Réglages par variables d'environnement (posées par l'unité systemd) :
#   KIOSKE_DOMAINE (défaut kioske.fr), KIOSKE_LIENS_TABLE (défaut /etc/nginx/kioske-liens.map),
#   KIOSKE_LIENS_ETAT (défaut /var/lib/kioske-liens : verrou, sauvegarde, demande, historique des créations).
import contextlib
import datetime
import fcntl
import http.server
import json
import os
import re
import secrets
import sys
import time

PORT = 8790
DUREE_JOURS = 30
MAX_LIENS = 5000
CREATIONS_PAR_HEURE = 120
MAX_CORPS = 16384
CHEMIN_PAGE = "/menu/favoris/"
PREFIXE = "#liste="
ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"   # sans i, l, o, 0, 1 : pas de confusion à la lecture
CODE_LONG = 8
# Ces expressions s'emploient avec fullmatch, jamais match : en Python, « $ » accepte aussi un « \n » final. Une liste
# « z…\n » passait, coupait sa ligne en deux dans la table, et le service root refusait toute la copie de travail :
# les liens créés juste avant par d'autres visiteurs étaient perdus (audit du 2026-12-04).
REGEX_DOMAINE = re.compile(r"^[a-z0-9.-]{3,253}$")
REGEX_LISTE = re.compile(r"^[zp][A-Za-z0-9_-]{8,12000}$")
REGEX_LIGNE = re.compile(
    r'^/l/([a-z0-9-]{1,32}) "(https://[A-Za-z0-9._/#=-]{1,13000})";(?: # (\d{4}-\d{2}-\d{2}))?$')


class Erreur(Exception):
    """Refus ou échec, avec le code HTTP à renvoyer."""

    def __init__(self, statut, message):
        super().__init__(message)
        self.statut = statut
        self.message = message


def cible(domaine, liste):
    return f"https://{domaine}{CHEMIN_PAGE}{PREFIXE}{liste}"


@contextlib.contextmanager
def verrou(etat):
    """Verrou exclusif partagé avec le service root (même fichier), pour qu'aucune écriture ne se croise."""
    fd = os.open(os.path.join(etat, "verrou"), os.O_CREAT | os.O_RDWR, 0o640)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        fcntl.flock(fd, fcntl.LOCK_UN)
        os.close(fd)


def copie_de_travail(etat):
    """Table écrite par ce service, dans son dossier d'état. Le service root (kioske-liens-recharger) la vérifie et
    la met en place dans /etc/nginx d'un seul coup (mv) : nginx ne lit jamais une table à moitié écrite, même si un
    rechargement arrive d'ailleurs (logrotate, déploiement) pendant une écriture."""
    return os.path.join(etat, "liens.map")


def lire(table, etat=None):
    """Lignes de la table la plus récente : la copie de travail si elle existe (pas encore mise en place), sinon
    la table de nginx (premier lancement, ou copie remise à zéro par le service root)."""
    source = table
    if etat and os.path.exists(copie_de_travail(etat)):
        source = copie_de_travail(etat)
    with open(source, encoding="utf-8") as f:
        return f.read().splitlines()


def structure(lignes):
    """Indice de la ligne « } » qui ferme le bloc map. Refus si la table n'a pas exactement une fermeture."""
    fins = [i for i, ligne in enumerate(lignes) if ligne.strip() == "}"]
    if len(fins) != 1:
        raise Erreur(503, "table des liens mal formée")
    return fins[0]


def ecrire(table, lignes, etat):
    """Sauvegarde l'état précédent, puis écrit la copie de travail (fichier temporaire puis os.replace : jamais à
    moitié écrite). La table de nginx n'est pas touchée ici : le service root la remplace après vérification."""
    ancien = "\n".join(lire(table, etat)) + "\n"
    with open(os.path.join(etat, "liens.map.bak"), "w", encoding="utf-8") as f:
        f.write(ancien)
        f.flush()
        os.fsync(f.fileno())
    temporaire = copie_de_travail(etat) + ".tmp"
    with open(temporaire, "w", encoding="utf-8") as f:
        f.write("\n".join(lignes) + "\n")
        f.flush()
        os.fsync(f.fileno())
    os.replace(temporaire, copie_de_travail(etat))


def demander_rechargement(etat):
    """Dépose le fichier que surveille l'unité kioske-liens-recharger.path."""
    with open(os.path.join(etat, "demande"), "w", encoding="utf-8") as f:
        f.write(str(time.time()))


def purger(lignes, aujourdhui):
    """Retire les liens datés de plus de DUREE_JOURS jours. Les lignes sans date (ajoutées à la main) restent.
    Renvoie les lignes gardées et le nombre de liens retirés."""
    limite = aujourdhui - datetime.timedelta(days=DUREE_JOURS)
    gardees, retires = [], 0
    for ligne in lignes:
        m = REGEX_LIGNE.fullmatch(ligne.strip())
        if m and m.group(3) and datetime.date.fromisoformat(m.group(3)) < limite:
            retires += 1
            continue
        gardees.append(ligne)
    return gardees, retires


def creations_ok(etat, maintenant):
    """Limite de créations par heure, sur l'historique gardé dans l'état (horodatages)."""
    chemin = os.path.join(etat, "creations.json")
    try:
        with open(chemin, encoding="utf-8") as f:
            passees = [t for t in json.load(f) if maintenant - t < 3600]
    except (OSError, ValueError):
        passees = []
    return passees, len(passees) < CREATIONS_PAR_HEURE


def enregistrer_creation(etat, passees, maintenant):
    with open(os.path.join(etat, "creations.json"), "w", encoding="utf-8") as f:
        json.dump(passees + [maintenant], f)


def nouveau_code(existants):
    for _ in range(50):
        code = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LONG))
        if code not in existants:
            return code
    raise Erreur(503, "aucun code libre")


def creer(table, etat, domaine, liste, maintenant=None):
    """Renvoie le code court de la liste. Une liste déjà présente garde son code (pas de doublon)."""
    maintenant = time.time() if maintenant is None else maintenant
    aujourdhui = datetime.date.today()
    adresse = cible(domaine, liste)
    with verrou(etat):
        lignes, _ = purger(lire(table, etat), aujourdhui)
        fin = structure(lignes)
        existants = {}
        for ligne in lignes:
            m = REGEX_LIGNE.fullmatch(ligne.strip())
            if m:
                existants[m.group(1)] = m.group(2)
        for code, url in existants.items():
            if url == adresse:
                return code
        if len(existants) >= MAX_LIENS:
            raise Erreur(503, "table pleine")
        passees, permis = creations_ok(etat, maintenant)
        if not permis:
            raise Erreur(429, "trop de créations, réessaie plus tard")
        code = nouveau_code(set(existants))
        lignes.insert(fin, f'    /l/{code} "{adresse}"; # {aujourdhui.isoformat()}')
        ecrire(table, lignes, etat)
        demander_rechargement(etat)
        enregistrer_creation(etat, passees, maintenant)
        return code


def purger_table(table, etat, aujourdhui=None):
    """Retire les liens expirés. Renvoie leur nombre (la table n'est réécrite que s'il y en a)."""
    aujourdhui = aujourdhui or datetime.date.today()
    with verrou(etat):
        lignes = lire(table, etat)
        gardees, retires = purger(lignes, aujourdhui)
        if retires:
            structure(gardees)
            ecrire(table, gardees, etat)
            demander_rechargement(etat)
    return retires


class Gestion(http.server.BaseHTTPRequestHandler):
    """Une seule adresse : POST /api/lien. Les réglages sont posés par main() (attributs de classe)."""

    server_version = "liens"
    sys_version = ""
    protocol_version = "HTTP/1.0"
    timeout = 5
    table = ""
    etat = ""
    domaine = ""

    def envoyer(self, statut, corps):
        donnees = json.dumps(corps).encode("utf-8")
        self.send_response(statut)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(donnees)))
        self.end_headers()
        self.wfile.write(donnees)

    def do_POST(self):
        if self.path.split("?")[0] != "/api/lien":
            return self.envoyer(404, {"erreur": "introuvable"})
        try:
            longueur = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return self.envoyer(400, {"erreur": "longueur"})
        if longueur > MAX_CORPS:
            return self.envoyer(413, {"erreur": "trop long"})
        if longueur <= 0:
            return self.envoyer(400, {"erreur": "corps vide"})
        type_envoye = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
        if type_envoye != "application/json":
            return self.envoyer(415, {"erreur": "application/json attendu"})
        try:
            donnees = json.loads(self.rfile.read(longueur).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return self.envoyer(400, {"erreur": "JSON invalide"})
        liste = donnees.get("liste") if isinstance(donnees, dict) else None
        if not isinstance(liste, str) or not REGEX_LISTE.fullmatch(liste):
            return self.envoyer(400, {"erreur": "liste invalide"})
        try:
            code = creer(self.table, self.etat, self.domaine, liste)
        except Erreur as e:
            return self.envoyer(e.statut, {"erreur": e.message})
        except OSError:
            return self.envoyer(503, {"erreur": "écriture impossible"})
        return self.envoyer(201, {"lien": f"https://{self.domaine}/l/{code}"})

    def autre(self):
        self.envoyer(405, {"erreur": "méthode non permise"})

    do_GET = do_PUT = do_DELETE = do_PATCH = do_HEAD = autre

    def log_message(self, format, *args):
        """Rien n'est journalisé : ni l'adresse du client, ni le contenu des requêtes."""
        return


def main(argv):
    domaine = os.environ.get("KIOSKE_DOMAINE", "kioske.fr")
    table = os.environ.get("KIOSKE_LIENS_TABLE", "/etc/nginx/kioske-liens.map")
    etat = os.environ.get("KIOSKE_LIENS_ETAT", "/var/lib/kioske-liens")
    if not REGEX_DOMAINE.fullmatch(domaine):
        sys.exit("domaine invalide")
    if "--purger" in argv:
        print(f"{purger_table(table, etat)} lien(s) expiré(s) retiré(s)")
        return
    Gestion.table, Gestion.etat, Gestion.domaine = table, etat, domaine

    class Serveur(http.server.ThreadingHTTPServer):
        daemon_threads = True
        allow_reuse_address = True

    with Serveur(("127.0.0.1", PORT), Gestion) as serveur:
        serveur.serve_forever()


if __name__ == "__main__":
    main(sys.argv[1:])
