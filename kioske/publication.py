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
from datetime import datetime, timezone
from pathlib import Path

from .config import BUILD, DOSSIER_IMAGES, DOSSIER_KIOSQUE, NOM_PAGE, RACINE_WEB
from .construction import analyser_arguments, construire, copier_si_change
from .javascript import NOM_BUNDLE
from .verrou import verrou

# Sans ces fichiers, rien n'est publié.
OBLIGATOIRES = [NOM_PAGE, f"{DOSSIER_KIOSQUE}/{NOM_PAGE}", "donnees-accueil.json", "favicon.svg", "preview.png", "apple-touch-icon.png", "rss.xml", "fonts/russo-one.woff2", "fonts/inter.woff2",
               "menu/index.html", "code-de-conduite.html",
               f"js/{NOM_BUNDLE}"]   # sans bundle, les pages n'ont aucun JavaScript (plus de script en ligne)
# Dossiers entièrement générés : un fichier qui n'est plus dans build/ est retiré de la racine web.
# js/ : les anciens bundles (kioske.<empreinte>.js) sont retirés, sauf les BUNDLES_GARDES plus récents (voir plus bas).
DOSSIERS_PURGES = [DOSSIER_IMAGES, "js"]
# Anciens bundles gardés dans la racine web après un changement de JavaScript : une page HTML encore en cache chez
# un visiteur, un robot ou un relais au moment de la mise en ligne appelle l'ancien bundle. Sans lui, elle reste
# sans JavaScript (404). Le bundle ne change qu'avec le JavaScript (pas à chaque build du timer) : deux suffisent.
BUNDLES_GARDES = 2


def anciens_a_retirer(dossier: Path, attendus: set[str], gardes: int = 0) -> list[Path]:
    """Fichiers de dossier absents de build/. Les « gardes » plus récents (date de modification) restent servis."""
    anciens = sorted((f for f in dossier.glob("*") if f.is_file() and f.name not in attendus),
                     key=lambda f: f.stat().st_mtime, reverse=True)
    return anciens[gardes:]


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
        for ancien in anciens_a_retirer(public / dossier, attendus, BUNDLES_GARDES if dossier == "js" else 0):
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
