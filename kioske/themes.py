"""Thèmes du site, décrits dans kioske.cfg (sections [theme.<nom>]).

Le build pose le thème par défaut sur <html> (attributs data-…) et donne la liste des thèmes à
static/theme.js, qui applique le choix du visiteur ; la pluie est dans static/pluie.js (chargé pour les thèmes qui en ont une). Le CSS peut être différent
selon le thème (clé `css` optionnelle, défaut : style.css).
"""
from __future__ import annotations

import configparser
import hashlib
import json
import re

from .config import CFG, CONFIG, PAQUET
from .config import GALERIES_DEFAUT, CHAINES_TWITCH, FLUX_RSS
from .sources import read_categories, read_panneaux
from .texte import esc, slug_categorie


def _categories_galerie() -> list[dict]:
    """Catégories de la veille groupées par panneau (ordre du fichier) : une galerie par catégorie, réglable dans Paramètres.
    Forme : [{"panneau": "LGBT", "categories": [{"slug": "lgbt-fr", "nom": "LGBT: FR"}, ...]}, ...]."""
    categories = read_categories(FLUX_RSS, CHAINES_TWITCH)
    panneaux = read_panneaux(FLUX_RSS, CHAINES_TWITCH)
    groupes: dict[str, dict] = {}
    for source, nom in categories.items():
        panneau = panneaux.get(source, "")
        groupe = groupes.setdefault(panneau, {"panneau": panneau, "categories": []})
        if all(c["nom"] != nom for c in groupe["categories"]):
            groupe["categories"].append({"slug": slug_categorie(nom), "nom": nom})
    return list(groupes.values())


CATEGORIES_GALERIE = _categories_galerie()


# Ligne « @import url("<feuille>.css"); » en tête d'une feuille de thème (commentaire possible derrière) : les
# thèmes néon importent ainsi leur partie commune, kioske/style_neon_commun.css.
MOTIF_IMPORT_LOCAL = re.compile(r'^@import url\("([\w.-]+\.css)"\);[^\n]*\n', re.M)


def lire_css_theme(nom_fichier: str) -> str:
    """Texte d'une feuille de thème de kioske/, chaque @import local remplacé par le contenu de la feuille importée.

    Le remplacement se fait au build : laissé tel quel, l'@import coûterait une requête de plus, bloquante, vers une
    feuille que le build ne copie pas (404, que fail2ban compte comme une sonde). L'@import est en tête : la partie
    commune passe avant les couleurs du thème, comme une feuille importée par le navigateur. Un seul niveau : une
    feuille importée n'importe rien elle-même (sinon le build s'arrête).
    """
    texte = (PAQUET / nom_fichier).read_text(encoding="utf-8")

    def contenu_importe(correspondance: re.Match) -> str:
        importee = PAQUET / correspondance.group(1)
        if not importee.exists():
            raise SystemExit(f"{nom_fichier} : feuille importée « {correspondance.group(1)} » introuvable dans kioske/")
        return importee.read_text(encoding="utf-8").rstrip("\n") + "\n\n"

    texte = MOTIF_IMPORT_LOCAL.sub(contenu_importe, texte)
    if MOTIF_IMPORT_LOCAL.search(texte):
        raise SystemExit(f"{nom_fichier} : @import imbriqué (une feuille importée ne doit rien importer)")
    return texte


def url_css_versionnee(css: str) -> str:
    """URL de la feuille de thème suivie de son empreinte (?v=…), calculée sur son contenu.

    Quand le CSS change, l'URL change : le navigateur ne reprend pas sa copie HTTP et un ancien
    service worker (cache-first) ne retrouve pas l'ancienne feuille. Le nom du fichier ne change pas.
    L'empreinte porte sur la feuille telle que le build l'écrit (partie commune comprise) : une retouche de
    style_neon_commun.css change aussi l'URL des thèmes qui l'importent.
    """
    if not css:
        return css
    fichier = PAQUET / css.lstrip("/")
    if not fichier.exists():
        return css
    contenu = lire_css_theme(css.lstrip("/"))
    return f"{css}?v={hashlib.sha256(contenu.encode('utf-8')).hexdigest()[:12]}"

# Fonds possibles (clé `fond` d'un thème). Le dessin est dans style_default.css : html[data-fond="…"].
FONDS = ("noir",)


def charger_themes(cfg: configparser.ConfigParser = CFG) -> tuple[list[dict], str]:
    """Tous les thèmes de kioske.cfg, et le thème par défaut (clé `theme` de [site]).
    S'arrête avec un message clair si une valeur manque ou est invalide."""
    chemin = CONFIG
    defaut = cfg.get("site", "theme", fallback="")
    themes = []
    for section in cfg.sections():
        if not section.startswith("theme."):
            continue
        ident = section.removeprefix("theme.")
        try:
            theme = {k: cfg.get(section, k) for k in ("nom", "fond", "pluie", "opacite_panneau")}
            # Couleurs optionnelles de la pluie matricielle
            for couleur_key in ("pluie_tete", "pluie_haut", "pluie_moyen", "pluie_bas"):
                if cfg.has_option(section, couleur_key):
                    theme[couleur_key] = cfg.get(section, couleur_key)
        except configparser.Error as exc:
            raise SystemExit(f"thème « {ident} » incomplet dans {chemin.name} : {exc}")
        # Clé css optionnelle (défaut : style.css)
        theme["css"] = cfg.get(section, "css", fallback="style.css")
        if theme["fond"] not in FONDS:
            raise SystemExit(f"fond « {theme['fond']} » inconnu dans {ident} (valeurs : {', '.join(FONDS)})")
        try:
            opacite = int(theme["opacite_panneau"])
        except ValueError:
            raise SystemExit(f"opacite_panneau « {theme['opacite_panneau']} » dans {ident} : nombre entier attendu (0 à 100)")
        if not 0 <= opacite <= 100:
            raise SystemExit(f"opacite_panneau {opacite} dans {ident} : valeur entre 0 et 100 attendue")
        theme["opacite_panneau"] = opacite
        if theme["pluie"] not in ("oui", "non"):
            raise SystemExit(f"pluie « {theme['pluie']} » dans {ident} : valeur attendue oui ou non")
        theme["pluie"] = theme["pluie"] == "oui"
        theme["id"] = ident
        themes.append(theme)
    ids = [t["id"] for t in themes]
    if not themes:
        raise SystemExit(f"aucun thème dans {chemin.name} (sections [theme.<nom>])")
    if defaut not in ids:
        raise SystemExit(f"thème par défaut « {defaut} » absent de {chemin.name} (disponibles : {', '.join(ids)})")
    return themes, defaut


def charger_css_theme() -> str:
    """CSS du thème par défaut (chargé au build)."""
    themes, defaut = charger_themes()
    theme_defaut = next(t for t in themes if t["id"] == defaut)
    css_url = theme_defaut.get("css", "")
    # Si c'est une URL web (/style_trans.css), enlever le slash et trouver le fichier local
    if css_url.startswith("/"):
        css_fichier = css_url.lstrip("/")
    else:
        css_fichier = css_url if css_url else "style.css"
    chemin_css = PAQUET / css_fichier
    if not chemin_css.exists():
        raise SystemExit(f"fichier CSS « {css_fichier} » du thème « {defaut} » introuvable (expected: {chemin_css})")
    return lire_css_theme(css_fichier)


def _morceaux_de_page() -> tuple[str, str, str, str]:
    """Les quatre morceaux que chaque page reprend tels quels (voir les constantes ci-dessous)."""
    themes, defaut = charger_themes()
    d = next(t for t in themes if t["id"] == defaut)
    attributs = f'data-theme="{esc(d["id"])}" data-fond="{d["fond"]}" data-pluie="{"oui" if d["pluie"] else "non"}"'
    variables = f"--panneau-opacite: {d['opacite_panneau'] / 100:g};"
    donnees = json.dumps(
        {"defaut": defaut,
         "galeries": GALERIES_DEFAUT,   # galeries de l'accueil affichées par défaut (kioske.cfg)
         "categories": CATEGORIES_GALERIE,   # une galerie par catégorie (Paramètres)
         "themes": [{
             "id": t["id"],
             "fond": t["fond"],
             "pluie": t["pluie"],
             "opacite": t["opacite_panneau"],
             "css": url_css_versionnee(t.get("css", "")),
             "pluie_tete": t.get("pluie_tete", ""),
             "pluie_haut": t.get("pluie_haut", ""),
             "pluie_moyen": t.get("pluie_moyen", ""),
             "pluie_bas": t.get("pluie_bas", "")
          }
          for t in themes]},
        ensure_ascii=False).replace("</", "<\\/")
    script = (f'<script type="application/json" id="kioske-themes">{donnees}</script>\n'
              '<script src="/theme.js"></script>')
    boutons = "".join(
        f'<button type="button" class="theme-bouton" data-theme-id="{esc(t["id"])}"'
        f' aria-pressed="{"true" if t["id"] == defaut else "false"}">{esc(t["nom"])}</button>'
        for t in themes
    )
    choix = f'<div class="choix-theme" role="group" aria-label="Thème du site">{boutons}</div>'
    return attributs, variables, script, choix


# CSS : feuille de style du thème par défaut (chargée au build).
CSS = charger_css_theme() + "\n" + (PAQUET / "style_porte.css").read_text(encoding="utf-8")
# CSS_FAVORIS : halo et reflet des cartes de favoris (kioske/style_favoris.css), ajouté à la page d'accueil seule.
# Les couleurs des types de mythiques (kioske.cfg, [mythique.<nom>]) suivent, générées par kioske/mythiques.py.
from .mythiques import css_types  # noqa: E402
CSS_FAVORIS = (PAQUET / "style_favoris.css").read_text(encoding="utf-8") + "\n" + css_types()
# CSS_MENU : mise en page de la page Menu et de la barre du haut (kioske/style_menu.css),
# ajouté à l'accueil et à la page Menu.
CSS_MENU = (PAQUET / "style_menu.css").read_text(encoding="utf-8")
# ATTRIBUTS_HTML : attributs du thème par défaut, à poser sur <html>.
# VARIABLES_HTML : sa variable CSS, à mettre dans l'attribut style de <html>.
# SCRIPT_THEME   : à mettre dans <head> — liste des thèmes, puis static/theme.js.
# CHOIX_THEME    : boutons de choix du thème (sans JavaScript, seul le thème par défaut s'affiche).
ATTRIBUTS_HTML, VARIABLES_HTML, SCRIPT_THEME, CHOIX_THEME = _morceaux_de_page()

def attributs_du_theme(identifiant: str) -> tuple[str, str]:
    """Attributs et variables de <html> pour un thème donné (la page d'entrée reprend le néon trans)."""
    themes, _ = charger_themes()
    d = next((t for t in themes if t["id"] == identifiant), None)
    if d is None:   # message clair au lieu d'un StopIteration nu (ex. [theme.trans] renommé dans kioske.cfg)
        connus = ", ".join(t["id"] for t in themes)
        raise SystemExit(f"thème « {identifiant} » absent de kioske.cfg (thèmes connus : {connus})")
    attributs = f'data-theme="{esc(d["id"])}" data-fond="{d["fond"]}" data-pluie="{"oui" if d["pluie"] else "non"}"'
    return attributs, f"--panneau-opacite: {d['opacite_panneau'] / 100:g};"
