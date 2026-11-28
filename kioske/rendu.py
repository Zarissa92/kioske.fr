"""Rendu HTML de la page d'accueil (le KiosKe) et de la page des flux RSS.

Le squelette des pages est dans kioske/gabarits/ (accueil.html, rss.html), le CSS dans kioske/style.css
et le JavaScript dans kioske/js/. Ce module fabrique les morceaux qui dépendent des articles."""
from __future__ import annotations

import json
import random
import re

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from .config import (BUILD, CHAINES_TWITCH, DOMAINE, FLUX_RSS, valeur, GALERIE_FENETRE_HEURES, GALERIE_PAR_SOURCE, GALERIE_PANNEAU,
                     NOM_SITE, ORDRE_PANNEAUX, PRIORITE_FRANCAIS_HEURES, SOURCES_FRANCAISES, URL_SITE)
from .gabarits import remplir
from .images import image_affichable
from .javascript import json_pour_page
from .sources import AUTRES, ordre_des_categories, ordres_du_fichier
from .texte import cle_alphabetique, esc, truncate_label, article_id, slug_article, slug_categorie
from .themes import ATTRIBUTS_HTML, CHOIX_THEME, CSS, CSS_FAVORIS, CSS_MENU, SCRIPT_THEME, VARIABLES_HTML

# Chemin vers le code de conduite
CODE_DE_CONDUITE_PATH = Path(__file__).parent.parent / "accueil" / "code-de-conduite.html"

# Nombre d'images dans la galerie de chaque bloc de catégorie de l'accueil


def ordre_des_panneaux(noms: list[str], demande: list[str]) -> list[str]:
    """Panneaux demandés d'abord, dans leur ordre ; les autres gardent leur ordre, à la suite.
    Un nom demandé mais absent des sources est signalé (et ignoré)."""
    for nom in demande:
        if nom not in noms:
            print(f"kioske : [panneaux] ordre : « {nom} » ne correspond à aucun panneau (ignoré)", file=sys.stderr)
    rang = {nom: i for i, nom in enumerate(demande)}
    return sorted(noms, key=lambda nom: rang.get(nom, len(rang)))  # tri stable


def _ordre_avec_priorite(items: list[dict]) -> list[int]:
    """Indices des articles, du plus « récent » au plus ancien. Un article français (sources/francaises.txt)
    est classé comme s'il était PRIORITE_FRANCAIS_HEURES heures plus récent : un anglais plus récent que lui de plus de
    ce délai passe devant."""
    epoque = datetime.min.replace(tzinfo=timezone.utc)
    bonus = timedelta(hours=PRIORITE_FRANCAIS_HEURES)

    def cle(i: int) -> datetime:
        item = items[i]
        date = item.get("date") or epoque
        return date + bonus if item.get("source", "") in SOURCES_FRANCAISES else date

    return sorted(range(len(items)), key=cle, reverse=True)


def _ordre_galerie(items: list[dict]) -> list[int]:
    """Indices des articles pour la grande galerie. Les articles publiés dans les GALERIE_FENETRE_HEURES dernières
    heures sont tirés au hasard (fenêtre glissante, recalculée à chaque build), au plus GALERIE_PAR_SOURCE par
    source ; puis le reste, dans l'ordre habituel (_ordre_avec_priorite)."""
    maintenant = datetime.now(timezone.utc)
    fenetre = timedelta(hours=GALERIE_FENETRE_HEURES)
    recents = set()
    for i, item in enumerate(items):
        date = item.get("date")
        if date is None:
            continue
        if date.tzinfo is None:
            date = date.replace(tzinfo=timezone.utc)
        if maintenant - date <= fenetre:
            recents.add(i)
    ordre = _ordre_avec_priorite(items)
    tirage = [i for i in ordre if i in recents]
    random.shuffle(tirage)
    par_source: dict[str, int] = {}
    tires, restes = [], []
    for i in tirage:
        source = items[i].get("source", "")
        if par_source.get(source, 0) < GALERIE_PAR_SOURCE:
            par_source[source] = par_source.get(source, 0) + 1
            tires.append(i)
        else:
            restes.append(i)
    # Ensuite les articles plus anciens que la fenêtre, puis ce qui dépassait le plafond : un flux arrivé d'un coup
    # ne passe donc pas devant les anciens articles.
    # Sources françaises tirées : en tête, du plus récent au plus ancien (le tirage au hasard ne les mélange pas)
    rang = {i: k for k, i in enumerate(ordre)}
    tires_fr = sorted((i for i in tires if items[i].get("source", "") in SOURCES_FRANCAISES), key=rang.__getitem__)
    tires_autres = [i for i in tires if items[i].get("source", "") not in SOURCES_FRANCAISES]
    tires = tires_fr + tires_autres
    anciens = [i for i in ordre if i not in recents]
    restes_set = set(restes)
    return tires + anciens + [i for i in ordre if i in restes_set]


# ----- Galeries : la semaine entière, chargée au défilement -----
# Chaque galerie écrit ses CARTES_DANS_LA_PAGE premières cartes dans la page ; la liste complète (identifiants
# d'articles, dans l'ordre) et les données des cartes vont dans FICHIER_DONNEES_PANNEAUX (clé « galeries »),
# que le navigateur charge au premier défilement d'une galerie (galerie.js). Plus de réglage de nombre de cartes :
# une galerie parcourt les articles des JOURS_GALERIES derniers jours (« Les plus vus » garde son classement).
CARTES_DANS_LA_PAGE = 12
JOURS_GALERIES = 7
_listes_galeries: dict[str, list[str]] = {}      # nom de la galerie → identifiants, dans l'ordre
_cartes_galeries: dict[str, list[str]] = {}      # identifiant → [titre, image, adresse, source]
_top_du_jour: list[str] = []                     # identifiants du top du jour (plus lus depuis minuit), dans l'ordre


def _dans_la_semaine(item: dict, maintenant: datetime) -> bool:
    date = item.get("date")
    if date is None:
        return False
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    return maintenant - date <= timedelta(days=JOURS_GALERIES)


def _carte(item: dict, previews: dict[str, dict]) -> tuple[str, str, str, str, str]:
    """(identifiant, titre, image, adresse, source) d'un article, comme les cartes de galerie l'affichent."""
    apercu = previews.get(item["link"], {})
    title = apercu.get("title") or item["title"]
    image = image_affichable(apercu.get("image") or item["image"] or "")
    art_id = article_id(item["link"])
    return art_id, title, image, f'/articles/{art_id}-{slug_article(title, item["link"])}/', item.get("source", "")


def _attribut_top(art_id: str) -> str:
    """Marque une carte du top du jour : le navigateur y pose le bouton « Récupérer » (mythiques.js)."""
    return ' data-top="1"' if art_id in _top_du_jour else ""


def _retenir(nom: str, cartes: list[tuple[str, str, str, str, str]]) -> None:
    """Garde la liste complète d'une galerie pour FICHIER_DONNEES_PANNEAUX (render_page)."""
    _listes_galeries[nom] = [c[0] for c in cartes]
    for art_id, titre, image, adresse, source in cartes:
        _cartes_galeries[art_id] = [titre, image, adresse, source]


def render_galerie_bloc(categorie: str, items: list[dict], previews: dict[str, dict]) -> str:
    """Petite galerie d'un bloc de catégorie de l'accueil : ses derniers articles ayant une image.

    « items » : les articles de la catégorie, du plus récent au plus ancien. Chaîne vide si aucun
    n'a d'image. Même balisage que la grande galerie (flèches < et >) : le script de celle-ci,
    brancherGalerie(), branche toutes les « .galerie-slider » de la page.
    """
    # Les articles arrivent source par source, pas par date : on trie d'abord, pour que la galerie montre
    # les plus récents de la catégorie (et non les premiers de la première source). Les articles de la semaine.
    maintenant = datetime.now(timezone.utc)
    semaine = [_carte(items[i], previews) for i in _ordre_avec_priorite(items) if _dans_la_semaine(items[i], maintenant)]
    if not semaine:
        return ""
    nom = "cat:" + slug_categorie(categorie)
    _retenir(nom, semaine)
    cartes = []
    for art_id, title, image, article_url, source_name in semaine[:CARTES_DANS_LA_PAGE]:
        # Sans image : la carte affiche le titre. Image qui ne charge pas : images_repli.js met le titre à sa place (data-repli="carte").
        if image:
            # Titre sous l'image, comme dans les galeries de l'accueil
            media = (f'<img src="{esc(image)}" alt="{esc(title)}" loading="lazy" referrerpolicy="no-referrer" '
                     f'data-repli="carte">'
                     f'<div class="galerie-carte-titre">{esc(title)}</div>')
            classe = "galerie-carte"
        else:
            media = f'<span class="galerie-carte-texte">{esc(title)}</span>'
            classe = "galerie-carte galerie-carte-sans-image"
        cartes.append(
            f'<div class="galerie-carte-wrapper" data-source="{esc(source_name)}" data-id="{art_id}"{_attribut_top(art_id)}>'
            f'<a href="{esc(article_url)}" class="{classe}" title="{esc(title)}">{media}</a></div>'
        )
    return (
        f'<section class="galerie-slider galerie-slider-bloc" data-categorie="{slug_categorie(categorie)}" '
        f'aria-label="Derniers articles en images : {esc(categorie)}">'
        '<button class="galerie-arrow-left" type="button" aria-label="Défiler vers la gauche">&lt;</button>'
        f'<div class="galerie galerie-bloc" data-liste="{esc(nom)}" data-cartes="enveloppe" data-repli="carte">{"".join(cartes)}</div>'
        '<button class="galerie-arrow-right" type="button" aria-label="Défiler vers la droite">&gt;</button>'
        '</section>'
    )


def render_galerie_plus_lus(classement: list[tuple[dict, int]], previews: dict[str, dict], jours: int) -> str:
    """Galerie « Les plus lus » de l'accueil, sous la grande galerie : les articles les plus consultés
    (kioske/plus_lus.py), du plus lu au moins lu. Même balisage et mêmes cartes que la grande galerie ; un
    article sans image affiche son titre. Classement vide (pas de journal) : rien n'est écrit."""
    if not classement:
        return ""
    tout = [_carte(item, previews) for item, _visiteurs in classement]
    _retenir("plus_lus", tout)
    cartes = []
    for art_id, title, image, article_url, source_name in tout[:CARTES_DANS_LA_PAGE]:
        if image:
            media = (f'<img src="{esc(image)}" alt="{esc(title)}" loading="lazy" referrerpolicy="no-referrer" '
                     'data-repli="carte">'
                     f'<div class="galerie-carte-titre">{esc(title)}</div>')
            classe = "galerie-carte"
        else:
            # Sans image, le titre est déjà affiché dans la carte : pas de second libellé (il se chevauchait)
            media = f'<span class="galerie-carte-texte">{esc(title)}</span>'
            classe = "galerie-carte galerie-carte-sans-image"
        cartes.append(
            f'<div class="galerie-carte-wrapper" data-source="{esc(source_name)}" data-id="{art_id}"{_attribut_top(art_id)}>'
            f'<a href="{esc(article_url)}" class="{classe}" title="{esc(title)}">{media}</a></div>'
        )
    titre_galerie = f"Les plus vus des {jours} derniers jours"
    return (
        '<div class="galerie-plus-lus">'
        f'<h2 class="galerie-titre">{titre_galerie}</h2>'
        f'<section class="galerie-slider" aria-label="{titre_galerie.replace("+", "plus")}">'
        '<button class="galerie-arrow-left" type="button" aria-label="Défiler vers la gauche">&lt;</button>'
        f'<div class="galerie" data-liste="plus_lus" data-cartes="enveloppe" data-repli="carte">{"".join(cartes)}</div>'
        '<button class="galerie-arrow-right" type="button" aria-label="Défiler vers la droite">&gt;</button>'
        '</section></div>'
    )


FICHIER_DONNEES_PANNEAUX = "donnees-accueil.json"   # articles des panneaux de l'accueil (build/)
CARTES_IMMEDIATES = 5   # cartes de la grande galerie chargées sans attendre (visibles à l'ouverture)


def render_galerie(items: list[dict], previews: dict[str, dict]) -> str:
    """Grande galerie : les articles de la semaine ayant une image, dans l'ordre du tirage (_ordre_galerie).
    Les CARTES_DANS_LA_PAGE premières sont dans la page ; les autres arrivent au défilement (galerie.js)."""
    maintenant = datetime.now(timezone.utc)
    semaine = []
    for real_idx in _ordre_galerie(items):
        item = items[real_idx]
        if not _dans_la_semaine(item, maintenant):
            continue
        carte = _carte(item, previews)
        if carte[2]:   # sans image : pas dans la grande galerie
            semaine.append(carte)
    _retenir("principale", semaine)

    cartes_galerie = []
    for rang, (art_id, title, image, article_url, source_name) in enumerate(semaine[:CARTES_DANS_LA_PAGE]):
          # Premières cartes : visibles dès l'ouverture, chargées tout de suite (en différé, elles arrivaient
          # en dernier et retardaient l'affichage du contenu principal, le LCP). Les suivantes : en différé.
          chargement = 'fetchpriority="high" ' if rang == 0 else ('' if rang < CARTES_IMMEDIATES else 'loading="lazy" ')
          media = (
              f'<img src="{esc(image)}" alt="{esc(title)}" '
              f'{chargement}referrerpolicy="no-referrer" data-repli="retirer">'
          )
          cartes_galerie.append(
              f'<div class="galerie-carte-wrapper" data-source="{esc(source_name)}" data-id="{art_id}"{_attribut_top(art_id)}>'
              f'<a href="{esc(article_url)}" class="galerie-carte" '
              f'title="{esc(title)}">{media}<div class="galerie-carte-titre">{esc(title)}</div></a>'
              f'</div>'
          )

    script_galerie = ""   # galerie et repli d'images : dans le bundle commun (javascript.py)

    # Titre visible, dans un bloc qui le masque avec la galerie (interrupteur « Grande galerie » des Paramètres)
    html = f"""
    <div class="galerie-derniers">
    <h2 class="galerie-titre">Les derniers articles</h2>
    <section class="galerie-slider galerie-principale" aria-label="Les derniers articles">
      <button class="galerie-arrow-left" type="button" aria-label="Défiler vers la gauche">
        &lt;
      </button>

      <div class="galerie" data-liste="principale" data-cartes="enveloppe" data-repli="retirer">
        {"".join(cartes_galerie)}
      </div>

      <button class="galerie-arrow-right" type="button" aria-label="Défiler vers la droite">
        &gt;
      </button>
    </section>
    </div>

    {script_galerie}
    """
    return html




def _code_de_conduite() -> str:
    """Contenu du code de conduite (accueil/code-de-conduite.html), lu au build."""
    return CODE_DE_CONDUITE_PATH.read_text(encoding="utf-8") if CODE_DE_CONDUITE_PATH.exists() else ""


def page_statique(gabarit: str, nb_articles: int, nb_sources: int, *, titre: str, description: str, adresse: str,
                  **corps: str) -> str:
    """Page HTML statique avec la barre du haut partagée. Le gabarit « tete » est commun à toutes ces pages ;
    `corps` remplit les emplacements propres au gabarit (sommaire, corps…)."""
    barre = valeurs_barre(nb_articles, nb_sources)
    tete = remplir("partiels/tete_page.html", **barre, attributs_html=ATTRIBUTS_HTML, variables_html=VARIABLES_HTML,
                   titre=esc(titre), description=esc(description), adresse=esc(adresse), nom_site=esc(NOM_SITE),
                   url_site=URL_SITE, css=CSS + "\n" + barre["css_barre"], script_theme=SCRIPT_THEME,
                   )
    return remplir(gabarit, **barre, tete=tete,
                   **corps)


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


def valeurs_barre(nb_articles: int = 0, nb_sources: int = 0) -> dict[str, str]:
    """Tout ce que les gabarits reçoivent pour la barre du haut partagée (accueil, Menu, article,
    catégorie, RSS) : le HTML de la barre et des panneaux, les données vides attendues par les scripts
    (le code de conduite y est), les scripts de la barre et leur feuille de style."""
    barre, panneaux = barre_et_panneaux(nb_articles, nb_sources)
    return {
        "barre_haut": barre,
        "panneaux_communs": panneaux,
        "donnees_json": json_pour_page({"sources": {}, "categories": {}, "sources_metadata": {}, "galerie_panneau": 0}),
        "css_barre": CSS_FAVORIS + "\n" + CSS_MENU,
        "pied_page": pied_de_page(),
    }


def pied_de_page() -> str:
    """Pied de page commun à toutes les pages visibles (mentions, GitHub, Dispositions légales, date)."""
    return remplir("partiels/pied_page.html",
                   date_maj=datetime.now(ZoneInfo("Europe/Paris")).strftime("%d/%m/%Y"))


# Mots-clés du site : balise keywords de l'accueil (référencement). Ils ne sont plus affichés dans la barre.
TAGS_BANDEAU = ["medias", "independance", "Anarchie", "lgbtqia", "luttes", "2027", "Transgenre"]

def duree_en_francais(intervalle: str) -> str:
    """« 30min » → « 30 minutes », « 1h » → « 1 heure », « 2h » → « 2 heures » (format systemd de kioske.cfg).
    Un format inconnu est repris tel quel."""
    m = re.fullmatch(r"(\d+)\s*(min|h)", intervalle.strip())
    if not m:
        return intervalle
    n = int(m.group(1))
    if m.group(2) == "min":
        return f"{n} minute{'s' if n > 1 else ''}"
    return f"{n} heure{'s' if n > 1 else ''}"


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
    """Phrase d'accroche de la barre du haut, sans lien ni script."""
    return f'<p class="navbar-accroche"><a href="/site/">{esc(ACCROCHE_BARRE)}</a></p>'


def barre_et_panneaux(nb_articles: int, nb_sources: int) -> tuple[str, str]:
    """Barre du haut (marque, nuage de tags, recherche, ♡, notifications, bouton Menu) et panneaux communs.
    Les mêmes sur toutes les pages."""
    barre = remplir("partiels/barre_haut.html", domaine=DOMAINE, nb_articles=nb_articles, nb_sources=nb_sources,
                    choix_theme=CHOIX_THEME, accroche=accroche_html(), mastodon=valeur('site', 'mastodon'))
    panneaux = remplir("partiels/panneaux_communs.html")
    return barre, panneaux



def render_page(items: list[dict], previews: dict[str, dict],
                categories: dict[str, str] | None = None,
                panneaux: dict[str, str] | None = None,
                plus_lus: list[tuple[dict, int]] | None = None, jours_plus_lus: int = 7,
                top_jour: list[str] | None = None) -> tuple[str, str]:
    """La page d'accueil (le KiosKe) et les données de ses panneaux, à écrire dans FICHIER_DONNEES_PANNEAUX.
    Les articles des panneaux (par source et par catégorie, plusieurs Mo) ne sont plus dans la page : le
    navigateur les télécharge au premier panneau ouvert (chargerDonneesAccueil, donnees_accueil.js)."""
    categories = categories or {}
    panneaux = panneaux or {}
    _listes_galeries.clear()   # listes complètes des galeries, remplies par les render_galerie_* plus bas
    _cartes_galeries.clear()
    _top_du_jour[:] = top_jour or []   # top du jour : en tête des galeries, marqué pour le bouton « Récupérer »

    # Regroupement par source (clé : URL du flux ou twitch:nom). Le nom affiché est celui de
    # l'article le plus récent, pour qu'un flux renommé n'apparaisse pas deux fois.
    # Sources dans l'ordre alphabétique, articles les plus récents d'abord.
    epoque = datetime.min.replace(tzinfo=timezone.utc)
    items.sort(key=lambda i: i["date"] or epoque, reverse=True)
    groupes: dict[str, list[dict]] = {}
    noms: dict[str, str] = {}
    for item in items:
        groupes.setdefault(item["key"], []).append(item)
        noms.setdefault(item["key"], item["source"])
    ordre = sorted(groupes, key=lambda cle: cle_alphabetique(noms[cle]))

    # Grouper par panneau, puis par catégorie
    par_panneau: dict[str, dict[str, list[str]]] = {}
    par_categorie: dict[str, list[str]] = {}  # structure globale pour le code JavaScript plus bas
    for cle in ordre:
        panneau = panneaux.get(cle, "")
        categorie = categories.get(cle, AUTRES)

        # Ajouter à la structure globale
        par_categorie.setdefault(categorie, []).append(cle)

        if panneau:
            # Nouveau format avec panneaux
            if panneau not in par_panneau:
                par_panneau[panneau] = {}
            par_panneau[panneau].setdefault(categorie, []).append(cle)
        else:
            # Ancien format sans panneaux
            if "" not in par_panneau:
                par_panneau[""] = {}
            par_panneau[""].setdefault(categorie, []).append(cle)

    ordre_categories = ordre_des_categories(items, categories)
    # Ordre du fichier source (sources/RSS_feeds.txt) : catégories dans chaque panneau
    _, ordre_fichier_categories = ordres_du_fichier(FLUX_RSS, CHAINES_TWITCH)
    def dans_ordre_du_fichier(noms, ordre):
        # Absentes des en-têtes : à la fin, par ordre alphabétique
        return sorted(noms, key=lambda n: (ordre.index(n) if n in ordre else len(ordre), cle_alphabetique(n)))

    # Créer les blocs : pour chaque panneau, afficher ses catégories (ordre : [panneaux] ordre de kioske.cfg)
    par_panneau = {nom: par_panneau[nom] for nom in ordre_des_panneaux(list(par_panneau), ORDRE_PANNEAUX)}
    blocs = ""
    for panneau_nom in par_panneau:
        categories_panneau = par_panneau[panneau_nom]

        if panneau_nom:
            # Panneau avec sous-catégories
            blocs += f'<section class="groupe panneau"><h2 class="titre-panneau titre-du-panneau" data-category-name="{esc(panneau_nom)}">{esc(panneau_nom)}</h2>'
            categories_du_panneau = dans_ordre_du_fichier([c for c in categories_panneau.keys() if c != AUTRES], ordre_fichier_categories)

            for categorie in categories_du_panneau:
                sources_keys = categories_panneau[categorie]
                tags = []
                articles_cat = []

                for cle in sources_keys:
                    source = noms[cle]
                    articles = groupes[cle]
                    nb = len(articles)
                    cle_encodee = esc(cle).replace('"', '&quot;')
                    tags.append(
                        f'<button type="button" class="tag" data-source-key="{cle_encodee}" data-source-name="{esc(truncate_label(source))}">'
                        f'{esc(truncate_label(source))} <span class="nb">×{nb}</span></button>'
                    )
                    articles_cat.extend(articles)

                # Si la catégorie porte le même nom que le panneau : masquer son titre (h3) visuellement.
                # Hiérarchie : h1 (page) > h2 (galeries, panneaux, catégories hors panneau) > h3 (catégories d'un panneau).
                # Le CSS et le JS repèrent les titres par leur rôle (titre-du-panneau, titre-categorie), pas par la balise.
                galerie_bloc = render_galerie_bloc(categorie, articles_cat, previews) if GALERIE_PANNEAU else ""
                if categorie == panneau_nom:
                    blocs += (
                        f'<h3 class="titre-panneau titre-categorie" style="display: none;" data-category-name="{esc(categorie)}"><span class="compte">({len(sources_keys)})</span></h3>'
                        f'{galerie_bloc}'
                        f'<div class="nuage" aria-label="{esc(categorie)}">{"".join(tags)}</div>'
                    )
                else:
                    blocs += (
                        f'<div class="sous-categorie">'
                        f'<h3 class="titre-panneau titre-categorie" data-category-name="{esc(categorie)}">{esc(categorie)} <span class="compte">({len(sources_keys)})</span></h3>'
                        f'{galerie_bloc}'
                        f'<div class="nuage" aria-label="{esc(categorie)}">{"".join(tags)}</div></div>'
                    )
            blocs += '</section>'
        else:
            # Catégories sans panneau (filtrer AUTRES)
            categories_du_panneau = dans_ordre_du_fichier([c for c in categories_panneau.keys() if c != AUTRES], ordre_fichier_categories)
            for categorie in categories_du_panneau:
                sources_keys = categories_panneau[categorie]
                tags = []
                articles_cat = []

                for cle in sources_keys:
                    source = noms[cle]
                    articles = groupes[cle]
                    nb = len(articles)
                    cle_encodee = esc(cle).replace('"', '&quot;')
                    tags.append(
                        f'<button type="button" class="tag" data-source-key="{cle_encodee}" data-source-name="{esc(truncate_label(source))}">'
                        f'{esc(truncate_label(source))} <span class="nb">×{nb}</span></button>'
                    )
                    articles_cat.extend(articles)

                galerie_bloc = render_galerie_bloc(categorie, articles_cat, previews) if GALERIE_PANNEAU else ""
                blocs += (
                    f'<section class="groupe">'
                    f'<h2 class="titre-panneau titre-categorie" data-category-name="{esc(categorie)}">{esc(categorie)} <span class="compte">({len(sources_keys)})</span></h2>'
                    f'{galerie_bloc}'
                    f'<div class="nuage" aria-label="{esc(categorie)}">{"".join(tags)}</div></section>'
                )
    nuage = f'<div class="groupes">{blocs}</div>'

    galerie_html = render_galerie(items, previews) + render_galerie_plus_lus(plus_lus or [], previews, jours_plus_lus)
    # Référencement : le titre et la description décrivent le contenu réel (sources et catégories du jour).
    # Ils sont aussi ceux de la page d'entrée (TITRE_ACCUEIL, DESCRIPTION_ACCUEIL).
    titre_page = TITRE_ACCUEIL
    description = DESCRIPTION_ACCUEIL
    keywords = ("kioske, veille, médias indépendants, LGBTQIA+, Mélenchon, RSS, Twitch, informatique libre, "
                "gauchiasses, gauche, 2027, votez, La France insoumise, Rima Hassan, élections, "
                "Melenchon2027, gauchiasse, fuck le rn, " + ", ".join(TAGS_BANDEAU))

    # Préparer les données des groupes pour le JavaScript
    groupes_json = {}
    for cle in ordre:
        articles_data = []
        for item in groupes[cle]:
            title = previews.get(item["link"], {}).get("title") or item["title"]
            image = previews.get(item["link"], {}).get("image") or item["image"] or ""
            summary = item["summary"] or previews.get(item["link"], {}).get("description", "")
            date = item["date"]
            host = urlparse(item["link"]).netloc.removeprefix("www.")
            date_paris = date.astimezone(ZoneInfo("Europe/Paris")) if date else None
            date_str = date_paris.strftime("%d/%m/%Y") if date_paris else ""

            art_id = article_id(item["link"])
            art_slug = slug_article(title, item["link"])
            article_url = f"/articles/{art_id}-{art_slug}/"

            articles_data.append({
                "id": art_id,
                "title": title,
                "image": image,
                "summary": summary,
                "date": date_str,
                "host": host,
                "url": article_url,
                "source": item["source"]
            })
        groupes_json[cle] = articles_data

    # Préparer les données des catégories pour le JavaScript. Chaque article est déjà dans groupes_json (par
    # source) : une catégorie ne garde que des références [rang de la source, rang de l'article], que
    # donnees_accueil.js remplace par les articles eux-mêmes. Sans cela, chaque article était recopié en entier
    # dans sa catégorie et dans son panneau (fichier trois fois plus lourd).
    rang_source = {cle: n for n, cle in enumerate(groupes_json)}
    categories_json = {}
    for categorie in ordre_categories:
        articles_data = []
        for cle in par_categorie[categorie]:
            if cle not in rang_source:
                continue
            for i, item in enumerate(groupes[cle]):   # même ordre que groupes_json[cle]
                articles_data.append([rang_source[cle], i, item["date"] or epoque])
        # Trier par date (plus récents d'abord) ; le texte « jj/mm/aaaa » ne se trie pas
        articles_data.sort(key=lambda a: a[2], reverse=True)
        categories_json[categorie] = [[s, i] for s, i, _ in articles_data]

    # Ajouter les panneaux à categories_json : regrouper tous les articles des sous-catégories
    for panneau_nom, categories_panneau in par_panneau.items():
        if panneau_nom:  # Ignorer les sources sans panneau
            panneau_articles = []
            for categorie in dans_ordre_du_fichier([c for c in categories_panneau.keys() if c != AUTRES], ordre_fichier_categories):
                if categorie in categories_json:
                    panneau_articles.extend(categories_json[categorie])
            # Les articles sont déjà triés par catégorie, juste les ajouter au panneau
            categories_json[panneau_nom] = panneau_articles

    # Métadonnées des sources (pour la configuration du flux personnalisé)
    sources_metadata = {}
    for cle in ordre:
        category = categories.get(cle, AUTRES)
        sources_metadata[cle] = {
            "name": noms[cle],
            "category": category
        }

    # Données lues par kioske/js/donnees_accueil.js : dans la page, seulement ce qui sert dès l'ouverture
    # (métadonnées des sources : flux personnalisé, notifications). Les articles des panneaux : fichier à part.
    donnees_json = json_pour_page(
        {"sources_metadata": sources_metadata, "galerie_panneau": 0,
         "donnees_panneaux": "/" + FICHIER_DONNEES_PANNEAUX})
    # « galeries » : liste complète de chaque galerie (identifiants) et données de leurs cartes, chargées au
    # premier défilement d'une galerie (galerie.js) ; la page n'en contient que les premières cartes.
    galeries_json = {"listes": dict(_listes_galeries), "cartes": dict(_cartes_galeries)}
    donnees_panneaux = json.dumps({"sources": groupes_json, "categories": categories_json, "references": 1,
                                   "galeries": galeries_json, "top_jour": list(_top_du_jour)},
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
        mots_cles=keywords,
        url_site=URL_SITE,
        nom_site=esc(NOM_SITE),
        domaine=DOMAINE,
        pied_page=pied_de_page(),
        css=CSS + "\n" + CSS_FAVORIS + "\n" + CSS_MENU,
        script_theme=SCRIPT_THEME,
        donnees_json=donnees_json,
        donnees_structurees=donnees_structurees,
        barre_haut=barre_haut,
        panneaux_communs=panneaux_communs,
        galerie=galerie_html,
        nuage=nuage,
    )
    return page, donnees_panneaux


def render_entree() -> str:
    """Page d'entrée, à la racine du site : demande d'activer JavaScript. Avec JavaScript,
    static/entree.js envoie directement sur le KiosKe (/site/) ; sans JavaScript, la page reste affichée.
    Titre, description et balises d'aperçu (og:, twitter:) sont ceux de l'accueil : c'est cette page que lisent
    Discord, Mastodon et les autres quand on partage https://kioske.fr/ (ils n'exécutent pas JavaScript)."""
    from .config import PAQUET
    from .themes import attributs_du_theme, charger_css_theme
    # Thème néon trans (kioske.cfg) : le CSS par défaut et sa surcouche, sans la feuille de porte du site
    # (qui masque la page tant que JavaScript n'a pas posé js-ok).
    attributs, variables = attributs_du_theme("trans")
    css = charger_css_theme() + "\n" + (PAQUET / "style_trans.css").read_text(encoding="utf-8")
    return remplir("entree.html", titre=esc(TITRE_ACCUEIL), description=esc(DESCRIPTION_ACCUEIL),
                   url_site=URL_SITE, nom_site=esc(NOM_SITE), css=css,
                   attributs_html=attributs, variables_html=variables)


def render_rss_page(categories: dict[str, str] | None = None, items: list[dict] | None = None) -> str:
    """Page RSS : le flux général (rss.xml). Pas de flux par catégorie (voir ecrire_flux_rss)."""
    # Lien vers le flux RSS général
    flux_principal = f'<a href="rss.xml" class="rss-lien rss-principal"><svg viewBox="0 0 20 20" aria-hidden="true"><rect y="0" width="20" height="4" fill="#5BCEFA"/><rect y="4" width="20" height="4" fill="#F5A9B8"/><rect y="8" width="20" height="4" fill="#FFFFFF"/><rect y="12" width="20" height="4" fill="#F5A9B8"/><rect y="16" width="20" height="4" fill="#5BCEFA"/><g fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round"><circle cx="4.5" cy="15.5" r="1.8" fill="#000" stroke="none"/><path d="M3 10.5a6.5 6.5 0 0 1 6.5 6.5"/><path d="M3 4.5a12.5 12.5 0 0 1 12.5 12.5"/></g></svg> {esc(DOMAINE)}</a>'

    # Autres flux du site, seulement ceux qui existent dans ce build (plus-lus.xml, rss-menu.xml)
    autres = [(nom, adresse, libelle) for nom, adresse, libelle in [
        ("plus-lus.xml", "plus-lus.xml", "Les articles les plus lus de la semaine"),
        ("rss-menu.xml", "rss-menu.xml", "Les documents du Menu, par date"),
        ("rss-mises-a-jour.xml", "rss-mises-a-jour.xml", "Les mises à jour du site (changelog)"),
    ] if (BUILD / nom).exists()]
    autres_flux = ""
    if autres:
        liens = "".join(
            f'<a href="{adresse}" class="rss-lien rss-autre"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="16" r="2.5" fill="currentColor"/><path d="M2 9a9 9 0 0 1 9 9" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M2 2a16 16 0 0 1 16 16" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>{esc(libelle)}</a>'
            for nom, adresse, libelle in autres)
        autres_flux = f'<h3>Autres flux</h3>\n    {liens}'

    return remplir(
        "rss.html",
        **valeurs_barre(len(items or []), len({i["key"] for i in (items or [])})),
        autres_flux=autres_flux,
        attributs_html=ATTRIBUTS_HTML,
        variables_html=VARIABLES_HTML,
        nom_site=esc(NOM_SITE),
        domaine_echappe=esc(DOMAINE),
        url_site=URL_SITE,
        css=CSS + "\n" + valeurs_barre()["css_barre"],
        script_theme=SCRIPT_THEME,
        choix_theme=CHOIX_THEME,
        domaine=DOMAINE,
        flux_principal=flux_principal,
    )
