"""Génération des pages statiques pour les articles et catégories.

Le squelette des pages est dans kioske/gabarits/ (article.html, categorie.html)."""
from __future__ import annotations

from urllib.parse import urlparse, quote
from zoneinfo import ZoneInfo

from .config import NOM_SITE, URL_SITE
from .droits import mention_autorisation, texte_publiable
from .images import image_affichable
from .gabarits import remplir
from .texte import esc, adresse_sure, article_id, slug_article, slug_categorie
from .rendu import valeurs_barre
from .themes import ATTRIBUTS_HTML, BALISE_FEUILLE, SCRIPT_THEME, VARIABLES_HTML

# Le style de la carte ouverte est dans kioske/style.css (« Carte d'article ouverte »).

# Les scripts (carte ouverte, bouton précédent de l'app installée, pages d'article et de catégorie)
# sont dans kioske/js/ ; kioske/javascript.py les lit.

def image_avec_repli(src: str, alt: str, lettre: str) -> str:
    return (f'<img src="{esc(src)}" alt="{esc(alt)}" loading="lazy" referrerpolicy="no-referrer" '
            f'data-repli="image"><span class="lettre" hidden>{esc(lettre)}</span>')


def render_article_page(item: dict, preview: dict, prev_article: dict | None = None, next_article: dict | None = None, previews: dict[str, dict] | None = None, preview_image: str = "", barre: dict | None = None) -> str:
    """Page HTML d'un article avec navigation Précédent/Suivant.

    previews: dict optionnel qui mappe link → preview, pour calculer les slugs corrects.
    """
    title = preview.get("title") or item["title"]
    summary = item["summary"] or preview.get("description", "")
    # Texte complet seulement pour une source autorisée (kioske/droits.py) ; sinon le résumé court, qui reste une
    # courte citation. Sans résumé dans le flux : la description de l'aperçu, déjà coupée à 220 caractères.
    contenu = texte_publiable(item) or summary
    mention = mention_autorisation(item["link"])
    # Une licence libre (CC BY-SA…) demande d'indiquer la licence à côté du texte repris
    mention_droits = f'<p class="meta article-licence">Texte repris : {esc(mention)}</p>' if mention else ""
    image = preview.get("image") or item["image"] or ""
    date = item["date"]
    host = urlparse(item["link"]).netloc.removeprefix("www.")
    source = item["source"]

    date_paris = date.astimezone(ZoneInfo("Europe/Paris")) if date else None
    date_html = f'<time datetime="{date.isoformat()}">{date_paris:%d/%m/%Y}</time> · ' if date_paris else ""

    media = ""
    image = image_affichable(image)
    if image:
        # Corriger le chemin relatif pour les images (2 niveaux de profondeur : /articles/id/index.html)
        img_path = image if image.startswith('https://') else image.replace('img/veille/', '../../img/veille/')
        media = f'<div class="article-image">{image_avec_repli(img_path, title, (source[:1] or "•").upper())}</div>'
    else:
        media = f'<div class="article-image"><span class="lettre">{esc((source[:1] or "•").upper())}</span></div>'

    nav_buttons = '<div class="article-nav">'
    if prev_article:
        prev_id = article_id(prev_article["link"])
        # Utiliser le titre du preview si disponible, sinon le titre original (cohérent avec la génération de la page)
        prev_preview = (previews or {}).get(prev_article["link"], {})
        prev_title = prev_preview.get("title") or prev_article["title"]
        prev_slug = slug_article(prev_title, prev_article["link"])
        nav_buttons += f'<a href="{esc(f"/articles/{prev_id}-{prev_slug}/")}" class="nav-btn nav-prev" aria-label="Article precedent">Précédent</a>'
    nav_buttons += f'<button type="button" class="fav-heart" data-article-link="{esc(item["link"])}" aria-label="Marquer comme favori">♡</button>'
    nav_buttons += '<button type="button" class="share-btn" aria-label="Partager" title="Partager ce lien">📤</button>'
    if next_article:
        next_id = article_id(next_article["link"])
        # Utiliser le titre du preview si disponible, sinon le titre original (cohérent avec la génération de la page)
        next_preview = (previews or {}).get(next_article["link"], {})
        next_title = next_preview.get("title") or next_article["title"]
        next_slug = slug_article(next_title, next_article["link"])
        nav_buttons += f'<a href="{esc(f"/articles/{next_id}-{next_slug}/")}" class="nav-btn nav-next" aria-label="Article suivant">Suivant</a>'
    nav_buttons += '</div>'

    adresse_page = f"{URL_SITE}/articles/{article_id(item['link'])}-{slug_article(title, item['link'])}/"
    # Adresse canonique : l'article d'origine. La page du KiosKe n'en est qu'un résumé avec un lien ; les moteurs
    # créditent la source et n'indexent pas une copie (pas de concurrence avec le média, pas de « contenu dupliqué »).
    # Lien d'origine invalide (pas http(s)) : la page elle-même. og:url reste la page du KiosKe (partage).
    canonical = adresse_sure(item["link"], "") or adresse_page
    meta_date = f'<meta property="article:published_time" content="{date.isoformat()}">' if date else ""

    # Image de partage : utiliser le preview "carte Pokémon" si disponible, sinon l'image de l'article
    share_image = preview_image if preview_image else image
    meta_og_image = f'<meta property="og:image" content="{esc(URL_SITE)}/{esc(share_image)}">' if share_image else ""
    # Dimensions de l'image : preview 1200x1600, fallback sur 1200x630
    image_width = "1200" if preview_image else "1200"
    image_height = "1600" if preview_image else "630"
    meta_og_dimensions = f'<meta property="og:image:width" content="{image_width}">\n<meta property="og:image:height" content="{image_height}">' if share_image else ""
    meta_twitter_image = f'<meta name="twitter:image" content="{esc(URL_SITE)}/{esc(share_image)}">' if share_image else ""

    return remplir(
        "article.html",
        **(barre or valeurs_barre()),
        attributs_html=ATTRIBUTS_HTML,
        variables_html=VARIABLES_HTML,
        titre=esc(title),
        description=esc(summary[:160]),
        adresse_canonique=esc(canonical),
        adresse_page=adresse_page,
        meta_date=meta_date,
        nom_site=esc(NOM_SITE),
        meta_og_image=meta_og_image,
        meta_og_dimensions=meta_og_dimensions,
        meta_twitter_image=meta_twitter_image,
        feuille_style=BALISE_FEUILLE,
        script_theme=SCRIPT_THEME,
        media=media,
        date=date_html,
        site_origine=esc(host),
        source=esc(source),
        contenu=esc(contenu),
        mention_droits=mention_droits,
        lien_origine=esc(adresse_sure(item["link"], "")),
        boutons_navigation=nav_buttons,
    )


def render_category_page(category_name: str, articles: list[dict],
                        previews: dict[str, dict], barre: dict | None = None) -> str:
    """Page HTML d'une catégorie avec ses articles triés par date."""
    # Param pour retour à la catégorie
    cat_slug = slug_categorie(category_name)
    from_param = f"?from=/categories/{cat_slug}/"

    # Rendu de tous les articles dans une seule grille
    articles_html = []
    for article in articles:
        title = previews.get(article["link"], {}).get("title") or article["title"]
        image = previews.get(article["link"], {}).get("image") or article["image"] or ""
        summary = article["summary"] or previews.get(article["link"], {}).get("description", "")
        source_name = article.get("source", "")
        art_id = article_id(article["link"])
        art_slug = slug_article(title, article["link"])

        image = image_affichable(image)
        if image:
            # Corriger le chemin relatif pour les images (2 niveaux de profondeur : /categories/slug/index.html)
            img_path = image if image.startswith('https://') else image.replace('img/veille/', '../../img/veille/')
            media = image_avec_repli(img_path, title, (source_name[:1] or '•').upper())
        else:
            media = f'<span class="lettre">{esc((source_name[:1] or "•").upper())}</span>'

        date = article.get("date")
        date_paris = date.astimezone(ZoneInfo("Europe/Paris")) if date else None
        meta = f'{date_paris:%d/%m/%Y} · ' if date_paris else ''
        meta += source_name
        articles_html.append(
            f'<a href="/articles/{art_id}-{art_slug}/?from={quote(from_param[6:])}" class="carte carte-lien">'
            f'<span class="carte-image" aria-hidden="true">{media}</span>'
            f'<span class="carte-corps"><span class="meta">{esc(meta)}</span>'
            f'<span class="carte-titre">{esc(title)}</span><span class="carte-extrait">{esc(summary)}</span></span>'
            f'<span class="carte-plus" aria-hidden="true">+</span></a>'
        )

    sources_html = [
        f'<div class="grille">{"".join(articles_html)}</div>'
    ]

    canonical = f"{URL_SITE}/categories/{slug_categorie(category_name)}/"

    barre = barre or valeurs_barre()
    return remplir(
        "categorie.html",
        **barre,
        attributs_html=ATTRIBUTS_HTML,
        variables_html=VARIABLES_HTML,
        categorie=esc(category_name),
        nom_site_echappe=esc(NOM_SITE),
        nom_site=NOM_SITE,
        adresse_canonique=canonical,
        feuille_style=BALISE_FEUILLE,
        script_theme=SCRIPT_THEME,
        grille="".join(sources_html),
    )
