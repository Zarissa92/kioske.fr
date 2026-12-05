"""Aperçu d'un édito : la page telle que le build l'écrira, ouverte dans le navigateur par défaut.

Le rendu passe par kioske/menu.py (mêmes extensions Markdown, sous-listes, espaces, images en figure, liens
externes) et par le gabarit des pages du Menu, avec les feuilles de style du site. Comme la page est ouverte
en fichier local, les adresses absolues du site sont redirigées vers le projet : polices et theme.js dans
static/, feuille commune remise dans la page, images relatives dans menu/Éditos/. Le JavaScript du site (construit dans build/) n'est pas chargé.

Si kioske ne s'importe pas (kioske.cfg illisible…), l'aperçu se rabat sur un rendu Markdown simple.
"""
from __future__ import annotations

import html as html_mod
import re
import tempfile
from pathlib import Path

from outils import edito_editeur as ee

RACINE = ee.RACINE
STATIC = RACINE / "static"
FICHIER_APERCU = Path(tempfile.gettempdir()) / "kioske-apercu" / "apercu-edito.html"


def _rendu_site(edito: ee.Edito, dossier: Path) -> str:
    from kioske import menu
    base = dossier.resolve().as_uri() + "/"
    html = menu._ameliorer(menu._choix_theme(menu._html_du_markdown(edito.corps)), base)
    slug = edito.chemin.stem if edito.chemin else "apercu"
    entree = {"titre": edito.titre or slug, "slug": slug, "chemin": f"editos/{slug}",
              "description": edito.description, "date": None, "ordre": None, "html": html}
    categorie = {"titre": dossier.name, "slug": "editos", "description": "", "ordre": None,
                 "entrees": [entree], "sous": []}
    page = menu.page_document([categorie], categorie, None, entree, 0, 0)
    statique = STATIC.resolve().as_uri()
    from kioske.themes import BALISE_FEUILLE, CSS_SITE, NOM_SCRIPT_THEME
    # Feuille commune et script des thèmes : servis par le site sous un nom à empreinte (/css/, /js/), absents
    # en fichier local. La feuille est remise dans la page (avant le remplacement des polices, qu'elle appelle) ;
    # le script des thèmes est pris dans static/, avant que la ligne suivante retire les autres scripts de /js/.
    page = page.replace(BALISE_FEUILLE, f"<style>\n{CSS_SITE}</style>")
    page = page.replace(f'src="/js/{NOM_SCRIPT_THEME}"', f'src="{statique}/theme.js"')
    page = re.sub(r'<script src="/js/[^"]*"[^>]*></script>', "", page)        # JS du build : absent ici
    page = page.replace('url("/fonts/', f'url("{statique}/fonts/').replace("url(/fonts/", f"url({statique}/fonts/")
    page = re.sub(r'(src|href)="/(theme\.js|favicon\.svg|manifest\.json)"', rf'\1="{statique}/\2"', page)
    return page


def _rendu_simple(edito: ee.Edito, dossier: Path, raison: str) -> str:
    import markdown
    base = dossier.resolve().as_uri() + "/"
    corps = markdown.markdown(edito.corps, extensions=["extra", "sane_lists", "nl2br", "toc"])
    return (f'<!doctype html><html lang="fr"><head><meta charset="utf-8"><base href="{base}">'
            f"<title>{html_mod.escape(edito.titre)}</title><style>body{{max-width:46rem;margin:2rem auto;"
            "font-family:sans-serif;line-height:1.6;padding:0 1rem}img{max-width:100%}"
            "table{border-collapse:collapse}td,th{border:1px solid #888;padding:.3rem .6rem}</style></head><body>"
            f'<p style="color:#a00">Rendu simplifié (rendu du site indisponible : {html_mod.escape(raison)})</p>'
            f"<h1>{html_mod.escape(edito.titre)}</h1><p><em>{html_mod.escape(edito.description)}</em></p>"
            f"{corps}</body></html>")


def page(edito: ee.Edito, dossier: Path = ee.DOSSIER_EDITOS) -> str:
    try:
        return _rendu_site(edito, dossier)
    except (Exception, SystemExit) as erreur:     # kioske.config s'arrête (SystemExit) si kioske.cfg est faux
        return _rendu_simple(edito, dossier, str(erreur) or type(erreur).__name__)


def ecrire(edito: ee.Edito, dossier: Path = ee.DOSSIER_EDITOS, cible: Path = FICHIER_APERCU) -> Path:
    """Écrit la page d'aperçu (dossier temporaire du système, hors du projet) et renvoie son chemin."""
    cible.parent.mkdir(parents=True, exist_ok=True)
    cible.write_text(page(edito, dossier), encoding="utf-8")
    return cible
