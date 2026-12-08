"""Page Menu : des documents Markdown, écrits en pages statiques au build (comme les articles).

Arborescence (dossier menu/ à la racine du projet) :

    menu/<categorie>/<document>.md
    menu/<categorie>/<sous-categorie>/<document>.md

Le dossier de premier niveau est une catégorie, celui de second niveau une sous-catégorie. Un dossier
plus profond est ignoré (signalé au build). Le nom du fichier .md donne l'adresse du document.

En tête de fichier, un bloc facultatif (sans bibliothèque YAML : une clé par ligne) :

    ---
    titre: Titre affiché
    description: Une phrase sous le titre
    ordre: 10
    date: 27/11/2026
    sommaire: oui
    ---

« sommaire: oui » met en tête du document un encadré « Sur cette page » : un lien par titre « ## »
(_sommaire_de_page). Pour une page longue, comme « Comment ça marche ? » (Fonctionnement.md).

Un dossier peut avoir un fichier _dossier.md, dont seul le bloc de tête compte : titre, description et
ordre de la catégorie ou de la sous-catégorie. Sans ordre, les éléments suivent l'ordre alphabétique,
après ceux qui en ont un. Les fichiers et dossiers dont le nom commence par un point ou un _ sont ignorés.

Un fichier .md à la racine de menu/ devient une catégorie, comme un dossier : son titre et son ordre
viennent de son bloc de tête (ou de son nom), et son contenu est l'unique document de la catégorie, à
l'adresse /menu/<nom>/. Exception : menu/index.md (facultatif) est le texte d'introduction de la
page d'index, rendu en Markdown au-dessus du sommaire ; il n'est pas une catégorie.

Sorties (dans build/menu/) : index.html (la liste, avec le sommaire) et une page par document,
menu/<catégorie>/[<sous-catégorie>/]<document>/index.html, avec le même sommaire.

Forme de l'arbre (charger_arbre) : une liste de catégories
    {titre, slug, description, ordre, entrees: [document…], sous: [sous-catégorie…], fichier?}
où une sous-catégorie a les mêmes clés sans « sous », et un document (entrée)
    {titre, slug, chemin, description, date, ordre, html, sommaire_page}.
"""
from __future__ import annotations

import hashlib
import html as module_html
import re
import shutil
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import markdown

from .config import BUILD, MENU, NOM_SITE, URL_SITE
from .rendu import page_statique
from .texte import cle_alphabetique, esc, slug_categorie
from .themes import CHOIX_THEME

DOSSIER_WEB = "menu"                # build/menu/ et adresse /menu/
URL_MENU = "/" + DOSSIER_WEB + "/"
DOSSIER_IMAGES = "img"              # menu/img/ : images des documents, jamais une catégorie
EXTENSIONS_IMAGES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif"}
FICHIER_INTRO = "index.md"          # texte d'introduction de la page d'index (racine de menu/)
FICHIER_DOSSIER = "_dossier.md"     # titre, description et ordre d'une catégorie ou sous-catégorie
FICHIER_MISES_A_JOUR = "Mise_à_jours.md"   # page Mise à jour : un élément de flux RSS par point
# extra : tableaux, code délimité, notes ; sane_lists : listes propres ; nl2br : un saut de ligne dans un
# paragraphe reste un saut ; toc : une ancre par titre (liens vers une section, flux des mises à jour)
EXTENSIONS_MARKDOWN = ["extra", "sane_lists", "nl2br", "toc"]
PARIS = ZoneInfo("Europe/Paris")
TITRE_FLUX_MAX = 120                # longueur maximale d'un titre du flux des mises à jour

_FRONT_MATTER = re.compile(r"\A---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|\Z)", re.S)
# Titre « ## » tel que Markdown l'écrit, avec l'ancre de l'extension toc : <h2 id="ancre">texte</h2>
_TITRE_SECTION = re.compile(r'<h2 id="([^"]+)">(.*?)</h2>', re.S)
_BALISE = re.compile(r"<[^>]+>")
# Ligne qui ouvre ou ferme un bloc de code délimité (``` ou ~~~) : son contenu n'est jamais retouché
_CLOTURE_CODE = re.compile(r"^\s*(```|~~~)")


def separer_front_matter(texte: str) -> tuple[dict[str, str], str]:
    """(bloc de tête en dictionnaire, corps du document). Sans bloc : ({}, texte).
    Clés en minuscules ; guillemets autour d'une valeur retirés. Une ligne sans « : » est ignorée."""
    correspondance = _FRONT_MATTER.match(texte)
    if not correspondance:
        return {}, texte
    meta: dict[str, str] = {}
    for ligne in correspondance.group(1).splitlines():
        cle, deux_points, valeur = ligne.partition(":")
        if deux_points and cle.strip():
            meta[cle.strip().lower()] = valeur.strip().strip("\"'")
    return meta, texte[correspondance.end():]


def _titre_du_nom(nom: str) -> str:
    """Titre affiché à partir d'un nom de fichier ou de dossier : « _ » et « - » comptent comme des espaces."""
    return re.sub(r"\s+", " ", re.sub(r"[_-]", " ", nom)).strip()


def _ordre(meta: dict[str, str]) -> int | None:
    """La clé « ordre » du bloc de tête en nombre, ou None si elle manque ou n'est pas un nombre entier."""
    try:
        return int(meta["ordre"])
    except (KeyError, ValueError):
        return None


def _trier(elements: list[dict]) -> list[dict]:
    """Ordre demandé d'abord (ordre croissant), puis alphabétique ; les éléments sans ordre suivent."""
    # (sans ordre ?, ordre, titre) : False passe avant True, donc les éléments ordonnés d'abord
    return sorted(elements, key=lambda element: (element["ordre"] is None, element["ordre"] or 0,
                                                 cle_alphabetique(element["titre"])))


def _midi_a_paris(annee: int, mois: int, jour: int) -> datetime | None:
    """Le jour donné à midi, heure de Paris ; None si la date n'existe pas (31/11…).
    Midi : les dates du Menu n'ont pas d'heure, et midi reste le même jour quel que soit le fuseau du lecteur RSS."""
    try:
        return datetime(annee, mois, jour, 12, 0, tzinfo=PARIS)
    except ValueError:
        return None


# ----- Fichiers et dossiers de menu/ ---------------------------------------------------------------------------

def _visible(chemin: Path) -> bool:
    """Un nom qui commence par « . » (fichiers cachés, .obsidian/) ou « _ » (_dossier.md, brouillons) est ignoré."""
    return not chemin.name.startswith((".", "_"))


def _dossiers(dossier: Path) -> list[Path]:
    """Sous-dossiers visibles, dans l'ordre alphabétique des noms ; le dossier des images n'en fait pas partie."""
    return sorted(chemin for chemin in dossier.iterdir()
                  if chemin.is_dir() and _visible(chemin) and chemin.name != DOSSIER_IMAGES)


def _documents(dossier: Path) -> list[Path]:
    """Fichiers .md visibles du dossier (pas des sous-dossiers), dans l'ordre alphabétique des noms."""
    return sorted(fichier for fichier in dossier.glob("*.md") if fichier.is_file() and _visible(fichier))


def _slugs_uniques(noms: list[str]) -> list[str]:
    """Un slug par nom, sans doublon dans le même dossier (« -2 », « -3 » ajoutés au besoin)."""
    utilises: set[str] = set()
    slugs = []
    for nom in noms:
        base = slug_categorie(nom)
        slug, numero = base, 2
        while slug in utilises:
            slug, numero = f"{base}-{numero}", numero + 1
        utilises.add(slug)
        slugs.append(slug)
    return slugs


def _meta_dossier(dossier: Path) -> dict[str, str]:
    """Bloc de tête du _dossier.md d'un dossier (titre, description, ordre) ; {} sans fichier."""
    fichier = dossier / FICHIER_DOSSIER
    if not fichier.is_file():
        return {}
    meta, _corps = separer_front_matter(fichier.read_text(encoding="utf-8"))
    return meta


# ----- Markdown → HTML -----------------------------------------------------------------------------------------
# Deux temps : le texte Markdown est préparé (_sous_listes, _espaces_conserves), converti par Python-Markdown,
# puis le HTML obtenu est retouché par des fonctions qui font chacune une seule chose (_ameliorer).

LIGNE_DE_LISTE = re.compile(r"^(\s*)([-*+]|\d+[.)])\s+\S")


def _sous_listes(corps: str) -> str:
    """Les sous-puces s'écrivent avec 2, 3 ou 4 espaces : Python-Markdown n'en reconnaît qu'avec 4. Chaque retrait
    de liste est ramené au niveau le plus proche, à 4 espaces par niveau. Les blocs de code ne changent pas."""
    sortie: list[str] = []
    dans_code = False
    niveaux: list[int] = []        # retraits des niveaux ouverts, du plus externe au plus profond
    for ligne in corps.split("\n"):
        if _CLOTURE_CODE.match(ligne):
            dans_code = not dans_code
        if dans_code or not ligne.strip():
            sortie.append(ligne)
            continue
        puce = LIGNE_DE_LISTE.match(ligne)
        if puce:
            retrait = len(puce.group(1).expandtabs(4))
            # Un retrait plus petit referme les niveaux plus profonds ; un retrait plus grand en ouvre un
            while niveaux and niveaux[-1] > retrait:
                niveaux.pop()
            if not niveaux or niveaux[-1] < retrait:
                niveaux.append(retrait)
            sortie.append(" " * (4 * (len(niveaux) - 1)) + ligne.lstrip())
        else:
            if ligne[:1] not in (" ", "\t"):
                niveaux = []               # retour au texte sans retrait : la liste est finie
            sortie.append(ligne)
    return "\n".join(sortie)


def _espaces_conserves(corps: str) -> str:
    """Les lignes vides de plus restent visibles : chaque ligne vide en trop devient un espace (une ligne vide
    de la page). Les blocs de code ne changent pas. Une ligne vide suffit pour séparer deux blocs, comme avant."""
    sortie: list[str] = []
    dans_code = False
    vides = 0
    for ligne in corps.split("\n"):
        if _CLOTURE_CODE.match(ligne):
            dans_code = not dans_code
        if not dans_code and ligne.strip() == "":
            vides += 1
            continue
        if vides:
            sortie.append("")                       # la ligne vide qui sépare les blocs
            for _ in range(vides - 1):              # chaque ligne vide en plus : un espace
                sortie += ['<p class="menu-espace">&nbsp;</p>', ""]
            vides = 0
        sortie.append(ligne)
    return "\n".join(sortie) + "\n"


def _figures_images(html: str) -> str:
    """Une image seule dans son paragraphe devient une figure centrée, avec son texte alternatif (alt) dessous.
    Sans alt, pas de légende. Une image au milieu d'un texte reste dans le paragraphe."""
    def figure(correspondance: re.Match) -> str:
        image = correspondance.group(1)
        alt = re.search(r'\balt="([^"]*)"', image)
        legende = f'<figcaption>{alt.group(1)}</figcaption>' if alt and alt.group(1).strip() else ""
        return f'<figure class="menu-image">{image}{legende}</figure>'
    return re.sub(r'<p>\s*(<img\b[^>]*?/?>)\s*</p>', figure, html)


def _html_du_markdown(corps: str) -> str:
    """HTML d'un document : lignes vides et espaces conservés. Après un saut de ligne (nl2br), le retour à la
    ligne du HTML est retiré : la feuille de style (white-space: pre-wrap, style_menu.css) garde les espaces et
    le retrait de la ligne suivante, sans créer de ligne en plus."""
    html = markdown.markdown(_espaces_conserves(_sous_listes(corps)), extensions=EXTENSIONS_MARKDOWN)
    return _figures_images(html.replace("<br />\n", "<br />"))


def _sommaire_de_page(html: str) -> str:
    """Encadré « Sur cette page » : un lien vers chaque titre « ## » du document, dans l'ordre. Une page longue se
    parcourt alors d'un coup d'œil, et on saute à la bonne section sans tout faire défiler. Le texte d'un titre
    est repris sans ses balises (un **gras** dans un titre ne passe pas dans le lien), puis réécrit par esc : on
    le décode d'abord (unescape), sinon un « & » déjà écrit « &amp; » par Markdown deviendrait « &amp;amp; ».
    Moins de deux titres : pas d'encadré (rien à parcourir)."""
    titres = _TITRE_SECTION.findall(html)
    if len(titres) < 2:
        return ""
    liens = "".join('<li><a href="#' + esc(ancre) + '">' + esc(module_html.unescape(_BALISE.sub("", texte)).strip())
                    + "</a></li>" for ancre, texte in titres)
    # Pas de <h2> pour « Sur cette page » : il passerait avant les sections dans le plan de la page
    return ('<nav class="menu-sur-page" aria-labelledby="titre-sur-page">'
            '<p class="menu-sur-page-titre" id="titre-sur-page">Sur cette page</p><ul>' + liens + "</ul></nav>")


def _choix_theme(html: str) -> str:
    """Le repère [[choix-theme]] (seul dans son paragraphe) devient les boutons de thème du menu."""
    return html.replace("<p>[[choix-theme]]</p>", f'<div class="choix-theme">{CHOIX_THEME}</div>')


def _ameliorer(html: str, base: str) -> str:
    """Retouches du HTML d'un document, dans cet ordre (il compte) :
    1. adresses relatives des images complétées (`base` : le dossier source du document, sous /menu/) ;
    2. liens vers d'autres sites ouverts dans un nouvel onglet ;
    3. images en chargement différé ;
    4. images rendues cliquables, en dernier : le lien qu'elles reçoivent doit porter l'adresse complète (1), et
       il n'est pas concerné par l'étape 2 (il a déjà son target)."""
    return _images_cliquables(_images_differees(_liens_externes(_images_relatives(html, base))))


def _images_relatives(html: str, base: str) -> str:
    """Les images relatives (<img src='image.png'>) pointent vers le dossier du document, pas vers la page.
    Une adresse avec un protocole (https:, data:…), absolue (/…) ou une ancre (#…) ne change pas."""
    return re.sub(r'(<img\b[^>]*?\bsrc=")(?![a-zA-Z][a-zA-Z0-9+.-]*:|/|#)([^"]+)"',
                  lambda correspondance: correspondance.group(1) + base + correspondance.group(2) + '"', html)


def _liens_externes(html: str) -> str:
    """Les liens vers un autre site s'ouvrent dans un nouvel onglet, sans accès à la page d'origine (noopener) ni
    référent envoyé (noreferrer). Un lien qui a déjà un target est laissé tel quel."""
    return re.sub(r'<a (?![^>]*\btarget=)([^>]*\bhref="https?://[^>]*)>',
                  r'<a \1 target="_blank" rel="noopener noreferrer">', html)


def _images_differees(html: str) -> str:
    """Les images se chargent quand elles approchent de l'écran (pages du Menu longues)."""
    return re.sub(r'<img\b(?![^>]*\bloading=)', '<img loading="lazy"', html)


def _images_cliquables(html: str) -> str:
    """Chaque image du Menu (y compris celles d'un autre site) est un lien vers sa version en grand, dans un
    nouvel onglet. Elle s'affiche en miniature (style_menu.css, .menu-image-lien). Une image déjà dans un lien
    reste telle quelle."""
    def lien(correspondance: re.Match) -> str:
        if correspondance.group(1):   # précédée d'un <a …> : déjà dans un lien
            return correspondance.group(0)
        image = correspondance.group(2)
        src = re.search(r'\bsrc="([^"]+)"', image)
        if not src:
            return image
        return (f'<a class="menu-image-lien" href="{src.group(1)}" target="_blank" rel="noopener noreferrer" '
                f'title="Voir l\'image en grand">{image}</a>')
    return re.sub(r'(<a\b[^>]*>\s*)?(<img\b[^>]*>)', lien, html)


def _base_images(fichier: Path, racine: Path) -> str:
    """Adresse de base des images relatives d'un document : son dossier source, sous /menu/."""
    relatif = fichier.parent.relative_to(racine).as_posix()
    return URL_MENU + ("" if relatif == "." else relatif + "/")


# ----- Lecture de l'arbre --------------------------------------------------------------------------------------

_DATE_SLASH = re.compile(r"^(\d{2})/(\d{2})/(\d{4})$")
_DATE_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")


def _date_de_menu(valeur: str) -> datetime | None:
    """Date de l'en-tête « date » d'un document : jj/mm/aaaa ou aaaa-mm-jj. À midi, heure de Paris (le flux
    RSS n'a pas d'heure). Vide ou illisible : None, le document n'entre pas dans le flux."""
    valeur = valeur or ""
    if correspondance := _DATE_SLASH.match(valeur):
        jour, mois, annee = map(int, correspondance.groups())
    elif correspondance := _DATE_ISO.match(valeur):
        annee, mois, jour = map(int, correspondance.groups())
    else:
        return None
    return _midi_a_paris(annee, mois, jour)


def _entree(fichier: Path, parents: list[str], slug: str, racine: Path) -> dict:
    """Un document : son bloc de tête, son HTML prêt pour la page, et son chemin (slugs des dossiers parents puis
    le sien, sans /menu/)."""
    meta, corps = separer_front_matter(fichier.read_text(encoding="utf-8"))
    html = _html_du_markdown(corps)
    avec_sommaire = meta.get("sommaire", "").strip().lower() in ("oui", "true", "1")
    return {
        "titre": meta.get("titre") or _titre_du_nom(fichier.stem),
        "slug": slug,
        "chemin": "/".join([*parents, slug]),
        "description": meta.get("description", ""),
        "date": _date_de_menu(meta.get("date", "")),
        "ordre": _ordre(meta),
        "html": _ameliorer(_choix_theme(html), _base_images(fichier, racine)),
        "sommaire_page": _sommaire_de_page(html) if avec_sommaire else "",
    }


def _entrees(dossier: Path, parents: list[str], racine: Path) -> list[dict]:
    """Les documents d'un dossier, triés (_trier)."""
    fichiers = _documents(dossier)
    slugs = _slugs_uniques([fichier.stem for fichier in fichiers])
    return _trier([_entree(fichier, parents, slug, racine) for fichier, slug in zip(fichiers, slugs)])


def _groupe(dossier: Path, parents: list[str], slug: str, racine: Path) -> dict:
    """Une catégorie ou sous-catégorie (un dossier) : son _dossier.md et ses documents. Sans les sous-dossiers,
    ajoutés par charger_arbre."""
    meta = _meta_dossier(dossier)
    return {
        "titre": meta.get("titre") or _titre_du_nom(dossier.name),
        "slug": slug,
        "description": meta.get("description", ""),
        "ordre": _ordre(meta),
        "entrees": _entrees(dossier, [*parents, slug], racine),
    }


def charger_arbre(racine: Path = MENU) -> list[dict]:
    """Catégories triées, chacune avec ses entrées directes et ses sous-catégories (forme : en-tête du module)."""
    if not racine.is_dir():
        return []
    dossiers = _dossiers(racine)
    fichiers = [fichier for fichier in _documents(racine) if fichier.name != FICHIER_INTRO]
    # Slugs des dossiers et des fichiers calculés ensemble : un dossier « Aide » et un fichier « Aide.md » ne
    # peuvent pas avoir la même adresse. Les dossiers d'abord : ce sont eux qui gardent le slug sans suffixe.
    slugs = _slugs_uniques([dossier.name for dossier in dossiers] + [fichier.stem for fichier in fichiers])
    slugs_dossiers, slugs_fichiers = slugs[:len(dossiers)], slugs[len(dossiers):]
    categories = []
    # Un fichier à la racine : une catégorie qui n'a qu'un document, lui-même (« fichier » : affichée comme un lien)
    for fichier, slug in zip(fichiers, slugs_fichiers):
        entree = _entree(fichier, [], slug, racine)
        categories.append({"titre": entree["titre"], "slug": slug, "description": entree["description"],
                           "ordre": entree["ordre"], "entrees": [entree], "sous": [], "fichier": True})
    for dossier, slug in zip(dossiers, slugs_dossiers):
        categorie = _groupe(dossier, [], slug, racine)
        sous = []
        sous_dossiers = _dossiers(dossier)
        for sous_dossier, slug_sous in zip(sous_dossiers, _slugs_uniques([d.name for d in sous_dossiers])):
            sous.append(_groupe(sous_dossier, [slug], slug_sous, racine))
            for trop_profond in _dossiers(sous_dossier):
                print(f"   ! {trop_profond.relative_to(racine)} : dossier trop profond, ignoré")
        categorie["sous"] = _trier(sous)
        categories.append(categorie)
    return _trier(categories)


def _tous_les_documents(arbre: list[dict]) -> Iterator[tuple[dict, dict | None, dict]]:
    """Chaque document de l'arbre, avec sa catégorie et sa sous-catégorie (None s'il est directement dans la
    catégorie) : (catégorie, sous-catégorie, document)."""
    for categorie in arbre:
        for entree in categorie["entrees"]:
            yield categorie, None, entree
        for sous in categorie["sous"]:
            for entree in sous["entrees"]:
                yield categorie, sous, entree


# ----- Pages -----------------------------------------------------------------------------------------------------

def _lien(chemin: str) -> str:
    """Adresse de la page d'un document, à partir de son chemin."""
    return URL_MENU + chemin + "/"


def _liste(entrees: list[dict], actif: str) -> str:
    """Liste de liens du sommaire. aria-current="page" marque le document affiché (surligné, et annoncé par les
    lecteurs d'écran)."""
    items = []
    for entree in entrees:
        attribut = ' aria-current="page"' if entree["chemin"] == actif else ""
        items.append('<li><a href="' + esc(_lien(entree["chemin"])) + '"' + attribut + ">" + esc(entree["titre"]) + "</a></li>")
    return '<ul class="menu-liste">' + "".join(items) + "</ul>"


def _bloc(titre: str, ouvert: bool, corps: str) -> str:
    """Bloc repliable du sommaire (<details> : se replie sans JavaScript)."""
    return "<details" + (" open" if ouvert else "") + "><summary>" + esc(titre) + "</summary>" + corps + "</details>"


def sommaire_html(arbre: list[dict], actif: str = "") -> str:
    """Le sommaire en HTML (catégories et sous-catégories repliables). Le document actif est surligné et sa
    catégorie est dépliée. Une seule catégorie : dépliée aussi. `actif` : chemin du document affiché ('' : index)."""
    blocs = []
    meta_index, intro = _intro()
    if intro:  # la page d'index est un lien comme les autres pages
        attribut = ' aria-current="page"' if actif == "" else ""
        blocs.append('<ul class="menu-liste"><li><a href="' + URL_MENU + '"' + attribut + ">"
                     + esc(meta_index.get("titre") or "Menu") + "</a></li></ul>")
    for categorie in arbre:
        if categorie.get("fichier"):  # un fichier à la racine : un simple lien, pas un bloc repliable
            blocs.append(_liste(categorie["entrees"], actif))
            continue
        corps = _liste(categorie["entrees"], actif) if categorie["entrees"] else ""
        for sous in categorie["sous"]:
            # Le « / » final évite qu'une sous-catégorie « aide » s'ouvre pour un document de « aide-2 »
            corps += _bloc(sous["titre"], actif.startswith(categorie["slug"] + "/" + sous["slug"] + "/"),
                           _liste(sous["entrees"], actif))
        blocs.append(_bloc(categorie["titre"], actif.startswith(categorie["slug"] + "/") or len(arbre) == 1, corps))
    return "".join(blocs)


def _page(titre: str, description: str, adresse: str, sommaire: str, corps: str, nb_articles: int, nb_sources: int) -> str:
    """Une page du Menu : gabarit menu.html, avec la barre du haut commune (rendu.page_statique)."""
    return page_statique("menu.html", nb_articles, nb_sources, titre=titre, description=description,
                         adresse=adresse, sommaire=sommaire, corps=corps)


def _intro(racine: Path = MENU) -> tuple[dict[str, str], str]:
    """(bloc de tête, corps en HTML) de menu/index.md. Sans fichier : ({}, "")."""
    fichier = racine / FICHIER_INTRO
    if not fichier.is_file():
        return {}, ""
    meta, corps = separer_front_matter(fichier.read_text(encoding="utf-8"))
    return meta, _ameliorer(_html_du_markdown(corps), URL_MENU)


# Bouton 📤 (partage.js, comme sur les articles) : partage l'adresse de la page, ou la copie sans partage système.
# En bas de page, centré, libellé sous l'icône (comme les boutons du bas d'une carte ouverte).
BOUTON_PARTAGE = ('<nav class="menu-partage" aria-label="Partager"><button type="button" class="share-btn" '
                  'aria-label="Partager cette page" title="Partager cette page">'
                  '<span class="partage-icone" aria-hidden="true">📤</span>'
                  '<span class="partage-libelle" aria-hidden="true">Partager</span></button></nav>')


def page_index(arbre: list[dict], nb_articles: int, nb_sources: int) -> str:
    """build/menu/index.html : le texte de menu/index.md s'il existe, sinon une phrase d'aide, avec le sommaire."""
    meta, intro = _intro()
    if intro:  # la page d'index a la même mise en forme qu'un document : titre, description, texte
        corps = (f'<h1>{esc(meta.get("titre") or "Menu")}</h1>'
                 + (f'<p class="menu-description">{esc(meta["description"])}</p>' if meta.get("description") else "")
                 + f'<div class="menu-texte">{intro}</div>'
                 + BOUTON_PARTAGE)
    else:
        texte = ("Choisissez un document dans le sommaire." if arbre else "Aucune ressource pour le moment.")
        corps = f"<h1>Menu</h1><p>{esc(texte)}</p>"
    return _page(f"Menu — {NOM_SITE}", "Documents et ressources du " + NOM_SITE + ", classés par catégories.",
                 URL_MENU, sommaire_html(arbre), corps, nb_articles, nb_sources)


def page_document(arbre: list[dict], categorie: dict, sous: dict | None, entree: dict,
                  nb_articles: int, nb_sources: int) -> str:
    """La page d'un document : fil d'Ariane (catégorie › sous-catégorie), titre, description, texte, partage.
    Un document seul à la racine n'a pas de fil : sa catégorie porte son propre nom."""
    fil = "" if categorie.get("fichier") else categorie["titre"] + (" › " + sous["titre"] if sous else "")
    corps = ((f'<p class="menu-fil">{esc(fil)}</p>' if fil else "") +
             f'<h1>{esc(entree["titre"])}</h1>'
             + (f'<p class="menu-description">{esc(entree["description"])}</p>' if entree["description"] else "")
             + entree.get("sommaire_page", "")                      # « Sur cette page » (sommaire: oui), sinon rien
             + f'<div class="menu-texte">{entree["html"]}</div>'   # HTML produit par Markdown, déjà retouché
             + BOUTON_PARTAGE)
    return _page(f"{entree['titre']} — {NOM_SITE}", entree["description"] or entree["titre"], _lien(entree["chemin"]),
                 sommaire_html(arbre, entree["chemin"]), corps, nb_articles, nb_sources)


# ----- Écriture -------------------------------------------------------------------------------------------------

def ecrire_fichier(cible: Path, texte: str) -> None:
    """Écrit `texte` dans `cible` d'un seul coup : d'abord dans `cible.tmp`, puis renommage. Le renommage est
    atomique sur un même disque : nginx, qui sert build/ pendant le build, livre soit l'ancien fichier, soit le
    nouveau, jamais un fichier à moitié écrit. Le dossier est créé au besoin. Sert à tout le build
    (construction.py, semaine.py)."""
    cible.parent.mkdir(parents=True, exist_ok=True)
    tmp = cible.with_name(cible.name + ".tmp")
    tmp.write_text(texte, encoding="utf-8")
    tmp.replace(cible)


def copier_images(dossier: Path, racine: Path = MENU) -> int:
    """Copie les images de menu/ (dossier img/ et images à côté des documents) dans build/menu/,
    au même endroit : un lien relatif y mène. Renvoie le nombre d'images."""
    if not racine.is_dir():
        return 0
    nombre = 0
    for source in racine.rglob("*"):
        relatif = source.relative_to(racine)
        # Même règle que _visible, mais sur tout le chemin : une image dans .obsidian/ ou _brouillons/ ne part pas
        if (not source.is_file() or source.suffix.lower() not in EXTENSIONS_IMAGES
                or any(partie.startswith((".", "_")) for partie in relatif.parts)):
            continue
        cible = dossier / relatif
        cible.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, cible)
        nombre += 1
    return nombre


# ----- Flux RSS du Menu et de la page Mise à jour ---------------------------------------------------------------

_TITRE_MAJ = re.compile(r"^##\s+(\d{2})/(\d{2})/(\d{4})\b")
_POINT_MAJ = re.compile(r"^\s*[-*+]\s+(.+)$")
_LIEN_MD = re.compile(r"\[([^\]]*)\]\([^)]*\)")


def flux_des_mises_a_jour(fichier: Path | None = None) -> list[dict]:
    """Un élément par point de la page Mise à jour (menu/Mise_à_jours.md), daté de sa section « ## jj/mm/aaaa ».
    Les points sans date de section, ou sous une date impossible (« ## 31/11/2026 »), ne sont pas repris.
    Lien : la section de la date dans la page Mise à jour (ancre « jjmmaaaa », produite par le rendu du titre).
    Identifiant (guid) : la date et une empreinte du texte. Il ne dépend pas de la place du point dans le fichier :
    ajouter un point en haut ne change pas les identifiants des anciens (sinon les lecteurs RSS les reverraient
    comme nouveaux). Deux points identiques le même jour reçoivent « -2 », « -3 »."""
    fichier = fichier or (MENU / FICHIER_MISES_A_JOUR)
    if not fichier.is_file():
        return []
    items, date = [], None
    vus: dict[str, int] = {}
    for ligne in fichier.read_text(encoding="utf-8").splitlines():
        titre = _TITRE_MAJ.match(ligne)
        if titre:
            jour, mois, annee = map(int, titre.groups())
            date = _midi_a_paris(annee, mois, jour)   # date impossible : section non datée, le build continue
            continue
        if ligne.startswith("## "):   # une autre section (sans date) : les points suivants ne sont pas datés
            date = None
            continue
        point = _POINT_MAJ.match(ligne)
        if point and date:
            # Texte brut : liens Markdown réduits à leur texte, gras retiré (un lecteur RSS n'affiche pas le Markdown)
            texte = _LIEN_MD.sub(r"\1", point.group(1)).replace("**", "").replace("__", "").strip()
            if not texte:
                continue
            base = f"maj-{date:%Y%m%d}-{hashlib.sha1(texte.encode('utf-8')).hexdigest()[:10]}"
            vus[base] = vus.get(base, 0) + 1
            guid = base if vus[base] == 1 else f"{base}-{vus[base]}"
            titre_court = texte if len(texte) <= TITRE_FLUX_MAX else texte[:TITRE_FLUX_MAX - 3].rstrip() + "…"
            items.append({"source": "KiosKe", "title": titre_court,
                          "link": f"{URL_SITE}/{DOSSIER_WEB}/mise-a-jours/#{date:%d%m%Y}",
                          "guid": f"{URL_SITE}/{DOSSIER_WEB}/mise-a-jours/{guid}",
                          "summary": texte, "content": "", "date": date})
    return items


def flux_du_menu(arbre: list[dict]) -> list[dict]:
    """Entrées du flux RSS du Menu : les documents qui ont une date (en-tête « date »). Les autres n'y entrent pas."""
    return [{"source": "Menu", "title": entree["titre"], "link": f"{URL_SITE}/{DOSSIER_WEB}/{entree['chemin']}/",
             "summary": entree["description"], "content": "", "date": entree["date"]}
            for _categorie, _sous, entree in _tous_les_documents(arbre) if entree.get("date")]


def ecrire_menu(nb_articles: int, nb_sources: int) -> int:
    """Écrit build/menu/ : l'index et une page par document (menu/<cat>/[<sous>/]<doc>/index.html).
    Le dossier est reconstruit à chaque build, pour qu'un document supprimé ne reste pas en ligne.
    Renvoie le nombre de documents."""
    arbre = charger_arbre()
    dossier = BUILD / DOSSIER_WEB
    if dossier.exists():
        shutil.rmtree(dossier)
    ecrire_fichier(dossier / "index.html", page_index(arbre, nb_articles, nb_sources))
    copier_images(dossier)
    nombre = 0
    for categorie, sous, entree in _tous_les_documents(arbre):
        ecrire_fichier(dossier / entree["chemin"] / "index.html",
                       page_document(arbre, categorie, sous, entree, nb_articles, nb_sources))
        nombre += 1
    print(f"OK : {nombre} document(s) dans {len(arbre)} catégorie(s) → {dossier.relative_to(BUILD.parent)}/")
    return nombre
