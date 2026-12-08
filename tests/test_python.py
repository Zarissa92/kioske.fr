"""Tests du code Python qui fabrique les pages : gabarits, JSON des données, galerie des blocs, scripts.

Bibliothèque standard seulement (unittest). Lancés par tests/lancer.sh.
"""
import json
import re
import sys
import unittest
import unittest.mock
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kioske import gabarits, javascript, sources  # noqa: E402
from kioske import rendu  # noqa: E402
from kioske.rendu import CARTES_DANS_LA_PAGE, render_galerie_bloc  # noqa: E402


class Gabarits(unittest.TestCase):
    def test_chaque_gabarit_existe(self):
        for nom in ("accueil.html", "article.html", "categorie.html", "rss.html", "robots.txt"):
            self.assertTrue((gabarits.DOSSIER_GABARITS / nom).is_file(), nom)

    def test_valeur_manquante_arrete_le_build(self):
        with self.assertRaises(KeyError) as erreur:
            gabarits.remplir("rss.html", css="")
        self.assertIn("rss.html", str(erreur.exception))

    def test_valeur_inseree_telle_quelle(self):
        # Une valeur qui contient « $ » ou « ${…} » n'est pas relue comme un gabarit
        gabarits._GABARITS["essai"] = gabarits.Template("<p>${texte}</p>\n")
        self.assertEqual(gabarits.remplir("essai", texte="10 $ et ${autre}"), "<p>10 $ et ${autre}</p>\n")


class Javascript(unittest.TestCase):
    def test_json_ne_ferme_pas_la_balise(self):
        donnees = {"t": "</script><script>alert(1)</script><!-- x"}
        texte = javascript.json_pour_page(donnees)
        self.assertNotIn("</", texte)
        self.assertNotIn("<!--", texte)
        self.assertEqual(json.loads(texte), donnees)

    def test_aucun_script_ne_ferme_la_balise(self):
        for fichier in javascript.DOSSIER_JS.glob("*.js"):
            self.assertNotIn("</script", fichier.read_text(encoding="utf-8").lower(), fichier.name)

    def test_chaque_fichier_js_est_utilise(self):
        code = (Path(javascript.__file__)).read_text(encoding="utf-8")
        for fichier in javascript.DOSSIER_JS.glob("*.js"):
            self.assertTrue(f'lire("{fichier.name}")' in code or f'"{fichier.name}"' in code,
                            f"{fichier.name} n'est lu par aucune constante")


class GalerieDesBlocs(unittest.TestCase):
    def articles(self, n):
        from datetime import datetime, timedelta, timezone
        maintenant = datetime.now(timezone.utc)
        return [{"link": f"https://exemple.test/a{i}", "title": f'Titre {i} "x" <b>',
                 "image": "" if i % 5 == 0 else f"img/veille/f{i}.jpg",
                 "date": maintenant - timedelta(minutes=i)} for i in range(n)]

    def test_premieres_cartes_et_articles_sans_image(self):
        html = render_galerie_bloc("Médias", self.articles(40), {})
        # Les premières cartes dans la page (une par article, avec ou sans image) ; la liste complète est retenue
        # pour galeries.json (chargée au défilement)
        self.assertEqual(html.count('<a href="'), CARTES_DANS_LA_PAGE)
        self.assertEqual(len(rendu._listes_galeries["cat:medias"]), 40)
        self.assertIn('data-liste="cat:medias"', html)
        self.assertNotIn('src=""', html)   # sans image : le titre, pas une image vide

    def test_liste_sans_doublon(self):
        # Un même article publié par deux flux : une seule fois dans la liste de la galerie (galeries.json)
        articles = self.articles(5)
        html = render_galerie_bloc("Médias", articles + [dict(articles[2], source="Autre flux")], {})
        self.assertTrue(html)
        liste = rendu._listes_galeries["cat:medias"]
        self.assertEqual(len(liste), len(set(liste)))
        self.assertEqual(len(liste), 5)

    def test_seulement_la_semaine(self):
        from datetime import datetime, timedelta, timezone
        vieux = {"link": "https://exemple.test/vieux", "title": "Vieux", "image": "v.jpg",
                 "date": datetime.now(timezone.utc) - timedelta(days=8)}
        self.assertEqual(render_galerie_bloc("Médias", [vieux], {}), "")

    def test_texte_echappe(self):
        html = render_galerie_bloc('Médias & "tests"', self.articles(3), {})
        self.assertIn("&lt;b&gt;", html)
        self.assertNotIn("<b>", html)
        self.assertIn("Médias &amp; &quot;tests&quot;", html)

    def test_fleches_comme_la_grande_galerie(self):
        html = render_galerie_bloc("Médias", self.articles(3), {})
        self.assertIn('class="galerie-arrow-left"', html)
        self.assertIn('class="galerie-arrow-right"', html)

    def test_sans_image_le_titre_remplace_la_vignette(self):
        sans_image = [a for a in self.articles(20) if not a["image"]]
        html = render_galerie_bloc("Médias", sans_image, {})
        self.assertIn("galerie-carte-sans-image", html)
        self.assertNotIn("<img", html)


class PageRemplaceeDe404(unittest.TestCase):
    """static/404.html : publiée à la racine, sobre, sans ressource d'un autre site."""

    PAGE = Path(__file__).resolve().parent.parent / "static" / "404.html"
    NGINX = Path(__file__).resolve().parent.parent / "deploy" / "deployer_nginx.sh"

    def test_page_en_francais_sans_indexation(self):
        html = self.PAGE.read_text(encoding="utf-8")
        self.assertIn('lang="fr"', html)
        self.assertIn('content="noindex"', html)

    def test_aucune_ressource_externe_ni_script(self):
        html = self.PAGE.read_text(encoding="utf-8")
        self.assertNotIn("<script", html)
        for attribut in ('src="', 'href="', 'url("'):
            for morceau in html.split(attribut)[1:]:
                adresse = morceau.split('"')[0].split(")")[0]
                self.assertFalse(adresse.startswith(("http://", "https://", "//")), adresse)

    def test_nginx_sert_la_page_sur_404(self):
        conf = self.NGINX.read_text(encoding="utf-8")
        self.assertIn("error_page 404 /404.html;", conf)
        self.assertIn("location = /404.html", conf)


class CommentairesDesSources(unittest.TestCase):
    """« # » ignore la fin de ligne (hors guillemets), et les sources restent lues."""

    def setUp(self):
        import tempfile
        self.dossier = Path(tempfile.mkdtemp())
        self.flux = self.dossier / "RSS_feeds.txt"
        self.twitch = self.dossier / "Twitch_feeds.txt"
        self.flux.write_text(
            "# commentaire seul\n"
            "[Panneau: Test] # après panneau\n"
            "[Test: Cat] # après catégorie\n"
            '"https://a.example/rss" # après flux\n'
            '"https://b.example/#frag"\n',
            encoding="utf-8")
        self.twitch.write_text(
            "[Panneau: Test]\n"
            "# rien\n"
            '"chaine1" # note\n',
            encoding="utf-8")

    def test_flux_lus_malgre_les_commentaires(self):
        self.assertEqual(sources.read_feeds(self.flux),
                         ["https://a.example/rss", "https://b.example/#frag"])

    def test_chaines_lues_malgre_les_commentaires(self):
        self.assertEqual(sources.read_twitch(self.twitch), ["chaine1"])

    def test_panneau_et_categorie_lus_apres_commentaire(self):
        panneaux, categories = sources.read_panneaux_and_categories(self.flux, self.twitch)
        self.assertEqual(panneaux["https://a.example/rss"], "Test")
        self.assertEqual(categories["https://a.example/rss"], "Cat")
        self.assertEqual(panneaux["twitch:chaine1"], "Test")

    def test_diese_entre_guillemets_fait_partie_de_l_url(self):
        self.assertIn("https://b.example/#frag", sources.read_feeds(self.flux))


class EditeurCfg(unittest.TestCase):
    """outils/cfg_editeur.py : modifier kioske.cfg sans perdre ses commentaires, et valider les valeurs."""

    CFG = Path(__file__).resolve().parent.parent / "kioske.cfg"

    def setUp(self):
        from outils import cfg_editeur
        self.ce = cfg_editeur
        self.texte = self.CFG.read_text(encoding="utf-8")

    def test_relecture_sans_modification_identique(self):
        self.assertEqual(self.ce.lire(self.texte).texte(), self.texte)

    def test_modification_ne_change_que_la_valeur(self):
        doc = self.ce.lire(self.texte)
        doc.modifier("veille", "articles_flux_rss", "150")
        nouveau = doc.texte()
        self.assertIn("articles_flux_rss = 150\n", nouveau)
        self.assertEqual(nouveau.count("#"), self.texte.count("#"), "les commentaires doivent rester")
        self.assertEqual(len(nouveau.splitlines()), len(self.texte.splitlines()))

    def test_modification_relue_par_configparser(self):
        import configparser
        doc = self.ce.lire(self.texte)
        doc.modifier("site", "galerie_panneau", "1")
        cfg = configparser.ConfigParser()
        cfg.read_string(doc.texte())
        self.assertEqual(cfg["site"]["galerie_panneau"], "1")

    def test_cle_absente_refusee(self):
        with self.assertRaises(KeyError):
            self.ce.lire(self.texte).modifier("site", "inexistant", "x")

    def test_validation(self):
        doc = self.ce.lire(self.texte)
        themes = self.ce.noms_themes(doc)
        self.assertIsNone(self.ce.valider("veille", "articles_flux_rss", "100"))
        self.assertIsNotNone(self.ce.valider("veille", "articles_flux_rss", "abc"))
        self.assertIsNotNone(self.ce.valider("veille", "articles_flux_rss", "5000"))
        self.assertIsNone(self.ce.valider("site", "theme", "default", themes=themes))
        self.assertIsNotNone(self.ce.valider("site", "theme", "inconnu", themes=themes))
        self.assertIsNotNone(self.ce.valider("theme.neon_bi", "opacite_panneau", "101"))
        self.assertIsNotNone(self.ce.valider("theme.neon_bi", "pluie_tete", "rouge"))
        self.assertIsNone(self.ce.valider("theme.neon_bi", "pluie_tete", "#ff0000"))
        self.assertIsNotNone(self.ce.valider("theme.neon_bi", "fond", "bleu"))

    def test_aide_tiree_du_commentaire(self):
        doc = self.ce.lire(self.texte)
        self.assertIn("Nombre d'articles dans le flux rss.xml", doc.aides[("veille", "articles_flux_rss")])


class EditeurEditos(unittest.TestCase):
    """outils/edito_editeur.py : lire, valider et écrire les éditos de menu/Éditos/ avec les clés du build."""

    def setUp(self):
        import tempfile
        from outils import edito_editeur
        self.ee = edito_editeur
        self._tmp = tempfile.TemporaryDirectory()
        self.dossier = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_ancienne_cle_title_relue_puis_ecrite_en_titre(self):
        e = self.ee.lire_texte("---\ntitle: Edito du 19\nordre: 3\n---\n\n## Hello\n")
        self.assertEqual((e.titre, e.corps, e.autres), ("Edito du 19", "## Hello\n", [("ordre", "3")]))
        texte = self.ee.texte(e)
        self.assertIn("titre: Edito du 19\n", texte)
        self.assertNotIn("title:", texte)
        self.assertIn("ordre: 3\n", texte)

    def test_aller_retour_identique(self):
        e = self.ee.Edito(titre="T", date="27/11/2026", description="D", corps="Texte\n")
        relu = self.ee.lire_texte(self.ee.texte(e))
        self.assertEqual((relu.titre, relu.date, relu.description, relu.corps), ("T", "27/11/2026", "D", "Texte\n"))

    def test_meme_bloc_de_tete_que_le_build(self):
        from kioske.menu import _date_de_menu, separer_front_matter
        e = self.ee.Edito(titre="Édito du 27", date="27/11/2026", corps="## Hello\n")
        meta, corps = separer_front_matter(self.ee.texte(e))
        self.assertEqual(meta["titre"], "Édito du 27")
        self.assertIsNotNone(_date_de_menu(meta["date"]))
        self.assertEqual(corps.strip(), "## Hello")

    def test_validation(self):
        self.assertEqual(self.ee.valider(self.ee.Edito(titre="T", date="27/11/2026")), [])
        self.assertTrue(self.ee.valider(self.ee.Edito(titre=" ")))
        self.assertTrue(self.ee.valider(self.ee.Edito(titre="T", date="31/02/2026")))
        self.assertTrue(self.ee.valider(self.ee.Edito(titre="T", corps="---\nx")))

    def test_nom_de_fichier_libre(self):
        from datetime import date
        self.assertEqual(self.ee.nom_fichier(date(2026, 11, 27), self.dossier), "27nov26.md")
        (self.dossier / "27nov26.md").write_text("x", encoding="utf-8")
        self.assertEqual(self.ee.nom_fichier(date(2026, 11, 27), self.dossier), "27nov26-2.md")
        self.assertFalse(self.ee.nom_valide("_dossier.md"))
        self.assertFalse(self.ee.nom_valide("a/b.md"))
        self.assertTrue(self.ee.nom_valide("27nov26.md"))

    def test_enregistrer_garde_l_ancienne_version(self):
        chemin = self.dossier / "a.md"
        self.assertIsNone(self.ee.enregistrer(self.ee.Edito(titre="Un"), chemin))
        sauvegarde = self.ee.enregistrer(self.ee.Edito(titre="Deux"), chemin)
        self.assertIn("titre: Un", sauvegarde.read_text(encoding="utf-8"))
        self.assertIn("titre: Deux", chemin.read_text(encoding="utf-8"))
        with self.assertRaises(ValueError):
            self.ee.enregistrer(self.ee.Edito(titre=""), chemin)
        self.assertIn("titre: Deux", chemin.read_text(encoding="utf-8"))

    def test_liste_du_plus_recent_et_fichiers_ignores(self):
        for nom, jour in (("a.md", "01/11/2026"), ("b.md", "20/11/2026"), ("_dossier.md", "30/11/2026")):
            self.ee.enregistrer(self.ee.Edito(titre=nom, date=jour), self.dossier / nom)
        self.assertEqual([e.chemin.name for e in self.ee.lister(self.dossier)], ["b.md", "a.md"])

    def test_copier_image(self):
        source = self.dossier / "ma photo.png"
        source.write_bytes(b"png")
        self.assertEqual(self.ee.copier_image(source, self.dossier), "img/ma-photo.png")
        self.assertEqual(self.ee.copier_image(source, self.dossier), "img/ma-photo.png")   # même image : pas de copie
        with self.assertRaises(ValueError):
            self.ee.copier_image(self.dossier / "x.txt", self.dossier)

    def test_apercu_rendu_du_site_en_fichier_local(self):
        from outils import edito_apercu
        e = self.ee.Edito(titre="Titre d'aperçu", corps="## Hello\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n![x](img/a.png)\n")
        page = edito_apercu.ecrire(e, self.dossier, cible=self.dossier / "apercu.html").read_text(encoding="utf-8")
        self.assertNotIn("Rendu simplifié", page)
        self.assertIn("Titre d&#x27;aperçu", page.replace("&#39;", "&#x27;"))
        self.assertIn("<table>", page)
        self.assertIn(self.dossier.resolve().as_uri() + "/img/a.png", page)   # image relative : fichier du projet
        self.assertNotIn('src="/js/', page)                                     # JS du build absent
        self.assertNotIn('url("/fonts/', page)


class DispositionsLegales(unittest.TestCase):
    """Dispositions légales : document du Menu, à sa racine (menu/Dispositions-legales.md, adresse
    /menu/dispositions-legales/, thème du visiteur). Liée sous GitHub en bas de l'accueil."""

    RACINE = Path(__file__).resolve().parent.parent

    def test_document_a_la_racine_du_menu(self):
        from kioske.menu import charger_arbre
        arbre = charger_arbre(self.RACINE / "menu")
        racine = [c for c in arbre if c.get("fichier")]
        self.assertIn("dispositions-legales", [e["chemin"] for c in racine for e in c["entrees"]])

    def test_plus_de_page_statique(self):
        self.assertFalse((self.RACINE / "static" / "dispositions-legales.html").exists())

    def test_lien_sous_github(self):
        # Le pied de page est un partiel commun à toutes les pages visibles (accueil, Menu, articles…)
        gabarit = (self.RACINE / "kioske" / "gabarits" / "partiels" / "pied_page.html").read_text(encoding="utf-8")
        self.assertIn('href="/menu/dispositions-legales/"', gabarit)
        self.assertLess(gabarit.index("GitHub du projet"), gabarit.index("/menu/dispositions-legales/"))


class CheminsSansPersonne(unittest.TestCase):
    """Aucun chemin personnel écrit en dur dans le code ou les scripts : les répertoires sont demandés."""

    RACINE = Path(__file__).resolve().parent.parent
    FICHIERS = ["kioske/config.py", "kioske.cfg", "deploy/kioske.sh", "deploy/lib_config.sh",
                "deploy/installer_serveur.sh", "deploy/verifier_serveur.sh", "deploy/deployer_nginx.sh",
                "deploy/deployer_nginx_simple.sh", "deploy/kioske-nginx.conf",
                "deploy/systemd/kioske-veille.service"]

    def test_pas_de_chemin_personnel(self):
        for nom in self.FICHIERS:
            texte = (self.RACINE / nom).read_text(encoding="utf-8")
            # Un dossier personnel écrit en dur (/home/<compte>/…) ; « /home/<utilisateur> » (exemple) est permis.
            # Aucun nom de compte n'est écrit ici : le motif suffit.
            trouve = re.search(r"/home/[a-z][a-z0-9_-]*", texte)
            self.assertIsNone(trouve, f"{nom} contient {trouve.group(0) if trouve else ''}")

    def test_ip_publique_absente_de_la_configuration(self):
        self.assertNotIn("ip_publique", (self.RACINE / "kioske.cfg").read_text(encoding="utf-8"))


class ImagesDesSources(unittest.TestCase):
    """Les images des articles gardent leur adresse d'origine : rien n'est copié dans build/."""

    def test_adresses_https_gardees_telles_quelles(self):
        from kioske import images
        urls = ["https://exemple.test/a.jpg", "http://exemple.test/b.jpg", None, "", "https://exemple.test/a.jpg"]
        self.assertEqual(images.telecharger_images(urls), {"https://exemple.test/a.jpg": "https://exemple.test/a.jpg"})

    def test_repli_sur_la_lettre(self):
        from kioske.rendu_statique import image_avec_repli
        html = image_avec_repli("https://exemple.test/a.jpg", "Titre", "A")
        self.assertIn('data-repli="image"', html)   # repli sans onerror : images_repli.js
        self.assertIn('<span class="lettre" hidden>A</span>', html)


class MenuDuDossier(unittest.TestCase):
    """Page Menu : lecture de menu/ (catégories, sous-catégories, front matter) et rendu Markdown."""

    def setUp(self):
        import tempfile
        self.tmp = tempfile.TemporaryDirectory()
        self.racine = Path(self.tmp.name) / "menu"
        self.racine.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def ecrire(self, chemin, texte):
        fichier = self.racine / chemin
        fichier.parent.mkdir(parents=True, exist_ok=True)
        fichier.write_text(texte, encoding="utf-8")

    def test_front_matter(self):
        from kioske.menu import separer_front_matter
        meta, corps = separer_front_matter('---\ntitre: "Bonjour"\nordre: 3\n---\n# Texte\n')
        self.assertEqual(meta, {"titre": "Bonjour", "ordre": "3"})
        self.assertEqual(corps, "# Texte\n")

    def test_sans_front_matter_tout_est_corps(self):
        from kioske.menu import separer_front_matter
        self.assertEqual(separer_front_matter("# Seul\n"), ({}, "# Seul\n"))

    def test_arborescence_categories_sous_categories_et_ordre(self):
        from kioske.menu import charger_arbre
        self.ecrire("Zeta/a.md", "# A\n")
        self.ecrire("Alpha/sous/b.md", "---\ntitre: Bee\nordre: 2\n---\nTexte **gras**\n")
        self.ecrire("Alpha/sous/c.md", "---\nordre: 1\n---\nTexte\n")
        self.ecrire("Alpha/_dossier.md", "---\ntitre: Première\nordre: 1\n---\n")
        arbre = charger_arbre(self.racine)
        # Ordre demandé d'abord : « Alpha » (ordre 1) avant « Zeta » (sans ordre)
        self.assertEqual([c["titre"] for c in arbre], ["Première", "Zeta"])
        sous = arbre[0]["sous"][0]
        self.assertEqual(sous["titre"], "sous")
        self.assertEqual([e["titre"] for e in sous["entrees"]], ["c", "Bee"])
        self.assertEqual(sous["entrees"][1]["chemin"], "alpha/sous/b")
        self.assertIn("<strong>gras</strong>", sous["entrees"][1]["html"])

    def test_fichiers_et_dossiers_caches_ignores(self):
        from kioske.menu import charger_arbre
        self.ecrire("Cat/_brouillon.md", "# Non\n")
        self.ecrire("Cat/.cache/x.md", "# Non\n")
        self.ecrire("Cat/ok.md", "# Oui\n")
        arbre = charger_arbre(self.racine)
        self.assertEqual([e["titre"] for e in arbre[0]["entrees"]], ["ok"])

    def test_fichier_a_la_racine_est_une_categorie(self):
        from kioske.menu import charger_arbre
        self.ecrire("Guide.md", "---\ntitre: Le guide\nordre: 1\n---\n# Texte\n")
        self.ecrire("index.md", "# Introduction\n")
        self.ecrire("Cat/doc.md", "# A\n")
        arbre = charger_arbre(self.racine)
        self.assertEqual([c["titre"] for c in arbre], ["Le guide", "Cat"])
        guide = arbre[0]
        self.assertEqual(guide["entrees"][0]["chemin"], "guide")
        self.assertIn('<h1 id="texte">Texte</h1>', guide["entrees"][0]["html"])  # toc : une ancre par titre

    def test_titre_du_nom_tirets_et_soulignes_comme_espaces(self):
        from kioske.menu import _titre_du_nom
        self.assertEqual(_titre_du_nom("mon_guide-2026"), "mon guide 2026")
        self.assertEqual(_titre_du_nom("a__b--c"), "a b c")

    def test_dossier_img_n_est_pas_une_categorie(self):
        from kioske.menu import charger_arbre
        self.ecrire("img/photo.png", "x")
        self.ecrire("Cat/img/autre.png", "x")
        self.ecrire("Cat/doc.md", "# A\n")
        arbre = charger_arbre(self.racine)
        self.assertEqual([c["titre"] for c in arbre], ["Cat"])
        self.assertEqual(arbre[0]["sous"], [])

    def test_image_relative_pointe_vers_le_dossier_du_document(self):
        from kioske.menu import charger_arbre
        self.ecrire("Cat/Sous/doc.md", "![alt](photo.png)\n\n![web](https://exemple.org/a.png)\n")
        html = charger_arbre(self.racine)[0]["sous"][0]["entrees"][0]["html"]
        self.assertIn('src="/menu/Cat/Sous/photo.png"', html)
        self.assertIn('src="https://exemple.org/a.png"', html)

    def test_dossier_trop_profond_ignore(self):
        from kioske.menu import charger_arbre
        self.ecrire("Cat/Sous/Trop/profond.md", "# Non\n")
        arbre = charger_arbre(self.racine)
        self.assertEqual(arbre[0]["sous"][0]["entrees"], [])

    def test_slugs_uniques_dans_un_dossier(self):
        from kioske.menu import charger_arbre
        self.ecrire("Cat/Mon doc.md", "# A\n")
        self.ecrire("Cat/mon-doc.md", "# B\n")
        slugs = [e["slug"] for e in charger_arbre(self.racine)[0]["entrees"]]
        self.assertEqual(len(set(slugs)), 2)

    def test_saut_de_ligne_garde(self):
        from kioske.menu import charger_arbre
        self.ecrire("Cat/saut.md", "Première ligne\nSeconde ligne\n")
        html = charger_arbre(self.racine)[0]["entrees"][0]["html"]
        self.assertIn("<br", html)

    def test_racine_absente_donne_une_arborescence_vide(self):
        from kioske.menu import charger_arbre
        self.assertEqual(charger_arbre(Path(self.tmp.name) / "absent"), [])

    def test_pages_statiques_sommaire_et_retour(self):
        from kioske.menu import charger_arbre, page_document, page_index
        self.ecrire("Cat/doc.md", "# A\n")
        arbre = charger_arbre(self.racine)
        index = page_index(arbre, 0, 0)
        self.assertIn('href="/menu/cat/doc/"', index)
        self.assertNotIn("onclick=", index)
        doc = page_document(arbre, arbre[0], None, arbre[0]["entrees"][0], 0, 0)
        self.assertIn('aria-current="page"', doc)
        self.assertNotIn("Toutes les ressources", doc)

    def test_code_de_conduite_statique(self):
        from kioske.rendu import render_code_de_conduite
        self.assertIn("<h1>Code de conduite</h1>", render_code_de_conduite(0, 0))



class OrdreDesPanneaux(unittest.TestCase):
    """[panneaux] ordre : les panneaux cités passent en tête, les autres gardent leur ordre."""

    def setUp(self):
        import configparser
        from kioske import config, rendu
        self.config, self.rendu = config, rendu
        self.sauve = config.CFG
        self.cfg = configparser.ConfigParser()

    def tearDown(self):
        self.config.CFG = self.sauve

    def ordre(self, valeur):
        self.cfg.add_section("panneaux")
        self.cfg.set("panneaux", "ordre", valeur)
        self.config.CFG = self.cfg
        return self.config.ordre_panneaux()

    def test_lecture_de_la_clef(self):
        self.assertEqual(self.ordre("LGBT, Médias, LGBT"), ["LGBT", "Médias"])

    def test_vide_donne_liste_vide(self):
        self.assertEqual(self.ordre(""), [])

    def test_sans_section_donne_liste_vide(self):
        self.config.CFG = self.cfg
        self.assertEqual(self.config.ordre_panneaux(), [])

    def test_demande_en_tete_puis_les_autres_dans_leur_ordre(self):
        noms = ["Actu", "Médias", "LGBT", "Vidéo"]
        self.assertEqual(self.rendu.ordre_des_panneaux(noms, ["LGBT", "Médias"]),
                         ["LGBT", "Médias", "Actu", "Vidéo"])

    def test_nom_inconnu_ignore(self):
        noms = ["Actu", "LGBT"]
        self.assertEqual(self.rendu.ordre_des_panneaux(noms, ["Inconnu", "LGBT"]), ["LGBT", "Actu"])

    def test_sans_demande_ordre_inchange(self):
        noms = ["Vidéo", "Actu", ""]
        self.assertEqual(self.rendu.ordre_des_panneaux(noms, []), noms)




class GalerieDeBloc(unittest.TestCase):
    """La galerie d'un bloc prend les articles les plus récents de la catégorie, toutes sources confondues."""

    def test_plus_recent_d_abord(self):
        from datetime import datetime, timezone
        from kioske.rendu import render_galerie_bloc
        from datetime import timedelta
        maintenant = datetime.now(timezone.utc)
        ancien = {"link": "https://a.test/vieux", "title": "Vieux", "image": "https://a.test/v.jpg", "source": "A",
                  "date": maintenant - timedelta(days=3)}
        recent = {"link": "https://b.test/neuf", "title": "Neuf", "image": "https://b.test/n.jpg", "source": "B",
                  "date": maintenant - timedelta(days=1)}
        html = render_galerie_bloc("Divers", [ancien, recent], {})  # « ancien » vient en premier (source A)
        self.assertLess(html.index("Neuf"), html.index("Vieux"))


class GalerieSansImage(unittest.TestCase):
    """Un article sans image garde sa place dans la galerie, avec son titre à la place de la vignette."""

    def test_titre_sans_image(self):
        from datetime import datetime, timezone
        from kioske.rendu import render_galerie_bloc
        sans = {"link": "https://a.test/texte", "title": "Article texte", "image": "", "source": "A",
                "date": datetime.now(timezone.utc)}
        html = render_galerie_bloc("Divers", [sans], {})
        self.assertIn("galerie-carte-sans-image", html)
        self.assertIn('<span class="galerie-carte-texte">Article texte</span>', html)



class DetectionDuFlux(unittest.TestCase):
    """Les lecteurs RSS trouvent /rss.xml à partir de l'adresse du site (page d'entrée et KiosKe).
    Expressions reprises de la bibliothèque KF6 Syndication (Akregator, KDE), lue le 2026-11-26 : la deuxième
    allait jusqu'au href du lien suivant (/apple-touch-icon.png) quand href venait après title."""

    MOTIFS = [
        r"""(?:REL)[^=]*=[^sAa]*(?:service.feed|ALTERNATE)[^sAa]*[\s]*type[^=]*="application/rss\+xml"[^s]*[\s]*[^s]*(?:HREF)[^=]*?=[^A-Z0-9-_~,./$]*([^'\">\s]*)""",
        r"""(?:REL)[^=]*=[^sAa]*(?:service.feed|ALTERNATE)[^sAa]*[\s]*type[^=]*=\"application/rss\+xml\"[^s][^s](?:[^>]*)[\s]*[^s]*(?:HREF)[^=]*=[^A-Z0-9-_~,./$]*([^'\">\s]*)""",
        r"""(?:REL)[^=]*=[^sAa]*(?:service.feed|ALTERNATE)[\s]*[^s][^s](?:[^>]*)(?:HREF)[^=]*=[^A-Z0-9-_~,./$]*([^'\">\s]*)""",
    ]

    def test_akregator_trouve_rss_xml(self):
        gabarits = Path(__file__).resolve().parent.parent / "kioske" / "gabarits"
        for nom in ("accueil.html", "entree.html"):
            tete = (gabarits / nom).read_text(encoding="utf-8").split("</head>")[0]
            tete = " ".join(tete.replace("${domaine}", "kioske.fr").replace("${nom_site}", "kioske.fr").split())
            for i, motif in enumerate(self.MOTIFS):
                trouves = [m.group(1) for m in re.finditer(motif, tete, re.I)]
                self.assertIn(trouves[:1], ([], ["/rss.xml"]), f"{nom}, motif {i} : {trouves}")
            self.assertTrue(any(re.search(m, tete, re.I) for m in self.MOTIFS), f"{nom} : aucun flux trouvé")


class AnciensBundles(unittest.TestCase):
    """Publication : les deux anciens bundles les plus récents restent servis, les plus vieux sont retirés."""

    def test_deux_anciens_bundles_gardes(self):
        import os
        import tempfile
        from kioske.publication import BUNDLES_GARDES, anciens_a_retirer
        with tempfile.TemporaryDirectory() as tmp:
            dossier = Path(tmp)
            noms = ["kioske.aaaa.js", "kioske.bbbb.js", "kioske.cccc.js", "kioske.dddd.js"]   # du plus vieux au plus récent
            for i, nom in enumerate(noms):
                (dossier / nom).write_text("x", encoding="utf-8")
                os.utime(dossier / nom, (1000 + i, 1000 + i))
            retires = {f.name for f in anciens_a_retirer(dossier, {"kioske.dddd.js"}, BUNDLES_GARDES)}
            self.assertEqual(BUNDLES_GARDES, 2)
            self.assertEqual(retires, {"kioske.aaaa.js"})           # dddd actuel, cccc et bbbb gardés
            self.assertEqual({f.name for f in anciens_a_retirer(dossier, {"kioske.dddd.js"})},
                             {"kioske.aaaa.js", "kioske.bbbb.js", "kioske.cccc.js"})   # images : sans garde

    def test_gardes_par_famille(self):
        """Bundle, script des thèmes, feuille commune et leurs .gz : deux anciennes versions gardées pour chacun.
        Un bundle neuf ne doit pas pousser dehors l'ancienne feuille de style qu'une page en cache appelle."""
        import os
        import tempfile
        from kioske.publication import BUNDLES_GARDES, anciens_a_retirer
        with tempfile.TemporaryDirectory() as tmp:
            dossier = Path(tmp)
            familles = [("kioske", ".js"), ("kioske", ".js.gz"), ("theme", ".js"), ("kioske", ".css")]
            for j, (prefixe, extension) in enumerate(familles):
                for i, empreinte in enumerate(["aaaa", "bbbb", "cccc"]):   # du plus vieux au plus récent
                    fichier = dossier / f"{prefixe}.{empreinte}{extension}"
                    fichier.write_text("x", encoding="utf-8")
                    os.utime(fichier, (1000 + 10 * i + j, 1000 + 10 * i + j))
            retires = {f.name for f in anciens_a_retirer(dossier, set(), BUNDLES_GARDES)}
            self.assertEqual(retires, {"kioske.aaaa.js", "kioske.aaaa.js.gz", "theme.aaaa.js", "kioske.aaaa.css"})


class CompressionPrealable(unittest.TestCase):
    """construction.compresser_fichiers : un .gz à côté de chaque fichier texte assez gros, refait seulement quand le
    fichier change, retiré quand le fichier disparaît (sinon nginx, avec gzip_static, servirait un contenu périmé)."""

    def setUp(self):
        import tempfile
        import kioske.construction as construction
        self.c = construction
        self.tmp = tempfile.TemporaryDirectory()
        self.build_origine = construction.BUILD
        construction.BUILD = Path(self.tmp.name)

    def tearDown(self):
        self.c.BUILD = self.build_origine
        self.tmp.cleanup()

    def test_ecrit_garde_et_retire(self):
        import gzip
        import os
        racine = self.c.BUILD
        page = racine / "articles" / "a" / "index.html"
        page.parent.mkdir(parents=True)
        page.write_text("<p>bonjour</p>" * 200, encoding="utf-8")
        (racine / "petit.json").write_text("{}", encoding="utf-8")           # sous le seuil : pas de .gz
        (racine / "img").mkdir()
        (racine / "img" / "carte.svg").write_text("<svg/>" * 400, encoding="utf-8")   # dossier img/ : ignoré
        (racine / "ancien.js.gz").write_bytes(b"x")                         # orphelin
        self.assertEqual(self.c.compresser_fichiers(), (1, 1))
        copie = page.with_name("index.html.gz")
        self.assertEqual(gzip.decompress(copie.read_bytes()).decode("utf-8"), page.read_text(encoding="utf-8"))
        self.assertFalse((racine / "petit.json.gz").exists())
        self.assertFalse((racine / "img" / "carte.svg.gz").exists())
        self.assertFalse((racine / "ancien.js.gz").exists())
        self.assertEqual(self.c.compresser_fichiers(), (0, 0))              # rien de changé : rien de refait
        page.write_text("<p>au revoir</p>" * 200, encoding="utf-8")
        os.utime(page, ns=(copie.stat().st_mtime_ns + 10**9,) * 2)          # modifié après la copie
        self.assertEqual(self.c.compresser_fichiers(), (1, 0))
        self.assertIn(b"au revoir", gzip.decompress(copie.read_bytes()))
        page.unlink()
        self.assertEqual(self.c.compresser_fichiers(), (0, 1))
        self.assertFalse(copie.exists())


class RobotsTxt(unittest.TestCase):
    """robots.txt : seuls les robots des moteurs de recherche sont autorisés, tous les autres sont exclus."""

    def test_moteurs_autorises_le_reste_exclu(self):
        from kioske.construction import ROBOTS_IA, ROBOTS_MOTEURS, texte_robots
        texte = texte_robots()
        groupe_moteurs, reste = texte.split("\n\nUser-agent: *\n")
        for nom in ("Googlebot", "Bingbot", "DuckDuckBot", "YandexBot"):
            self.assertIn(nom, ROBOTS_MOTEURS)
            self.assertIn(f"User-agent: {nom}\n", groupe_moteurs)
        self.assertIn("Allow: /\n", groupe_moteurs)
        self.assertNotIn("Disallow: /\n", groupe_moteurs)
        self.assertTrue(reste.startswith("Disallow: /\n"))
        self.assertIn("Sitemap: ", reste)

    def test_apercus_de_liens_autorises(self):
        from kioske.construction import ROBOTS_APERCUS, ROBOTS_IA, texte_robots
        groupe_moteurs = texte_robots().split("\n\nUser-agent: *\n")[0]
        for nom in ("Twitterbot", "facebookexternalhit", "Discordbot", "Mastodon"):
            self.assertIn(nom, ROBOTS_APERCUS)
            self.assertIn(f"User-agent: {nom}\n", groupe_moteurs)
        self.assertFalse({n.lower() for n in ROBOTS_APERCUS} & {n.lower() for n in ROBOTS_IA})

    def test_robots_ia_exclus(self):
        from kioske.construction import ROBOTS_IA, texte_robots
        texte = texte_robots()
        for nom in ("GPTBot", "ClaudeBot", "CCBot", "Google-Extended"):
            self.assertIn(nom, ROBOTS_IA)
            self.assertNotIn(f"User-agent: {nom}\n", texte)
        self.assertNotIn("Crawl-delay", texte)


class PausesDes429(unittest.TestCase):
    """kioske/flux.py : un flux qui répond 429 met son site en pause (Retry-After), sans appel réseau ici."""

    def setUp(self):
        import tempfile
        from kioske import flux
        self.flux = flux
        self.dossier = Path(tempfile.mkdtemp())
        self.patch_fichier = unittest.mock.patch.object(flux, "PAUSES_FLUX", self.dossier / "pauses_flux.json")
        self.patch_fichier.start()
        self.appels = []

    def tearDown(self):
        import shutil
        self.patch_fichier.stop()
        shutil.rmtree(self.dossier)

    def erreur(self, code, retry_after=None):
        import email.message
        import urllib.error
        entetes = email.message.Message()
        if retry_after is not None:
            entetes["Retry-After"] = retry_after
        erreur = urllib.error.HTTPError("https://x.example/rss", code, "erreur", entetes, None)
        self.addCleanup(erreur.close)   # sans quoi Python signale un fichier temporaire non fermé
        return erreur

    def faux_get(self, reponses):
        """http_get simulé : reponses[url] est une exception à lever, sinon un flux RSS vide est renvoyé."""
        def get(url, *a, **k):
            self.appels.append(url)
            if url in reponses:
                raise reponses[url]
            return b"<rss><channel><title>t</title></channel></rss>", url
        return unittest.mock.patch.object(self.flux, "http_get", get)

    def test_retry_after_en_secondes_et_en_date(self):
        from email.utils import formatdate
        maintenant = 1_000_000.0
        self.assertEqual(self.flux.duree_retry_after("120", maintenant), 120)
        self.assertEqual(self.flux.duree_retry_after(formatdate(maintenant + 300, usegmt=True), maintenant), 300)
        self.assertEqual(self.flux.duree_retry_after(formatdate(maintenant - 50, usegmt=True), maintenant), 0)

    def test_retry_after_absent_illisible_ou_trop_long(self):
        self.assertEqual(self.flux.duree_retry_after(None, 0), self.flux.PAUSE_429_DEFAUT)
        self.assertEqual(self.flux.duree_retry_after("bientôt", 0), self.flux.PAUSE_429_DEFAUT)
        self.assertEqual(self.flux.duree_retry_after("99999999", 0), self.flux.PAUSE_429_MAX)

    def test_429_pause_le_site_et_ses_autres_flux(self):
        import time
        reponses = {"https://www.a.example/1.xml": self.erreur(429, "600")}
        pauses = {}
        with self.faux_get(reponses):
            self.assertEqual(self.flux.load_feed("https://www.a.example/1.xml", {}, pauses), [])
            self.assertAlmostEqual(pauses["a.example"], time.time() + 600, delta=5)
            self.flux.load_feed("https://a.example/2.xml", {}, pauses)   # même site, sans « www. »
            self.flux.load_feed("https://b.example/rss", {}, pauses)
        self.assertEqual(self.appels, ["https://www.a.example/1.xml", "https://b.example/rss"])

    def test_autres_erreurs_sans_pause(self):
        pauses = {}
        reponses = {"https://a.example/1": self.erreur(404), "https://b.example/1": self.erreur(503),
                    "https://c.example/1": self.erreur(503, "60")}
        with self.faux_get(reponses):
            for url in reponses:
                self.flux.load_feed(url, {}, pauses)
        self.assertEqual(sorted(pauses), ["c.example"])   # 503 seulement avec Retry-After

    def test_charger_flux_saute_les_sites_en_pause_et_nettoie_le_fichier(self):
        import json
        import time
        maintenant = time.time()
        self.flux.ecrire_pauses({"a.example": maintenant + 3600, "fini.example": maintenant - 10,
                                 "retire.example": maintenant + 3600})
        urls = ["https://a.example/rss", "https://fini.example/rss", "https://c.example/rss"]
        reponses = {"https://c.example/rss": self.erreur(429)}
        with self.faux_get(reponses):
            self.flux.charger_flux(urls, {}, workers=1)
        self.assertEqual(sorted(self.appels), ["https://c.example/rss", "https://fini.example/rss"])
        enregistre = json.loads(self.flux.PAUSES_FLUX.read_text(encoding="utf-8"))
        self.assertEqual(sorted(enregistre), ["a.example", "c.example"])   # fini et retiré : effacés
        self.assertAlmostEqual(enregistre["c.example"], maintenant + self.flux.PAUSE_429_DEFAUT, delta=5)

    def test_fichier_abime_ou_absent(self):
        self.assertEqual(self.flux.lire_pauses(), {})
        self.flux.ecrire_pauses({})
        self.assertFalse(self.flux.PAUSES_FLUX.exists())   # pas de fichier vide créé pour rien
        self.flux.PAUSES_FLUX.write_text("{coupé", encoding="utf-8")
        self.assertEqual(self.flux.lire_pauses(), {})


class TypesDeMythiques(unittest.TestCase):
    """kioske/mythiques.py : types lus dans kioske.cfg ([mythique.<nom>]), recherche des mots, CSS des couleurs."""

    def types(self, texte):
        import configparser
        from kioske.mythiques import charger_types
        cfg = configparser.ConfigParser()
        cfg.read_string(texte)
        return charger_types(cfg)

    DEUX = ("[mythique.palestine]\nmots = palestin, Gaza\ncoeur = #009736\nhalo = #3ddc84\n"
            "[mythique.trans]\nmots = trans, transidentité\ncoeur = #5BCEFA\nhalo = #F5A9B8\n")

    def test_recherche_sans_accents_ni_majuscules_au_debut_d_un_mot(self):
        from kioske.mythiques import type_du_texte
        types = self.types(self.DEUX)
        self.assertEqual(type_du_texte("Les PALESTINIENNES manifestent", types), "palestine")
        self.assertEqual(type_du_texte("Retour à gaza", types), "palestine")
        self.assertEqual(type_du_texte("Un magazine sur la transition", types), "trans")   # « gaza » pas dans magazine
        self.assertEqual(type_du_texte("Journée de la TRANSIDENTITE", types), "trans")    # accent du mot-clé ignoré
        self.assertEqual(type_du_texte("Rien à voir", types), "")

    def test_premier_type_du_fichier_l_emporte(self):
        from kioske.mythiques import type_du_texte
        self.assertEqual(type_du_texte("Trans pour la Palestine", self.types(self.DEUX)), "palestine")

    def test_types_des_articles_titre_et_texte(self):
        from kioske.mythiques import types_des_articles
        from kioske.texte import article_id
        items = [{"link": "https://a.test/1", "title": "Titre neutre", "summary": "", "content": "… à Gaza …"},
                 {"link": "https://a.test/2", "title": "Rien", "summary": None, "content": ""}]
        self.assertEqual(types_des_articles(items, self.types(self.DEUX)), {article_id("https://a.test/1"): "palestine"})
        self.assertEqual(types_des_articles(items, []), {})

    SITES = ("[mythique.palestine]\nmots = gaza\ncoeur = #009736\nhalo = #3ddc84\n"
             "[mythique.lgbt]\nsites = paint.fr, youtube.com/feeds/videos.xml?channel_id=UCpaint\n"
             "coeur = #FFAFC8\nhalo = #74D7EE\n")

    def test_sites_domaine_sous_domaine_et_adresse_du_flux(self):
        from kioske.mythiques import types_des_articles
        from kioske.texte import article_id
        types = self.types(self.SITES)
        items = [{"link": "https://www.Paint.fr/article", "title": "Neutre"},
                 {"link": "https://blog.paint.fr/x", "title": "Neutre"},
                 {"link": "https://www.youtube.com/watch?v=1", "title": "Neutre",
                  "key": "https://www.youtube.com/feeds/videos.xml?channel_id=UCpaint"},
                 {"link": "https://www.youtube.com/watch?v=2", "title": "Neutre",
                  "key": "https://www.youtube.com/feeds/videos.xml?channel_id=UCautre"},
                 {"link": "https://notpaint.fr/y", "title": "Neutre"},
                 {"link": "https://paint.fr.evil.test/z", "title": "Neutre"}]
        self.assertEqual(types_des_articles(items, types), {
            article_id("https://www.Paint.fr/article"): "lgbt",
            article_id("https://blog.paint.fr/x"): "lgbt",
            article_id("https://www.youtube.com/watch?v=1"): "lgbt"})

    def test_sites_nom_de_source(self):
        from kioske.mythiques import types_des_articles
        from kioske.texte import article_id
        types = self.types("[mythique.lgbt]\nsites = paint, Média Libre\ncoeur = #FFAFC8\nhalo = #74D7EE\n")
        items = [{"link": "https://www.youtube.com/watch?v=1", "title": "Neutre", "source": "PAINT"},
                 {"link": "https://m.test/1", "title": "Neutre", "source": "media  libre"},
                 {"link": "https://p.test/1", "title": "Neutre", "source": "Paint Magazine"}]
        self.assertEqual(types_des_articles(items, types), {
            article_id("https://www.youtube.com/watch?v=1"): "lgbt", article_id("https://m.test/1"): "lgbt"})

    def test_site_l_emporte_sur_les_mots(self):
        from kioske.mythiques import types_des_articles
        from kioske.texte import article_id
        items = [{"link": "https://paint.fr/gaza", "title": "Gaza"}]
        self.assertEqual(types_des_articles(items, self.types(self.SITES)), {article_id("https://paint.fr/gaza"): "lgbt"})

    def test_mythique_sans_type_rouge(self):
        """Une mythique sans type a une bordure rouge, quel que soit le thème (style_favoris.css)."""
        from kioske.themes import CSS_FAVORIS
        regle = ":is(.carte-mythique, .galerie-mythique, .carte-mythique-ouverte):not([data-mythique])"
        self.assertIn(regle, CSS_FAVORIS)
        bloc = CSS_FAVORIS.split(regle, 1)[1].split("}", 1)[0]
        self.assertIn("--neon-coeur: #ff1a1a", bloc)
        self.assertIn("--neon-halo: #ff6666", bloc)

    def test_kioske_cfg_problematik_et_paint_en_lgbtqia(self):
        from kioske.mythiques import TYPES_MYTHIQUES, types_des_articles
        from kioske.texte import article_id
        items = [{"link": "https://www.problematik-media.com/a", "title": "Neutre", "source": "Problematik"},
                 {"link": "https://www.youtube.com/watch?v=1", "title": "Neutre", "source": "PAINT"}]
        self.assertEqual(set(types_des_articles(items, TYPES_MYTHIQUES).values()), {"lgbtqia"})

    def test_valeurs_invalides_arretent_le_build(self):
        for mauvais in ("[mythique.palestine]\nmots = gaza\ncoeur = vert\nhalo = #3ddc84\n",
                        "[mythique.palestine]\nmots = gaza\ncoeur = #009736;x\nhalo = #3ddc84\n",
                        "[mythique.palestine]\nmots = ,\ncoeur = #009736\nhalo = #3ddc84\n",
                        "[mythique.Pa\"x]\nmots = gaza\ncoeur = #009736\nhalo = #3ddc84\n",
                        "[mythique.lgbt]\nsites = https://\ncoeur = #009736\nhalo = #3ddc84\n",
                        "[mythique.lgbt]\nsites = ,\ncoeur = #009736\nhalo = #3ddc84\n"):
            with self.assertRaises(SystemExit, msg=mauvais):
                self.types(mauvais)

    def test_css_des_couleurs(self):
        from kioske.mythiques import css_types
        css = css_types(self.types(self.DEUX), None)
        # Sans bordure : cœur, blanc, halo, blanc (boucle fermée) ; toute règle pose --mythique-bordure
        self.assertIn('[data-mythique="palestine"] { --neon-coeur: #009736; --neon-halo: #3ddc84; '
                      '--mythique-bordure: #009736, #FFFFFF, #3ddc84, #FFFFFF, #009736; }', css)
        self.assertIn(".carte-mythique-ouverte", css)
        self.assertIn(".recuperable", css)   # le jour même, le top non récupéré porte son type
        self.assertEqual(css_types([], None), "")

    def test_mot_entre_guillemets_mot_entier_seulement(self):
        from kioske.mythiques import type_du_texte
        types = self.types('[mythique.trans]\nmots = "trans", transgenre\ncoeur = #5BCEFA\nhalo = #F5A9B8\n')
        self.assertEqual(type_du_texte("Les droits des personnes trans", types), "trans")
        self.assertEqual(type_du_texte("Une femme TRANSGENRE", types), "trans")
        for neutre in ("Grève des transports", "La transition énergétique", "Transparence"):
            self.assertEqual(type_du_texte(neutre, types), "", neutre)

    def test_bordure_a_plusieurs_couleurs(self):
        from kioske.mythiques import css_types
        types = self.types("[mythique.lgbtqia]\nmots = lgbt\ncoeur = #FFAFC8\nhalo = #74D7EE\n"
                           "bordure = #E40303, #FF8C00, #FFED00\n")
        self.assertIn("--mythique-bordure: #E40303, #FF8C00, #FFED00, #E40303;", css_types(types, None))   # boucle fermée
        for mauvais in ("#E40303", "#E40303, rouge", "#E40303, #FFF"):
            with self.assertRaises(SystemExit, msg=mauvais):
                self.types(f"[mythique.x]\nmots = a\ncoeur = #000000\nhalo = #000000\nbordure = {mauvais}\n")

    def test_drapeaux_egalises(self):
        """Chaque drapeau est répété en entier pour approcher le nombre de couleurs du plus long."""
        from kioske.mythiques import egaliser
        onze = [f"#0000{i:02d}" for i in range(11)]
        trans = ["#5BCEFA", "#F5A9B8", "#FFFFFF", "#F5A9B8"]
        self.assertEqual(egaliser([onze, trans]), [onze, trans * 3])
        self.assertEqual(egaliser([["#000000", "#FFFFFF"]]), [["#000000", "#FFFFFF"]])
        self.assertEqual(egaliser([]), [])

    def test_sans_type(self):
        """Section [mythiques] : couleurs d'une mythique sans type, validées comme celles d'un type."""
        import configparser
        from kioske.mythiques import SANS_TYPE, charger_sans_type, css_types
        self.assertEqual((SANS_TYPE["coeur"], SANS_TYPE["halo"]), ("#ff1a1a", "#ff6666"))
        cfg = configparser.ConfigParser()
        with self.assertRaises(SystemExit):
            charger_sans_type(cfg)   # section absente : message clair
        cfg.read_string("[mythiques]\ncoeur = rouge\nhalo = #ff6666\n")
        with self.assertRaises(SystemExit):
            charger_sans_type(cfg)
        css = css_types([], SANS_TYPE)
        self.assertIn(":not([data-mythique]) { --neon-coeur: #ff1a1a; --neon-halo: #ff6666; --mythique-bordure: ", css)

    def test_tous_les_types_du_cfg_ont_un_drapeau(self):
        from kioske.mythiques import TYPES_MYTHIQUES
        import configparser
        from kioske.config import CFG
        for t in TYPES_MYTHIQUES:
            self.assertTrue(CFG.get("mythique." + t["nom"], "bordure", fallback=""), t["nom"])

    def test_kioske_cfg_est_valide(self):
        from kioske.mythiques import TYPES_MYTHIQUES
        self.assertEqual([t["nom"] for t in TYPES_MYTHIQUES][:4], ["palestine", "trans", "lgbtqia", "feminisme"])


class DocumentationPdf(unittest.TestCase):
    """outils/documentation_pdf.py : chiffres tirés du dépôt, repères, schéma des imports, source cohérente.
    La fabrication du PDF elle-même (dot, weasyprint) n'est pas lancée ici."""

    RACINE = Path(__file__).resolve().parent.parent

    def test_valeurs_du_depot(self):
        from outils.documentation_pdf import valeurs_du_depot
        import datetime
        v = valeurs_du_depot(self.RACINE, datetime.date(2026, 11, 27))
        self.assertEqual(v["date"], "27 novembre 2026")
        self.assertEqual(int(v["nb_modules"]), len([f for f in (self.RACINE / "kioske").glob("*.py") if f.name != "__init__.py"]))
        self.assertGreater(int(v["nb_tests_python"]), 100)

    def test_repere_inconnu_arrete(self):
        from outils.documentation_pdf import remplacer_valeurs
        self.assertEqual(remplacer_valeurs("{{a}} et {{a}}", {"a": "1"}), "1 et 1")
        with self.assertRaises(SystemExit):
            remplacer_valeurs("{{inconnu}}", {})

    def test_imports_tires_du_code(self):
        from outils.documentation_pdf import dot_des_imports, imports_des_modules
        internes, externes = imports_des_modules()
        self.assertIn("config", internes["construction"])
        self.assertIn("feedparser", externes["flux"])
        self.assertTrue(all(m not in cibles for m, cibles in internes.items()))   # pas de boucle sur soi
        self.assertIn('"construction" -> "config";', dot_des_imports())

    def test_source_coherente(self):
        """Tout repère de la source est connu, toute figure existe (ou est tirée du code)."""
        from outils.documentation_pdf import SOURCE, valeurs_du_depot
        texte = (SOURCE / "documentation.md").read_text(encoding="utf-8")
        for repere in re.findall(r"\{\{(\w+)\}\}", texte):
            self.assertIn(repere, valeurs_du_depot(self.RACINE), repere)
        for figure in re.findall(r"!\[[^\]]*\]\(([^)]+\.dot)\)", texte):
            self.assertTrue(Path(figure).stem == "imports" or (SOURCE / figure).is_file(), figure)

    def test_remarques_du_23_novembre(self):
        """Remarques annotées sur l'ancien PDF : « bash et non sh » retiré du tableau des dépendances système,
        sources/ envoyé par kioske_update."""
        from outils.documentation_pdf import SOURCE
        texte = (SOURCE / "documentation.md").read_text(encoding="utf-8")
        self.assertNotIn("bash et non sh", texte)
        ligne = next(l for l in texte.splitlines() if l.startswith("| `sources/` |"))
        self.assertEqual(ligne.split("|")[3].strip(), "Oui")


if __name__ == "__main__":
    unittest.main()


class MenuEtHorsLigne(unittest.TestCase):
    """Menu à /menu/, page hors ligne et raccourcis de l'app installée."""

    RACINE = Path(__file__).resolve().parent.parent
    CONFS = ["deploy/kioske-nginx.conf", "deploy/deployer_nginx.sh"]   # à modifier ensemble

    def test_nginx_menu(self):
        for nom in self.CONFS:
            conf = (self.RACINE / nom).read_text(encoding="utf-8")
            self.assertIn("location ~ ^/menu(/[a-z0-9-]+)?", conf, nom)
            self.assertNotIn("/ressources", conf, nom)
            self.assertIn("hors-ligne\\.html", conf, nom)

    def test_page_hors_ligne_sans_script_ni_ressource_externe(self):
        html = (self.RACINE / "static" / "hors-ligne.html").read_text(encoding="utf-8")
        self.assertIn('lang="fr"', html)
        self.assertNotIn("<script", html)
        self.assertNotIn("https://", html)

    def test_service_worker_met_en_cache_menu_et_hors_ligne(self):
        sw = (self.RACINE / "static" / "sw.js").read_text(encoding="utf-8")
        for adresse in ("'/menu/'", "'/menu/parametres/'", "'/hors-ligne.html'"):
            self.assertIn(adresse, sw)
        self.assertNotIn("/ressources/", sw)

    def test_raccourcis_du_manifeste(self):
        import json
        manifeste = json.loads((self.RACINE / "static" / "manifest.json").read_text(encoding="utf-8"))
        adresses = [r["url"] for r in manifeste.get("shortcuts", [])]
        self.assertEqual(adresses, ["/site/?recherche", "/menu/favoris/", "/site/?vue=mon-kioske", "/menu/"])
        for r in manifeste["shortcuts"]:
            self.assertTrue(r["name"] and r["icons"][0]["src"].startswith("/"))


class NginxAligne(unittest.TestCase):
    """deploy/kioske-nginx.conf (utilisé par « kioske.sh --certificat-ok nginx ») et deploy/deployer_nginx.sh
    servent les mêmes adresses : les blocs location du HTTPS sont identiques (le domaine mis à part)."""

    RACINE = Path(__file__).resolve().parent.parent
    MARQUE = "    # Le site est statique : seules les adresses"

    def test_memes_emplacements(self):
        sh = (self.RACINE / "deploy" / "deployer_nginx.sh").read_text(encoding="utf-8")
        bloc = sh.split("EMPLACEMENTS=\"$(cat <<'NGINX'\n", 1)[1].split("\nNGINX\n", 1)[0]
        attendu = bloc[bloc.index(self.MARQUE):].replace("__DOMAINE__", "kioske.fr").rstrip()
        conf = (self.RACINE / "deploy" / "kioske-nginx.conf").read_text(encoding="utf-8")
        https = conf[conf.index(self.MARQUE):]
        self.assertTrue(https.startswith(attendu), "blocs location différents entre les deux fichiers")

    def test_page_404_perso(self):
        conf = (self.RACINE / "deploy" / "kioske-nginx.conf").read_text(encoding="utf-8")
        self.assertIn("error_page 404 /404.html;", conf)
        self.assertIn("return 301 /menu/dispositions-legales/;", conf)
        self.assertIn("img/previews", conf)


class CartesDePartage(unittest.TestCase):
    """Cartes de partage (kioske/previews.py) : police du site, lettre de repli, version dans le nom, cartes
    d'une version précédente refaites par lots."""

    def setUp(self):
        import tempfile
        import kioske.previews as previews
        self.p = previews
        self.tmp = tempfile.TemporaryDirectory()
        self.build_origine = previews.BUILD
        previews.BUILD = Path(self.tmp.name)
        (previews.BUILD / previews.DOSSIER_PREVIEWS).mkdir(parents=True)

    def tearDown(self):
        self.p.BUILD = self.build_origine
        self.tmp.cleanup()

    def test_police_du_site(self):
        from PIL import ImageFont
        self.assertIsInstance(self.p.FONT_TITLE, ImageFont.FreeTypeFont)
        self.assertEqual(self.p.FONT_TITLE.getname()[0], "Inter Variable")
        self.assertTrue(self.p.POLICE_SITE.is_relative_to(Path(__file__).resolve().parent.parent / "static"))

    def test_lettre_de_repli(self):
        self.assertEqual(self.p.lettre_repli("19/11/2026 · The Pink Times", "Tim Asato"), "T")
        self.assertEqual(self.p.lettre_repli("19/11/2026 · « Basta! »", "x"), "B")
        self.assertEqual(self.p.lettre_repli("19/11/2026 · ", "élan"), "É")
        self.assertNotEqual(self.p.lettre_repli("01/01/2026 · Les Jours", ""), "H")   # plus le « h » de https

    def test_version_dans_le_nom(self):
        self.assertTrue(self.p.nom_preview("https://a.org/x").endswith(f"-v{self.p.VERSION_PREVIEW}.jpg"))

    def test_carte_en_jpeg(self):
        # v4 : la carte est un JPEG ; sans téléchargement, une carte absente n'est pas remplacée par une ancienne
        lien = "https://a.org/jpeg"
        self.assertEqual(self.p.preview_local(lien, None, "T", "01/01/2026 · S", telecharger=False), "")
        chemin = self.p.preview_local(lien, None, "T", "01/01/2026 · S", telecharger=True)
        self.assertTrue(chemin.endswith(".jpg"))
        self.assertEqual((self.p.BUILD / chemin).read_bytes()[:3], b"\xff\xd8\xff", "en-tête JPEG")

    def test_pas_d_ancienne_carte_servie(self):
        # les cartes des versions précédentes ne sont plus lues : une carte absente de la version actuelle est refaite
        from datetime import datetime, timezone
        dossier = self.p.BUILD / self.p.DOSSIER_PREVIEWS
        a = {"link": "https://a.org/ancienne", "title": "T", "source": "S", "date": datetime(2026, 11, 1, tzinfo=timezone.utc)}
        ancienne = dossier / f"{self.p.chemin_preview(a['link'])}.png"
        ancienne.write_bytes(b"ancienne")
        resultat = self.p.generer_previews([a], {}, telecharger=True)
        self.assertEqual(resultat[a["link"]], f"{self.p.DOSSIER_PREVIEWS}/{self.p.nom_preview(a['link'])}")
        self.assertTrue(ancienne.exists(), "l'ancien fichier n'est plus touché par le build")
        ancienne.unlink()

    def test_carte_prend_l_image_de_l_apercu(self):
        source = (Path(__file__).resolve().parent.parent / "kioske" / "construction.py").read_text(encoding="utf-8")
        self.assertIn('previews.get(item["link"], {}).get("image") or item.get("image")', source)


class PlusLus(unittest.TestCase):
    """Galerie « Les plus lus » : comptage dans le journal d'accès de nginx (kioske/plus_lus.py)."""

    def setUp(self):
        import tempfile
        self.tmp = tempfile.TemporaryDirectory()
        self.journal = Path(self.tmp.name) / "kioske.fr.access.log"

    def tearDown(self):
        self.tmp.cleanup()

    @staticmethod
    def ligne(ip, quand, chemin, code=200, agent="Mozilla/5.0 (X11)"):
        return f'{ip} - - [{quand} +0100] "GET {chemin} HTTP/2.0" {code} 10 "-" "{agent}"\n'

    def test_comptage(self):
        import gzip
        from datetime import datetime, timezone
        from kioske.plus_lus import compter
        A, B = "/articles/aaaaaaaaaaaa-un-titre-11111111/", "/articles/bbbbbbbbbbbb-autre-22222222/"
        C = "?carte=1"   # marqueur d'une carte ouverte (kioske/js/carte_ouverte.js)
        self.journal.write_text(
            self.ligne("1.1.1.1", "18/Nov/2026:10:00:00", A + C)
            + self.ligne("1.1.1.1", "18/Nov/2026:11:00:00", A + C)                  # même visiteur : une fois
            + self.ligne("2.2.2.2", "18/Nov/2026:10:00:00", A + C, code=304)        # carte déjà en cache
            + self.ligne("3.3.3.3", "18/Nov/2026:10:00:00", A + "index.html" + C)
            + self.ligne("8.8.8.8", "18/Nov/2026:10:00:00", A)                      # visite directe : compte
            + self.ligne("9.9.9.9", "18/Nov/2026:10:00:00", A + "?from=%2F")        # idem, autre adresse
            + self.ligne("4.4.4.4", "18/Nov/2026:10:00:00", A + C, agent="GPTBot/1.0")   # robot
            + self.ligne("5.5.5.5", "18/Nov/2026:10:00:00", A + C, code=404)        # page absente
            + self.ligne("127.0.0.1", "18/Nov/2026:10:00:00", A + C)                # serveur (ip_jamais_bannies)
            + self.ligne("6.6.6.6", "01/Nov/2026:10:00:00", B + C)                  # trop ancien
            + "ligne illisible\n", encoding="utf-8")
        with gzip.open(str(self.journal) + ".2.gz", "wt", encoding="utf-8") as f:   # archive tournée
            f.write(self.ligne("7.7.7.7", "17/Nov/2026:10:00:00", B + C))
        compte = compter(self.journal, 7, "127.0.0.1/8 ::1", maintenant=datetime(2026, 11, 19, tzinfo=timezone.utc))
        # 1.1.1.1 compté une fois ; 2.2.2.2 (304), 3.3.3.3, 8.8.8.8 et 9.9.9.9 comptés ; robot, 404, serveur et
        # trop ancien exclus
        self.assertEqual(compte, {"aaaaaaaaaaaa": 5, "bbbbbbbbbbbb": 1})

    def test_sans_journal(self):
        from kioske.plus_lus import compter
        self.assertEqual(compter(Path(self.tmp.name) / "absent.log", 7), {})

    def test_classement(self):
        from datetime import datetime, timezone
        from kioske.plus_lus import plus_lus
        from kioske.texte import article_id
        items = [{"link": f"https://a.org/{i}", "date": datetime(2026, 11, i + 1, tzinfo=timezone.utc)} for i in range(4)]
        ids = [article_id(i["link"]) for i in items]
        compte = {ids[0]: 5, ids[1]: 9, ids[2]: 5, "inconnu00000": 50}   # « inconnu » : plus affiché par le site
        classement = plus_lus(items, compte, 2, article_id)
        self.assertEqual([(i["link"], n) for i, n in classement], [("https://a.org/1", 9), ("https://a.org/2", 5)])

    def test_galerie(self):
        from datetime import datetime, timezone
        from kioske.rendu import render_galerie_plus_lus
        item = {"link": "https://a.org/x", "title": "Un <titre>", "image": "", "source": "S",
                "date": datetime(2026, 11, 1, tzinfo=timezone.utc)}
        html = render_galerie_plus_lus([(item, 3)], {}, 7)
        self.assertIn('class="galerie-plus-lus"', html)
        self.assertIn(">Les plus vus des 7 derniers jours</h2>", html)
        self.assertIn('aria-label="Les plus vus des 7 derniers jours"', html)
        self.assertIn("Un &lt;titre&gt;", html)
        self.assertIn("galerie-carte-sans-image", html)
        self.assertEqual(render_galerie_plus_lus([], {}, 7), "")

    def test_galerie_unes_du_jour(self):
        from kioske import rendu
        from kioske.construction import TOP_JOUR_NOMBRE, top_du_jour
        classement = [({"link": f"https://a.org/{n}", "title": f"Titre {n}", "image": "", "source": "S", "date": None}, 50 - n)
                      for n in range(20)]
        html = rendu.render_galerie_unes(classement, {})
        self.assertIn('class="galerie-unes"', html)
        self.assertIn(">Les Unes du Jour</h2>", html)
        self.assertIn('data-liste="unes"', html)
        self.assertEqual(html.count("galerie-carte-wrapper"), rendu.CARTES_DANS_LA_PAGE)
        # Le reste du classement est gardé pour galeries.json, dans l'ordre
        ids = [rendu.article_id(item["link"]) for item, _ in classement]
        self.assertEqual(rendu._listes_galeries["unes"], ids)
        # « Récupérer » reste réservé à la tête du classement
        self.assertEqual(top_du_jour(classement), ids[:TOP_JOUR_NOMBRE])
        self.assertEqual(rendu.render_galerie_unes([], {}), "")

    def test_date_sans_dependre_de_la_langue(self):
        import locale
        from datetime import datetime, timedelta, timezone
        from kioske.plus_lus import lire_date
        attendu = datetime(2026, 11, 19, 10, 0, 0, tzinfo=timezone(timedelta(hours=1)))
        ancienne = locale.setlocale(locale.LC_TIME)
        try:
            try:
                locale.setlocale(locale.LC_TIME, "fr_FR.UTF-8")   # comme un serveur en français, si disponible
            except locale.Error:
                pass
            self.assertEqual(lire_date("19/Nov/2026:10:00:00 +0100"), attendu)
        finally:
            locale.setlocale(locale.LC_TIME, ancienne)
        self.assertIsNone(lire_date("19/nov./2026:10:00:00 +0100"))

    def test_titre_de_la_grande_galerie(self):
        from datetime import datetime, timezone
        from kioske.rendu import render_galerie
        item = {"link": "https://a.org/y", "title": "T", "image": "https://a.org/i.jpg", "source": "S",
                "date": datetime(2026, 11, 1, tzinfo=timezone.utc)}
        html = render_galerie([item], {})
        self.assertIn('<h2 class="galerie-titre">Les derniers articles</h2>', html)
        self.assertIn('data-liste="principale"', html)
        self.assertLess(html.index('class="galerie-derniers"'), html.index("galerie-titre"))   # masqué avec elle



class GaleriesParDefaut(unittest.TestCase):
    """Galeries affichées par défaut : lues dans kioske.cfg et écrites dans les données de la page."""

    def test_valeurs_dans_la_page(self):
        import json
        from kioske.config import GALERIES_DEFAUT
        from kioske.themes import SCRIPT_THEME
        donnees = json.loads(SCRIPT_THEME.split('id="kioske-themes">', 1)[1].split("</script>", 1)[0].replace("<\\/", "</"))
        self.assertEqual(donnees["galeries"], GALERIES_DEFAUT)
        self.assertEqual(set(GALERIES_DEFAUT), {"unes", "plus_lus", "grande", "blocs", "nouveautes", "reprendre", "article_jour"})

    def test_chemin_du_journal(self):
        from kioske.config import JOURNAL_PAR_DEFAUT, journal_acces
        self.assertEqual(journal_acces(""), JOURNAL_PAR_DEFAUT)
        self.assertEqual(journal_acces("1"), JOURNAL_PAR_DEFAUT)          # pris pour un interrupteur : ignoré
        self.assertEqual(journal_acces("/tmp/a.log"), Path("/tmp/a.log"))



class ImagesDeLIndex(unittest.TestCase):
    """articles-index.json : une image externe reste telle quelle (avant : « /https://… », demandé au site, 404 et ban)."""

    def test_image_index(self):
        from kioske.construction import image_index
        self.assertEqual(image_index("https://a.org/i.jpg"), "https://a.org/i.jpg")
        self.assertEqual(image_index("http://a.org/i.jpg"), "http://a.org/i.jpg")
        self.assertEqual(image_index("img/veille/a.jpg"), "/img/veille/a.jpg")
        self.assertEqual(image_index("/img/veille/a.jpg"), "/img/veille/a.jpg")
        self.assertEqual(image_index(""), "")

    def test_index_construit_sans_slash_devant_https(self):
        index = (Path(__file__).resolve().parent.parent / "build" / "articles-index.json")
        if index.exists():
            self.assertNotIn('"/http', index.read_text(encoding="utf-8"))


class EtoilesAuDessus(unittest.TestCase):
    """Les étoiles du ♡ passent au-dessus de la carte ouverte (z-index 10000) : sinon elles sont cachées."""

    def test_z_index(self):
        import re
        racine = Path(__file__).resolve().parent.parent
        carte = re.search(r"\.carte-ouverte \{[^}]*z-index: (\d+)", (racine / "kioske" / "style_default.css").read_text(encoding="utf-8"))
        etoiles = re.search(r"\.etoiles \{[^}]*z-index: (\d+)", (racine / "kioske" / "style_favoris.css").read_text(encoding="utf-8"))
        self.assertIsNotNone(carte)
        self.assertIsNotNone(etoiles)
        self.assertGreater(int(etoiles.group(1)), int(carte.group(1)))


class EspacesDuMarkdown(unittest.TestCase):
    """Documents du Menu : lignes vides, espaces et retraits conservés ; listes et blocs de code inchangés."""

    def test_lignes_vides_en_trop(self):
        from kioske.menu import _html_du_markdown
        html = _html_du_markdown("Un\n\n\n\nDeux")
        self.assertEqual(html.count('class="menu-espace"'), 2)   # 3 lignes vides : séparation + 2 espaces
        self.assertIn("<p>Un</p>", html)
        self.assertIn("<p>Deux</p>", html)

    def test_espaces_et_retrait_gardes(self):
        from kioske.menu import _html_du_markdown
        html = _html_du_markdown("Premier   mot\n    indenté")
        self.assertIn("Premier   mot", html)
        self.assertIn("    indenté", html)
        self.assertNotIn("<br />\n", html)

    def test_listes_et_code_inchanges(self):
        from kioske.menu import _html_du_markdown
        html = _html_du_markdown("- a\n  - sous\n\n```\nx\n\n\ny\n```\n")
        self.assertIn("<li>sous</li>", html)
        self.assertIn("x\n\n\ny", html)        # le bloc de code garde ses lignes vides telles quelles
        self.assertNotIn("menu-espace", html)


class FluxDuMenu(unittest.TestCase):
    """Flux RSS du Menu (build/rss-menu.xml) : documents datés par l'en-tête « date », les plus récents d'abord."""

    def test_date_de_l_en_tete(self):
        from kioske.menu import _date_de_menu
        self.assertEqual(_date_de_menu("21/11/2026").date().isoformat(), "2026-11-21")
        self.assertEqual(_date_de_menu("2026-11-20").date().isoformat(), "2026-11-20")
        self.assertIsNone(_date_de_menu(""))
        self.assertIsNone(_date_de_menu("31/02/2026"))
        self.assertIsNone(_date_de_menu("bientôt"))

    def test_flux_ne_garde_que_les_documents_dates(self):
        from kioske.menu import _date_de_menu, flux_du_menu
        arbre = [{"entrees": [
            {"titre": "Daté", "chemin": "fonctionnement", "description": "d", "date": _date_de_menu("20/11/2026")},
            {"titre": "Sans date", "chemin": "discord", "description": "", "date": None},
        ], "sous": [{"entrees": [{"titre": "Sous", "chemin": "edito/sous", "description": "", "date": _date_de_menu("01/11/2026")}]}]}]
        items = flux_du_menu(arbre)
        self.assertEqual([i["title"] for i in items], ["Daté", "Sous"])
        self.assertTrue(items[0]["link"].endswith("/menu/fonctionnement/"))

    def test_changelog_un_point_par_entree_datee(self):
        import tempfile
        from kioske.menu import flux_des_mises_a_jour
        with tempfile.TemporaryDirectory() as tmp:
            fichier = Path(tmp) / "maj.md"
            fichier.write_text("## 20/11/2026 :\n\n### Soir\n- **Nouveau** [lien](https://ex.org) ici\n- Deuxième point\n\n## Sans date\n- Ignoré\n", encoding="utf-8")
            items = flux_des_mises_a_jour(fichier)
        self.assertEqual([i["summary"] for i in items], ["Nouveau lien ici", "Deuxième point"])
        self.assertEqual(items[0]["date"].date().isoformat(), "2026-11-20")
        self.assertNotEqual(items[0]["guid"], items[1]["guid"])
        self.assertTrue(items[0]["link"].endswith("/mise-a-jours/#20112026"))   # ancre du titre de la section

    def test_changelog_guid_stable_quand_on_ajoute_en_haut(self):
        import tempfile
        from kioske.menu import flux_des_mises_a_jour
        with tempfile.TemporaryDirectory() as tmp:
            fichier = Path(tmp) / "maj.md"
            fichier.write_text("## 20/11/2026\n- Ancien point\n- Ancien point\n", encoding="utf-8")
            avant = {i["summary"] + str(n): i["guid"] for n, i in enumerate(flux_des_mises_a_jour(fichier))}
            fichier.write_text("## 21/11/2026\n- Nouveau\n\n## 20/11/2026\n- Ancien point\n- Ancien point\n", encoding="utf-8")
            apres = flux_des_mises_a_jour(fichier)
        self.assertEqual([i["guid"] for i in apres[1:]], list(avant.values()))
        self.assertEqual(len(set(avant.values())), 2)   # deux points identiques : deux identifiants

    def test_changelog_date_impossible_ne_casse_pas_le_build(self):
        import tempfile
        from kioske.menu import flux_des_mises_a_jour
        with tempfile.TemporaryDirectory() as tmp:
            fichier = Path(tmp) / "maj.md"
            fichier.write_text("## 31/11/2026\n- Ignoré\n\n## 20/11/2026\n- Gardé\n", encoding="utf-8")
            items = flux_des_mises_a_jour(fichier)
        self.assertEqual([i["summary"] for i in items], ["Gardé"])

    def test_nginx_laisse_passer_le_flux(self):
        for nom in ("deployer_nginx.sh", "kioske-nginx.conf"):
            conf = (Path(__file__).resolve().parent.parent / "deploy" / nom).read_text(encoding="utf-8")
            self.assertIn("rss-menu\\.xml", conf, nom)
            self.assertIn("rss-mises-a-jour\\.xml", conf, nom)


class FonctionsDuMarkdown(unittest.TestCase):
    """Chaque fonction du Markdown des documents du Menu, rendue dans le pipeline réel (_ameliorer compris)."""

    EXEMPLE = """# Titre

Texte avec **gras**, *italique*, `code` et [un lien](https://ex.org) et [interne](/menu/).
Deux lignes du même paragraphe.

- niveau un
  - niveau deux
    - niveau trois
- retour

1. premier
2. second

> une citation

| colonne a | colonne b |
|---|---|
| 1 | 2 |

```python
print(1)
```

![Une photo](photo.png)

Note[^1].

[^1]: la note.
"""

    def rendu(self):
        from kioske.menu import _ameliorer, _html_du_markdown
        return _ameliorer(_html_du_markdown(self.EXEMPLE), "/menu/")

    def test_titres_gras_italique_code(self):
        html = self.rendu()
        self.assertIn('<h1 id="titre">Titre</h1>', html)
        self.assertIn("<strong>gras</strong>", html)
        self.assertIn("<em>italique</em>", html)
        self.assertIn("<code>code</code>", html)

    def test_liens_externes_et_internes(self):
        html = self.rendu()
        self.assertIn('href="https://ex.org"', html)
        self.assertIn('target="_blank"', html)
        self.assertIn('href="/menu/"', html)

    def test_listes_et_sous_listes(self):
        html = self.rendu()
        self.assertEqual(html.count("<ul>"), 3)            # liste, sous-liste, sous-sous-liste
        self.assertIn("<ol>", html)
        self.assertIn("<li>niveau trois</li>", html)

    def test_citation_tableau_code(self):
        html = self.rendu()
        self.assertIn("<blockquote>", html)
        self.assertIn("<table>", html)
        self.assertIn('<code class="language-python">', html)

    def test_image_centree_avec_legende(self):
        html = self.rendu()
        self.assertIn('<figure class="menu-image">', html)
        self.assertIn("<figcaption>Une photo</figcaption>", html)
        self.assertIn('loading="lazy"', html)            # chargement différé de l'image

    def test_note_de_bas_de_page(self):
        html = self.rendu()
        self.assertIn('class="footnote"', html)

    def test_retour_a_la_ligne_et_ancres(self):
        html = self.rendu()
        self.assertIn("Deux lignes du même paragraphe.", html)
        self.assertIn("<br />", html)                    # nl2br : un saut de ligne reste un saut

    def test_ordre_des_galeries_de_l_accueil(self):
        source = (Path(__file__).resolve().parent.parent / "kioske" / "rendu.py").read_text(encoding="utf-8")
        appels = ["galerie_html = (render_galerie_unes(unes", "+ render_galerie_plus_lus(plus_lus", "+ render_galerie(items"]
        places = [source.find(appel) for appel in appels]
        self.assertNotIn(-1, places)
        self.assertEqual(places, sorted(places))



class FenetreDuClassement(unittest.TestCase):
    """Les visites postérieures à la fin de la fenêtre ne comptent pas (vue jour par jour du script d'analyse)."""

    def test_pas_de_visite_apres_la_fin(self):
        import tempfile
        from datetime import datetime, timedelta, timezone
        from kioske.plus_lus import compter
        A = "/articles/aaaaaaaaaaaa-un-titre-11111111/"
        fin = datetime(2026, 11, 18, 23, 59, 59, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as dossier:
            journal = Path(dossier) / "kioske.fr.access.log"
            journal.write_text(
                f'1.1.1.1 - - [18/Nov/2026:10:00:00 +0000] "GET {A} HTTP/2.0" 200 10 "-" "Mozilla/5.0"\n'
                f'2.2.2.2 - - [19/Nov/2026:10:00:00 +0000] "GET {A} HTTP/2.0" 200 10 "-" "Mozilla/5.0"\n',
                encoding="utf-8")
            self.assertEqual(compter(journal, 1, "", maintenant=fin), {"aaaaaaaaaaaa": 1})


class FluxDesPlusLus(unittest.TestCase):
    """Flux plus-lus.xml : le classement dans son ordre, sans tri par date ; retiré quand il n'y a pas de classement."""

    def setUp(self):
        import tempfile
        import kioske.construction as c
        self.c = c
        self.tmp = tempfile.TemporaryDirectory()
        self.build_origine = (c.BUILD, c.DATA, c.PLUS_LUS_INSTANTANE)
        c.BUILD = Path(self.tmp.name)
        c.DATA = Path(self.tmp.name) / "data"          # pas l'instantané réel de data/
        c.PLUS_LUS_INSTANTANE = c.DATA / "plus-lus-semaine.json"

    def tearDown(self):
        self.c.BUILD, self.c.DATA, self.c.PLUS_LUS_INSTANTANE = self.build_origine
        self.tmp.cleanup()

    def test_ordre_du_classement(self):
        from datetime import datetime, timezone
        from kioske.rss import render_rss
        plus_recent = {"title": "Récent", "source": "S", "link": "https://a.org/r", "date": datetime(2026, 11, 19, tzinfo=timezone.utc),
                       "summary": "", "content": ""}
        plus_ancien = {"title": "Ancien", "source": "S", "link": "https://a.org/a", "date": datetime(2026, 1, 1, tzinfo=timezone.utc),
                       "summary": "", "content": ""}
        xml = render_rss([plus_ancien, plus_recent], ordre=True)
        self.assertLess(xml.index("Ancien"), xml.index("Récent"))   # l'ordre du classement est gardé
        xml_date = render_rss([plus_ancien, plus_recent])
        self.assertLess(xml_date.index("Récent"), xml_date.index("Ancien"))   # le flux général, lui, trie par date

    def test_fichier_ecrit_puis_retire(self):
        from datetime import datetime, timezone
        item = {"title": "Un", "source": "S", "link": "https://a.org/u", "date": datetime(2026, 11, 19, tzinfo=timezone.utc),
                "summary": "", "content": ""}
        self.c.ecrire_flux_plus_lus([(item, 3)])
        sortie = Path(self.tmp.name) / "plus-lus.xml"
        self.assertTrue(sortie.exists())
        self.assertIn("<title>", sortie.read_text(encoding="utf-8"))
        # Classement vide : l'instantané de la semaine reste servi ; sans instantané, le fichier est retiré
        self.c.ecrire_flux_plus_lus([])
        self.assertTrue(sortie.exists())
        self.c.PLUS_LUS_INSTANTANE.unlink()
        self.c.ecrire_flux_plus_lus([])
        self.assertFalse(sortie.exists())


class FluxFigeLeVendredi(unittest.TestCase):
    """Le flux des plus lus est figé du vendredi 8 h au vendredi 8 h suivant (heure de Paris)."""

    def setUp(self):
        import tempfile
        import kioske.construction as c
        self.c = c
        self.tmp = Path(tempfile.mkdtemp())
        self.origine = (c.BUILD, c.DATA, c.PLUS_LUS_INSTANTANE)
        c.BUILD = self.tmp / "build"
        c.DATA = self.tmp / "data"
        c.PLUS_LUS_INSTANTANE = c.DATA / "plus-lus-semaine.json"

    def tearDown(self):
        import shutil
        self.c.BUILD, self.c.DATA, self.c.PLUS_LUS_INSTANTANE = self.origine
        shutil.rmtree(self.tmp, ignore_errors=True)

    @staticmethod
    def article(titre):
        from datetime import datetime, timezone
        return {"title": titre, "source": "S", "link": f"https://a.org/{titre}", "date": datetime(2026, 11, 10, tzinfo=timezone.utc),
                "summary": "", "content": ""}

    def test_figee_jusquau_vendredi_suivant(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        P = ZoneInfo("Europe/Paris")
        self.c.ecrire_flux_plus_lus([(self.article("semaine-1"), 5)], datetime(2026, 11, 13, 9, 0, tzinfo=P))
        xml = (self.c.BUILD / "plus-lus.xml").read_text(encoding="utf-8")
        self.assertIn("semaine-1", xml)
        # Le classement a changé pendant la semaine : le flux ne bouge pas avant vendredi 8 h
        self.c.ecrire_flux_plus_lus([(self.article("semaine-2"), 9)], datetime(2026, 11, 19, 12, 0, tzinfo=P))
        xml = (self.c.BUILD / "plus-lus.xml").read_text(encoding="utf-8")
        self.assertIn("semaine-1", xml)
        self.assertNotIn("semaine-2", xml)
        # Vendredi 8 h passé : un nouvel instantané est pris
        self.c.ecrire_flux_plus_lus([(self.article("semaine-2"), 9)], datetime(2026, 11, 20, 8, 30, tzinfo=P))
        xml = (self.c.BUILD / "plus-lus.xml").read_text(encoding="utf-8")
        self.assertIn("semaine-2", xml)
        self.assertNotIn("semaine-1", xml)

    def test_sans_instantane_pas_de_fichier(self):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        self.c.ecrire_flux_plus_lus([], datetime(2026, 11, 19, 12, 0, tzinfo=ZoneInfo("Europe/Paris")))
        self.assertFalse((self.c.BUILD / "plus-lus.xml").exists())


class SourcesFrancaises(unittest.TestCase):
    """sources/francaises.txt : liste lue, et les sources françaises passent en premier dans les galeries."""

    def test_liste_lue_sans_commentaires(self):
        import tempfile
        from kioske.config import charger_sources_francaises
        with tempfile.TemporaryDirectory() as dossier:
            f = Path(dossier) / "f.txt"
            f.write_text("# commentaire\n\nPOLITIS\n  Les Jours  \n", encoding="utf-8")
            self.assertEqual(charger_sources_francaises(f), frozenset({"POLITIS", "Les Jours"}))
            self.assertEqual(charger_sources_francaises(Path(dossier) / "absent.txt"), frozenset())

    def test_priorite_avec_avance_de_date(self):
        from datetime import datetime, timezone
        from kioske import rendu
        from kioske.rendu import _ordre_avec_priorite
        d = lambda j: datetime(2026, 11, j, tzinfo=timezone.utc)
        # avance de 3 jours : une française du 17 vaut le 20 (devant un anglais du 19) ; celle du 10 vaut le 13 (derrière l'anglais du 18)
        items = [{"source": "Étranger", "date": d(19)}, {"source": "POLITIS", "date": d(17)},
                 {"source": "Autre", "date": d(18)}, {"source": "POLITIS", "date": d(10)}]
        with unittest.mock.patch.object(rendu, "SOURCES_FRANCAISES", frozenset({"POLITIS"})), \
             unittest.mock.patch.object(rendu, "PRIORITE_FRANCAIS_HEURES", 72):
            self.assertEqual(_ordre_avec_priorite(items), [1, 0, 2, 3])
        with unittest.mock.patch.object(rendu, "SOURCES_FRANCAISES", frozenset({"POLITIS"})), \
             unittest.mock.patch.object(rendu, "PRIORITE_FRANCAIS_HEURES", 0):
            self.assertEqual(_ordre_avec_priorite(items), [0, 2, 1, 3])   # sans avance : tri par date seul


class GaleriesDeLaSemaine(unittest.TestCase):
    """La grande galerie parcourt la semaine : premières cartes dans la page, liste complète retenue."""

    def test_liste_complete_et_premieres_cartes(self):
        from datetime import datetime, timedelta, timezone
        from kioske.rendu import render_galerie
        maintenant = datetime.now(timezone.utc)
        items = [{"link": f"https://a.org/{i}", "title": f"T{i}", "image": f"https://a.org/{i}.jpg", "source": f"S{i}",
                  "date": maintenant - timedelta(days=i % 9)} for i in range(30)]
        html = render_galerie(items, {})
        dans_la_semaine = sum(1 for i in range(30) if i % 9 <= 6)   # 7 jours pile : juste au-delà
        self.assertEqual(len(rendu._listes_galeries["principale"]), dans_la_semaine)
        self.assertEqual(html.count('class="galerie-carte-wrapper"'), CARTES_DANS_LA_PAGE)
        self.assertNotIn("data-visibles", html)


class Nouveautes(unittest.TestCase):
    """« Depuis ta visite » (rendu.donnees_nouveautes) : arrivées de la semaine (premier_vu ET publication dans les
    7 jours), de la plus récente à la plus ancienne, format compact avec le rang de la source."""

    def test_arrivees_de_la_semaine(self):
        from datetime import datetime, timedelta, timezone
        maintenant = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)

        def article(n, cle, jours_pub, heures_arrivee):
            return {"key": cle, "source": cle.upper(), "title": f"Titre {n}", "link": f"https://a.test/{n}",
                    "image": "", "date": maintenant - timedelta(days=jours_pub),
                    "premier_vu": maintenant - timedelta(hours=heures_arrivee)}
        items = [article(1, "s1", 1, 5), article(2, "s2", 2, 1), article(3, "s1", 10, 2),   # 3 : publié il y a 10 j
                 article(4, "s2", 1, 24 * 9), {**article(5, "s1", 1, 3), "premier_vu": None}]
        d = rendu.donnees_nouveautes(items, {}, maintenant)
        self.assertEqual([a[3] for a in d["articles"]], ["Titre 2", "Titre 1"])
        self.assertEqual(d["sources"], ["s2", "s1"])
        self.assertEqual([a[2] for a in d["articles"]], [0, 1])
        self.assertEqual(d["articles"][0][1], int((maintenant - timedelta(hours=1)).timestamp() // 60))
        self.assertTrue(d["articles"][0][5].startswith("/articles/"))

    def test_bundle_et_interrupteurs(self):
        self.assertIn("function afficherNouveautes", javascript.JS_BUNDLE)
        self.assertIn("function afficherCollection", javascript.JS_BUNDLE)
        theme = (Path(__file__).resolve().parent.parent / "static" / "theme.js").read_text(encoding="utf-8")
        for cle in ("kioske-nouveautes", "kioske-reprendre", "kioske-article-jour"):
            self.assertIn(cle, theme)
        self.assertNotIn("'kioske_visite'", theme)   # la date de visite est une donnée, pas un réglage


class LaSemaineDuKiosKe(unittest.TestCase):
    """kioske/semaine.py : semaine figée une seule fois (seulement avec un classement), n° 1 du jour noté, sources
    nouvelles, pages et flux."""

    def setUp(self):
        import tempfile
        from kioske import semaine
        self.s = semaine
        self.tmp = tempfile.TemporaryDirectory()
        racine = Path(self.tmp.name)
        self.anciens = (semaine.DOSSIER_SEMAINES, semaine.TOPS_DU_JOUR, semaine.SOURCES_CONNUES)
        semaine.DOSSIER_SEMAINES = racine / "semaines"
        semaine.TOPS_DU_JOUR = racine / "tops.json"
        semaine.SOURCES_CONNUES = racine / "sources.json"

    def tearDown(self):
        self.s.DOSSIER_SEMAINES, self.s.TOPS_DU_JOUR, self.s.SOURCES_CONNUES = self.anciens
        self.tmp.cleanup()

    def test_cle_et_titre(self):
        from datetime import datetime
        fin = datetime(2026, 11, 27, 8, tzinfo=self.s.PARIS)
        self.assertEqual(self.s.cle_semaine(fin), "2026-48")
        s = {"debut": datetime(2026, 11, 20, 8, tzinfo=self.s.PARIS).isoformat(), "fin": fin.isoformat()}
        self.assertEqual(self.s.titre_semaine(s), "La semaine du 20 novembre au 27 novembre 2026")

    def test_sources_nouvelles_et_premier_passage(self):
        from datetime import datetime, timedelta, timezone
        t0 = datetime(2026, 11, 20, 12, tzinfo=timezone.utc)
        self.s.noter_sources([{"key": "a", "source": "A"}], t0)
        self.s.noter_sources([{"key": "a", "source": "A"}, {"key": "b", "source": "B"}], t0 + timedelta(days=2))
        connues = json.loads(self.s.SOURCES_CONNUES.read_text(encoding="utf-8"))
        self.assertEqual(connues["a"]["vu"], "")   # déjà là au premier passage : jamais « nouvelle »
        self.assertTrue(connues["b"]["vu"].startswith("2026-11-22"))

    def test_figee_une_fois_et_seulement_avec_classement(self):
        from datetime import datetime, timedelta, timezone
        maintenant = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)
        item = {"key": "a", "source": "A", "title": "Un article", "link": "https://a.test/1"}
        self.assertIsNone(self.s.figer_semaine([], {}, {}, maintenant))
        self.assertFalse(self.s.DOSSIER_SEMAINES.exists())
        self.s.noter_top_du_jour([rendu.article_id(item["link"])], [item], {}, {}, maintenant - timedelta(days=3))
        self.assertEqual(self.s.figer_semaine([(item, 4)], {"a": "Presse"}, {}, maintenant), "2026-48")
        self.assertIsNone(self.s.figer_semaine([(item, 9)], {"a": "Presse"}, {}, maintenant))   # pas réécrite
        (cle, donnees), = self.s.semaines()
        self.assertEqual(cle, "2026-48")
        self.assertEqual(donnees["top"][0]["categorie"], "Presse")
        self.assertEqual(donnees["mythiques"][0]["titre"], "Un article")
        corps = self.s.corps_semaine(donnees, cle)
        self.assertIn("Les articles du jour", corps)
        self.assertIn('href="https://a.test/1"', corps)   # page du KiosKe absente : lien d'origine
        flux = self.s.flux_des_semaines()
        self.assertEqual(flux[0]["link"], "https://kioske.fr/menu/semaine/2026-48/")

    def test_libelles_des_types(self):
        from kioske.mythiques import libelles_types
        libelles = libelles_types([{"nom": "trans", "libelle": "Trans"}, {"nom": "abc"}])
        self.assertEqual(libelles, {"trans": "Trans", "abc": "Abc", "": libelles[""]})
        self.assertTrue(libelles[""])

    def test_flux_dans_la_liste_blanche(self):
        racine = Path(__file__).resolve().parent.parent
        for nom in ("deploy/kioske-nginx.conf", "deploy/deployer_nginx.sh"):
            conf = (racine / nom).read_text(encoding="utf-8")
            for fichier in ("rss-semaine\\.xml", "rss-editos\\.xml", "nouveautes\\.json"):
                self.assertIn(fichier, conf, nom)


class FeuilleDuModeSobre(unittest.TestCase):
    """theme.js demande /style_sobre.css quand le mode sobre est activé : le build doit l'écrire, même dans un
    build/ vide (la feuille avait disparu des sources, seule une vieille copie de build/ la servait encore)."""

    def test_ecrite_dans_un_build_vide(self):
        import tempfile
        from kioske import construction
        theme_js = (Path(__file__).resolve().parent.parent / "static" / "theme.js").read_text(encoding="utf-8")
        self.assertIn(f"'/{construction.FEUILLE_SOBRE}'", theme_js)
        with tempfile.TemporaryDirectory() as dossier, \
                unittest.mock.patch.object(construction, "BUILD", Path(dossier)):
            construction.copier_css_themes()
            feuille = (Path(dossier) / construction.FEUILLE_SOBRE).read_text(encoding="utf-8")
        self.assertIn('html[data-sobre="oui"]', feuille)


class ThemesNeonCommuns(unittest.TestCase):
    """Les thèmes néon importent leur partie commune (kioske/style_neon_commun.css) : le build doit remplacer
    l'@import par son contenu, sinon le navigateur demanderait une feuille absente de build/ (404, fail2ban)."""

    def test_import_remplace(self):
        from kioske.themes import MOTIF_IMPORT_LOCAL, lire_css_theme
        racine = Path(__file__).resolve().parent.parent
        commune = (racine / "kioske" / "style_neon_commun.css").read_text(encoding="utf-8")
        for nom in ("trans", "neon_bi", "palestine", "lgbtqia"):
            source = (racine / "kioske" / f"style_{nom}.css").read_text(encoding="utf-8")
            self.assertRegex(source, MOTIF_IMPORT_LOCAL, nom)
            assemblee = lire_css_theme(f"style_{nom}.css")
            self.assertNotRegex(assemblee, MOTIF_IMPORT_LOCAL, nom)
            self.assertIn(commune.rstrip("\n"), assemblee, nom)
            # La partie commune passe avant les couleurs du thème (ordre d'une feuille importée)
            self.assertLess(assemblee.index(commune.rstrip("\n")), assemblee.index("--neon-coeur:"), nom)

    def test_feuille_importee_absente(self):
        from kioske import themes
        with unittest.mock.patch.object(Path, "read_text", return_value='@import url("absente.css");\n'):
            with self.assertRaises(SystemExit):
                themes.lire_css_theme("style_essai.css")


class BarreDuHaut(unittest.TestCase):
    """Barre du haut (2026-11-30) : RSS, Mastodon, Discord au bout de la première ligne (hors .navbar-droite),
    bouton maison vers l'accueil, de la famille des boutons ♡ et cloche (.btn-settings). Depuis le 2026-12-01, la
    maison est le premier des boutons (.navbar-controls, barre d'onglets du téléphone) ; au-dessus de 600 px, le CSS la
    place devant la recherche (order: -1, .navbar-controls en display: contents)."""

    def test_maison_et_icones(self):
        racine = Path(__file__).resolve().parent.parent
        barre = (racine / "kioske" / "gabarits" / "partiels" / "barre_haut.html").read_text(encoding="utf-8")
        reseaux = re.search(r'<div class="navbar-reseaux">(.*?)</div>', barre, re.S).group(1)
        for classe in ("navbar-rss", "navbar-mastodon", "navbar-discord"):
            self.assertIn(f'class="{classe}"', reseaux)
        droite = barre[barre.index('<div class="navbar-droite">'):]
        self.assertNotIn("navbar-rss", droite)
        maison = re.search(r'<a class="btn-settings btn-accueil" href="([^"]+)"[^>]*aria-label="[^"]+"', droite)
        self.assertIsNotNone(maison)
        self.assertEqual(maison.group(1), "/site/")
        boutons = droite[droite.index('<div class="navbar-controls">'):]
        self.assertLess(boutons.index("btn-accueil"), boutons.index("btn-favs"))
        css = (racine / "kioske" / "style_default.css").read_text(encoding="utf-8")
        grand_ecran = re.search(r"@media \(min-width: 601px\) \{(.*?)\n\}", css, re.S).group(1)
        self.assertIn(".navbar-controls { display: contents; }", grand_ecran)
        self.assertIn(".navbar-pages { order: -1; }", grand_ecran)


class DroitsDesContenus(unittest.TestCase):
    """Texte complet et photo des cartes seulement pour les sources de [sources_autorisees] (kioske/droits.py) :
    sinon un court extrait et une carte sans photo (docs/analyse-juridique.md)."""

    AUTORISEES = {"linuxfr.org": "licence CC BY-SA 4.0"}
    LONG = "Texte complet de l'article. " * 200

    def article(self, lien):
        return {"title": "T", "source": "S", "link": lien, "date": None, "image": "", "summary": "Résumé court", "content": self.LONG}

    def test_domaine_et_sous_domaines(self):
        from kioske.droits import mention_autorisation
        self.assertEqual(mention_autorisation("https://linuxfr.org/news/x", self.AUTORISEES), "licence CC BY-SA 4.0")
        self.assertIsNotNone(mention_autorisation("https://www.linuxfr.org/x", self.AUTORISEES))
        self.assertIsNone(mention_autorisation("https://faux-linuxfr.org/x", self.AUTORISEES))   # pas une fin de texte
        self.assertIsNone(mention_autorisation("https://linuxfr.org.pirate.net/x", self.AUTORISEES))
        self.assertIsNone(mention_autorisation("", self.AUTORISEES))

    def test_texte_publiable(self):
        from kioske.droits import texte_publiable
        self.assertEqual(texte_publiable(self.article("https://media.fr/a"), self.AUTORISEES), "Résumé court")
        self.assertEqual(texte_publiable(self.article("https://linuxfr.org/a"), self.AUTORISEES), self.LONG)

    def test_page_d_article_sans_texte_complet(self):
        from kioske.rendu_statique import render_article_page
        with unittest.mock.patch("kioske.droits.SOURCES_AUTORISEES", self.AUTORISEES):
            page = render_article_page(self.article("https://media.fr/a"), {})
            self.assertNotIn("Texte complet de l", page)
            self.assertIn("Résumé court", page)
            self.assertNotIn("article-licence", page)
            libre = render_article_page(self.article("https://linuxfr.org/a"), {})
            self.assertIn("Texte complet de l", libre)
            self.assertIn("Texte repris : licence CC BY-SA 4.0", libre)

    def test_flux_rss_sans_texte_complet(self):
        from kioske.rss import render_rss
        with unittest.mock.patch("kioske.droits.SOURCES_AUTORISEES", self.AUTORISEES):
            xml = render_rss([self.article("https://media.fr/a")])
            self.assertNotIn("Texte complet de l", xml)
            self.assertIn("Résumé court", xml)
            self.assertIn("Texte complet de l", render_rss([self.article("https://linuxfr.org/a")]))

    def test_carte_sans_photo(self):
        import tempfile
        import kioske.previews as previews
        recues = []
        origine = previews.preview_local
        previews.preview_local = lambda lien, image, *a, **k: recues.append((lien, image)) or ""
        try:
            with unittest.mock.patch("kioske.droits.SOURCES_AUTORISEES", self.AUTORISEES):
                previews.generer_previews([self.article("https://media.fr/a"), self.article("https://linuxfr.org/b")],
                                          {"https://media.fr/a": "https://media.fr/photo.jpg",
                                           "https://linuxfr.org/b": "https://linuxfr.org/photo.jpg"})
        finally:
            previews.preview_local = origine
        self.assertIn(("https://media.fr/a", None), recues)
        self.assertIn(("https://linuxfr.org/b", "https://linuxfr.org/photo.jpg"), recues)

    def test_kioske_cfg(self):
        from kioske.droits import lire_sources_autorisees
        self.assertIn("linuxfr.org", lire_sources_autorisees())


class LiensAide(unittest.TestCase):
    """Page « Comment ça marche ? » (menu/Fonctionnement.md) : facile à trouver (pied de page, premier du Menu,
    hors ligne) et liens d'aide vers ses sections. Une ancre vient d'un titre « ## » : renommer ce titre casse
    tous les liens qui y mènent, sans erreur visible ; ce test la signale."""

    RACINE = Path(__file__).resolve().parent.parent
    PAGE = "/menu/fonctionnement/"

    def ancres_de_la_page(self):
        """Identifiants des titres « ## » de la page, tels que le build les écrit."""
        from kioske.menu import _entree
        entree = _entree(self.RACINE / "menu" / "Fonctionnement.md", [], "fonctionnement", self.RACINE / "menu")
        return set(re.findall(r'<h2 id="([^"]+)"', entree["html"])), entree

    def test_toutes_les_ancres_existent(self):
        ancres, _ = self.ancres_de_la_page()
        demandees = set()
        for fichier in (self.RACINE / "kioske" / "js").glob("*.js"):
            demandees |= {(fichier.name, a) for a in re.findall(r"lienAide\('([^']+)'", fichier.read_text(encoding="utf-8"))}
        for fichier in [*(self.RACINE / "menu").rglob("*.md"), *(self.RACINE / "kioske" / "gabarits").rglob("*.html")]:
            texte = fichier.read_text(encoding="utf-8")
            demandees |= {(fichier.name, a) for a in re.findall(re.escape(self.PAGE) + r"#([a-z0-9-]+)", texte)}
        self.assertGreaterEqual(len(demandees), 8)
        for fichier, ancre in demandees:
            self.assertIn(ancre, ancres, f"{fichier} : ancre #{ancre} absente de Fonctionnement.md")

    def test_sommaire_de_la_page(self):
        ancres, entree = self.ancres_de_la_page()
        sommaire = entree["sommaire_page"]
        self.assertIn('aria-labelledby="titre-sur-page"', sommaire)
        self.assertEqual(set(re.findall(r'href="#([^"]+)"', sommaire)), ancres)
        self.assertIn("Ce qu'est KiosKe", sommaire.replace("&#x27;", "'").replace("&#39;", "'"))

    def test_sommaire_seulement_sur_demande(self):
        from kioske.menu import _sommaire_de_page
        self.assertEqual(_sommaire_de_page('<h2 id="a">Seul</h2>'), "")   # un seul titre : rien à parcourir
        html = _sommaire_de_page('<h2 id="a">A &amp; <strong>B</strong></h2><h2 id="c">C</h2>')
        self.assertIn('<a href="#a">A &amp; B</a>', html)   # balises retirées, « & » pas échappé deux fois

    def test_trouvable(self):
        pied = (self.RACINE / "kioske" / "gabarits" / "partiels" / "pied_page.html").read_text(encoding="utf-8")
        self.assertIn(f'href="{self.PAGE}"', pied)
        from kioske.menu import charger_arbre
        self.assertEqual(charger_arbre(self.RACINE / "menu")[0]["slug"], "fonctionnement")   # premier du Menu
        sw = (self.RACINE / "static" / "sw.js").read_text(encoding="utf-8")
        self.assertIn(f"'{self.PAGE}'", sw)   # lisible hors ligne
        self.assertIn("function lienAide", javascript.JS_BUNDLE)
