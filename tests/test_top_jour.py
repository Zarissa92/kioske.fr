"""Top du jour : le comptage ne garde que les lectures depuis minuit (heure de Paris), et le classement suit.

Lancé par tests/lancer.sh (python -m unittest tests.test_top_jour), sans journal réel : un faux journal nginx
est écrit dans un dossier temporaire."""
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from kioske.plus_lus import compter, plus_lus

PARIS = ZoneInfo("Europe/Paris")
A = "aaaaaaaaaaaa"   # identifiants d'article (12 caractères)
B = "bbbbbbbbbbbb"
C = "cccccccccccc"


def ligne(ip: str, quand: str, article: str) -> str:
    return (f'{ip} - - [{quand} +0100] "GET /articles/{article}-titre/ HTTP/2.0" 200 1234 "-" '
            f'"Mozilla/5.0 (X11)"\n')


class TopDuJour(unittest.TestCase):
    def test_fenetre_du_jour(self):
        with tempfile.TemporaryDirectory() as dossier:
            journal = Path(dossier) / "access.log"
            journal.write_text(
                # la veille : hors du top du jour
                ligne("10.0.0.1", "22/Nov/2026:23:30:00", A) +
                # aujourd'hui, avant midi
                ligne("10.0.0.1", "23/Nov/2026:00:30:00", B) +
                ligne("10.0.0.2", "23/Nov/2026:09:00:00", B) +
                ligne("10.0.0.3", "23/Nov/2026:09:10:00", C) +
                ligne("10.0.0.4", "23/Nov/2026:09:20:00", C) +
                ligne("10.0.0.5", "23/Nov/2026:09:30:00", C),
                encoding="utf-8")
            maintenant = datetime(2026, 11, 23, 12, 0, tzinfo=PARIS).astimezone(timezone.utc)
            minuit = datetime(2026, 11, 23, 0, 0, tzinfo=PARIS).astimezone(timezone.utc)
            compte = compter(journal, 1, "", maintenant=maintenant, depuis=minuit)
            # A n'a été lu que la veille : absent. B : deux adresses ; C : trois
            self.assertEqual(compte, {B: 2, C: 3})

    def test_classement_du_plus_lu(self):
        items = [{"link": f"https://ex.test/{x}", "date": None} for x in ("a", "b", "c")]
        ids = {"https://ex.test/a": A, "https://ex.test/b": B, "https://ex.test/c": C}
        # Identifiants : la fonction de l'article (ici, la correspondance écrite à la main)
        classement = plus_lus(items, {B: 2, C: 3, A: 1}, 2, lambda lien: ids[lien])
        self.assertEqual([i["link"] for i, _ in classement], ["https://ex.test/c", "https://ex.test/b"])


if __name__ == "__main__":
    unittest.main()
