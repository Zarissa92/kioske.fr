#!/usr/bin/env python3
"""Fabrique docs/kioske-documentation.pdf à partir de docs/documentation/ (outil local, jamais envoyé au serveur).

    venv_blog/bin/python outils/documentation_pdf.py            # écrit docs/kioske-documentation.pdf
    venv_blog/bin/python outils/documentation_pdf.py --html D   # écrit aussi la page HTML et les schémas dans D

Source : docs/documentation/documentation.md (Markdown, tableaux), docs/documentation/style.css (mise en page A4),
docs/documentation/figures/*.dot (schémas Graphviz). Le schéma des imports entre modules (figure « imports ») n'a
pas de fichier : il est tiré du code de kioske/ à chaque fois, il ne peut donc pas vieillir.

Repères remplacés dans le Markdown : {{date}} (date du jour), {{nb_modules}}, {{nb_js}}, {{nb_tests_js}},
{{nb_tests_python}}, {{nb_documents_menu}} (comptés dans le dépôt). Une figure s'écrit
![Figure n. Légende](figures/nom.dot) ; le sommaire est fait à partir des titres de niveau 2.

Outils demandés : la bibliothèque markdown (venv du projet), et sur le système les commandes dot (Graphviz) et
weasyprint. Rien n'est chargé depuis le réseau : le PDF ne contient que des fichiers locaux.
"""
from __future__ import annotations

import argparse
import ast
import datetime
import html
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import markdown

RACINE = Path(__file__).resolve().parent.parent
SOURCE = RACINE / "docs" / "documentation"
SORTIE = RACINE / "docs" / "kioske-documentation.pdf"
TITRE = "KiosKe.fr : documentation technique"

# Bibliothèques externes montrées sur le schéma des imports (nom du module importé → nom affiché)
EXTERNES = {"feedparser": "feedparser", "yt_dlp": "yt-dlp", "PIL": "Pillow", "markdown": "markdown"}
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
        "novembre", "décembre"]


def date_longue(jour: datetime.date) -> str:
    return f"{jour.day} {MOIS[jour.month - 1]} {jour.year}"


def valeurs_du_depot(racine: Path = RACINE, jour: datetime.date | None = None) -> dict[str, str]:
    """Chiffres comptés dans le dépôt, pour que le document ne vieillisse pas."""
    tests = racine / "tests"
    tests_python = sum(len(re.findall(r"^\s+def test_", f.read_text(encoding="utf-8"), re.M))
                       for f in tests.glob("test_*.py"))
    return {
        "date": date_longue(jour or datetime.date.today()),
        "nb_modules": str(len([f for f in (racine / "kioske").glob("*.py") if f.name != "__init__.py"])),
        "nb_js": str(len(list((racine / "kioske" / "js").glob("*.js")))),
        "nb_tests_js": str(len(list(tests.glob("test_*.js")))),
        "nb_tests_python": str(tests_python),
        "nb_documents_menu": str(len(list((racine / "menu").glob("*.md")))),
    }


def remplacer_valeurs(texte: str, valeurs: dict[str, str]) -> str:
    """Remplace les {{repère}}. Un repère inconnu arrête la fabrication : le PDF ne montre jamais « {{…}} »."""
    def un(m: re.Match) -> str:
        if m.group(1) not in valeurs:
            raise SystemExit(f"repère inconnu dans la source : {{{{{m.group(1)}}}}}")
        return valeurs[m.group(1)]
    return re.sub(r"\{\{(\w+)\}\}", un, texte)


def imports_des_modules(dossier: Path = RACINE / "kioske") -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    """({module: modules du paquet qu'il importe}, {module: bibliothèques externes qu'il importe})."""
    modules = {f.stem for f in dossier.glob("*.py") if f.stem != "__init__"}
    internes, externes = {}, {}
    for nom in sorted(modules):
        arbre = ast.parse((dossier / f"{nom}.py").read_text(encoding="utf-8"))
        internes[nom], externes[nom] = set(), set()
        for noeud in ast.walk(arbre):
            if isinstance(noeud, ast.ImportFrom) and noeud.level == 1:
                if noeud.module:
                    internes[nom].add(noeud.module.split(".")[0])
                else:
                    internes[nom].update(a.name for a in noeud.names)
            elif isinstance(noeud, (ast.Import, ast.ImportFrom)):
                noms = [a.name for a in noeud.names] if isinstance(noeud, ast.Import) else [noeud.module or ""]
                externes[nom].update(EXTERNES[n.split(".")[0]] for n in noms if n.split(".")[0] in EXTERNES)
        internes[nom] &= modules - {nom}
    return internes, externes


def dot_des_imports(dossier: Path = RACINE / "kioske") -> str:
    """Source Graphviz du schéma des imports, tirée du code."""
    internes, externes = imports_des_modules(dossier)
    lignes = [
        "digraph imports {",
        '  graph [rankdir=TB, fontname="Inter", fontsize=11, nodesep=0.25, ranksep=0.45, compound=true];',
        '  node [shape=box, style="rounded,filled", fillcolor="#f3f0f7", color="#5b4b73", fontname="Inter", fontsize=10];',
        '  edge [color="#7a6a92", arrowsize=0.6];',
        '  subgraph cluster_bin { label="Points d\'entrée"; style="rounded"; color="#999999";',
        '    build_site [label="bin/build_site.py", fillcolor="#e3eefc"];',
        '    publier [label="bin/publier_public.py", fillcolor="#e3eefc"]; }',
        '  subgraph cluster_kioske { label="Paquet kioske/"; style="rounded"; color="#999999";',
    ]
    lignes += [f'    "{m}";' for m in sorted(internes)]
    lignes.append("  }")
    libs = sorted({lib for v in externes.values() for lib in v})
    lignes.append('  subgraph cluster_ext { label="Bibliothèques externes (requirements.txt)"; style="rounded"; color="#999999";')
    lignes += [f'    "{lib}" [fillcolor="#fff3b0", color="#b38f00"];' for lib in libs]
    lignes.append("  }")
    lignes += ['  build_site -> construction;', '  publier -> publication;']
    for m, cibles in sorted(internes.items()):
        lignes += [f'  "{m}" -> "{c}";' for c in sorted(cibles)]
    for m, libs_m in sorted(externes.items()):
        lignes += [f'  "{m}" -> "{lib}" [style=dashed, color="#b38f00"];' for lib in sorted(libs_m)]
    lignes.append("}")
    return "\n".join(lignes) + "\n"


def dessiner(source_dot: str, cible: Path) -> None:
    """Schéma Graphviz en SVG (commande dot du système)."""
    resultat = subprocess.run(["dot", "-Tsvg", "-o", str(cible)], input=source_dot, text=True,
                              capture_output=True)
    if resultat.returncode != 0:
        raise SystemExit(f"dot a échoué pour {cible.name} : {resultat.stderr.strip()}")


def sommaire(corps: str) -> str:
    """Liste des titres de niveau 2 (chapitres), avec leur ancre."""
    titres = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', corps)
    elements = "".join(f'<li><a href="#{ancre}">{titre}</a></li>' for ancre, titre in titres)
    return f'<nav class="sommaire"><h2 class="hors-sommaire">Sommaire</h2><ol>{elements}</ol></nav>'


def page_html(texte_md: str, dossier_figures: Path, valeurs: dict[str, str]) -> str:
    """Page HTML complète : couverture (premier bloc avant le premier titre de niveau 2), sommaire, chapitres."""
    texte_md = remplacer_valeurs(texte_md, valeurs)

    # Figures : ![Figure n. Légende](figures/nom.dot) → SVG dessiné dans le dossier de travail
    def figure(m: re.Match) -> str:
        legende, chemin = m.group(1), m.group(2)
        nom = Path(chemin).stem
        if nom == "imports":
            source = dot_des_imports()
        else:
            fichier = SOURCE / chemin
            if not fichier.is_file():
                raise SystemExit(f"figure introuvable : {chemin}")
            source = fichier.read_text(encoding="utf-8")
        dessiner(source, dossier_figures / f"{nom}.svg")
        return (f'\n<figure><img src="{nom}.svg" alt="{html.escape(legende)}">'
                f'<figcaption>{html.escape(legende)}</figcaption></figure>\n')
    texte_md = re.sub(r"!\[([^\]]*)\]\(([^)]+\.dot)\)", figure, texte_md)

    convertisseur = markdown.Markdown(extensions=["tables", "fenced_code", "toc", "md_in_html", "sane_lists"],
                                      extension_configs={"toc": {"slugify": lambda t, s: re.sub(r"[^\w]+", "-", t.lower()).strip("-")}})
    corps = convertisseur.convert(texte_md)
    couverture, _, chapitres = corps.partition("<h2 ")
    chapitres = "<h2 " + chapitres if chapitres else ""
    # Polices du site (static/fonts/), en fichiers locaux : rien n'est demandé au réseau
    polices = RACINE / "static" / "fonts"
    style = (f'@font-face {{ font-family: "Inter"; src: url("{(polices / "inter.woff2").as_uri()}"); font-weight: 100 900; }}\n'
             f'@font-face {{ font-family: "Russo One"; src: url("{(polices / "russo-one.woff2").as_uri()}"); }}\n'
             + (SOURCE / "style.css").read_text(encoding="utf-8"))
    return (f'<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><title>{TITRE}</title>'
            f'<style>{style}</style></head><body>'
            f'<section class="couverture">{couverture}</section>{sommaire(chapitres)}{chapitres}</body></html>\n')


def fabriquer(sortie: Path = SORTIE, dossier_html: Path | None = None) -> Path:
    for commande in ("dot", "weasyprint"):
        if not shutil.which(commande):
            raise SystemExit(f"commande « {commande} » introuvable (Graphviz et WeasyPrint sont demandés)")
    with tempfile.TemporaryDirectory(prefix="kioske-doc-") as travail:
        travail = Path(dossier_html) if dossier_html else Path(travail)
        travail.mkdir(parents=True, exist_ok=True)
        page = page_html((SOURCE / "documentation.md").read_text(encoding="utf-8"), travail, valeurs_du_depot())
        fichier_html = travail / "documentation.html"
        fichier_html.write_text(page, encoding="utf-8")
        temporaire = sortie.with_suffix(".pdf.tmp")
        resultat = subprocess.run(["weasyprint", str(fichier_html), str(temporaire)], capture_output=True, text=True)
        if resultat.returncode != 0:
            raise SystemExit(f"weasyprint a échoué : {resultat.stderr.strip()}")
        temporaire.replace(sortie)
    return sortie


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--html", metavar="DOSSIER", help="garder la page HTML et les schémas dans ce dossier")
    parser.add_argument("--sortie", default=str(SORTIE), help="fichier PDF à écrire")
    args = parser.parse_args()
    chemin = fabriquer(Path(args.sortie), Path(args.html) if args.html else None)
    print(f"PDF écrit : {chemin}")


if __name__ == "__main__":
    sys.exit(main())
