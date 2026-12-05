"""Tests du service des liens courts (deploy/liens/liens_courts.py) : validation, table nginx, limites, HTTP.
Lancé par tests/lancer.sh (venv du projet). Aucun accès au serveur : tout se passe dans un dossier temporaire."""
import datetime
import http.client
import importlib.util
import json
import os
import re
import tempfile
import threading
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("liens_courts", RACINE / "deploy" / "liens" / "liens_courts.py")
L = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(L)

LISTE = "z" + "AbC-_dEf" * 6          # forme d'une liste partagée : préfixe z ou p, puis base64url
TABLE_VIDE = ("# en-tête\nmap $uri $kioske_lien {\n    default \"\";\n}\n")


class Dossier(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.etat = self.tmp.name
        self.table = os.path.join(self.tmp.name, "kioske-liens.map")
        Path(self.table).write_text(TABLE_VIDE, encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def lignes(self):
        """Table écrite par le service : sa copie de travail (la table de nginx est mise en place par le service root)."""
        return Path(L.copie_de_travail(self.etat)).read_text(encoding="utf-8").splitlines()


class Validation(unittest.TestCase):
    def test_liste_acceptee(self):
        self.assertTrue(L.REGEX_LISTE.fullmatch(LISTE))
        self.assertTrue(L.REGEX_LISTE.fullmatch("p" + "x" * 30))

    def test_liste_refusee(self):
        for mauvaise in ['z"; }', "zabc def ghij", "z" + "a" * 20 + ";", "../etc/passwd", "x" + "a" * 30,
                         "z", "", "z" + "a" * 12001, "z\nabc" + "a" * 10, "z" + "a" * 8 + "#autre",
                         LISTE + "\n"]:
            self.assertIsNone(L.REGEX_LISTE.fullmatch(mauvaise), repr(mauvaise[:20]))

    def test_retour_a_la_ligne_final_refuse(self):
        """« $ » de Python accepte un « \n » final : la liste coupait sa ligne en deux dans la table, et le service
        root refusait toute la copie de travail (liens des autres visiteurs perdus). fullmatch le refuse."""
        self.assertIsNotNone(L.REGEX_LISTE.match(LISTE + "\n"), "piège de « $ » toujours présent en Python")
        self.assertIsNone(L.REGEX_LISTE.fullmatch(LISTE + "\n"))
        source = (RACINE / "deploy" / "liens" / "liens_courts.py").read_text(encoding="utf-8")
        self.assertNotRegex(source, r"REGEX_[A-Z]+\.match\(", "toujours fullmatch, jamais match")

    def test_adresse_construite_par_le_service(self):
        self.assertEqual(L.cible("kioske.fr", LISTE), f"https://kioske.fr/menu/favoris/#liste={LISTE}")


class Table(Dossier):
    def test_creation_ajoute_une_ligne_et_renvoie_un_code(self):
        code = L.creer(self.table, self.etat, "kioske.fr", LISTE)
        self.assertRegex(code, r"^[a-z0-9]{8}$")
        self.assertTrue(set(code) <= set(L.ALPHABET))
        ligne = [x for x in self.lignes() if f"/l/{code}" in x]
        self.assertEqual(len(ligne), 1)
        self.assertRegex(ligne[0].strip(), L.REGEX_LIGNE.pattern.replace("^", "^").replace("$", "$"))
        self.assertTrue(os.path.exists(os.path.join(self.etat, "demande")))

    def test_ligne_dans_le_bloc(self):
        L.creer(self.table, self.etat, "kioske.fr", LISTE)
        fin = self.lignes().index("}")
        self.assertIn("/l/", self.lignes()[fin - 1])

    def test_liste_deja_presente_garde_son_code(self):
        premier = L.creer(self.table, self.etat, "kioske.fr", LISTE)
        second = L.creer(self.table, self.etat, "kioske.fr", LISTE)
        self.assertEqual(premier, second)
        self.assertEqual(sum(1 for x in self.lignes() if "/l/" in x), 1)

    def test_sauvegarde_de_l_etat_precedent(self):
        L.creer(self.table, self.etat, "kioske.fr", LISTE)
        sauvegarde = Path(self.etat, "liens.map.bak").read_text(encoding="utf-8")
        self.assertEqual(sauvegarde, TABLE_VIDE)

    def test_table_mal_formee_refusee(self):
        Path(self.table).write_text("map $uri $kioske_lien {\n    default \"\";\n", encoding="utf-8")
        with self.assertRaises(L.Erreur):
            L.creer(self.table, self.etat, "kioske.fr", LISTE)
        self.assertEqual(Path(self.table).read_text(encoding="utf-8"), "map $uri $kioske_lien {\n    default \"\";\n")

    def test_table_pleine_refusee(self):
        L.MAX_LIENS, sauve = 2, L.MAX_LIENS
        try:
            L.creer(self.table, self.etat, "kioske.fr", LISTE + "a")
            L.creer(self.table, self.etat, "kioske.fr", LISTE + "b")
            with self.assertRaises(L.Erreur) as cm:
                L.creer(self.table, self.etat, "kioske.fr", LISTE + "c")
            self.assertEqual(cm.exception.statut, 503)
        finally:
            L.MAX_LIENS = sauve

    def test_limite_de_creations_par_heure(self):
        sauve = L.CREATIONS_PAR_HEURE
        L.CREATIONS_PAR_HEURE = 2
        try:
            maintenant = 1_800_000_000.0
            L.creer(self.table, self.etat, "kioske.fr", LISTE + "a", maintenant)
            L.creer(self.table, self.etat, "kioske.fr", LISTE + "b", maintenant + 1)
            with self.assertRaises(L.Erreur) as cm:
                L.creer(self.table, self.etat, "kioske.fr", LISTE + "c", maintenant + 2)
            self.assertEqual(cm.exception.statut, 429)
            # une heure plus tard, la fenêtre est libre
            L.creer(self.table, self.etat, "kioske.fr", LISTE + "d", maintenant + 3700)
        finally:
            L.CREATIONS_PAR_HEURE = sauve


class Expiration(Dossier):
    def test_purge_des_liens_de_plus_de_30_jours(self):
        aujourdhui = datetime.date(2026, 11, 23)
        vieux = (aujourdhui - datetime.timedelta(days=31)).isoformat()
        recent = (aujourdhui - datetime.timedelta(days=29)).isoformat()
        lignes = ['    /l/vieux2345 "https://kioske.fr/menu/favoris/#liste=zAAAAAAAA"; # ' + vieux,
                  '    /l/recent23 "https://kioske.fr/menu/favoris/#liste=zBBBBBBBB"; # ' + recent,
                  '    /l/manuel23 "https://exemple.org/"; ']
        gardees, retires = L.purger(lignes, aujourdhui)
        self.assertEqual(retires, 1)
        self.assertEqual(gardees, [lignes[1], lignes[2]])

    def test_purge_de_la_table_et_demande(self):
        Path(self.table).write_text(
            "map $uri $kioske_lien {\n    default \"\";\n"
            '    /l/vieux2345 "https://kioske.fr/menu/favoris/#liste=zAAAAAAAA"; # 2020-01-01\n}\n', encoding="utf-8")
        self.assertEqual(L.purger_table(self.table, self.etat), 1)
        self.assertNotIn("/l/vieux2345", "\n".join(self.lignes()))
        self.assertTrue(os.path.exists(os.path.join(self.etat, "demande")))


class Http(Dossier):
    @classmethod
    def setUpClass(cls):
        pass

    def setUp(self):
        super().setUp()
        L.Gestion.table, L.Gestion.etat, L.Gestion.domaine = self.table, self.etat, "kioske.fr"
        self.serveur = L.http.server.ThreadingHTTPServer(("127.0.0.1", 0), L.Gestion)
        self.port = self.serveur.server_address[1]
        threading.Thread(target=self.serveur.serve_forever, daemon=True).start()

    def tearDown(self):
        self.serveur.shutdown()
        self.serveur.server_close()
        super().tearDown()

    def requete(self, methode, chemin, corps=None, type_="application/json"):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        entetes = {"Content-Type": type_} if type_ else {}
        c.request(methode, chemin, body=corps, headers=entetes)
        r = c.getresponse()
        donnees = r.read()
        c.close()
        return r.status, donnees

    def test_creation_201(self):
        statut, donnees = self.requete("POST", "/api/lien", json.dumps({"liste": LISTE}))
        self.assertEqual(statut, 201)
        lien = json.loads(donnees)["lien"]
        self.assertRegex(lien, r"^https://kioske\.fr/l/[a-z0-9]{8}$")

    def test_refus(self):
        cas = [
            ("POST", "/api/lien", b"{}", "application/json", 400),
            ("POST", "/api/lien", b"pas du json", "application/json", 400),
            ("POST", "/api/lien", json.dumps({"liste": 'z"; x'}).encode(), "application/json", 400),
            ("POST", "/api/lien", json.dumps({"liste": LISTE}).encode(), "text/plain", 415),
            ("POST", "/api/lien", b"x" * (L.MAX_CORPS + 1), "application/json", 413),
            ("POST", "/autre", json.dumps({"liste": LISTE}).encode(), "application/json", 404),
            ("GET", "/api/lien", None, None, 405),
            ("DELETE", "/api/lien", None, None, 405),
        ]
        for methode, chemin, corps, type_, attendu in cas:
            statut, _ = self.requete(methode, chemin, corps, type_)
            self.assertEqual(statut, attendu, f"{methode} {chemin}")
        self.assertEqual(Path(self.table).read_text(encoding="utf-8"), TABLE_VIDE, "un refus n'écrit rien")

    def test_reponse_sans_cache(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request("POST", "/api/lien", body=json.dumps({"liste": LISTE}), headers={"Content-Type": "application/json"})
        r = c.getresponse()
        r.read()
        self.assertEqual(r.getheader("Cache-Control"), "no-store")
        c.close()


class Rechargeur(unittest.TestCase):
    def test_script_root_sans_argument_ni_entree_reseau(self):
        texte = (RACINE / "deploy" / "liens" / "kioske-liens-recharger").read_text(encoding="utf-8")
        self.assertTrue(texte.startswith("#!/usr/bin/env bash"))
        self.assertIn("set -euo pipefail", texte)
        self.assertIn("nginx -t", texte)
        self.assertIn("cp -p", texte)
        self.assertEqual(texte.count("$1"), 1, "un seul usage de $1 : dans la fonction de validation")
        self.assertNotIn("eval", texte)


class ValidationRoot(unittest.TestCase):
    """Le déclencheur root n'accepte une table que si chaque ligne a la forme permise. Une table écrite par le service
    doit passer ce contrôle, sinon les liens ne seraient jamais rechargés."""

    def valide(self, fichier, reference=None, domaine="kioske.fr"):
        """Lance la fonction valide du script root, avec le domaine posé comme le fait deployer_liens.sh."""
        import subprocess
        texte = (RACINE / "deploy" / "liens" / "kioske-liens-recharger").read_text(encoding="utf-8")
        regles = re.search(r"^# --- Règles de validation \(début\).*?^# --- Règles de validation \(fin\) ---$",
                           texte, re.M | re.S).group(0).replace("__DOMAINE__", domaine)
        script = f'{regles}\nvalide "$1" "$2"'
        return subprocess.run(["bash", "-c", script, "x", str(fichier), str(reference or "")],
                              stderr=subprocess.DEVNULL).returncode == 0

    def table(self, tmp, lignes, nom="t.map"):
        """Table au format de nginx avec ces lignes de lien, écrite dans tmp."""
        chemin = os.path.join(tmp, nom)
        Path(chemin).write_text(TABLE_VIDE.replace("}", "".join(l + "\n" for l in lignes) + "}"), encoding="utf-8")
        return chemin

    def test_lien_du_service_vers_un_autre_site_refuse(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            for adresse in ["https://exemple.org/menu/favoris/#liste=" + LISTE,
                            "https://kioskeXfr/menu/favoris/#liste=" + LISTE,
                            "https://kioske.fr.exemple.org/menu/favoris/#liste=" + LISTE,
                            "https://kioske.fr/autre/#liste=" + LISTE]:
                chemin = self.table(tmp, [f'    /l/abcdefgh "{adresse}"; # 2026-12-04'])
                self.assertFalse(self.valide(chemin), adresse)

    def test_lien_manuel_garde_seulement_s_il_est_deja_en_place(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            manuel = '    /l/conf "https://exemple.org/conference";'
            en_place = self.table(tmp, [manuel], "en_place.map")
            self.assertTrue(self.valide(en_place), "table en place (root) : lien manuel admis")
            copie = self.table(tmp, [manuel, f'    /l/abcdefgh "https://kioske.fr/menu/favoris/#liste={LISTE}"; # 2026-12-04'])
            self.assertTrue(self.valide(copie, en_place), "lien manuel recopié tel quel : admis")
            ajout = self.table(tmp, [manuel, '    /l/piege "https://exemple.org/piege";'], "ajout.map")
            self.assertFalse(self.valide(ajout, en_place), "lien manuel ajouté par le service : refusé")
            self.assertFalse(self.valide(ajout, os.path.join(tmp, "absente.map")), "sans référence lisible : refusé")

    def test_domaine_non_regle_refuse_tout(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            chemin = self.table(tmp, [])
            self.assertFalse(self.valide(chemin, domaine="__DOMAINE__"))

    def test_deploiement_pose_le_domaine_dans_le_script_root(self):
        texte = (RACINE / "deploy" / "liens" / "deployer_liens.sh").read_text(encoding="utf-8")
        self.assertIn('sed "s|__DOMAINE__|$DOMAINE|g" "$SOURCE/kioske-liens-recharger"', texte)
        self.assertNotIn('installer "$SOURCE/kioske-liens-recharger"', texte)

    def test_table_du_service_acceptee(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            table = os.path.join(tmp, "t.map")
            Path(table).write_text(TABLE_VIDE, encoding="utf-8")
            L.creer(table, tmp, "kioske.fr", LISTE)
            L.creer(table, tmp, "kioske.fr", LISTE + "zz")
            L.creer(table, tmp, "kioske.fr", "z" + "aB-_9" * 2400)   # taille maximale acceptée par le service
            self.assertTrue(self.valide(table))

    def test_directive_injectee_refusee(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            table = os.path.join(tmp, "t.map")
            Path(table).write_text(TABLE_VIDE.replace("}", "    include /etc/shadow;\n}"), encoding="utf-8")
            self.assertFalse(self.valide(table))

    def test_deuxieme_fermeture_refusee(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            table = os.path.join(tmp, "t.map")
            Path(table).write_text(TABLE_VIDE + "}\n", encoding="utf-8")
            self.assertFalse(self.valide(table))


class Unites(unittest.TestCase):
    def test_hardening_du_service(self):
        texte = (RACINE / "deploy" / "liens" / "kioske-liens.service").read_text(encoding="utf-8")
        for regle in ["User=kioske-liens", "NoNewPrivileges=yes", "CapabilityBoundingSet=", "ProtectSystem=strict",
                      "ProtectHome=yes", "StateDirectory=kioske-liens", "MemoryDenyWriteExecute=yes"]:
            self.assertIn(regle, texte)
        self.assertNotRegex(texte, r"^User=root", re.M)
        # Aucune écriture dans /etc/nginx : la table y est mise en place par le service root (copie de travail)
        self.assertNotRegex(texte, r"^ReadWritePaths=", re.M)

    def test_chemin_systemd_surveille_la_demande(self):
        texte = (RACINE / "deploy" / "liens" / "kioske-liens-recharger.path").read_text(encoding="utf-8")
        self.assertIn("PathChanged=/var/lib/kioske-liens/demande", texte)


if __name__ == "__main__":
    unittest.main()
