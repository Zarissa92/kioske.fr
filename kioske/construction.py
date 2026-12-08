"""Construction du site dans build/ : page d'accueil, flux RSS, images, fichiers statiques.

Usage (voir bin/build_site.py) :
    build_site.py                 # build complet : flux, Twitch, aperçus, images, page, flux RSS
    build_site.py --simple        # page seule, sans réseau : articles de la base, caches existants
    build_site.py --no-twitch     # sans les chaînes Twitch
    build_site.py --no-previews   # sans visiter les pages (rapide)
    build_site.py --no-cache      # ignore les caches (aperçus et Twitch)

Deux principes guident tout le fichier :
- Écritures atomiques (ecrire_fichier : fichier temporaire, puis renommage) : nginx sert build/ pendant le build, un visiteur
  ne doit jamais recevoir une page ou un JSON à moitié écrit.
- Écrire seulement ce qui change : la date d'un fichier sert au sitemap (<lastmod>) et au cache des
  navigateurs ; réécrire un fichier identique ferait croire à un changement.
"""
from __future__ import annotations

import argparse
import filecmp
import gzip
import hashlib
import json
import re
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from . import apercus
from . import semaine
from .config import (ARTICLES_PAR_SOURCE, BUILD, CHAINES_TWITCH, DATA, DOSSIER_KIOSQUE, FLUX_RSS, HISTORIQUE_DB,
                     IP_JAMAIS_COMPTEES, JOURNAL_ACCES, NOM_PAGE, NOM_SITE, PAQUET, PLUS_LUS_JOURS, PLUS_LUS_NOMBRE,
                     REGLAGES_FLUX, ROOT, RSS_MAX, STATIC, TOP_JOUR_NOMBRE, TWITCH_SCAN, URL_SITE)
from .flux import charger_flux
from .historique import Historique
from .images import appliquer_images, image_affichable, purger_images, telecharger_images
from .javascript import JS_BUNDLE, NOM_BUNDLE
# ecrire_fichier : écriture atomique (temporaire puis renommage), partagée avec menu.py et semaine.py
from .menu import ecrire_fichier, ecrire_menu
from .mythiques import libelles_types, types_des_articles
from .previews import generer_previews
from .rendu import FICHIER_DONNEES_PANNEAUX, FICHIER_GALERIES, FICHIER_NOUVEAUTES, donnees_nouveautes, render_page, render_rss_page
from .rendu_statique import render_article_page, render_category_page
from .rss import render_rss
from .semaine import noter_top_du_jour
from .sources import AUTRES, read_categories, read_feeds, read_local, read_panneaux, read_twitch
from .texte import article_id, slug_article, slugs_categories
from .twitch import load_twitch
from .verrou import verrou

# Toutes les heures du site (top du jour, vendredi 8 h, dates affichées) sont celles de Paris : c'est l'heure
# des lecteurs et lectrices, pas celle du serveur.
PARIS = ZoneInfo("Europe/Paris")

# Date de tri des articles sans date : la plus ancienne possible, pour qu'ils passent après tous les autres.
# Elle porte un fuseau, sinon Python refuse de la comparer aux dates des articles (qui en ont un).
EPOQUE = datetime.min.replace(tzinfo=timezone.utc)


def analyser_arguments(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-rss", dest="rss", type=Path, default=FLUX_RSS, metavar="FICHIER",
                        help="fichier des flux RSS (défaut : sources/RSS_feeds.txt)")
    parser.add_argument("-tw", dest="tw", type=Path, default=CHAINES_TWITCH, metavar="FICHIER",
                        help="fichier des chaînes Twitch (défaut : sources/Twitch_feeds.txt)")
    parser.add_argument("--local", type=Path, default=REGLAGES_FLUX,
                        help="réglages locaux (défaut : sources/flux_corrige_main.txt)")
    parser.add_argument("--no-twitch", action="store_true", help="ne pas inclure les chaînes Twitch")
    parser.add_argument("--no-previews", action="store_true", help="ne pas visiter les pages pour les aperçus")
    parser.add_argument("--no-cache", action="store_true", help="ignorer les caches (aperçus et Twitch)")
    parser.add_argument("--simple", action="store_true",
                        help="reconstruit seulement la page à partir de la base et des caches : "
                             "aucun appel réseau, flux RSS non réécrits")
    return parser.parse_args(argv)


# ----- Petits outils d'écriture ---------------------------------------------------------------------------

def ecrire_si_change(cible: Path, texte: str) -> None:
    """Écrit `texte` dans `cible` seulement s'il diffère du contenu actuel (la date du fichier ne bouge pas
    sinon : voir l'en-tête du fichier)."""
    if not cible.exists() or cible.read_text(encoding="utf-8") != texte:
        cible.parent.mkdir(parents=True, exist_ok=True)
        cible.write_text(texte, encoding="utf-8")


def copier_si_change(source: Path, cible: Path) -> bool:
    """Copie atomique (fichier temporaire puis renommage). False si la cible est déjà identique."""
    # shallow=False : comparaison octet par octet. La comparaison rapide (taille et date) ne suffit pas, les
    # dates de static/ changent à chaque git checkout sans que le contenu change.
    if cible.exists() and filecmp.cmp(source, cible, shallow=False):
        return False
    cible.parent.mkdir(parents=True, exist_ok=True)
    tmp = cible.with_name(cible.name + ".tmp")
    shutil.copyfile(source, tmp)
    tmp.replace(cible)
    return True


def nombre_sources(items: list[dict]) -> int:
    """Nombre de sources différentes parmi les articles (affiché dans la barre du haut de chaque page)."""
    return len({item["key"] for item in items})


def par_date_decroissante(items: list[dict]) -> list[dict]:
    """Les articles du plus récent au plus ancien ; ceux sans date à la fin."""
    return sorted(items, key=lambda item: item["date"] or EPOQUE, reverse=True)


def limiter_par_source(items: list[dict], maximum: int) -> list[dict]:
    """Garde les `maximum` articles les plus récents de chaque source (0 = tous)."""
    if maximum <= 0:
        return items
    gardes, compte = [], {}
    # Parcours du plus récent au plus ancien : les `maximum` premiers vus pour une source sont les plus récents
    for item in par_date_decroissante(items):
        compte[item["key"]] = compte.get(item["key"], 0) + 1
        if compte[item["key"]] <= maximum:
            gardes.append(item)
    return gardes


# ----- JavaScript, thèmes, fichiers statiques -------------------------------------------------------------

def ecrire_versionne(dossier: str, nom: str, texte: str) -> None:
    """Écrit build/<dossier>/<nom>, un fichier dont le nom porte une empreinte du contenu (<préfixe>.<empreinte>.<ext>),
    et retire de build/ ses versions précédentes (même préfixe, même extension). Le cache d'un an (nginx, immutable)
    est sans risque : un contenu modifié porte un autre nom. publication.py garde les dernières versions en ligne."""
    prefixe, _, extension = nom.split(".")
    cible = BUILD / dossier
    cible.mkdir(parents=True, exist_ok=True)
    for ancien in cible.glob(f"{prefixe}.*.{extension}"):
        if ancien.name != nom:
            ancien.unlink()
    ecrire_si_change(cible / nom, texte)


def ecrire_fichiers_versionnes() -> None:
    """Les trois fichiers à empreinte que chaque page appelle : le bundle JavaScript (javascript.py), le script des
    thèmes et la feuille de style commune (themes.py)."""
    from .themes import CSS_SITE, JS_THEME, NOM_FEUILLE, NOM_SCRIPT_THEME
    ecrire_versionne("js", NOM_BUNDLE, JS_BUNDLE)
    ecrire_versionne("js", NOM_SCRIPT_THEME, JS_THEME)
    ecrire_versionne("css", NOM_FEUILLE, CSS_SITE)


FEUILLE_SOBRE = "style_sobre.css"   # même nom que dans static/theme.js


def copier_css_themes() -> None:
    """Écrit la feuille du mode sobre et les CSS des thèmes de kioske/ directement dans build/ (pas de copie tenue dans static/), partie commune
    des thèmes néon comprise (themes.lire_css_theme remplace leur @import)."""
    from .themes import charger_themes, lire_css_theme

    # Mode sobre : pas un thème (aucune section de kioske.cfg), mais theme.js demande cette feuille. Elle était dans
    # static/, où .gitignore l'écarte : elle a disparu des sources sans que rien ne le signale. Absente, le build s'arrête.
    ecrire_si_change(BUILD / FEUILLE_SOBRE, (PAQUET / FEUILLE_SOBRE).read_text(encoding="utf-8"))
    try:
        themes, _ = charger_themes()
    except SystemExit:
        # charger_themes arrête le programme (SystemExit) quand kioske.cfg est vide ou incohérent. Pour le build,
        # ce n'est pas fatal : la page s'affiche avec le thème par défaut, déjà dans static/.
        return
    for theme in themes:
        css = theme.get("css", "").lstrip("/")
        if css and (PAQUET / css).exists():
            ecrire_si_change(BUILD / css, lire_css_theme(css))


# Robots des moteurs de recherche : seuls autorisés par robots.txt (texte_robots). Tous les autres robots
# sont exclus. Jetons user-agent publiés par chaque moteur.
ROBOTS_MOTEURS = [
    "Googlebot", "Bingbot", "Slurp", "DuckDuckBot", "Qwantbot", "YandexBot", "Baiduspider", "Applebot",
    "SeznamBot", "Yeti", "Sogou web spider", "MojeekBot",
]

# Robots d'IA (entraînement de modèles, agents, aspirateurs de contenu) : exclus par robots.txt. nginx limite
# ceux qui passent quand même (zone kioske_robots_ia, 6 pages/min) ; la liste doit rester identique à celle de nginx.
ROBOTS_IA = [
    "GPTBot", "ChatGPT-User", "ClaudeBot", "Claude-Web", "anthropic-ai", "CCBot", "Google-Extended",
    "Applebot-Extended", "Bytespider", "PerplexityBot", "Perplexity-User", "Amazonbot", "meta-externalagent",
    "meta-externalfetcher", "FacebookBot", "cohere-ai", "cohere-training-data-crawler", "Diffbot",
    "Omgilibot", "omgili", "ImagesiftBot", "YouBot", "AI2Bot", "Timpibot", "MistralAI-User", "img2dataset",
    "DuckAssistBot", "PanguBot", "Kangaroo Bot", "Webzio-Extended", "VelenPublicWebCrawler",
]
# Robots des aperçus de liens (la carte avec titre et image quand on partage une adresse) : autorisés comme les
# moteurs. Sans eux, un lien partagé sur Mastodon, Discord, X, LinkedIn… s'affiche sans carte (leur robot lit
# robots.txt et respecte le « Disallow: / » du bloc « * »). Ce ne sont pas des robots d'IA (aucun n'est dans ROBOTS_IA).
ROBOTS_APERCUS = [
    "Twitterbot", "LinkedInBot", "facebookexternalhit", "Discordbot", "Mastodon", "TelegramBot",
    "Slackbot-LinkExpanding", "WhatsApp", "Cardyb",
]


def texte_robots() -> str:
    """robots.txt, d'après le gabarit kioske/gabarits/robots.txt : seuls les robots des moteurs de recherche
    et des aperçus de liens sont autorisés ; tous les autres sont exclus (bloc « * »)."""
    from .gabarits import remplir
    groupe_moteurs = "".join(f"User-agent: {nom}\n" for nom in ROBOTS_MOTEURS + ROBOTS_APERCUS)
    return remplir("robots.txt", groupe_moteurs=groupe_moteurs, url_site=URL_SITE)


def copier_statiques() -> None:
    """Recopie static/ dans build/ : build/ contient ainsi tout le site, et rien d'autre n'est publié."""
    for source in sorted(STATIC.rglob("*")):
        if source.is_file():
            copier_si_change(source, BUILD / source.relative_to(STATIC))
    ecrire_si_change(BUILD / "robots.txt", texte_robots())


# ----- Sitemap et service worker --------------------------------------------------------------------------

# Dossiers du build dont chaque index.html est une page publique à référencer.
# Pas les pages d'article : leur adresse canonique est l'article d'origine (render_article_page), un sitemap
# ne liste que des adresses canoniques.
DOSSIERS_SITEMAP = ("categories", "menu")

# Pages de ces dossiers à ne pas référencer : « Mes favoris » dépend de chaque navigateur, rien à indexer.
HORS_SITEMAP = {"menu/favoris"}


def ecrire_sitemap() -> int:
    """Écrit build/sitemap.xml à partir des pages réellement produites : accueil, code de conduite, catégories
    et Menu. Chaque adresse porte sa date de modification (<lastmod>, date du fichier) : les moteurs ne
    reviennent que sur ce qui a changé. Renvoie le nombre d'adresses."""
    from xml.sax.saxutils import escape

    # (adresse publique, fichier du build dont la date donne <lastmod>)
    pages = [(f"{URL_SITE}/site/", BUILD / DOSSIER_KIOSQUE / NOM_PAGE)]
    if (BUILD / "code-de-conduite.html").is_file():
        pages.append((f"{URL_SITE}/code-de-conduite.html", BUILD / "code-de-conduite.html"))
    for dossier in DOSSIERS_SITEMAP:
        racine = BUILD / dossier
        if not racine.is_dir():
            continue
        for page in sorted(racine.rglob("index.html")):
            chemin = page.parent.relative_to(BUILD).as_posix()
            if chemin not in HORS_SITEMAP:
                pages.append((f"{URL_SITE}/{chemin}/", page))

    def lastmod(fichier: Path) -> str:
        if not fichier.is_file():
            return ""
        date = datetime.fromtimestamp(fichier.stat().st_mtime, timezone.utc).replace(microsecond=0)
        # Format W3C attendu par les moteurs : « Z » plutôt que « +00:00 » pour l'heure universelle
        return f"<lastmod>{date.isoformat().replace('+00:00', 'Z')}</lastmod>"

    lignes = [f"<url><loc>{escape(adresse)}</loc>{lastmod(fichier)}</url>" for adresse, fichier in pages]
    ecrire_si_change(BUILD / "sitemap.xml",
                     '<?xml version="1.0" encoding="UTF-8"?>\n'
                     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                     + "\n".join(lignes) + "\n"
                     "</urlset>\n")
    return len(pages)


# Version du cache du service worker : empreinte des fichiers qu'il met en cache (static/ et les feuilles
# de thème). Elle change seulement si l'un d'eux change, donc un build sans changement ne vide pas le cache.
MOTIF_VERSION_SW = re.compile(r"const CACHE_VERSION = '[^']*';")
# Ligne de static/sw.js remplacée par les fichiers à empreinte à mettre en cache dès l'installation : sans eux, une
# page gardée pour le hors-ligne s'afficherait sans style tant que le visiteur n'a pas rechargé une page en ligne.
MARQUE_FICHIERS_SW = "  // FICHIERS_VERSIONNES :"


def version_service_worker() -> str:
    """Calcule l'empreinte et l'écrit dans build/sw.js (CACHE_VERSION). Renvoie la version."""
    # sw.js est exclu de la première liste puis ajouté à la fin : sa place dans le calcul reste la même quel
    # que soit l'ordre alphabétique de static/.
    sources = sorted(f for f in STATIC.rglob("*") if f.is_file() and f.name != "sw.js")
    sources += sorted(PAQUET.glob("style_*.css"))
    sources += sorted((PAQUET / "js").glob("*.js"))   # bundle : un changement de JS renouvelle le cache du SW
    sources.append(STATIC / "sw.js")  # le texte du service worker compte aussi (liste des fichiers en cache)
    from .themes import NOM_FEUILLE, NOM_SCRIPT_THEME
    versionnes = [f"/css/{NOM_FEUILLE}", f"/js/{NOM_SCRIPT_THEME}", f"/js/{NOM_BUNDLE}"]
    empreinte = hashlib.sha256()
    # Les noms à empreinte entrent dans le calcul : la feuille commune dépend aussi de kioske.cfg (couleurs des
    # mythiques), hors des fichiers lus ci-dessous. Un nouveau nom donne une nouvelle version, donc un nouveau cache.
    empreinte.update("\0".join(versionnes).encode("utf-8") + b"\0")
    for fichier in sources:
        # Le nom entre dans le calcul (un fichier renommé change la version) ; « \0 » sépare nom et contenu
        # pour que deux découpages différents ne donnent pas la même suite d'octets.
        nom = fichier.relative_to(STATIC) if fichier.is_relative_to(STATIC) else fichier.name
        empreinte.update(str(nom).encode("utf-8") + b"\0" + fichier.read_bytes() + b"\0")
    version = f"kioske-{empreinte.hexdigest()[:12]}"
    cible = BUILD / "sw.js"
    nouveau, remplacements = MOTIF_VERSION_SW.subn(f"const CACHE_VERSION = '{version}';",
                                                    cible.read_text(encoding="utf-8"))
    # Arrêt net si la ligne a disparu de static/sw.js : sinon le cache ne serait plus jamais renouvelé
    if remplacements != 1:
        raise SystemExit("build/sw.js : ligne CACHE_VERSION introuvable")
    lignes = nouveau.split("\n")
    places = [i for i, ligne in enumerate(lignes) if ligne.startswith(MARQUE_FICHIERS_SW)]
    if len(places) != 1:
        raise SystemExit("build/sw.js : ligne FICHIERS_VERSIONNES introuvable")
    lignes[places[0]] = "  " + " ".join(f"'{adresse}'," for adresse in versionnes) + "   // noms à empreinte (build)"
    nouveau = "\n".join(lignes)
    ecrire_si_change(cible, nouveau)
    return version


# ----- Compression préalable (nginx : gzip_static) ----------------------------------------------------------

# nginx compressait chaque fichier texte à chaque requête (niveau 5) : articles-index.json (5 Mo) à chaque recherche.
# Avec « gzip_static on; », il sert directement <fichier>.gz quand le navigateur accepte gzip : plus de calcul au
# moment de la requête, et un niveau 9 (un peu plus petit) payé une seule fois, au build.
EXTENSIONS_COMPRESSEES = {".html", ".css", ".js", ".json", ".xml", ".svg", ".txt"}
TAILLE_MIN_COMPRESSION = 1024   # comme gzip_min_length : en dessous, l'en-tête gzip coûte plus qu'il ne rapporte
DOSSIERS_SANS_COMPRESSION = {"img"}   # images : déjà compressées, et des milliers de fichiers à parcourir pour rien


def compresser_fichiers() -> tuple[int, int]:
    """Écrit <fichier>.gz à côté de chaque fichier texte de build/ dont la copie compressée manque ou est plus ancienne
    que lui, et retire les .gz orphelins ou devenus inutiles. Renvoie (compressés, retirés).

    En dernier dans le build : un fichier modifié après ce passage garderait un .gz périmé, que nginx servirait à la
    place du fichier. La date suffit à repérer un fichier modifié : ecrire_si_change et copier_si_change ne touchent
    pas un fichier identique, donc un build sans changement ne recompresse rien."""
    compresses = retires = 0
    for fichier in BUILD.rglob("*"):
        relatif = fichier.relative_to(BUILD)
        if relatif.parts[0] in DOSSIERS_SANS_COMPRESSION or not fichier.is_file() or fichier.suffix == ".tmp":
            continue
        if fichier.suffix == ".gz":
            # Orphelin : le fichier d'origine a disparu (ancien bundle, page retirée)
            if not fichier.with_suffix("").is_file():
                fichier.unlink()
                retires += 1
            continue
        copie = fichier.with_name(fichier.name + ".gz")
        if fichier.suffix not in EXTENSIONS_COMPRESSEES or fichier.stat().st_size < TAILLE_MIN_COMPRESSION:
            if copie.exists():   # fichier devenu trop petit : nginx compressera à la volée, ou servira tel quel
                copie.unlink()
                retires += 1
            continue
        if copie.exists() and copie.stat().st_mtime_ns >= fichier.stat().st_mtime_ns:
            continue
        # mtime=0 : même contenu, mêmes octets (pas de date dans l'en-tête gzip) ; copier_si_change ne recopie
        # donc pas dans la racine web un .gz identique. Écriture atomique : nginx ne lit jamais un .gz à moitié écrit.
        temporaire = copie.with_name(copie.name + ".tmp")
        temporaire.write_bytes(gzip.compress(fichier.read_bytes(), compresslevel=9, mtime=0))
        temporaire.replace(copie)
        compresses += 1
    return compresses, retires


# ----- Les plus lus et le top du jour ---------------------------------------------------------------------

def classement_du_site(items: list[dict]) -> list[tuple[dict, int]]:
    """Les articles les plus lus, calculé une seule fois par build : classement complet de la période (galerie
    « Les plus vus », toute la semaine) ; le flux plus-lus.xml n'en prend que les PLUS_LUS_NOMBRE premiers."""
    from .plus_lus import compter, plus_lus
    compte = compter(JOURNAL_ACCES, PLUS_LUS_JOURS, IP_JAMAIS_COMPTEES)
    classement = plus_lus(items, compte, None, article_id)
    if classement:
        print(f"   • Les plus lus : {len(classement)} article(s) sur {PLUS_LUS_JOURS} jours ({JOURNAL_ACCES})")
    else:
        print(f"   • Les plus lus : aucun (journal {JOURNAL_ACCES} absent, illisible ou vide) : galerie non écrite")
    return classement


# Le flux des plus lus ne change qu'une fois par semaine : le vendredi à 8 h (heure de Paris). Un instantané est
# pris au premier build après ce moment, puis gardé jusqu'au vendredi suivant. Le bot Mastodon et l'édito lisent
# ce même flux. La galerie « Les + vus », elle, reste à jour à chaque build.
PLUS_LUS_INSTANTANE = DATA / "plus-lus-semaine.json"
JOUR_PUBLICATION_PLUS_LUS = 4   # vendredi (lundi = 0)
HEURE_PUBLICATION_PLUS_LUS = 8


def dernier_moment_de_publication(maintenant: datetime) -> datetime:
    """Le dernier vendredi 8 h (heure de Paris) qui n'est pas encore dépassé à « maintenant »."""
    local = maintenant.astimezone(PARIS)
    # Recul jusqu'au vendredi de cette semaine-ci (0 à 6 jours en arrière), à 8 h pile…
    jours_depuis_vendredi = (local.weekday() - JOUR_PUBLICATION_PLUS_LUS) % 7
    candidat = (local - timedelta(days=jours_depuis_vendredi)).replace(
        hour=HEURE_PUBLICATION_PLUS_LUS, minute=0, second=0, microsecond=0)
    # … sauf un vendredi avant 8 h : le moment de publication est alors celui du vendredi précédent
    return candidat if candidat <= local else candidat - timedelta(days=7)


def _article_en_json(item: dict) -> dict:
    """Ce que l'instantané garde d'un article : juste ce qu'il faut au flux RSS (la date en texte ISO)."""
    date = item.get("date")
    return {"title": item.get("title", ""), "source": item.get("source", ""), "link": item.get("link", ""),
            "date": date.isoformat() if isinstance(date, datetime) else None,
            "summary": item.get("summary", ""), "content": item.get("content", "")}


def _article_depuis_json(donnees: dict) -> dict:
    """L'inverse de _article_en_json : la date redevient un datetime."""
    date = donnees.get("date")
    return {**donnees, "date": datetime.fromisoformat(date) if date else None}


def _lire_instantane() -> dict | None:
    """L'instantané de la semaine (data/plus-lus-semaine.json), ou None s'il manque ou s'il est illisible."""
    if not PLUS_LUS_INSTANTANE.exists():
        return None
    # Instantané illisible (fichier vide ou tronqué : disque plein, coupure) : ignoré et repris sur ce build,
    # au lieu de bloquer tous les builds suivants.
    try:
        instantane = json.loads(PLUS_LUS_INSTANTANE.read_text(encoding="utf-8"))
        if not isinstance(instantane, dict) or not isinstance(instantane.get("articles"), list):
            raise ValueError("structure inattendue")
        return instantane
    except (OSError, ValueError) as erreur:
        print(f"   ⚠ Instantané des plus lus illisible ({erreur}) : ignoré, repris sur ce build")
        return None


def ecrire_flux_plus_lus(classement: list[tuple[dict, int]], maintenant: datetime | None = None) -> None:
    """build/plus-lus.xml : le flux des articles les plus lus, figé depuis le dernier vendredi 8 h.
    - Premier build après ce moment : l'instantané est pris sur le classement de ce build (data/, hors git).
    - Sinon : l'instantané de la semaine est repris tel quel.
    Sans instantané (jamais de classement), le fichier est retiré : pas de flux vide."""
    maintenant = maintenant or datetime.now(timezone.utc)
    # La clé de l'instantané est son moment de publication : une clé différente veut dire « nouvelle semaine »
    cle = dernier_moment_de_publication(maintenant).isoformat()
    instantane = _lire_instantane()
    # Pas de nouvel instantané sans classement (journal absent) : on garde celui de la semaine, même ancien
    if (instantane is None or instantane.get("cle") != cle) and classement:
        instantane = {"cle": cle, "articles": [_article_en_json(item) for item, _ in classement]}
        ecrire_fichier(PLUS_LUS_INSTANTANE, json.dumps(instantane, ensure_ascii=False, indent=1))
        print(f"   • Les plus lus : instantané de la semaine pris (publication du {cle[:16].replace('T', ' ')})")
    if instantane is None:
        (BUILD / "plus-lus.xml").unlink(missing_ok=True)
        return
    articles = [_article_depuis_json(a) for a in instantane["articles"]]
    # ordre=True : l'ordre du classement est gardé (le flux général, lui, trie par date)
    ecrire_flux("plus-lus.xml", articles, titre=f"{NOM_SITE} : les articles les plus lus",
                description=f"Les {len(articles)} articles les plus ouverts sur {NOM_SITE} la semaine dernière.",
                ordre=True, date_flux=datetime.fromisoformat(instantane["cle"]))
    print(f"OK : flux des plus lus écrit (plus-lus.xml, {len(articles)} article(s), figé depuis {cle[:16]})")


def classement_du_jour(items: list[dict]) -> list[tuple[dict, int]]:
    """Les articles lus depuis minuit, heure de Paris, du plus lu au moins lu : classement complet (galerie « Les
    Unes du Jour ») ; le top du jour n'en prend que la tête (top_du_jour). Même journal que « Les plus vus »,
    fenêtre du jour seulement. Vide sans journal."""
    from .plus_lus import compter, plus_lus
    maintenant = datetime.now(timezone.utc)
    minuit = maintenant.astimezone(PARIS).replace(hour=0, minute=0, second=0, microsecond=0)
    compte = compter(JOURNAL_ACCES, 1, IP_JAMAIS_COMPTEES, maintenant=maintenant, depuis=minuit)
    classement = plus_lus(items, compte, None, article_id)
    print(f"   • Les Unes du Jour : {len(classement)} article(s) lus depuis minuit (heure de Paris)")
    return classement


def top_du_jour(classement_jour: list[tuple[dict, int]]) -> list[str]:
    """Identifiants (12 caractères) des TOP_JOUR_NOMBRE premiers articles du classement du jour : « Récupérer »."""
    return [article_id(item["link"]) for item, _ in classement_jour[:TOP_JOUR_NOMBRE]]


def carte_du_premier(items: list[dict], previews: dict[str, dict], top: list[str]) -> list[str] | None:
    """Carte de l'article du jour (n° 1 du top) : [identifiant, titre, image, adresse, source], comme les cartes
    des galeries (rendu._carte). None sans top, ou si l'article n'est plus affiché."""
    from .rendu import _carte
    if not top:
        return None
    for item in items:
        if article_id(item["link"]) == top[0]:
            return list(_carte(item, previews))
    return None


# ----- Pages principales ----------------------------------------------------------------------------------

def ecrire_page(items: list[dict], previews: dict[str, dict], categories: dict[str, str], panneaux: dict[str, str] | None = None,
                classement: list[tuple[dict, int]] | None = None) -> None:
    """Écrit build/site/index.html (le KiosKe, sous /site/), avec les galeries « Les Unes du Jour » et « Les plus
    vus » quand le journal d'accès est lisible. build/index.html est la page d'entrée : voir ecrire_entree.

    Écrit aussi les JSON que la page lit au chargement : top-jour.json, les nouveautés et les données des
    panneaux. Ils passent avant la page, pour qu'une nouvelle page ne lise jamais d'anciennes données."""
    panneaux = panneaux or {}
    # classement est calculé par construire() ; recalculé ici seulement quand la fonction est appelée seule
    if classement is None:
        classement = classement_du_site(items)
    unes = classement_du_jour(items)
    top = top_du_jour(unes)

    # top-jour.json, lu par les pages qui ne sont pas l'accueil (panneaux, catégories, recherche, article) :
    # - « top » : identifiants du top du jour ;
    # - « types » : type de mythique de chaque article qui en a un (couleurs de sa carte : kioske/mythiques.py) ;
    # - « libelles » : le nom affiché de chaque type (groupes de « Ma collection ») ;
    # - « premier » : la carte du n° 1 du top (l'étoile « L'article du jour » : collection.js).
    types = types_des_articles(items)
    print(f"   • Types de mythiques : {len(types)} article(s) concerné(s)")
    premier = carte_du_premier(items, previews, top)
    noter_top_du_jour(top, items, previews, types)   # article du jour, pour « La semaine du KiosKe » (semaine.py)
    # separators compacts : ce fichier est téléchargé par chaque page, autant qu'il soit léger
    ecrire_fichier(BUILD / "top-jour.json",
                    json.dumps({"top": top, "types": types, "libelles": libelles_types(), "premier": premier},
                               ensure_ascii=False, separators=(",", ":")))

    # « Depuis ta visite » : les arrivées de la semaine, comparées dans le navigateur à sa dernière visite
    nouveautes = donnees_nouveautes(items, previews)
    ecrire_fichier(BUILD / FICHIER_NOUVEAUTES, json.dumps(nouveautes, ensure_ascii=False, separators=(",", ":")))
    print(f"   • Nouveautés : {len(nouveautes['articles'])} arrivée(s) sur {len(nouveautes['sources'])} source(s) cette semaine")

    page, donnees_panneaux, donnees_galeries = render_page(items, previews, categories, panneaux, classement,
                                                           PLUS_LUS_JOURS, top_jour=top, unes=unes)
    # Données des panneaux et des galeries d'abord : la nouvelle page ne doit pas précéder ses données
    ecrire_fichier(BUILD / FICHIER_DONNEES_PANNEAUX, donnees_panneaux)
    ecrire_fichier(BUILD / FICHIER_GALERIES, donnees_galeries)
    sortie = BUILD / DOSSIER_KIOSQUE / NOM_PAGE
    ecrire_fichier(sortie, page)
    print(f"OK : {len(items)} article(s) écrits dans {sortie.relative_to(ROOT)}")


def ecrire_entree() -> None:
    """Écrit build/index.html : la page d'entrée, qui demande d'activer JavaScript."""
    from .rendu import render_entree
    ecrire_fichier(BUILD / NOM_PAGE, render_entree())


def ecrire_code_de_conduite(items: list[dict]) -> None:
    """Écrit build/code-de-conduite.html : page statique, comme la page RSS."""
    from .rendu import render_code_de_conduite
    ecrire_fichier(BUILD / "code-de-conduite.html", render_code_de_conduite(len(items), nombre_sources(items)))


def ecrire_page_favoris(items: list[dict]) -> None:
    """Écrit build/menu/favoris/index.html, la page « Mes favoris ». Après ecrire_menu, qui reconstruit build/menu/."""
    from .rendu import ADRESSE_FAVORIS, render_page_favoris
    ecrire_fichier(BUILD / ADRESSE_FAVORIS.strip("/") / "index.html",
                   render_page_favoris(len(items), nombre_sources(items)))


# ----- Flux RSS du site -----------------------------------------------------------------------------------

def ecrire_flux(nom_fichier: str, items: list[dict], titre: str, description: str, **options) -> bool:
    """Écrit build/<nom_fichier>, un flux RSS du site (options : celles de render_rss, comme ordre=True).
    Sans article, le fichier est retiré plutôt qu'écrit vide : un lecteur RSS signale mieux un flux absent
    qu'un flux qui ne se remplit jamais. Renvoie True si le flux est écrit."""
    sortie = BUILD / nom_fichier
    if not items:
        sortie.unlink(missing_ok=True)
        return False
    ecrire_fichier(sortie, render_rss(items, titre=titre, adresse_flux=f"{URL_SITE}/{nom_fichier}",
                                       description=description, **options))
    return True


def ecrire_flux_mises_a_jour() -> None:
    """build/rss-mises-a-jour.xml : le changelog du site, un élément par point de la page Mise à jour."""
    from .menu import flux_des_mises_a_jour
    items = flux_des_mises_a_jour()
    if ecrire_flux("rss-mises-a-jour.xml", items, titre=f"{NOM_SITE} : mises à jour",
                   description="Le changelog du site : chaque point de la page Mise à jour, daté de sa section."):
        print(f"OK : flux des mises à jour écrit (rss-mises-a-jour.xml, {len(items)} point(s))")


def ecrire_flux_menu() -> None:
    """build/rss-menu.xml : les documents du Menu qui ont une date (en-tête « date »), du plus récent au plus ancien.
    Sans document daté, le fichier est retiré : pas de flux vide."""
    from .menu import charger_arbre, flux_du_menu
    items = flux_du_menu(charger_arbre())
    if ecrire_flux("rss-menu.xml", items, titre=f"{NOM_SITE} : le Menu",
                   description="Les documents du Menu de KiosKe, datés par leur en-tête « date »."):
        print(f"OK : flux du Menu écrit (rss-menu.xml, {len(items)} document(s))")


def ecrire_flux_semaine() -> None:
    """build/rss-semaine.xml : un élément par semaine figée (La semaine du KiosKe, semaine.py). Lu par le bot
    Mastodon pour son message hebdomadaire. Sans semaine figée, le fichier est retiré."""
    items = semaine.flux_des_semaines()
    if ecrire_flux("rss-semaine.xml", items, titre=f"La semaine du {NOM_SITE}",
                   description="Chaque vendredi, le bilan de la semaine : les plus vus, les éditos, les mythiques, "
                               "les nouvelles sources.",
                   ordre=True):
        print(f"OK : flux de La semaine écrit (rss-semaine.xml, {len(items)} semaine(s))")


def ecrire_flux_editos() -> None:
    """build/rss-editos.xml : les éditos datés (menu/Éditos/, en-tête « date »), du plus récent au plus ancien.
    Sans édito daté, le fichier est retiré."""
    items = [{**item, "source": "Édito"} for item in semaine.flux_des_editos()]
    if ecrire_flux("rss-editos.xml", items, titre=f"{NOM_SITE} : les éditos", description="Les éditos de KiosKe."):
        print(f"OK : flux des éditos écrit (rss-editos.xml, {len(items)} édito(s))")


def ecrire_flux_rss(items: list[dict]) -> None:
    """build/rss.xml : le flux général, les RSS_MAX articles les plus récents de toutes les sources.

    Pas de flux par catégorie : leur adresse dépendrait du nom de la catégorie et disparaîtrait avec une
    réorganisation. Le dossier rss/ d'un ancien build est retiré ; la publication retire ses copies."""
    sortie = BUILD / "rss.xml"
    ecrire_fichier(sortie, render_rss(items))
    print(f"OK : flux RSS écrit dans {sortie.relative_to(ROOT)} ({min(len(items), RSS_MAX)} article(s))")


def ecrire_page_rss(categories: dict[str, str], items: list[dict]) -> None:
    """Écrit build/rss.html : page de découverte des flux RSS par catégorie."""
    sortie = BUILD / "rss.html"
    ecrire_fichier(sortie, render_rss_page(categories, items))
    print(f"OK : page RSS écrite dans {sortie.relative_to(ROOT)}")


# ----- Pages statiques : articles et catégories -----------------------------------------------------------

def titre_affiche(item: dict, previews: dict[str, dict]) -> str:
    """Titre de l'article tel qu'affiché : celui de l'aperçu (lu sur la page de l'article, souvent plus propre),
    sinon celui du flux. Le slug de l'adresse en dépend : toutes les adresses d'article passent par ici."""
    return previews.get(item["link"], {}).get("title") or item.get("title", "")


def dossier_article(item: dict, previews: dict[str, dict]) -> str:
    """Nom du dossier de la page d'un article : « <identifiant>-<slug du titre> » (build/articles/<nom>/)."""
    return f"{article_id(item['link'])}-{slug_article(titre_affiche(item, previews), item['link'])}"


def purger_dossiers(racine: Path, attendus: set[str], raison: str) -> None:
    """Retire les sous-dossiers de `racine` qui ne sont plus attendus (article ou catégorie disparus).
    Sans cela, une page d'un article sorti de la base resterait en ligne pour toujours."""
    if not racine.exists():
        return
    for ancien in racine.iterdir():
        if ancien.is_dir() and ancien.name not in attendus:
            shutil.rmtree(ancien)
            print(f"supprimé ({raison}) : {ancien.relative_to(ROOT)}")


def ecrire_pages_articles(items: list[dict], previews: dict[str, dict]) -> dict[str, str]:
    """Écrit la page statique de chaque article dans build/articles/. Renvoie les cartes d'aperçu générées
    ({adresse de l'article: chemin de l'image}), que construire() reprend comme image de repli."""
    from .rendu import valeurs_barre
    barre = valeurs_barre(len(items), nombre_sources(items))
    articles_dossier = BUILD / "articles"

    # Cartes d'aperçu « carte Pokémon » (l'image de partage de chaque article, previews.py).
    # Même image que la page de l'article (rendu_statique.py) : celle de l'aperçu d'abord, sinon celle du flux.
    # Avant, seule celle du flux était prise : les sources sans image dans leur flux avaient une carte sans photo.
    print("[previews] génération des cartes d'aperçu…")
    images_map = {item["link"]: previews.get(item["link"], {}).get("image") or item.get("image") or "" for item in items}
    cartes_apercu = generer_previews(items, images_map, telecharger=True)

    # Du plus récent au plus ancien : les liens « Précédent » et « Suivant » de chaque page suivent cet ordre
    tries = par_date_decroissante(items)
    for position, item in enumerate(tries):
        precedent = tries[position - 1] if position > 0 else None
        suivant = tries[position + 1] if position + 1 < len(tries) else None
        page = render_article_page(item, previews.get(item["link"], {}), precedent, suivant, previews,
                                   cartes_apercu.get(item["link"], ""), barre=barre)
        ecrire_si_change(articles_dossier / dossier_article(item, previews) / "index.html", page)

    purger_dossiers(articles_dossier, {dossier_article(item, previews) for item in items}, "article disparu")
    print(f"OK : {len(tries)} page(s) d'article(s) écrite(s) dans {articles_dossier.relative_to(ROOT)}/")
    return cartes_apercu


def avec_cartes_apercu(items: list[dict], cartes: dict[str, str]) -> list[dict]:
    """Articles dont l'image de repli est la carte « carte Pokémon » générée, quand ni l'aperçu ni le flux n'ont
    d'image. Les pages, les panneaux, les galeries et la recherche lisent « aperçu, puis flux » : ils prennent
    cette carte comme les autres images, comme la fenêtre de l'article ouvert (qui la montre en image de partage)."""
    def adresse(carte: str) -> str:
        # generer_previews renvoie un chemin relatif (img/previews/…) : il faut un « / » pour une adresse du site
        if not carte or carte.startswith(("/", "http")):
            return carte
        return "/" + carte
    return [{**item, "image": item.get("image") or adresse(cartes.get(item["link"], ""))} for item in items]


def ecrire_pages_categories(items: list[dict], previews: dict[str, dict],
                            categories: dict[str, str]) -> None:
    """Écrit la page statique de chaque catégorie dans build/categories/ : tous ses articles, du plus récent
    au plus ancien, toutes sources mêlées. Une source sans catégorie va dans AUTRES."""
    from .rendu import valeurs_barre
    barre = valeurs_barre(len(items), nombre_sources(items))

    par_categorie: dict[str, list[dict]] = {}
    for item in items:
        par_categorie.setdefault(categories.get(item["key"], AUTRES), []).append(item)

    categories_dossier = BUILD / "categories"
    # Slugs calculés ensemble : deux catégories au slug identique sont départagées (texte.slugs_categories)
    slugs = slugs_categories(list(par_categorie))
    for categorie, articles in par_categorie.items():
        page = render_category_page(categorie, par_date_decroissante(articles), previews, barre=barre)
        ecrire_si_change(categories_dossier / slugs[categorie] / "index.html", page)

    purger_dossiers(categories_dossier, set(slugs.values()), "catégorie disparue")
    print(f"OK : {len(par_categorie)} page(s) de catégorie(s) écrite(s) dans {categories_dossier.relative_to(ROOT)}/")


# ----- Index de la recherche ------------------------------------------------------------------------------

def image_index(image: str) -> str:
    """Adresse d'image pour articles-index.json : externe (http/https, //) telle quelle, chemin local avec un « / ».
    Avant, toute image prenait un « / » : « /https://… » était demandé au site (404 en série, et ban par la jail
    générale nginx-404 dès qu'une recherche ou les favoris affichaient beaucoup de résultats)."""
    if not image or image.startswith(("/", "http://", "https://")):
        return image or ""
    return "/" + image


def ecrire_index_articles(items: list[dict], previews: dict[str, dict], categories: dict[str, str]) -> None:
    """Écrit build/articles-index.json : un résumé de chaque article, lu par la recherche dans le navigateur
    (accueil_recherche.js). Tout se cherche côté navigateur : le site reste statique, sans serveur de recherche."""
    index = []
    for item in items:
        link = item.get("link", "")
        # Même titre que la page de l'article, sinon l'adresse construite ici ne correspondrait pas à son dossier
        title = titre_affiche(item, previews)
        summary = item.get("summary", "")
        source = item.get("source", "")
        category = categories.get(item["key"], "")
        # Même image que la page de l'article et que les cartes des panneaux (images_map, construire) : celle de
        # l'aperçu d'abord, sinon celle du flux. Avant, seule celle du flux : des cartes de recherche sans photo.
        # Filtrée par image_affichable, comme les cartes et les pages : jamais un fichier local disparu (404).
        image = image_affichable(previews.get(link, {}).get("image") or item.get("image", "") or "")

        # Date affichée à la française, à l'heure de Paris (une date sans fuseau est prise telle quelle)
        date = item.get("date")
        date_texte = ""
        if date:
            date_paris = date.astimezone(PARIS) if hasattr(date, "astimezone") else date
            date_texte = f"{date_paris:%d/%m/%Y}"

        # Les clés restent en anglais : c'est le format que lit accueil_recherche.js
        index.append({
            "title": title,
            "summary": summary,
            "source": source,
            "category": category,
            "link": link,
            "url": f"/articles/{dossier_article(item, previews)}/",
            "image": image_index(image),
            "date": date_texte,
            "host": urlparse(link).netloc.removeprefix("www."),   # nom du site, affiché sous le titre
            # Texte déjà mis en minuscules ici, une fois pour toutes, plutôt qu'à chaque frappe dans le navigateur
            "searchText": f"{title} {summary} {source} {category}".lower(),
        })

    sortie = BUILD / "articles-index.json"
    ecrire_fichier(sortie, json.dumps(index, ensure_ascii=False, indent=2))
    print(f"index : {len(index)} article(s) indexé(s) dans {sortie.relative_to(ROOT)}")


def migrer_ancienne_structure() -> None:
    """Transition (réorganisation du 2026-11-11) : les images étaient dans img/ à la racine du projet.
    Elles sont déplacées une fois dans build/img/, pour ne pas tout retélécharger."""
    ancien, nouveau = ROOT / "img", BUILD / "img"
    if ancien.is_dir() and not nouveau.exists():
        BUILD.mkdir(parents=True, exist_ok=True)
        ancien.rename(nouveau)
        print(f"migration : {ancien.name}/ déplacé dans {nouveau.relative_to(ROOT)}/")


# ----- Le build complet -----------------------------------------------------------------------------------

def construire(args: argparse.Namespace) -> None:
    """Construit build/. Un seul build à la fois (verrou partagé avec la publication).
    L'ordre des étapes compte : chaque étape lit ce que les précédentes ont produit (voir les commentaires)."""
    with verrou():
        print("\n" + "=" * 60)
        print("CONSTRUCTION DU SITE")
        print("=" * 60 + "\n")

        migrer_ancienne_structure()

        # === 1. Sources : quels flux et quelles chaînes sont actifs ===
        print("1. CHARGEMENT DES SOURCES")
        ignores, noms = read_local(args.local)
        urls = [u for u in read_feeds(args.rss) if u not in ignores]
        chaines = read_twitch(args.tw)
        print(f"   • {len(urls)} flux RSS dans {args.rss.name} ({len(ignores)} ignoré(s))")
        print(f"   • {len(chaines)} chaîne(s) Twitch")
        sources_actives = set(urls) | {f"twitch:{nom}" for nom in chaines}
        print(f"   → {len(sources_actives)} source(s) active(s)\n")

        # === 2. Articles : les nouveaux vont dans la base, les pages lisent ensuite la base ===
        # Passer par la base garde les articles d'un flux momentanément en panne ou qui n'en publie que
        # quelques-uns : la page ne dépend pas d'une seule lecture des flux.
        print("2. CHARGEMENT DES ARTICLES")
        historique = Historique(HISTORIQUE_DB)
        if args.simple:
            print("   • Mode --simple (aucun appel réseau)\n")
        else:
            nouveaux = []
            print("   • Lecture des flux RSS…")
            nouveaux.extend(charger_flux(urls, noms))   # sites en pause après un 429 : sautés (flux.py)
            print(f"      → {len(nouveaux)} article(s) trouvé(s)")
            if not args.no_twitch:
                print("   • Chargement Twitch…")
                videos = load_twitch(chaines, TWITCH_SCAN, use_cache=not args.no_cache)
                nouveaux.extend(videos)
                print(f"      → {len(videos)} vidéo(s) Twitch")
            historique.enregistrer(nouveaux)
            print("   • Historique enregistré\n")

        # Seulement les sources encore listées : une source retirée garde ses articles en base, mais ne s'affiche plus
        items = limiter_par_source(historique.charger(sources_actives), ARTICLES_PAR_SOURCE)
        historique.fermer()
        print(f"   → {len(items)} article(s) affiché(s) pour {len(sources_actives)} source(s)\n")

        # === 3. Aperçus : titre et image lus sur la page de chaque article ===
        print("3. GÉNÉRATION DES APERÇUS")
        liens = [item["link"] for item in items if item.get("kind") != "twitch"]   # Twitch fournit déjà les siens
        if args.simple:
            print("   • Mode --simple : utilisation du cache existant")
            previews = apercus.apercus_des_liens(apercus.lire_cache(), liens)
            print(f"      → {len(previews)} aperçu(s) du cache\n")
        elif args.no_previews:
            print("   • Mode --no-previews (pas d'aperçus)")
            previews = {}
            print("      → 0 aperçu(s)\n")
        else:
            print("   • Visite des pages pour les aperçus…")
            previews = apercus.load_previews(liens, use_cache=not args.no_cache)
            print(f"      → {len(previews)} aperçu(s) généré(s)\n")

        # === 4. Images : copie locale, puis les articles et aperçus pointent vers elle ===
        print("4. TRAITEMENT DES IMAGES")
        image_urls = [item.get("image") for item in items] + [apercu.get("image") for apercu in previews.values()]
        image_urls = [url for url in image_urls if url]
        correspondance = telecharger_images(image_urls, telecharger=not args.simple)
        print(f"   • {len(correspondance)} image(s) traitée(s)")
        appliquer_images(items, previews, correspondance)

        # Purge : seulement avec les fichiers de sources habituels et tous les aperçus. Avec une liste réduite
        # (-rss d'essai, --no-previews), les images des autres articles paraîtraient inutilisées et seraient effacées.
        if args.rss == FLUX_RSS and args.tw == CHAINES_TWITCH and not args.no_previews:
            supprimees = purger_images(set(correspondance.values()))
            if supprimees:
                print(f"   • {supprimees} image(s) inutilisée(s) supprimée(s)")
        print()

        # === 5. Catégories et panneaux de l'accueil ===
        print("5. LECTURE DES CATÉGORIES")
        categories = read_categories(args.rss, args.tw)
        panneaux = read_panneaux(args.rss, args.tw)
        print(f"   → {len(set(categories.values()))} catégorie(s) lue(s)\n")

        # === 6. Pages statiques : articles d'abord, ils fabriquent les cartes d'aperçu ===
        print("6. GÉNÉRATION DES PAGES STATIQUES")
        cartes = ecrire_pages_articles(items, previews)
        # À partir d'ici, un article sans image prend sa carte d'aperçu comme image de repli
        items_apercu = avec_cartes_apercu(items, cartes)
        ecrire_pages_categories(items_apercu, previews, categories)

        # === 7. Index de la recherche ===
        print("7. GÉNÉRATION DE L'INDEX")
        ecrire_index_articles(items_apercu, previews, categories)
        print()

        # === 8. Pages principales et flux du site ===
        print("8. GÉNÉRATION DES PAGES PRINCIPALES")
        classement = classement_du_site(items_apercu)   # calculé une fois, servi à la page, au flux et à La semaine
        ecrire_page(items_apercu, previews, categories, panneaux, classement)
        ecrire_flux_plus_lus(classement[:PLUS_LUS_NOMBRE])   # le flux garde ses N premiers ; la galerie a tout
        # Tous les flux avant la page RSS : elle ne liste que les flux présents dans build/
        ecrire_flux_menu()
        # La semaine du KiosKe (semaine.py) : sources notées, semaine figée le vendredi, puis son flux
        semaine.noter_sources(items_apercu)
        semaine.figer_semaine(classement, categories, previews)
        ecrire_flux_semaine()
        ecrire_flux_editos()
        ecrire_flux_mises_a_jour()
        ecrire_page_rss(categories, items)
        ecrire_entree()
        ecrire_code_de_conduite(items)
        # rss.xml n'est pas réécrit en --simple : sans lecture des flux, il n'aurait rien de nouveau, et sa date
        # changerait pour rien chez les lecteurs RSS
        if not args.simple:
            ecrire_flux_rss(items)
        print("   • Page Menu (documents de menu/)")
        ecrire_menu(len(items), nombre_sources(items))
        # Ces deux-là écrivent dans build/menu/ : après ecrire_menu, qui reconstruit ce dossier
        ecrire_page_favoris(items)
        semaine.ecrire_pages_semaine(len(items), nombre_sources(items))

        # === 9. Fichiers statiques : en dernier, le service worker prend l'empreinte de tout le reste ===
        print("9. COPIE DES FICHIERS STATIQUES")
        ecrire_fichiers_versionnes()
        copier_css_themes()
        copier_statiques()
        print(f"   → Sitemap : {ecrire_sitemap()} adresse(s)")
        print(f"   → Service worker : {version_service_worker()}")
        # Toujours en tout dernier : voir compresser_fichiers
        compresses, retires = compresser_fichiers()
        print(f"   → Copies gzip : {compresses} écrite(s), {retires} retirée(s)")
        print("   → Fichiers statiques copiés\n")

        print("=" * 60)
        print("✓ CONSTRUCTION TERMINÉE")
        print("=" * 60 + "\n")


def main(argv: list[str] | None = None) -> None:
    construire(analyser_arguments(argv))
