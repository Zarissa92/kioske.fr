"""image_affichable : une adresse d'image n'entre dans une page que si elle peut s'afficher.

Lancé par tests/lancer.sh (python -m unittest tests.test_images_affichables). Aucun fichier n'est écrit."""
import unittest

from kioske.config import BUILD
from kioske.images import image_affichable


class ImagesAffichables(unittest.TestCase):
    def test_https_gardee(self):
        self.assertEqual(image_affichable("https://ex.test/a.jpg"), "https://ex.test/a.jpg")

    def test_locale_sans_fichier_retiree(self):
        # Ancien cache : adresse locale dont le fichier n'existe plus (téléchargements arrêtés)
        self.assertEqual(image_affichable("img/veille/inexistante-0000000000000000.jpg"), "")

    def test_vide(self):
        self.assertEqual(image_affichable(""), "")
        self.assertEqual(image_affichable(None), "")

    def test_locale_existante_gardee(self):
        # Un fichier réel de build/ (une preview ou une image de document)
        existants = [p for p in (BUILD / "img").rglob("*") if p.is_file()] if (BUILD / "img").is_dir() else []
        if not existants:
            self.skipTest("aucune image locale dans build/")
        relatif = existants[0].relative_to(BUILD).as_posix()
        self.assertEqual(image_affichable(relatif), relatif)


if __name__ == "__main__":
    unittest.main()
