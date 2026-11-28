"""Construction du site dans build/ : page d'accueil, flux RSS, images, fichiers statiques.

Usage (voir bin/build_site.py) :
    build_site.py                 # build complet : flux, Twitch, aperçus, images, page, flux RSS
    build_site.py --simple        # page seule, sans réseau : articles de la base, caches existants
    build_site.py --no-twitch     # sans les chaînes Twitch
    build_site.py --no-previews   # sans visiter les pages (rapide)
    build_site.py --no-cache      # ignore les caches (aperçus et Twitch)
"""
from __future__ import annotations

import argparse
import filecmp
import hashlib
import re
import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from . import apercus
from .config import (ARTICLES_PAR_SOURCE, BUILD, CHAINES_TWITCH, FLUX_RSS, TOP_JOUR_NOMBRE,
                     HISTORIQUE_DB, NOM_PAGE, DOSSIER_KIOSQUE, PAQUET, REGLAGES_FLUX, ROOT, STATIC, TWITCH_SCAN, URL_SITE, RSS_MAX,
                     IP_JAMAIS_COMPTEES, JOURNAL_ACCES, PLUS_LUS_JOURS, PLUS_LUS_NOMBRE, NOM_SITE, DATA)
from .flux import charger_flux
from .historique import Historique
from .images import appliquer_images, image_affichable, purger_images, telecharger_images
from .previews import generer_previews
from .menu import ecrire_menu
from .mythiques import types_des_articles
from .javascript import JS_BUNDLE, NOM_BUNDLE
from .rendu import FICHIER_DONNEES_PANNEAUX, render_page, render_rss_page
from .rendu_statique import render_article_page, render_category_page
from .rss import render_rss
from .sources import AUTRES, read_categories, read_feeds, read_local, read_twitch, read_panneaux
from .texte import slugs_categories, article_id, slug_article
from .twitch import load_twitch
from .verrou import verrou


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


def limiter_par_source(items: list[dict], maximum: int) -> list[dict]:
    """Garde les `maximum` articles les plus récents de chaque source (0 = tous)."""
    if maximum <= 0:
        return items
    epoque = datetime.min.replace(tzinfo=timezone.utc)
    gardes, compte = [], {}
    for item in sorted(items, key=lambda i: i["date"] or epoque, reverse=True):
        compte[item["key"]] = compte.get(item["key"], 0) + 1
        if compte[item["key"]] <= maximum:
            gardes.append(item)
    return gardes


def copier_si_change(source: Path, cible: Path) -> bool:
    """Copie atomique (fichier temporaire puis renommage). False si la cible est déjà identique."""
    if cible.exists() and filecmp.cmp(source, cible, shallow=False):
        return False
    cible.parent.mkdir(parents=True, exist_ok=True)
    tmp = cible.with_name(cible.name + ".tmp")
    shutil.copyfile(source, tmp)
    tmp.replace(cible)
    return True


def ecrire_bundle_js() -> None:
    """Écrit build/js/kioske.<empreinte>.js (tout le JavaScript des pages) et retire les anciens bundles."""
    dossier = BUILD / "js"
    dossier.mkdir(parents=True, exist_ok=True)
    for ancien in dossier.glob("kioske.*.js"):
        if ancien.name != NOM_BUNDLE:
            ancien.unlink()
    ecrire_si_change(dossier / NOM_BUNDLE, JS_BUNDLE)


def ecrire_si_change(cible: Path, texte: str) -> None:
    if not cible.exists() or cible.read_text(encoding="utf-8") != texte:
        cible.parent.mkdir(parents=True, exist_ok=True)
        cible.write_text(texte, encoding="utf-8")


def copier_css_themes() -> None:
    """Copie les CSS des thèmes de kioske/ directement dans build/ (pas de copie tenue dans static/)."""
    from .themes import charger_themes

    try:
        themes, _ = charger_themes()
        for theme in themes:
            css_file = theme.get("css", "")
            if css_file:
                css_file = css_file.lstrip("/")
                source = PAQUET / css_file
                if source.exists():
                    cible = BUILD / css_file
                    copier_si_change(source, cible)
    except SystemExit:
        pass  # kioske.cfg vide ou incohérent, thèmes non disponibles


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


# Dossiers du build dont chaque index.html est une page publique à référencer.
# Pas les pages d'article : leur adresse canonique est l'article d'origine (render_article_page), un sitemap
# ne liste que des adresses canoniques.
DOSSIERS_SITEMAP = ("categories", "menu")


def ecrire_sitemap() -> int:
    """Écrit build/sitemap.xml à partir des pages réellement produites : accueil, code de conduite, catégories
    et Menu. Chaque adresse porte sa date de modification (<lastmod>, date du fichier) : les moteurs ne
    reviennent que sur ce qui a changé. Renvoie le nombre d'adresses."""
    from xml.sax.saxutils import escape
    pages = [(f"{URL_SITE}/site/", BUILD / DOSSIER_KIOSQUE / NOM_PAGE)]
    if (BUILD / "code-de-conduite.html").is_file():
        pages.append((f"{URL_SITE}/code-de-conduite.html", BUILD / "code-de-conduite.html"))
    for dossier in DOSSIERS_SITEMAP:
        racine = BUILD / dossier
        if racine.is_dir():
            for page in sorted(racine.rglob("index.html")):
                # « Mes favoris » : propre à chaque navigateur, rien à indexer
                if page.parent.relative_to(BUILD).as_posix() == "menu/favoris":
                    continue
                pages.append((f"{URL_SITE}/{page.parent.relative_to(BUILD).as_posix()}/", page))

    def lastmod(fichier: Path) -> str:
        if not fichier.is_file():
            return ""
        date = datetime.fromtimestamp(fichier.stat().st_mtime, timezone.utc).replace(microsecond=0)
        return f"<lastmod>{date.isoformat().replace('+00:00', 'Z')}</lastmod>"

    adresses = [a for a, _ in pages]
    lignes = [f"<url><loc>{escape(a)}</loc>{lastmod(f)}</url>" for a, f in pages]
    ecrire_si_change(BUILD / "sitemap.xml",
                     '<?xml version="1.0" encoding="UTF-8"?>\n'
                     '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                     + "\n".join(lignes) + "\n"
                     "</urlset>\n")
    return len(adresses)


# Version du cache du service worker : empreinte des fichiers qu'il met en cache (static/ et les feuilles
# de thème). Elle change seulement si l'un d'eux change, donc un build sans changement ne vide pas le cache.
MOTIF_VERSION_SW = re.compile(r"const CACHE_VERSION = '[^']*';")


def version_service_worker() -> str:
    """Calcule l'empreinte et l'écrit dans build/sw.js (CACHE_VERSION). Renvoie la version."""
    sources = sorted(f for f in STATIC.rglob("*") if f.is_file() and f.name != "sw.js")
    sources += sorted(PAQUET.glob("style_*.css"))
    sources += sorted((PAQUET / "js").glob("*.js"))   # bundle : un changement de JS renouvelle le cache du SW
    sources.append(STATIC / "sw.js")  # le texte du service worker compte aussi (liste des fichiers en cache)
    h = hashlib.sha256()
    for f in sources:
        nom = f.relative_to(STATIC) if f.is_relative_to(STATIC) else f.name
        h.update(str(nom).encode("utf-8") + b"\0" + f.read_bytes() + b"\0")
    version = f"kioske-{h.hexdigest()[:12]}"
    cible = BUILD / "sw.js"
    texte = cible.read_text(encoding="utf-8")
    nouveau, n = MOTIF_VERSION_SW.subn(f"const CACHE_VERSION = '{version}';", texte)
    if n != 1:
        raise SystemExit("build/sw.js : ligne CACHE_VERSION introuvable")
    ecrire_si_change(cible, nouveau)
    return version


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
    fuseau = ZoneInfo("Europe/Paris")
    local = maintenant.astimezone(fuseau)
    candidat = (local - timedelta(days=(local.weekday() - JOUR_PUBLICATION_PLUS_LUS) % 7)).replace(
        hour=HEURE_PUBLICATION_PLUS_LUS, minute=0, second=0, microsecond=0)
    return candidat if candidat <= local else candidat - timedelta(days=7)


def _article_en_json(item: dict) -> dict:
    d = item.get("date")
    return {"title": item.get("title", ""), "source": item.get("source", ""), "link": item.get("link", ""),
            "date": d.isoformat() if isinstance(d, datetime) else None,
            "summary": item.get("summary", ""), "content": item.get("content", "")}


def _article_depuis_json(donnees: dict) -> dict:
    d = donnees.get("date")
    return {**donnees, "date": datetime.fromisoformat(d) if d else None}


def ecrire_flux_plus_lus(classement: list[tuple[dict, int]], maintenant: datetime | None = None) -> None:
    """build/plus-lus.xml : le flux des articles les plus lus, figé depuis le dernier vendredi 8 h.
    - Premier build après ce moment : l'instantané est pris sur le classement de ce build (data/, hors git).
    - Sinon : l'instantané de la semaine est repris tel quel.
    Sans instantané (jamais de classement), le fichier est retiré : pas de flux vide."""
    import json
    from .rss import render_rss
    maintenant = maintenant or datetime.now(timezone.utc)
    cle = dernier_moment_de_publication(maintenant).isoformat()
    instantane = None
    if PLUS_LUS_INSTANTANE.exists():
        # Instantané illisible (fichier vide ou tronqué : disque plein, coupure) : ignoré et repris sur ce build,
        # au lieu de bloquer tous les builds suivants.
        try:
            instantane = json.loads(PLUS_LUS_INSTANTANE.read_text(encoding="utf-8"))
            if not isinstance(instantane, dict) or not isinstance(instantane.get("articles"), list):
                raise ValueError("structure inattendue")
        except (OSError, ValueError) as erreur:
            print(f"   ⚠ Instantané des plus lus illisible ({erreur}) : ignoré, repris sur ce build")
            instantane = None
    if (instantane is None or instantane.get("cle") != cle) and classement:
        instantane = {"cle": cle, "articles": [_article_en_json(item) for item, _ in classement]}
        DATA.mkdir(parents=True, exist_ok=True)
        tmp = PLUS_LUS_INSTANTANE.with_name(PLUS_LUS_INSTANTANE.name + ".tmp")
        tmp.write_text(json.dumps(instantane, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(PLUS_LUS_INSTANTANE)
        print(f"   • Les plus lus : instantané de la semaine pris (publication du {cle[:16].replace('T', ' ')})")
    sortie = BUILD / "plus-lus.xml"
    if instantane is None:
        sortie.unlink(missing_ok=True)
        return
    articles = [_article_depuis_json(a) for a in instantane["articles"]]
    BUILD.mkdir(parents=True, exist_ok=True)
    sortie.write_text(render_rss(
        articles, titre=f"{NOM_SITE} : les articles les plus lus",
        adresse_flux=f"{URL_SITE}/plus-lus.xml",
        description=f"Les {len(articles)} articles les plus ouverts sur {NOM_SITE} la semaine dernière.",
        ordre=True, date_flux=datetime.fromisoformat(instantane["cle"])), encoding="utf-8")
    print(f"OK : flux des plus lus écrit ({sortie.name}, {len(articles)} article(s), figé depuis {cle[:16]})")


def top_du_jour(items: list[dict]) -> list[str]:
    """Identifiants (12 caractères) des articles les plus lus depuis minuit, heure de Paris : TOP_JOUR_NOMBRE,
    du plus lu au moins lu. Même journal que « Les plus vus », fenêtre du jour seulement. Vide sans journal."""
    from .plus_lus import compter, plus_lus
    maintenant = datetime.now(timezone.utc)
    minuit = maintenant.astimezone(ZoneInfo("Europe/Paris")).replace(hour=0, minute=0, second=0, microsecond=0)
    compte = compter(JOURNAL_ACCES, 1, IP_JAMAIS_COMPTEES, maintenant=maintenant, depuis=minuit)
    ids = [article_id(item["link"]) for item, _ in plus_lus(items, compte, TOP_JOUR_NOMBRE, article_id)]
    print(f"   • Top du jour : {len(ids)} article(s) depuis minuit (heure de Paris)")
    return ids


def ecrire_page(items: list[dict], previews: dict[str, dict], categories: dict[str, str], panneaux: dict[str, str] | None = None,
                classement: list[tuple[dict, int]] | None = None, top: list[str] | None = None) -> None:
    """Écrit build/site/index.html (le KiosKe, sous /site/), avec la galerie « Les plus lus » quand le journal
    d'accès est lisible. build/index.html est la page d'entrée : voir ecrire_entree."""
    panneaux = panneaux or {}
    if classement is None:
        classement = classement_du_site(items)
    if top is None:
        top = top_du_jour(items)
    # Identifiants du top du jour, pour les pages qui ne sont pas l'accueil (panneaux, catégories, recherche, article),
    # et type de mythique de chaque article qui en a un (couleurs de sa carte mythique : kioske/mythiques.py)
    types = types_des_articles(items)
    print(f"   • Types de mythiques : {len(types)} article(s) concerné(s)")
    tmp = BUILD / "top-jour.json.tmp"
    BUILD.mkdir(parents=True, exist_ok=True)
    tmp.write_text(json.dumps({"top": top, "types": types}, separators=(",", ":")), encoding="utf-8")
    tmp.replace(BUILD / "top-jour.json")
    page, donnees_panneaux = render_page(items, previews, categories, panneaux, classement, PLUS_LUS_JOURS, top_jour=top)
    BUILD.mkdir(parents=True, exist_ok=True)
    # Données des panneaux d'abord : la nouvelle page ne doit pas précéder ses données
    donnees = BUILD / FICHIER_DONNEES_PANNEAUX
    tmp = donnees.with_name(donnees.name + ".tmp")
    tmp.write_text(donnees_panneaux, encoding="utf-8")
    tmp.replace(donnees)
    sortie = BUILD / DOSSIER_KIOSQUE / NOM_PAGE
    sortie.parent.mkdir(parents=True, exist_ok=True)
    tmp = sortie.with_name(sortie.name + ".tmp")
    tmp.write_text(page, encoding="utf-8")
    tmp.replace(sortie)
    print(f"OK : {len(items)} article(s) écrits dans {sortie.relative_to(ROOT)}")


def ecrire_entree() -> None:
    """Écrit build/index.html : la page d'entrée, qui demande d'activer JavaScript."""
    from .menu import ecrire_fichier
    from .rendu import render_entree
    ecrire_fichier(BUILD / NOM_PAGE, render_entree())


def ecrire_code_de_conduite(items: list[dict]) -> None:
    """Écrit build/code-de-conduite.html : page statique, comme la page RSS."""
    from .menu import ecrire_fichier
    from .rendu import render_code_de_conduite
    ecrire_fichier(BUILD / "code-de-conduite.html", render_code_de_conduite(len(items), len({i["key"] for i in items})))


def ecrire_page_favoris(items: list[dict]) -> None:
    """Écrit build/menu/favoris/index.html, la page « Mes favoris ». Après ecrire_menu, qui reconstruit build/menu/."""
    from .menu import ecrire_fichier
    from .rendu import ADRESSE_FAVORIS, render_page_favoris
    ecrire_fichier(BUILD / ADRESSE_FAVORIS.strip("/") / "index.html",
                   render_page_favoris(len(items), len({i["key"] for i in items})))


def ecrire_flux_mises_a_jour() -> None:
    """build/rss-mises-a-jour.xml : le changelog du site, un élément par point de la page Mise à jour."""
    from .menu import flux_des_mises_a_jour
    from .rss import render_rss
    items = flux_des_mises_a_jour()
    sortie = BUILD / "rss-mises-a-jour.xml"
    if not items:
        sortie.unlink(missing_ok=True)
        return
    sortie.write_text(render_rss(
        items, titre=f"{NOM_SITE} : mises à jour",
        adresse_flux=f"{URL_SITE}/rss-mises-a-jour.xml",
        description="Le changelog du site : chaque point de la page Mise à jour, daté de sa section."), encoding="utf-8")
    print(f"OK : flux des mises à jour écrit ({sortie.name}, {len(items)} point(s))")


def ecrire_flux_menu() -> None:
    """build/rss-menu.xml : les documents du Menu qui ont une date (en-tête « date »), du plus récent au plus ancien.
    Sans document daté, le fichier est retiré : pas de flux vide."""
    from .menu import charger_arbre, flux_du_menu
    from .rss import render_rss
    items = flux_du_menu(charger_arbre())
    sortie = BUILD / "rss-menu.xml"
    if not items:
        sortie.unlink(missing_ok=True)
        return
    sortie.write_text(render_rss(
        items, titre=f"{NOM_SITE} : le Menu",
        adresse_flux=f"{URL_SITE}/rss-menu.xml",
        description="Les documents du Menu de KiosKe, datés par leur en-tête « date »."), encoding="utf-8")
    print(f"OK : flux du Menu écrit ({sortie.name}, {len(items)} document(s))")


def ecrire_flux_rss(items: list[dict], categories: dict[str, str]) -> None:
    flux = BUILD / "rss.xml"
    flux.write_text(render_rss(items), encoding="utf-8")
    print(f"OK : flux RSS écrit dans {flux.relative_to(ROOT)} ({min(len(items), RSS_MAX)} article(s))")

    # Pas de flux par catégorie : leur adresse dépend du nom de la catégorie, et elle disparaîtrait avec
    # une réorganisation. Le dossier rss/ d'un ancien build est retiré ; la publication retire ses copies.

def ecrire_page_rss(categories: dict[str, str], items: list[dict]) -> None:
    """Écrit build/rss.html : page de découverte des flux RSS par catégorie."""
    BUILD.mkdir(parents=True, exist_ok=True)
    page = render_rss_page(categories, items)
    sortie = BUILD / "rss.html"
    tmp = sortie.with_name(sortie.name + ".tmp")
    tmp.write_text(page, encoding="utf-8")
    tmp.replace(sortie)
    print(f"OK : page RSS écrite dans {sortie.relative_to(ROOT)}")


def ecrire_pages_articles(items: list[dict], previews: dict[str, dict]) -> dict[str, str]:
    """Écrit les pages statiques pour chaque article dans build/articles/."""
    from .rendu import valeurs_barre
    barre = valeurs_barre(len(items), len({i["key"] for i in items}))
    articles_dossier = BUILD / "articles"
    written = 0

    # Générer les previews "carte Pokémon" pour les articles
    print("[previews] génération des previews 'carte Pokémon'...")
    # Même image que la page de l'article (rendu_statique.py) : celle de l'aperçu d'abord, sinon celle du flux.
    # Avant, seule celle du flux était prise : les sources sans image dans leur flux avaient une carte sans photo.
    images_map = {item["link"]: previews.get(item["link"], {}).get("image") or item.get("image") or "" for item in items}
    article_previews = generer_previews(items, images_map, telecharger=True)

    # Trier par date décroissante (plus récents en premier) pour Précédent/Suivant
    epoque = datetime.min.replace(tzinfo=timezone.utc)
    items_sorted = sorted(items, key=lambda i: i["date"] or epoque, reverse=True)

    for item in items_sorted:
        art_id = article_id(item["link"])
        title = previews.get(item["link"], {}).get("title") or item["title"]
        art_slug = slug_article(title, item["link"])

        # Chercher prev/next en fonction de la position dans la liste triée
        prev_article = None
        next_article = None
        for i, other in enumerate(items_sorted):
            if other["link"] == item["link"]:
                if i > 0:
                    prev_article = items_sorted[i - 1]
                if i < len(items_sorted) - 1:
                    next_article = items_sorted[i + 1]
                break

        # Utiliser le preview généré s'il existe
        preview_image = article_previews.get(item["link"], "")
        page = render_article_page(item, previews.get(item["link"], {}), prev_article, next_article, previews, preview_image, barre=barre)
        sortie = articles_dossier / f"{art_id}-{art_slug}" / "index.html"
        ecrire_si_change(sortie, page)
        written += 1

    # Purger les anciens articles
    if articles_dossier.exists():
        attendus = {f"{article_id(i['link'])}-{slug_article(previews.get(i['link'], {}).get('title') or i['title'], i['link'])}" for i in items}
        for ancien in articles_dossier.iterdir():
            if ancien.is_dir() and ancien.name not in attendus:
                shutil.rmtree(ancien)
                print(f"supprimé (article disparu) : {ancien.relative_to(ROOT)}")

    print(f"OK : {written} page(s) d'article(s) écrite(s) dans {articles_dossier.relative_to(ROOT)}/")
    return article_previews


def avec_cartes_apercu(items: list[dict], cartes: dict[str, str]) -> list[dict]:
    """Articles dont l'image de repli est la carte « carte Pokémon » générée, quand ni l'aperçu ni le flux n'ont
    d'image. Les pages, les panneaux, les galeries et la recherche lisent « aperçu, puis flux » : ils prennent
    cette carte comme les autres images, comme la fenêtre de l'article ouvert (qui la montre en image de partage)."""
    def adresse(carte: str) -> str:
        if not carte or carte.startswith(("/", "http")):
            return carte
        return "/" + carte
    return [{**item, "image": item.get("image") or adresse(cartes.get(item["link"], ""))} for item in items]


def ecrire_pages_categories(items: list[dict], previews: dict[str, dict],
                            categories: dict[str, str]) -> None:
    """Écrit les pages statiques pour chaque catégorie dans build/categories/."""
    from .rendu import valeurs_barre
    barre = valeurs_barre(len(items), len({i["key"] for i in items}))
    # Grouper les articles par source
    groupes: dict[str, list[dict]] = {}
    noms: dict[str, str] = {}
    for item in items:
        groupes.setdefault(item["key"], []).append(item)
        noms.setdefault(item["key"], item["source"])

    # Regrouper par catégorie
    par_categorie: dict[str, list[str]] = {}
    for cle in groupes:
        par_categorie.setdefault(categories.get(cle, AUTRES), []).append(cle)

    categories_dossier = BUILD / "categories"
    cat_slugs = slugs_categories(list(par_categorie.keys()))
    written = 0

    for categorie, sources_keys in par_categorie.items():
        cat_slug = cat_slugs[categorie]
        # Assembler TOUS les articles de la catégorie et les trier par date
        all_articles = []
        for source_key in sources_keys:
            all_articles.extend(groupes[source_key])

        # Trier par date décroissante (plus récents d'abord)
        all_articles.sort(key=lambda i: i["date"] or datetime.min.replace(tzinfo=timezone.utc), reverse=True)

        page = render_category_page(categorie, all_articles, previews, barre=barre)
        sortie = categories_dossier / cat_slug / "index.html"
        ecrire_si_change(sortie, page)
        written += 1

    # Purger les anciennes catégories
    if categories_dossier.exists():
        attendus = set(cat_slugs.values())
        for ancien in categories_dossier.iterdir():
            if ancien.is_dir() and ancien.name not in attendus:
                shutil.rmtree(ancien)
                print(f"supprimé (catégorie disparue) : {ancien.relative_to(ROOT)}")

    print(f"OK : {written} page(s) de catégorie(s) écrite(s) dans {categories_dossier.relative_to(ROOT)}/")


def image_index(image: str) -> str:
    """Adresse d'image pour articles-index.json : externe (http/https, //) telle quelle, chemin local avec un « / »."""
    if not image or image.startswith(("/", "http://", "https://")):
        return image or ""
    return "/" + image


def ecrire_index_articles(items: list[dict], previews: dict[str, dict], categories: dict[str, str]) -> None:
    """Génère un index JSON de tous les articles pour la recherche JavaScript."""
    index = []
    for item in items:
        # Utiliser le titre du preview si disponible (pour que les slugs correspondent)
        title = previews.get(item["link"], {}).get("title") or item.get("title", "")
        summary = item.get("summary", "")
        source = item.get("source", "")
        category = categories.get(item["key"], "")
        link = item.get("link", "")
        # Même image que la page de l'article et que les cartes des panneaux (images_map, construire) : celle de
        # l'aperçu d'abord, sinon celle du flux. Avant, seule celle du flux : des cartes de recherche sans photo.
        # Filtrée par image_affichable, comme les cartes et les pages : jamais un fichier local disparu (404).
        image = image_affichable(previews.get(link, {}).get("image") or item.get("image", "") or "")
        date = item.get("date")

        # Générer l'ID et le slug pour construire l'URL
        ident = article_id(link)
        slug = slug_article(title, link)
        url = f"/articles/{ident}-{slug}/"

        # Date au format français
        date_str = ""
        if date:
            date_paris = date.astimezone(ZoneInfo("Europe/Paris")) if hasattr(date, 'astimezone') else date
            date_str = f"{date_paris:%d/%m/%Y}"

        # Host du lien
        host = urlparse(link).netloc.removeprefix("www.")

        # Image : une adresse externe (https://…) reste telle quelle ; seul un chemin local (img/…) prend un « / ».
        # Avant, toute image prenait un « / » : « /https://… » était demandé au site (404 en série, et ban par la
        # jail générale nginx-404 dès qu'une recherche ou les favoris affichaient beaucoup de résultats).
        image_abs = image_index(image)

        index.append({
            "title": title,
            "summary": summary,
            "source": source,
            "category": category,
            "link": link,
            "url": url,
            "image": image_abs,
            "date": date_str,
            "host": host,
            "searchText": f"{title} {summary} {source} {category}".lower()
        })

    output_file = BUILD / "articles-index.json"
    with open(output_file, "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, indent=2)
    print(f"index : {len(index)} article(s) indexé(s) dans {output_file.relative_to(ROOT)}")


def migrer_ancienne_structure() -> None:
    """Transition (réorganisation du 2026-11-11) : les images étaient dans img/ à la racine du projet.
    Elles sont déplacées une fois dans build/img/, pour ne pas tout retélécharger."""
    ancien, nouveau = ROOT / "img", BUILD / "img"
    if ancien.is_dir() and not nouveau.exists():
        BUILD.mkdir(parents=True, exist_ok=True)
        ancien.rename(nouveau)
        print(f"migration : {ancien.name}/ déplacé dans {nouveau.relative_to(ROOT)}/")


def construire(args: argparse.Namespace) -> None:
    """Construit build/. Un seul build à la fois (verrou partagé avec la publication)."""
    with verrou():
        print("\n" + "="*60)
        print("CONSTRUCTION DU SITE")
        print("="*60 + "\n")

        migrer_ancienne_structure()

        # === Chargement des sources ===
        print("1. CHARGEMENT DES SOURCES")
        ignored, names = read_local(args.local)
        urls = [u for u in read_feeds(args.rss) if u not in ignored]
        chaines = read_twitch(args.tw)
        print(f"   • {len(urls)} flux RSS dans {args.rss.name} ({len(ignored)} ignoré(s))")
        print(f"   • {len(chaines)} chaîne(s) Twitch")
        sources_actives = set(urls) | {f"twitch:{n}" for n in chaines}
        print(f"   → {len(sources_actives)} source(s) active(s)\n")

        # === Chargement des articles ===
        print("2. CHARGEMENT DES ARTICLES")
        historique = Historique(HISTORIQUE_DB)
        if not args.simple:
            items = []
            print(f"   • Lecture des flux RSS...")
            items.extend(charger_flux(urls, names))   # sites en pause après un 429 : sautés (flux.py)
            print(f"      → {len(items)} article(s) trouvé(s)")

            if not args.no_twitch:
                print(f"   • Chargement Twitch...")
                twitch_items = load_twitch(chaines, TWITCH_SCAN, use_cache=not args.no_cache)
                items.extend(twitch_items)
                print(f"      → {len(twitch_items)} vidéo(s) Twitch")

            historique.enregistrer(items)
            print(f"   • Historique enregistré\n")
        else:
            print(f"   • Mode --simple (aucun appel réseau)\n")

        # On affiche les articles des sources encore listées (les autres restent en base).
        items = limiter_par_source(historique.charger(sources_actives), ARTICLES_PAR_SOURCE)
        historique.fermer()
        print(f"   → {len(items)} article(s) affiché(s) pour {len(sources_actives)} source(s)\n")

        # === Génération des aperçus ===
        print("3. GÉNÉRATION DES APERÇUS")
        links = [i["link"] for i in items if i.get("kind") != "twitch"]
        if args.simple:
            print(f"   • Mode --simple : utilisation du cache existant")
            previews = apercus.apercus_des_liens(apercus.lire_cache(), links)
            print(f"      → {len(previews)} aperçu(s) du cache\n")
        elif args.no_previews:
            print(f"   • Mode --no-previews (pas d'aperçus)")
            previews = {}
            print(f"      → 0 aperçu(s)\n")
        else:
            print(f"   • Visite des pages pour les aperçus...")
            previews = apercus.load_previews(links, use_cache=not args.no_cache)
            print(f"      → {len(previews)} aperçu(s) généré(s)\n")

        # === Images ===
        print("4. TRAITEMENT DES IMAGES")
        image_urls = [i.get("image") for i in items] + [p.get("image") for p in previews.values()]
        image_urls = [u for u in image_urls if u]
        correspondance = telecharger_images(image_urls, telecharger=not args.simple)
        print(f"   • {len(correspondance)} image(s) traitée(s)")
        appliquer_images(items, previews, correspondance)

        # Purge : seulement avec les fichiers de sources habituels et tous les aperçus, sinon on effacerait à tort.
        if args.rss == FLUX_RSS and args.tw == CHAINES_TWITCH and not args.no_previews:
            supprimees = purger_images(set(correspondance.values()))
            if supprimees:
                print(f"   • {supprimees} image(s) inutilisée(s) supprimée(s)")
        print()

        # === Catégories ===
        print("5. LECTURE DES CATÉGORIES")
        categories = read_categories(args.rss, args.tw)
        panneaux = read_panneaux(args.rss, args.tw)
        nb_categories = len(set(categories.values()))
        print(f"   → {nb_categories} catégorie(s) lue(s)\n")

        # === Génération des pages statiques ===
        print("6. GÉNÉRATION DES PAGES STATIQUES")
        cartes = ecrire_pages_articles(items, previews)
        items_apercu = avec_cartes_apercu(items, cartes)   # image de repli : la carte générée
        ecrire_pages_categories(items_apercu, previews, categories)

        # === Index JSON ===
        print("7. GÉNÉRATION DE L'INDEX")
        ecrire_index_articles(items_apercu, previews, categories)
        print()

        # === Pages principales ===
        print("8. GÉNÉRATION DES PAGES PRINCIPALES")
        classement = classement_du_site(items_apercu)
        ecrire_page(items_apercu, previews, categories, panneaux, classement)
        ecrire_flux_plus_lus(classement[:PLUS_LUS_NOMBRE])   # le flux garde ses N premiers ; la galerie a tout
        ecrire_flux_menu()   # avant la page RSS, qui liste les flux présents
        ecrire_flux_mises_a_jour()
        ecrire_page_rss(categories, items)
        ecrire_entree()
        ecrire_code_de_conduite(items)
        if not args.simple:
            ecrire_flux_rss(items, categories)
        print("   • Page Menu (documents de menu/)")
        ecrire_menu(len(items), len({i["key"] for i in items}))
        ecrire_page_favoris(items)   # dans build/menu/ : après ecrire_menu, qui reconstruit ce dossier

        # === Fichiers statiques ===
        print("9. COPIE DES FICHIERS STATIQUES")
        ecrire_bundle_js()
        copier_css_themes()
        copier_statiques()
        print(f"   → Sitemap : {ecrire_sitemap()} adresse(s)")
        print(f"   → Service worker : {version_service_worker()}")
        print(f"   → Fichiers statiques copiés\n")

        print("="*60)
        print("✓ CONSTRUCTION TERMINÉE")
        print("="*60 + "\n")


def main(argv: list[str] | None = None) -> None:
    construire(analyser_arguments(argv))
