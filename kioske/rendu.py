"""Rendu HTML de la page d'accueil (le KiosKe) et de la page des flux RSS.

Le squelette des pages est dans kioske/gabarits/ (accueil.html, rss.html), le CSS dans kioske/style.css
et le JavaScript dans kioske/js/. Ce module fabrique les morceaux qui dépendent des articles.

Tout le texte venu des flux (titres, noms de sources, catégories) passe par esc() avant d'entrer dans le HTML :
un titre contenant « <script> » doit s'afficher, jamais s'exécuter."""
from __future__ import annotations

import json
import random
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from .config import (BUILD, CHAINES_TWITCH, DOMAINE, FLUX_RSS, GALERIE_FENETRE_HEURES, GALERIE_PANNEAU,
                     GALERIE_PAR_SOURCE, NOM_SITE, ORDRE_PANNEAUX, PRIORITE_FRANCAIS_HEURES, SOURCES_FRANCAISES,
                     URL_SITE, valeur)
from .gabarits import remplir
from .images import image_affichable
from .javascript import json_pour_page
from .sources import AUTRES, ordre_des_categories, ordres_du_fichier
from .texte import article_id, cle_alphabetique, esc, slug_article, slug_categorie, truncate_label
from .themes import ATTRIBUTS_HTML, BALISE_FEUILLE, CHOIX_THEME, SCRIPT_THEME, VARIABLES_HTML

# Le texte du code de conduite, écrit à la main hors de kioske/ (dossier accueil/ du projet)
CODE_DE_CONDUITE_PATH = Path(__file__).parent.parent / "accueil" / "code-de-conduite.html"

# Dates affichées à l'heure des lecteurs et lectrices, pas à celle du serveur
PARIS = ZoneInfo("Europe/Paris")

# Date de tri des articles sans date : la plus ancienne possible, pour qu'ils passent après tous les autres.
# Elle porte un fuseau, sinon Python refuse de la comparer aux dates des articles.
EPOQUE = datetime.min.replace(tzinfo=timezone.utc)


def _en_utc(date: datetime) -> datetime:
    """La date avec un fuseau : une date sans fuseau (quelques flux en donnent) est prise pour de l'UTC.
    Sans cela, la soustraire à « maintenant » (qui a un fuseau) lèverait une erreur."""
    return date if date.tzinfo is not None else date.replace(tzinfo=timezone.utc)


def ordre_des_panneaux(noms: list[str], demande: list[str]) -> list[str]:
    """Panneaux demandés d'abord, dans leur ordre ; les autres gardent leur ordre, à la suite.
    Un nom demandé mais absent des sources est signalé (et ignoré)."""
    for nom in demande:
        if nom not in noms:
            print(f"kioske : [panneaux] ordre : « {nom} » ne correspond à aucun panneau (ignoré)", file=sys.stderr)
    rang = {nom: i for i, nom in enumerate(demande)}
    # Les panneaux non demandés ont tous le même rang (le dernier) : le tri de Python étant stable, ils gardent
    # leur ordre d'origine entre eux
    return sorted(noms, key=lambda nom: rang.get(nom, len(rang)))


# ----- Ordre des articles dans les galeries ---------------------------------------------------------------

def _ordre_avec_priorite(items: list[dict]) -> list[int]:
    """Indices des articles, du plus « récent » au plus ancien. Un article français (sources/francaises.txt)
    est classé comme s'il était PRIORITE_FRANCAIS_HEURES heures plus récent : un anglais plus récent que lui de plus de
    ce délai passe devant."""
    bonus = timedelta(hours=PRIORITE_FRANCAIS_HEURES)

    def date_de_classement(i: int) -> datetime:
        item = items[i]
        date = item.get("date") or EPOQUE
        return date + bonus if item.get("source", "") in SOURCES_FRANCAISES else date

    # Des indices plutôt que les articles eux-mêmes : les appelants croisent cet ordre avec d'autres listes
    return sorted(range(len(items)), key=date_de_classement, reverse=True)


def _ordre_galerie(items: list[dict]) -> list[int]:
    """Indices des articles pour la grande galerie. Les articles publiés dans les GALERIE_FENETRE_HEURES dernières
    heures sont tirés au hasard (fenêtre glissante, recalculée à chaque build), au plus GALERIE_PAR_SOURCE par
    source ; puis le reste, dans l'ordre habituel (_ordre_avec_priorite).

    Pourquoi le hasard : dans l'ordre des dates, une source qui publie dix articles d'un coup occuperait tout le
    début de la galerie. Le tirage, plafonné par source, donne sa place à chaque média à chaque build."""
    maintenant = datetime.now(timezone.utc)
    fenetre = timedelta(hours=GALERIE_FENETRE_HEURES)
    recents = {i for i, item in enumerate(items)
               if item.get("date") is not None and maintenant - _en_utc(item["date"]) <= fenetre}
    ordre = _ordre_avec_priorite(items)

    # Tirage au hasard parmi les récents, au plus GALERIE_PAR_SOURCE par source ; le surplus est mis de côté
    tirage = [i for i in ordre if i in recents]
    random.shuffle(tirage)
    par_source: dict[str, int] = {}
    tires, depassent_le_plafond = [], set()
    for i in tirage:
        source = items[i].get("source", "")
        if par_source.get(source, 0) < GALERIE_PAR_SOURCE:
            par_source[source] = par_source.get(source, 0) + 1
            tires.append(i)
        else:
            depassent_le_plafond.add(i)

    # Les sources françaises tirées passent en tête, du plus récent au plus ancien (le hasard ne les mélange
    # pas) ; les autres tirées suivent, dans l'ordre du tirage
    rang = {i: position for position, i in enumerate(ordre)}
    tires_francais = sorted((i for i in tires if items[i].get("source", "") in SOURCES_FRANCAISES), key=rang.__getitem__)
    tires_autres = [i for i in tires if items[i].get("source", "") not in SOURCES_FRANCAISES]

    # Ensuite les articles plus anciens que la fenêtre, puis ce qui dépassait le plafond : un flux arrivé d'un
    # coup ne passe donc pas devant les anciens articles
    anciens = [i for i in ordre if i not in recents]
    surplus = [i for i in ordre if i in depassent_le_plafond]
    return tires_francais + tires_autres + anciens + surplus


# ----- Galeries : la semaine entière, chargée au défilement -----------------------------------------------
# Chaque galerie écrit ses CARTES_DANS_LA_PAGE premières cartes dans la page ; la liste complète (identifiants
# d'articles, dans l'ordre) et les données des cartes vont dans FICHIER_GALERIES, que le navigateur charge au premier
# geste sur une galerie (galerie.js), puis affiche par paquets. Fichier à part depuis le 2026-11-30 : dans
# FICHIER_DONNEES_PANNEAUX (3 Mo, surtout les articles des panneaux), le premier geste téléchargeait tout. Plus de réglage de nombre de cartes :
# une galerie parcourt les articles des JOURS_GALERIES derniers jours (« Les Unes du Jour » et « Les plus vus » gardent leur classement).
CARTES_DANS_LA_PAGE = 12
JOURS_GALERIES = 7

# État partagé d'un rendu de l'accueil : vidé au début de render_page, rempli par les render_galerie_* (_retenir),
# puis écrit dans FICHIER_GALERIES. Des variables du module plutôt qu'un paramètre de plus : les fonctions
# de galerie sont aussi appelées seules (tests), sans avoir à leur passer un conteneur.
_listes_galeries: dict[str, list[str]] = {}      # nom de la galerie → identifiants, dans l'ordre
_cartes_galeries: dict[str, list[str]] = {}      # identifiant → [titre, image, adresse, source]
_top_du_jour: list[str] = []                     # identifiants du top du jour (plus lus depuis minuit), dans l'ordre


def _dans_la_semaine(item: dict, maintenant: datetime) -> bool:
    """L'article a-t-il été publié dans les JOURS_GALERIES derniers jours ? (Sans date : non.)"""
    date = item.get("date")
    return date is not None and maintenant - _en_utc(date) <= timedelta(days=JOURS_GALERIES)


def _carte(item: dict, previews: dict[str, dict]) -> tuple[str, str, str, str, str]:
    """(identifiant, titre, image, adresse, source) d'un article, comme les cartes de galerie l'affichent.
    Titre et image de l'aperçu d'abord (lus sur la page de l'article, plus fiables), sinon ceux du flux."""
    apercu = previews.get(item["link"], {})
    titre = apercu.get("title") or item["title"]
    image = image_affichable(apercu.get("image") or item["image"] or "")
    ident = article_id(item["link"])
    return ident, titre, image, f'/articles/{ident}-{slug_article(titre, item["link"])}/', item.get("source", "")


def _attribut_top(ident: str) -> str:
    """Marque une carte du top du jour : le navigateur y pose le bouton « Récupérer » (mythiques.js)."""
    return ' data-top="1"' if ident in _top_du_jour else ""


def _retenir(nom: str, cartes: list[tuple[str, str, str, str, str]]) -> None:
    """Garde la liste complète d'une galerie pour FICHIER_GALERIES (render_page)."""
    # Sans doublon, dans l'ordre : un même article peut arriver deux fois (deux flux qui le publient) ; la galerie
    # l'affichait alors deux fois une fois chargée.
    _listes_galeries[nom] = list(dict.fromkeys(carte[0] for carte in cartes))
    for ident, titre, image, adresse, source in cartes:
        _cartes_galeries[ident] = [titre, image, adresse, source]


def _html_carte(carte: tuple[str, str, str, str, str], chargement: str = 'loading="lazy" ', repli: str = "carte") -> str:
    """Une carte de galerie : l'image et le titre dessous, ou le titre seul quand l'article n'a pas d'image.

    - `chargement` : attributs de chargement de l'image (en différé par défaut ; voir render_galerie pour les
      premières cartes de la grande galerie).
    - `repli` : que faire si l'image ne charge pas (images_repli.js) : « carte » met le titre à sa place,
      « retirer » enlève la carte.
    Les images sont demandées sans référent (referrerpolicy) : les sites des articles ne voient pas d'où vient
    la visite."""
    ident, titre, image, adresse, source = carte
    if image:
        media = (f'<img src="{esc(image)}" alt="{esc(titre)}" {chargement}referrerpolicy="no-referrer" '
                 f'data-repli="{repli}">'
                 f'<div class="galerie-carte-titre">{esc(titre)}</div>')
        classe = "galerie-carte"
    else:
        # Sans image, le titre est déjà affiché dans la carte : pas de second libellé (il se chevauchait)
        media = f'<span class="galerie-carte-texte">{esc(titre)}</span>'
        classe = "galerie-carte galerie-carte-sans-image"
    return (f'<div class="galerie-carte-wrapper" data-source="{esc(source)}" data-id="{ident}"{_attribut_top(ident)}>'
            f'<a href="{esc(adresse)}" class="{classe}" title="{esc(titre)}">{media}</a></div>')


def _html_galerie(cartes_html: list[str], *, liste: str, repli: str, aria_label: str,
                  classes_section: str = "galerie-slider", attributs_section: str = "",
                  classes_galerie: str = "galerie") -> str:
    """Le cadre commun des galeries : flèches < et >, et la bande des cartes.
    brancherGalerie() (galerie.js) branche toute « .galerie-slider » de la page ; `liste` (data-liste) est le
    nom de la galerie dans FICHIER_GALERIES, d'où arrivent les cartes suivantes au défilement."""
    return (
        f'<section class="{classes_section}"{attributs_section} aria-label="{aria_label}">'
        '<button class="galerie-arrow-left" type="button" aria-label="Défiler vers la gauche">&lt;</button>'
        f'<div class="{classes_galerie}" data-liste="{esc(liste)}" data-cartes="enveloppe" data-repli="{repli}">'
        f'{"".join(cartes_html)}</div>'
        '<button class="galerie-arrow-right" type="button" aria-label="Défiler vers la droite">&gt;</button>'
        '</section>'
    )


FICHIER_NOUVEAUTES = "nouveautes.json"   # « Depuis ta visite » : arrivées de la semaine (build/, nouveautes.js)


def donnees_nouveautes(items: list[dict], previews: dict[str, dict], maintenant: datetime | None = None) -> dict:
    """Arrivées de la semaine pour « Depuis ta visite » (kioske/js/nouveautes.js) : les articles arrivés sur le
    KiosKe (premier_vu, premier build qui les a vus) ET publiés dans les JOURS_GALERIES derniers jours, de la plus
    récente à la plus ancienne. Une source ajoutée n'amène donc que sa semaine, pas tout son passé.
    Format compact : {"sources": [clé de source…], "articles": [[id, arrivée en minutes depuis 1970, rang de la
    source, titre, image, adresse, nom de la source]…]}. Le navigateur compare l'arrivée à sa dernière visite :
    rien n'est envoyé au site."""
    maintenant = maintenant or datetime.now(timezone.utc)
    retenus = []
    for item in items:
        arrivee = item.get("premier_vu")
        if not isinstance(arrivee, datetime) or not _dans_la_semaine(item, maintenant):
            continue
        arrivee = _en_utc(arrivee)
        if maintenant - arrivee <= timedelta(days=JOURS_GALERIES):
            retenus.append((arrivee, item))
    retenus.sort(key=lambda retenu: retenu[0], reverse=True)

    # Chaque source n'est écrite qu'une fois, dans « sources » ; un article ne porte que son rang dans cette liste
    # (le fichier est téléchargé par chaque visite : la clé d'un flux, une longue adresse, n'y est pas répétée)
    sources: list[str] = []
    rang_source: dict[str, int] = {}
    articles = []
    vus = set()   # un même article peut venir de deux flux (même lien) : une seule carte
    for arrivee, item in retenus:
        ident, titre, image, adresse, source = _carte(item, previews)
        if ident in vus:
            continue
        vus.add(ident)
        if item["key"] not in rang_source:
            rang_source[item["key"]] = len(sources)
            sources.append(item["key"])
        # En minutes plutôt qu'en secondes : la précision suffit, et les nombres sont plus courts
        articles.append([ident, int(arrivee.timestamp() // 60), rang_source[item["key"]], titre, image, adresse, source])
    return {"sources": sources, "articles": articles}


def render_galerie_bloc(categorie: str, items: list[dict], previews: dict[str, dict]) -> str:
    """Petite galerie d'un bloc de catégorie de l'accueil : ses articles de la semaine.

    « items » : les articles de la catégorie. Chaîne vide s'il n'y en a aucun de la semaine. Même balisage que
    la grande galerie (flèches < et >) : le script de celle-ci, brancherGalerie(), branche toutes les
    « .galerie-slider » de la page.
    """
    # Les articles arrivent source par source, pas par date : on trie d'abord, pour que la galerie montre
    # les plus récents de la catégorie (et non les premiers de la première source).
    maintenant = datetime.now(timezone.utc)
    semaine = [_carte(items[i], previews) for i in _ordre_avec_priorite(items) if _dans_la_semaine(items[i], maintenant)]
    if not semaine:
        return ""
    nom = "cat:" + slug_categorie(categorie)
    _retenir(nom, semaine)
    return _html_galerie([_html_carte(carte) for carte in semaine[:CARTES_DANS_LA_PAGE]],
                         liste=nom, repli="carte", aria_label=f"Derniers articles en images : {esc(categorie)}",
                         classes_section="galerie-slider galerie-slider-bloc",
                         attributs_section=f' data-categorie="{slug_categorie(categorie)}"',
                         classes_galerie="galerie galerie-bloc")


def _galerie_classement(classement: list[tuple[dict, int]], previews: dict[str, dict], *,
                        liste: str, classe: str, titre: str, en_tete: bool) -> str:
    """Galerie de l'accueil tirée d'un classement de lectures (kioske/plus_lus.py), du plus lu au moins lu.
    Même balisage et mêmes cartes que la grande galerie ; un article sans image affiche son titre.
    `en_tete` : première galerie de l'accueil, ses images passent en priorité (_chargement_image).
    Classement vide (pas de journal, aucune lecture) : rien n'est écrit."""
    if not classement:
        return ""
    tout = [_carte(item, previews) for item, _visiteurs in classement]
    _retenir(liste, tout)
    cartes = [_html_carte(carte, _chargement_image(rang, en_tete))
              for rang, carte in enumerate(tout[:CARTES_DANS_LA_PAGE])]
    galerie = _html_galerie(cartes, liste=liste, repli="carte", aria_label=titre)
    return f'<div class="{classe}"><h2 class="galerie-titre">{titre}</h2>{galerie}</div>'


def render_galerie_unes(classement_jour: list[tuple[dict, int]], previews: dict[str, dict],
                        en_tete: bool = False) -> str:
    """Galerie « Les Unes du Jour » : les articles les plus consultés depuis minuit, heure de Paris."""
    return _galerie_classement(classement_jour, previews, liste="unes", classe="galerie-unes",
                               titre="Les Unes du Jour", en_tete=en_tete)


def render_galerie_plus_lus(classement: list[tuple[dict, int]], previews: dict[str, dict], jours: int,
                            en_tete: bool = False) -> str:
    """Galerie « Les plus vus » : les articles les plus consultés des `jours` derniers jours."""
    return _galerie_classement(classement, previews, liste="plus_lus", classe="galerie-plus-lus",
                               titre=f"Les plus vus des {jours} derniers jours", en_tete=en_tete)


FICHIER_DONNEES_PANNEAUX = "donnees-accueil.json"   # articles des panneaux de l'accueil (build/)
FICHIER_GALERIES = "galeries.json"   # listes complètes des galeries de l'accueil et leurs cartes (build/, galerie.js)
CARTES_IMMEDIATES = 5   # cartes de la première galerie de l'accueil chargées sans attendre (visibles à l'ouverture)


def _chargement_image(rang: int, en_tete: bool) -> str:
    """Attributs de chargement de l'image de la carte n° `rang` d'une galerie. `en_tete` : la galerie est la
    première de l'accueil. Ses premières cartes : visibles dès l'ouverture, chargées tout de suite (en différé, elles arrivaient en dernier
    et retardaient l'affichage du contenu principal, le LCP) ; la toute première passe même en priorité haute.
    Les suivantes, et les autres galeries : en différé."""
    if not en_tete:
        return 'loading="lazy" '
    if rang == 0:
        return 'fetchpriority="high" '
    return "" if rang < CARTES_IMMEDIATES else 'loading="lazy" '


def render_galerie(items: list[dict], previews: dict[str, dict], en_tete: bool = False) -> str:
    """Grande galerie : les articles de la semaine ayant une image, dans l'ordre du tirage (_ordre_galerie).
    Les CARTES_DANS_LA_PAGE premières sont dans la page ; les autres arrivent au défilement (galerie.js)."""
    maintenant = datetime.now(timezone.utc)
    semaine = []
    for i in _ordre_galerie(items):
        if not _dans_la_semaine(items[i], maintenant):
            continue
        carte = _carte(items[i], previews)
        if carte[2]:   # sans image : pas dans la grande galerie, c'est une galerie d'images
            semaine.append(carte)
    _retenir("principale", semaine)

    # « retirer » : une image qui ne charge pas fait disparaître sa carte (une grande galerie à trous serait laide)
    cartes = [_html_carte(carte, _chargement_image(rang, en_tete), repli="retirer")
              for rang, carte in enumerate(semaine[:CARTES_DANS_LA_PAGE])]
    galerie = _html_galerie(cartes, liste="principale", repli="retirer", aria_label="Les derniers articles",
                            classes_section="galerie-slider galerie-principale")
    # Titre visible, dans un bloc qui le masque avec la galerie (interrupteur « Grande galerie » des Paramètres)
    return f'<div class="galerie-derniers"><h2 class="galerie-titre">Les derniers articles</h2>{galerie}</div>'


# ----- Pages statiques simples : code de conduite, Mes favoris --------------------------------------------

def _code_de_conduite() -> str:
    """Contenu du code de conduite (accueil/code-de-conduite.html), lu au build. Vide si le fichier manque."""
    return CODE_DE_CONDUITE_PATH.read_text(encoding="utf-8") if CODE_DE_CONDUITE_PATH.exists() else ""


def page_statique(gabarit: str, nb_articles: int, nb_sources: int, *, titre: str, description: str, adresse: str,
                  **corps: str) -> str:
    """Page HTML statique avec la barre du haut partagée. Le gabarit « tete » est commun à toutes ces pages ;
    `corps` remplit les emplacements propres au gabarit (sommaire, corps…)."""
    barre = valeurs_barre(nb_articles, nb_sources)
    tete = remplir("partiels/tete_page.html", **barre, attributs_html=ATTRIBUTS_HTML, variables_html=VARIABLES_HTML,
                   titre=esc(titre), description=esc(description), adresse=esc(adresse), nom_site=esc(NOM_SITE),
                   url_site=URL_SITE, feuille_style=BALISE_FEUILLE, script_theme=SCRIPT_THEME)
    return remplir(gabarit, **barre, tete=tete, **corps)


def render_code_de_conduite(nb_articles: int, nb_sources: int) -> str:
    """Page statique du code de conduite (accueil/code-de-conduite.html), comme la page RSS."""
    return page_statique("texte.html", nb_articles, nb_sources, titre=f"Code de conduite — {NOM_SITE}",
                         description="Code de conduite du Discord du " + NOM_SITE, adresse="/code-de-conduite.html",
                         corps=f'<h1>Code de conduite</h1><div class="menu-texte">{_code_de_conduite()}</div>')


# Page « Mes favoris » : à part du Menu (pas de sommaire, pas dans la liste du Menu), une seule colonne. L'adresse
# reste sous /menu/ : elle est déjà dans la liste blanche nginx. Le contenu (favoris du navigateur) est posé par
# accueil_favoris.js dans <div id="page-favoris"> ; sans JavaScript, un message l'explique.
ADRESSE_FAVORIS = "/menu/favoris/"


def render_page_favoris(nb_articles: int, nb_sources: int) -> str:
    """Page statique « Mes favoris » (build/menu/favoris/index.html)."""
    corps = ('<h1>Mes favoris</h1>'
             '<p class="menu-description">Tes favoris restent dans ton navigateur : rien n\'est envoyé au site. '
             'Pense à les télécharger de temps en temps pour les garder.</p>'
             '<div id="page-favoris"><noscript><p>Il faut JavaScript pour afficher tes favoris : ils sont gardés '
             'par ton navigateur, pas par le site.</p></noscript></div>')
    return page_statique("texte.html", nb_articles, nb_sources, titre=f"Mes favoris — {NOM_SITE}",
                         description="Tes articles gardés en favoris, avec leurs étiquettes",
                         adresse=ADRESSE_FAVORIS, corps=corps)


# ----- Barre du haut et pied de page, communs à toutes les pages ------------------------------------------

def valeurs_barre(nb_articles: int = 0, nb_sources: int = 0) -> dict[str, str]:
    """Tout ce que les gabarits reçoivent pour la barre du haut partagée (accueil, Menu, article,
    catégorie, RSS) : le HTML de la barre et des panneaux, les données vides attendues par les scripts
    (le code de conduite y est) et les scripts de la barre (la feuille de style est commune : themes.BALISE_FEUILLE)."""
    barre, panneaux = barre_et_panneaux(nb_articles, nb_sources)
    return {
        "barre_haut": barre,
        "panneaux_communs": panneaux,
        # Données vides : les scripts communs (recherche, panneaux) les lisent sur toutes les pages, et ne
        # doivent pas planter hors de l'accueil, qui est seul à en avoir de vraies
        "donnees_json": json_pour_page({"sources": {}, "categories": {}, "sources_metadata": {}, "galerie_panneau": 0}),
        "pied_page": pied_de_page(),
    }


def pied_de_page() -> str:
    """Pied de page commun à toutes les pages visibles (mentions, GitHub, Dispositions légales, date)."""
    return remplir("partiels/pied_page.html", date_maj=datetime.now(PARIS).strftime("%d/%m/%Y"))


# Mots-clés du site : balise keywords de l'accueil (référencement). Ils ne sont plus affichés dans la barre.
TAGS_BANDEAU = ["medias", "independance", "Anarchie", "lgbtqia", "luttes", "2027", "Transgenre"]


def duree_en_francais(intervalle: str) -> str:
    """« 30min » → « 30 minutes », « 1h » → « 1 heure », « 2h » → « 2 heures » (format systemd de kioske.cfg).
    Un format inconnu est repris tel quel."""
    correspondance = re.fullmatch(r"(\d+)\s*(min|h)", intervalle.strip())
    if not correspondance:
        return intervalle
    nombre = int(correspondance.group(1))
    pluriel = "s" if nombre > 1 else ""
    if correspondance.group(2) == "min":
        return f"{nombre} minute{pluriel}"
    return f"{nombre} heure{pluriel}"


# Phrase d'accroche de la barre du haut : texte visible, dans le HTML (lu par les moteurs et les lecteurs d'écran).
# La fréquence vient de kioske.cfg ([serveur] intervalle_timer), comme le timer systemd.
ACCROCHE_BARRE = ("Veille des médias indépendants, des luttes et des voix LGBTQIA+, "
                  f"mise à jour toutes les {duree_en_francais(valeur('serveur', 'intervalle_timer'))}.")
# Titre et description de l'accueil (/site/), repris par la page d'entrée (/) : un lien vers kioske.fr partagé sur
# Discord, Mastodon… affiche le même aperçu que l'accueil, et non le message sur JavaScript.
# Longueurs visées par les moteurs : titre 50-60 caractères, description 100-130 (coupée au-delà dans les résultats).
TITRE_ACCUEIL = f"{NOM_SITE} : veille des médias indépendants et des luttes"
DESCRIPTION_ACCUEIL = f"{ACCROCHE_BARRE} Sans publicité ni pistage."


def accroche_html() -> str:
    """Phrase d'accroche de la barre du haut : du texte seul. Elle n'est plus un lien (2026-12-01) : la marque et la
    maison mènent déjà à l'accueil, un troisième lien n'ajoutait qu'un arrêt de plus au clavier."""
    return f'<p class="navbar-accroche">{esc(ACCROCHE_BARRE)}</p>'


def invite_recherche(nb_articles: int) -> str:
    """Texte d'invite du champ de recherche, avec le nombre d'articles (« Chercher dans 4 463 articles… ») : il
    remplace le compteur qui était sous le nom du site, illisible en petit. Sans compte connu (0), invite simple.
    Espace fine insécable entre les milliers, comme en typographie française."""
    if nb_articles <= 0:
        return "Chercher…"
    return f"Chercher dans {nb_articles:,} article{'s' if nb_articles > 1 else ''}…".replace(",", "\u202f")


def barre_et_panneaux(nb_articles: int, nb_sources: int) -> tuple[str, str]:
    """Barre du haut (en-tête : marque, phrase, réseaux ; navigation collante : maison, recherche, ♡, notifications,
    Menu) et panneaux communs. Les mêmes sur toutes les pages (le bouton de la page courante est marqué par barre.js)."""
    barre = remplir("partiels/barre_haut.html", domaine=DOMAINE, invite_recherche=esc(invite_recherche(nb_articles)),
                    choix_theme=CHOIX_THEME, accroche=accroche_html(), mastodon=valeur('site', 'mastodon'))
    panneaux = remplir("partiels/panneaux_communs.html")
    return barre, panneaux


# ----- Page d'accueil -------------------------------------------------------------------------------------

def _html_tag_source(cle: str, nom: str, nombre: int) -> str:
    """Bouton d'une source dans le nuage de sa catégorie : son nom (raccourci) et son nombre d'articles.
    Un clic ouvre le panneau de la source (accueil_panneaux.js, qui le retrouve par data-source-key)."""
    libelle = esc(truncate_label(nom))
    # La clé est souvent l'adresse du flux : ses guillemets doivent être échappés, elle est dans un attribut
    cle_encodee = esc(cle).replace('"', '&quot;')
    return (f'<button type="button" class="tag" data-source-key="{cle_encodee}" data-source-name="{libelle}">'
            f'{libelle} <span class="nb">×{nombre}</span></button>')


def render_page(items: list[dict], previews: dict[str, dict],
                categories: dict[str, str] | None = None,
                panneaux: dict[str, str] | None = None,
                plus_lus: list[tuple[dict, int]] | None = None, jours_plus_lus: int = 7,
                top_jour: list[str] | None = None,
                unes: list[tuple[dict, int]] | None = None) -> tuple[str, str, str]:
    """La page d'accueil (le KiosKe), les données de ses panneaux (FICHIER_DONNEES_PANNEAUX) et celles de ses
    galeries (FICHIER_GALERIES), dans cet ordre.
    Les articles des panneaux (par source et par catégorie, plusieurs Mo) ne sont plus dans la page : le
    navigateur les télécharge au premier panneau ouvert (chargerDonneesAccueil, donnees_accueil.js).

    Attention : `items` est trié sur place (du plus récent au plus ancien), la liste de l'appelant change d'ordre."""
    categories = categories or {}
    panneaux = panneaux or {}
    _listes_galeries.clear()   # listes complètes des galeries, remplies par les render_galerie_* plus bas
    _cartes_galeries.clear()
    _top_du_jour[:] = top_jour or []   # top du jour : en tête des galeries, marqué pour le bouton « Récupérer »

    # Regroupement par source (clé : URL du flux ou twitch:nom). Le nom affiché est celui de
    # l'article le plus récent, pour qu'un flux renommé n'apparaisse pas deux fois.
    # Sources dans l'ordre alphabétique, articles les plus récents d'abord.
    items.sort(key=lambda item: item["date"] or EPOQUE, reverse=True)
    groupes: dict[str, list[dict]] = {}
    noms: dict[str, str] = {}
    for item in items:
        groupes.setdefault(item["key"], []).append(item)
        noms.setdefault(item["key"], item["source"])
    ordre = sorted(groupes, key=lambda cle: cle_alphabetique(noms[cle]))

    # Sources rangées par panneau puis par catégorie (pour les blocs de la page), et par catégorie seule (pour les
    # données des panneaux). Panneau "" : les sources sans panneau (sources/RSS_feeds.txt à l'ancien format).
    par_panneau: dict[str, dict[str, list[str]]] = {}
    par_categorie: dict[str, list[str]] = {}
    for cle in ordre:
        categorie = categories.get(cle, AUTRES)
        par_categorie.setdefault(categorie, []).append(cle)
        par_panneau.setdefault(panneaux.get(cle, ""), {}).setdefault(categorie, []).append(cle)
    # Ordre des panneaux : [panneaux] ordre de kioske.cfg
    par_panneau = {nom: par_panneau[nom] for nom in ordre_des_panneaux(list(par_panneau), ORDRE_PANNEAUX)}

    # Dans un panneau, les catégories suivent l'ordre de leurs en-têtes dans sources/RSS_feeds.txt ; celles qui
    # n'y ont pas d'en-tête vont à la fin, par ordre alphabétique. AUTRES (sources sans catégorie) n'a pas de bloc.
    _, ordre_fichier = ordres_du_fichier(FLUX_RSS, CHAINES_TWITCH)

    def categories_rangees(categories_du_panneau: dict[str, list[str]]) -> list[str]:
        noms_categories = [c for c in categories_du_panneau if c != AUTRES]
        return sorted(noms_categories, key=lambda nom: (ordre_fichier.index(nom) if nom in ordre_fichier
                                                        else len(ordre_fichier), cle_alphabetique(nom)))

    def tags_et_galerie(categorie: str, cles: list[str]) -> tuple[str, str]:
        """Le nuage des sources d'une catégorie et sa petite galerie (vide si désactivée : [panneaux] galerie)."""
        tags = "".join(_html_tag_source(cle, noms[cle], len(groupes[cle])) for cle in cles)
        articles = [article for cle in cles for article in groupes[cle]]
        galerie = render_galerie_bloc(categorie, articles, previews) if GALERIE_PANNEAU else ""
        return f'<div class="nuage" aria-label="{esc(categorie)}">{tags}</div>', galerie

    # Blocs de la page. Hiérarchie des titres : h1 (page) > h2 (galeries, panneaux, catégories hors panneau) >
    # h3 (catégories d'un panneau). Le CSS et le JS repèrent les titres par leur rôle (titre-du-panneau,
    # titre-categorie), jamais par la balise : un changement de niveau ne casse rien.
    blocs = ""
    for panneau_nom, categories_du_panneau in par_panneau.items():
        if panneau_nom:
            # Un panneau : son titre (h2), puis chacune de ses catégories (h3)
            blocs += (f'<section class="groupe panneau"><h2 class="titre-panneau titre-du-panneau" '
                      f'data-category-name="{esc(panneau_nom)}">{esc(panneau_nom)}</h2>')
            for categorie in categories_rangees(categories_du_panneau):
                cles = categories_du_panneau[categorie]
                nuage_html, galerie_bloc = tags_et_galerie(categorie, cles)
                if categorie == panneau_nom:
                    # Catégorie du même nom que son panneau : son titre répéterait celui du panneau, il est
                    # masqué (mais gardé : le JS y lit data-category-name et le compte)
                    blocs += (f'<h3 class="titre-panneau titre-categorie" style="display: none;" '
                              f'data-category-name="{esc(categorie)}"><span class="compte">({len(cles)})</span></h3>'
                              f'{galerie_bloc}{nuage_html}')
                else:
                    blocs += (f'<div class="sous-categorie">'
                              f'<h3 class="titre-panneau titre-categorie" data-category-name="{esc(categorie)}">'
                              f'{esc(categorie)} <span class="compte">({len(cles)})</span></h3>'
                              f'{galerie_bloc}{nuage_html}</div>')
            blocs += '</section>'
        else:
            # Sans panneau : chaque catégorie est son propre bloc, avec un titre h2
            for categorie in categories_rangees(categories_du_panneau):
                cles = categories_du_panneau[categorie]
                nuage_html, galerie_bloc = tags_et_galerie(categorie, cles)
                blocs += (f'<section class="groupe">'
                          f'<h2 class="titre-panneau titre-categorie" data-category-name="{esc(categorie)}">'
                          f'{esc(categorie)} <span class="compte">({len(cles)})</span></h2>'
                          f'{galerie_bloc}{nuage_html}</section>')
    nuage = f'<div class="groupes">{blocs}</div>'

    # Après les blocs : ces galeries ajoutent leurs listes à celles des blocs (_retenir). Ordre choisi par l'utilisatrice :
    # le jour, la semaine, puis « Depuis ta visite » (nouveautes.js l'insère avant « Les derniers articles »).
    # en_tete : la première galerie écrite (sans lecture, les deux premières manquent).
    galerie_html = (render_galerie_unes(unes or [], previews, en_tete=True)
                    + render_galerie_plus_lus(plus_lus or [], previews, jours_plus_lus, en_tete=not unes)
                    + render_galerie(items, previews, en_tete=not unes and not plus_lus))
    # Référencement : titre et description sont aussi ceux de la page d'entrée (TITRE_ACCUEIL, DESCRIPTION_ACCUEIL)
    titre_page = TITRE_ACCUEIL
    description = DESCRIPTION_ACCUEIL
    mots_cles = ("kioske, veille, médias indépendants, LGBTQIA+, Mélenchon, RSS, Twitch, informatique libre, "
                 "gauchiasses, gauche, 2027, votez, La France insoumise, Rima Hassan, élections, "
                 "Melenchon2027, gauchiasse, fuck le rn, " + ", ".join(TAGS_BANDEAU))

    # Articles de chaque source, pour les panneaux (accueil_panneaux.js). Les clés restent en anglais : c'est le
    # format que lit le JavaScript.
    groupes_json = {}
    for cle in ordre:
        articles_source = []
        for item in groupes[cle]:
            apercu = previews.get(item["link"], {})
            titre = apercu.get("title") or item["title"]
            date = item["date"]
            ident = article_id(item["link"])
            articles_source.append({
                "id": ident,
                "title": titre,
                "image": apercu.get("image") or item["image"] or "",
                "summary": item["summary"] or apercu.get("description", ""),
                # Texte « jj/mm/aaaa » déjà prêt : le navigateur l'affiche tel quel
                "date": date.astimezone(PARIS).strftime("%d/%m/%Y") if date else "",
                "host": urlparse(item["link"]).netloc.removeprefix("www."),
                "url": f"/articles/{ident}-{slug_article(titre, item['link'])}/",
                "source": item["source"],
            })
        groupes_json[cle] = articles_source

    # Articles de chaque catégorie. Chaque article est déjà dans groupes_json (par source) : une catégorie ne garde
    # que des références [rang de la source, rang de l'article], que donnees_accueil.js remplace par les articles
    # eux-mêmes. Sans cela, chaque article était recopié en entier dans sa catégorie et dans son panneau (fichier
    # trois fois plus lourd).
    rang_source = {cle: rang for rang, cle in enumerate(groupes_json)}
    categories_json = {}
    for categorie in ordre_des_categories(items, categories):
        references = []
        for cle in par_categorie[categorie]:
            if cle not in rang_source:
                continue
            for rang_article, item in enumerate(groupes[cle]):   # même ordre que groupes_json[cle]
                references.append([rang_source[cle], rang_article, item["date"] or EPOQUE])
        # Tri sur la vraie date, gardée à côté le temps du tri : le texte « jj/mm/aaaa » ne se trie pas
        references.sort(key=lambda reference: reference[2], reverse=True)
        categories_json[categorie] = [[source, article] for source, article, _date in references]

    # Un panneau est aussi une « catégorie » pour le JavaScript : tous les articles de ses catégories, mis bout à
    # bout dans l'ordre des catégories (chacune déjà triée par date)
    for panneau_nom, categories_du_panneau in par_panneau.items():
        if panneau_nom:
            categories_json[panneau_nom] = [reference for categorie in categories_rangees(categories_du_panneau)
                                            for reference in categories_json.get(categorie, [])]

    # Métadonnées des sources (pour la configuration du flux personnalisé)
    sources_metadata = {cle: {"name": noms[cle], "category": categories.get(cle, AUTRES)} for cle in ordre}

    # Données lues par kioske/js/donnees_accueil.js : dans la page, seulement ce qui sert dès l'ouverture
    # (métadonnées des sources : flux personnalisé, notifications). Les articles des panneaux : fichier à part.
    donnees_json = json_pour_page(
        {"sources_metadata": sources_metadata, "galerie_panneau": 0,
         "donnees_panneaux": "/" + FICHIER_DONNEES_PANNEAUX, "donnees_galeries": "/" + FICHIER_GALERIES})
    # « references »: 1 annonce le format à références des catégories (voir plus haut) à donnees_accueil.js.
    # « top_jour » est dans les deux fichiers : chacun suffit à poser le bouton « Récupérer » sur les cartes qu'il crée.
    donnees_panneaux = json.dumps({"sources": groupes_json, "categories": categories_json, "references": 1,
                                   "top_jour": list(_top_du_jour)},
                                  ensure_ascii=False, separators=(",", ":"))
    # Galeries : liste complète de chacune (identifiants) et données de leurs cartes, chargées au premier geste sur
    # une galerie (chargerDonneesGaleries, donnees_accueil.js) ; la page n'en contient que les premières cartes.
    donnees_galeries = json.dumps({"listes": dict(_listes_galeries), "cartes": dict(_cartes_galeries),
                                   "top_jour": list(_top_du_jour)},
                                  ensure_ascii=False, separators=(",", ":"))

    # Données structurées (schema.org) : le site et qui le publie, lus par les moteurs de recherche
    donnees_structurees = json_pour_page({
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": NOM_SITE,
        "url": f"{URL_SITE}/site/",
        "description": description,
        "inLanguage": "fr",
        "publisher": {"@type": "Organization", "name": NOM_SITE, "url": f"{URL_SITE}/site/",
                      "logo": f"{URL_SITE}/icon-512.png"},
    })

    # Barre du haut et panneaux communs : les mêmes que sur la page Menu
    barre_haut, panneaux_communs = barre_et_panneaux(len(items), len(groupes))

    page = remplir(
        "accueil.html",
        attributs_html=ATTRIBUTS_HTML,
        variables_html=VARIABLES_HTML,
        titre=esc(titre_page),
        description=esc(description),
        mots_cles=mots_cles,
        url_site=URL_SITE,
        nom_site=esc(NOM_SITE),
        domaine=DOMAINE,
        pied_page=pied_de_page(),
        feuille_style=BALISE_FEUILLE,
        script_theme=SCRIPT_THEME,
        donnees_json=donnees_json,
        donnees_structurees=donnees_structurees,
        barre_haut=barre_haut,
        panneaux_communs=panneaux_communs,
        galerie=galerie_html,
        nuage=nuage,
    )
    return page, donnees_panneaux, donnees_galeries


# ----- Page d'entrée et page RSS --------------------------------------------------------------------------

def render_entree() -> str:
    """Page d'entrée, à la racine du site : demande d'activer JavaScript. Avec JavaScript,
    static/entree.js envoie directement sur le KiosKe (/site/) ; sans JavaScript, la page reste affichée.
    Titre, description et balises d'aperçu (og:, twitter:) sont ceux de l'accueil : c'est cette page que lisent
    Discord, Mastodon et les autres quand on partage https://kioske.fr/ (ils n'exécutent pas JavaScript)."""
    from .themes import attributs_du_theme, charger_css_theme, lire_css_theme
    # Thème néon trans (kioske.cfg) : le CSS par défaut et sa surcouche, sans la feuille de porte du site
    # (qui masque la page tant que JavaScript n'a pas posé js-ok).
    attributs, variables = attributs_du_theme("trans")
    css = charger_css_theme() + "\n" + lire_css_theme("style_trans.css")
    return remplir("entree.html", titre=esc(TITRE_ACCUEIL), description=esc(DESCRIPTION_ACCUEIL),
                   url_site=URL_SITE, nom_site=esc(NOM_SITE), css=css,
                   attributs_html=attributs, variables_html=variables)


# Icône du flux général : le symbole RSS sur le drapeau trans (bandes bleu, rose, blanc). Couleurs écrites en dur :
# c'est un dessin, il ne suit pas le thème.
ICONE_RSS_DRAPEAU = (
    '<svg viewBox="0 0 20 20" aria-hidden="true"><rect y="0" width="20" height="4" fill="#5BCEFA"/>'
    '<rect y="4" width="20" height="4" fill="#F5A9B8"/><rect y="8" width="20" height="4" fill="#FFFFFF"/>'
    '<rect y="12" width="20" height="4" fill="#F5A9B8"/><rect y="16" width="20" height="4" fill="#5BCEFA"/>'
    '<g fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round">'
    '<circle cx="4.5" cy="15.5" r="1.8" fill="#000" stroke="none"/><path d="M3 10.5a6.5 6.5 0 0 1 6.5 6.5"/>'
    '<path d="M3 4.5a12.5 12.5 0 0 1 12.5 12.5"/></g></svg>')
# Icône des autres flux : le symbole RSS seul, en currentColor (il prend la couleur du texte, donc du thème)
ICONE_RSS = (
    '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="16" r="2.5" fill="currentColor"/>'
    '<path d="M2 9a9 9 0 0 1 9 9" fill="none" stroke="currentColor" stroke-width="2.4"/>'
    '<path d="M2 2a16 16 0 0 1 16 16" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>')

# Les autres flux du site (fichier dans build/, libellé), dans l'ordre de la page. Écrits par construction.py.
AUTRES_FLUX = [
    ("plus-lus.xml", "Les articles les plus lus de la semaine"),
    ("rss-semaine.xml", "La semaine du KiosKe : le bilan de chaque vendredi"),
    ("rss-editos.xml", "Les éditos"),
    ("rss-menu.xml", "Les documents du Menu, par date"),
    ("rss-mises-a-jour.xml", "Les mises à jour du site (changelog)"),
]


def render_rss_page(categories: dict[str, str] | None = None, items: list[dict] | None = None) -> str:
    """Page RSS : le flux général (rss.xml) et les autres flux du site. Pas de flux par catégorie (voir
    ecrire_flux_rss)."""
    items = items or []
    flux_principal = f'<a href="rss.xml" class="rss-lien rss-principal">{ICONE_RSS_DRAPEAU} {esc(DOMAINE)}</a>'

    # Seulement les flux présents dans ce build : un flux sans contenu n'est pas écrit (construction.ecrire_flux),
    # un lien vers lui donnerait une 404
    liens = "".join(f'<a href="{fichier}" class="rss-lien rss-autre">{ICONE_RSS}{esc(libelle)}</a>'
                    for fichier, libelle in AUTRES_FLUX if (BUILD / fichier).exists())
    autres_flux = f'<h3>Autres flux</h3>\n    {liens}' if liens else ""

    barre = valeurs_barre(len(items), len({item["key"] for item in items}))
    return remplir(
        "rss.html",
        **barre,
        autres_flux=autres_flux,
        attributs_html=ATTRIBUTS_HTML,
        variables_html=VARIABLES_HTML,
        nom_site=esc(NOM_SITE),
        domaine_echappe=esc(DOMAINE),
        url_site=URL_SITE,
        feuille_style=BALISE_FEUILLE,
        script_theme=SCRIPT_THEME,
        choix_theme=CHOIX_THEME,
        domaine=DOMAINE,
        flux_principal=flux_principal,
    )
