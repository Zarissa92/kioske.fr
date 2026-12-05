"""Publication : construit le site puis copie build/ dans la racine servie par nginx (sur le serveur).

build/ contient tout le site et rien d'autre : la page, les flux RSS, les images, les fichiers
statiques. Le code, les données et les fichiers de sources ne sont jamais publiés.

Usage (voir bin/publier_public.py) :
    publier_public.py                 # construit puis copie
    publier_public.py --sans-build    # copie seulement ce qui est déjà dans build/
    publier_public.py --simple        # construit sans réseau (build_site.py --simple), puis copie
    publier_public.py --public DOSSIER  # autre dossier de sortie (défaut : RACINE_WEB, sinon /srv/kioske.fr)
"""
from __future__ import annotations

import argparse
import re
from datetime import datetime, timezone
from pathlib import Path

from .config import BUILD, DOSSIER_IMAGES, DOSSIER_KIOSQUE, NOM_PAGE, RACINE_WEB
from .construction import analyser_arguments, construire, copier_si_change
from .javascript import NOM_BUNDLE
from .themes import NOM_FEUILLE, NOM_SCRIPT_THEME
from .verrou import verrou

# Sans ces fichiers, rien n'est publié.
OBLIGATOIRES = [NOM_PAGE, f"{DOSSIER_KIOSQUE}/{NOM_PAGE}", "donnees-accueil.json", "galeries.json", "favicon.svg", "preview.png", "apple-touch-icon.png", "rss.xml", "fonts/russo-one.woff2", "fonts/inter.woff2",
               "menu/index.html", "code-de-conduite.html",
               f"js/{NOM_BUNDLE}",   # sans bundle, les pages n'ont aucun JavaScript (plus de script en ligne)
               f"js/{NOM_SCRIPT_THEME}", f"css/{NOM_FEUILLE}"]   # sans eux, les pages n'ont ni thème ni style
# Dossiers entièrement générés : un fichier qui n'est plus dans build/ est retiré de la racine web.
# js/ et css/ : les anciens fichiers à empreinte (kioske.<empreinte>.js, theme.<empreinte>.js, kioske.<empreinte>.css,
# et leur .gz) sont retirés, sauf les BUNDLES_GARDES plus récents de chaque famille (voir plus bas).
DOSSIERS_VERSIONNES = ["js", "css"]
DOSSIERS_PURGES = [DOSSIER_IMAGES, *DOSSIERS_VERSIONNES]
# Anciennes versions gardées dans la racine web après un changement : une page HTML encore en cache chez un
# visiteur, un robot ou un relais au moment de la mise en ligne appelle l'ancien fichier. Sans lui, elle reste
# sans JavaScript ou sans style (404). Ces fichiers ne changent qu'avec le code (pas à chaque build du timer) :
# deux par famille suffisent.
BUNDLES_GARDES = 2
# Empreinte dans un nom de fichier (chiffres hexadécimaux entre deux points) : la retirer donne la famille
# (kioske.*.js, kioske.*.js.gz, theme.*.js, kioske.*.css…), dont les versions sont comptées ensemble.
MOTIF_EMPREINTE = re.compile(r"\.[0-9a-f]+\.")


def anciens_a_retirer(dossier: Path, attendus: set[str], gardes: int = 0) -> list[Path]:
    """Fichiers de dossier absents de build/. Les « gardes » plus récents (date de modification) de chaque famille
    (même nom à l'empreinte près) restent servis : un bundle neuf ne pousse pas dehors l'ancienne feuille de style."""
    anciens = sorted((f for f in dossier.glob("*") if f.is_file() and f.name not in attendus),
                     key=lambda f: f.stat().st_mtime, reverse=True)
    vus: dict[str, int] = {}
    retires = []
    for fichier in anciens:
        famille = MOTIF_EMPREINTE.sub(".*.", fichier.name)
        vus[famille] = vus.get(famille, 0) + 1
        if vus[famille] > gardes:
            retires.append(fichier)
    return retires


def publier(public: Path) -> None:
    page = BUILD / NOM_PAGE
    for nom in OBLIGATOIRES:
        if not (BUILD / nom).exists():
            raise SystemExit(f"Fichier absent, rien publié : build/{nom} (lance d'abord un build complet)")

    fichiers = [f for f in sorted(BUILD.rglob("*")) if f.is_file() and f.suffix != ".tmp"]
    copies = 0
    for source in fichiers:
        cible = public / source.relative_to(BUILD)
        if copier_si_change(source, cible):
            copies += 1
            print(f"[copie] build/{source.relative_to(BUILD)} -> {cible}", flush=True)

    retires = 0
    for dossier in DOSSIERS_PURGES:
        attendus = {f.name for f in (BUILD / dossier).glob("*")}
        for ancien in anciens_a_retirer(public / dossier, attendus, BUNDLES_GARDES if dossier in DOSSIERS_VERSIONNES else 0):
            ancien.unlink()
            retires += 1
    print(f"OK : site publié dans {public} ({copies} fichier(s) copié(s), "
          f"{len(fichiers) - copies} déjà à jour, {retires} retiré(s))", flush=True)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sans-build", action="store_true", help="ne pas reconstruire : publier build/ tel quel")
    parser.add_argument("--simple", action="store_true", help="reconstruire sans réseau avant de publier")
    parser.add_argument("--public", type=Path, default=RACINE_WEB,
                        help=f"dossier de sortie (défaut : {RACINE_WEB})")
    args = parser.parse_args(argv)

    debut = datetime.now(timezone.utc)
    with verrou():  # le build et la copie forment un tout : pas de build concurrent entre les deux
        if not args.sans_build:
            construire(analyser_arguments(["--simple"] if args.simple else []))
        publier(args.public)
    fin = datetime.now(timezone.utc)
    duree = fin - debut
    print("="*60)
    print(f"Heure de fin : {fin.strftime('%d/%m/%Y %H:%M:%S')}")
    print(f"Durée totale : {duree.total_seconds():.1f}s")
    print("="*60 + "\n")
