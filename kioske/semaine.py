"""La semaine du KiosKe : un bilan figé chaque semaine, une page par semaine et un flux RSS.

Rythme : le même que le flux des plus lus (construction.dernier_moment_de_publication, vendredi 8 h, heure de
Paris). Au premier build après ce moment, la semaine qui vient de finir est figée dans data/semaines/<aaaa-ss>.json
(jamais réécrit, jamais effacé) ; les pages sont refaites à chaque build depuis ces fichiers :
    /menu/semaine/            la dernière semaine, et la liste des précédentes
    /menu/semaine/<aaaa-ss>/  une semaine (ss : numéro de semaine ISO du vendredi de fin)
    /rss-semaine.xml          un élément par semaine (le bot Mastodon le lit pour son message hebdomadaire)
Les pages sont sous /menu/ (comme « Mes favoris ») : elles sont déjà dans la liste blanche nginx. Elles sont
écrites après ecrire_menu, qui reconstruit build/menu/.

Contenu d'une semaine :
- le top de la semaine par catégorie (« Les plus vus », 3 par catégorie), d'après le journal d'accès ;
- les éditos datés de la semaine (menu/Éditos/, en-tête « date ») ;
- les articles du jour : le n° 1 du top de chaque jour, noté au fil des builds dans data/tops-du-jour.json ;
- les sources arrivées dans la semaine (data/sources-connues.json : date de première apparition de chaque source).
Une semaine n'est figée que si le journal d'accès est lisible (le serveur) : sur le PC, sans journal, rien n'est
écrit dans data/semaines/. Les données des semaines sont publiques par nature (titres et liens d'articles déjà
affichés) : aucune adresse IP ni rien qui vienne d'une personne n'y entre.
"""
from __future__ import annotations

import json
import shutil
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from .config import BUILD, DATA, NOM_SITE, URL_SITE
from .texte import article_id, esc

PARIS = ZoneInfo("Europe/Paris")
# Dossiers et fichiers : variables du module (outils/conditions_test.py les redirige vers ses propres données)
DOSSIER_SEMAINES = DATA / "semaines"          # une semaine figée par fichier
TOPS_DU_JOUR = DATA / "tops-du-jour.json"     # {aaaa-mm-jj: [carte du n° 1]} des derniers jours
SOURCES_CONNUES = DATA / "sources-connues.json"   # {clé de source: {nom, vu}} ; vu "" : déjà là au départ
DOSSIER_WEB = "menu/semaine"
PAR_CATEGORIE = 3                             # articles par catégorie dans le top de la semaine
JOURS_GARDES = 21                             # jours gardés dans tops-du-jour.json
SEMAINES_DANS_LE_FLUX = 12

MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre",
        "novembre", "décembre"]


def _lire(fichier, defaut):
    try:
        return json.loads(fichier.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return defaut


def _ecrire(fichier, donnees) -> None:
    fichier.parent.mkdir(parents=True, exist_ok=True)
    tmp = fichier.with_name(fichier.name + ".tmp")
    tmp.write_text(json.dumps(donnees, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(fichier)


def _carte(item: dict, previews: dict[str, dict]) -> dict:
    """Ce qu'une semaine garde d'un article : de quoi l'afficher même quand le site ne l'a plus."""
    apercu = previews.get(item["link"], {})
    titre = apercu.get("title") or item.get("title") or "Sans titre"
    from .texte import slug_article
    art_id = article_id(item["link"])
    return {"id": art_id, "titre": titre, "source": item.get("source", ""), "lien": item["link"],
            "adresse": f"/articles/{art_id}-{slug_article(titre, item['link'])}/"}


def date_longue(d: datetime) -> str:
    """« vendredi 27 novembre 2026 » sans dépendre de la langue du système."""
    jours = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
    d = d.astimezone(PARIS)
    return f"{jours[d.weekday()]} {d.day} {MOIS[d.month - 1]} {d.year}"


def date_courte(d: datetime) -> str:
    d = d.astimezone(PARIS)
    return f"{d.day} {MOIS[d.month - 1]}"


def cle_semaine(fin: datetime) -> str:
    """« 2026-48 » : année et numéro de semaine ISO du moment de fin (vendredi 8 h)."""
    annee, numero, _ = fin.astimezone(PARIS).isocalendar()
    return f"{annee}-{numero:02d}"


# ----- Notes prises à chaque build -----

def noter_top_du_jour(top: list[str], items: list[dict], previews: dict[str, dict], types: dict[str, str],
                      maintenant: datetime | None = None) -> None:
    """Garde le n° 1 du top du jour (l'article du jour) dans TOPS_DU_JOUR. Le dernier build de la journée a le
    dernier mot. Sans top (pas de journal lisible), rien n'est écrit."""
    if not top:
        return
    maintenant = maintenant or datetime.now(timezone.utc)
    jour = maintenant.astimezone(PARIS).strftime("%Y-%m-%d")
    par_id = {article_id(i["link"]): i for i in items}
    if top[0] not in par_id:
        return
    carte = {**_carte(par_id[top[0]], previews), "type": types.get(top[0], "")}
    tops = _lire(TOPS_DU_JOUR, {})
    if not isinstance(tops, dict):
        tops = {}
    tops[jour] = carte
    limite = (maintenant.astimezone(PARIS) - timedelta(days=JOURS_GARDES)).strftime("%Y-%m-%d")
    _ecrire(TOPS_DU_JOUR, {j: c for j, c in sorted(tops.items()) if j >= limite})


def noter_sources(items: list[dict], maintenant: datetime | None = None) -> None:
    """Date de première apparition de chaque source. Au tout premier passage (fichier absent), les sources déjà
    là sont notées sans date : elles ne passeront jamais pour « nouvelles »."""
    maintenant = maintenant or datetime.now(timezone.utc)
    connues = _lire(SOURCES_CONNUES, None)
    premier = not isinstance(connues, dict)
    connues = {} if premier else connues
    change = premier
    for item in items:
        cle = item.get("key")
        if cle and cle not in connues:
            connues[cle] = {"nom": item.get("source", ""), "vu": "" if premier else maintenant.isoformat()}
            change = True
    if change:
        _ecrire(SOURCES_CONNUES, connues)


# ----- Semaine figée -----

def _dans(debut: datetime, fin: datetime, quand: datetime | None) -> bool:
    return quand is not None and debut <= quand < fin


def contenu_de_la_semaine(debut: datetime, fin: datetime, classement: list[tuple[dict, int]],
                          categories: dict[str, str], previews: dict[str, dict]) -> dict:
    """Le bilan d'une semaine, à figer. classement : « Les plus vus » au moment du build (7 jours glissants)."""
    from .menu import charger_arbre
    from .sources import AUTRES
    # Top par catégorie : les catégories dans l'ordre de leur premier article dans le classement
    par_categorie: dict[str, list[dict]] = {}
    for item, _ in classement:
        liste = par_categorie.setdefault(categories.get(item.get("key", ""), AUTRES), [])
        if len(liste) < PAR_CATEGORIE:
            liste.append(_carte(item, previews))
    top = [{"categorie": nom, "articles": arts} for nom, arts in par_categorie.items()]
    # Éditos datés de la semaine (menu/Éditos/), du plus ancien au plus récent
    editos = []
    for cat in charger_arbre():
        for entree in cat["entrees"] + [e for s in cat["sous"] for e in s["entrees"]]:
            if entree["chemin"].startswith("editos/") and _dans(debut, fin, entree.get("date")):
                editos.append({"titre": entree["titre"], "adresse": f"/menu/{entree['chemin']}/",
                               "date": entree["date"].isoformat()})
    editos.sort(key=lambda e: e["date"])
    # Mythiques : le n° 1 de chaque jour de la semaine
    tops = _lire(TOPS_DU_JOUR, {})
    debut_jour, fin_jour = debut.astimezone(PARIS).strftime("%Y-%m-%d"), fin.astimezone(PARIS).strftime("%Y-%m-%d")
    mythiques = [{"jour": j, **c} for j, c in sorted(tops.items()) if isinstance(c, dict) and debut_jour <= j < fin_jour] \
        if isinstance(tops, dict) else []
    # Sources arrivées dans la semaine
    connues = _lire(SOURCES_CONNUES, {})
    sources = []
    for info in (connues.values() if isinstance(connues, dict) else []):
        try:
            vu = datetime.fromisoformat(info.get("vu") or "")
        except (TypeError, ValueError):
            continue
        if _dans(debut, fin, vu):
            sources.append(info.get("nom", ""))
    return {"debut": debut.isoformat(), "fin": fin.isoformat(), "top": top, "editos": editos,
            "mythiques": mythiques, "sources": sorted(s for s in sources if s)}


def figer_semaine(classement: list[tuple[dict, int]], categories: dict[str, str], previews: dict[str, dict],
                  maintenant: datetime | None = None) -> str | None:
    """Fige la semaine qui vient de finir, une seule fois. Rien sans classement (pas de journal lisible)."""
    from .construction import dernier_moment_de_publication
    if not classement:
        return None
    maintenant = maintenant or datetime.now(timezone.utc)
    fin = dernier_moment_de_publication(maintenant)
    cle = cle_semaine(fin)
    fichier = DOSSIER_SEMAINES / f"{cle}.json"
    if fichier.exists():
        return None
    _ecrire(fichier, contenu_de_la_semaine(fin - timedelta(days=7), fin, classement, categories, previews))
    print(f"   • La semaine du KiosKe : semaine {cle} figée ({fichier.name})")
    return cle


def semaines() -> list[tuple[str, dict]]:
    """Semaines figées, de la plus récente à la plus ancienne. Un fichier illisible est ignoré."""
    if not DOSSIER_SEMAINES.is_dir():
        return []
    liste = []
    for fichier in sorted(DOSSIER_SEMAINES.glob("*-*.json"), reverse=True):
        donnees = _lire(fichier, None)
        if isinstance(donnees, dict) and donnees.get("fin"):
            liste.append((fichier.stem, donnees))
    return liste


# ----- Pages et flux -----

def titre_semaine(s: dict) -> str:
    debut, fin = datetime.fromisoformat(s["debut"]), datetime.fromisoformat(s["fin"])
    return f"La semaine du {date_courte(debut)} au {date_longue(fin).split(' ', 1)[1]}"


def resume(s: dict) -> str:
    """Une phrase : ce que contient la semaine (message Mastodon, description du flux)."""
    nb_top = sum(len(c["articles"]) for c in s.get("top", []))
    morceaux = [f"{nb_top} article{'s' if nb_top > 1 else ''} les plus vus"]
    if s.get("editos"):
        morceaux.append(f"{len(s['editos'])} édito{'s' if len(s['editos']) > 1 else ''}")
    if s.get("mythiques"):
        morceaux.append(f"{len(s['mythiques'])} article{'s' if len(s['mythiques']) > 1 else ''} du jour")
    if s.get("sources"):
        morceaux.append(f"{len(s['sources'])} nouvelle{'s' if len(s['sources']) > 1 else ''} source{'s' if len(s['sources']) > 1 else ''}")
    return ", ".join(morceaux) + "."


def _lien_article(a: dict) -> str:
    """La page du KiosKe si elle existe encore dans ce build, sinon l'article d'origine."""
    adresse = a.get("adresse", "")
    if adresse.startswith("/articles/") and (BUILD / adresse.strip("/")).is_dir():
        return f'<a href="{esc(adresse)}">{esc(a.get("titre", ""))}</a>'
    return f'<a href="{esc(a.get("lien", ""))}" rel="noopener" target="_blank">{esc(a.get("titre", ""))}</a>'


def corps_semaine(s: dict, cle: str) -> str:
    blocs = [f'<p class="menu-description">{esc(resume(s))}</p>']
    if s.get("editos"):
        lignes = "".join(f'<li><a href="{esc(e["adresse"])}">{esc(e["titre"])}</a></li>' for e in s["editos"])
        blocs.append(f'<h2>Les éditos</h2><ul class="semaine-liste">{lignes}</ul>')
    if s.get("top"):
        parties = []
        for c in s["top"]:
            lignes = "".join(f'<li>{_lien_article(a)} <span class="semaine-source">· {esc(a.get("source", ""))}</span></li>'
                             for a in c["articles"])
            parties.append(f'<h3>{esc(c["categorie"])}</h3><ol class="semaine-liste">{lignes}</ol>')
        blocs.append('<h2>Les plus vus, par catégorie</h2>' + "".join(parties))
    if s.get("mythiques"):
        lignes = []
        for m in s["mythiques"]:
            jour = datetime.strptime(m["jour"], "%Y-%m-%d").replace(tzinfo=PARIS)
            attribut = f' data-mythique="{esc(m["type"])}"' if m.get("type") else ""
            lignes.append(f'<li{attribut}><span class="semaine-jour">{esc(date_longue(jour).split(" ")[0].capitalize())}</span> '
                          f'{_lien_article(m)} <span class="semaine-source">· {esc(m.get("source", ""))}</span></li>')
        blocs.append('<h2>Les articles du jour</h2><p>Chaque jour, l\'article le plus lu du KiosKe.</p>'
                     f'<ul class="semaine-liste">{"".join(lignes)}</ul>')
    if s.get("sources"):
        lignes = "".join(f"<li>{esc(n)}</li>" for n in s["sources"])
        blocs.append(f'<h2>Nouvelles sources</h2><ul class="semaine-liste">{lignes}</ul>')
    return "".join(blocs)


def _page(titre: str, description: str, adresse: str, corps: str, nb_articles: int, nb_sources: int) -> str:
    from .rendu import page_statique
    return page_statique("texte.html", nb_articles, nb_sources, titre=f"{titre} — {NOM_SITE}",
                         description=description, adresse=adresse, corps=corps)


def ecrire_pages_semaine(nb_articles: int, nb_sources: int) -> int:
    """build/menu/semaine/ : la dernière semaine (avec la liste des autres) et une page par semaine. Refait à
    chaque build, après ecrire_menu. Sans semaine figée, pas de page."""
    dossier = BUILD / DOSSIER_WEB
    if dossier.exists():
        shutil.rmtree(dossier)
    liste = semaines()
    if not liste:
        return 0
    from .menu import ecrire_fichier
    lien_flux = '<p class="semaine-flux"><a href="/rss-semaine.xml">Suivre La semaine du KiosKe par RSS</a></p>'
    for cle, s in liste:
        corps = (f'<p class="menu-fil"><a href="/{DOSSIER_WEB}/">La semaine du KiosKe</a></p>'
                 f'<h1>{esc(titre_semaine(s))}</h1><div class="menu-texte">' + corps_semaine(s, cle) + lien_flux + '</div>')
        ecrire_fichier(dossier / cle / "index.html",
                       _page(titre_semaine(s), resume(s), f"/{DOSSIER_WEB}/{cle}/", corps, nb_articles, nb_sources))
    cle, s = liste[0]
    archives = "".join(f'<li><a href="/{DOSSIER_WEB}/{c}/">{esc(titre_semaine(x))}</a></li>' for c, x in liste[1:])
    corps = (f'<h1>La semaine du KiosKe</h1><div class="menu-texte"><h2 class="semaine-titre">{esc(titre_semaine(s))}</h2>'
             + corps_semaine(s, cle) + lien_flux
             + (f'<h2>Les semaines précédentes</h2><ul class="semaine-liste">{archives}</ul>' if archives else "")
             + '</div>')
    ecrire_fichier(dossier / "index.html",
                   _page("La semaine du KiosKe", "Le bilan de la semaine du KiosKe : les plus vus, les éditos, "
                         "les mythiques, les nouvelles sources.", f"/{DOSSIER_WEB}/", corps, nb_articles, nb_sources))
    print(f"OK : La semaine du KiosKe, {len(liste)} semaine(s) → build/{DOSSIER_WEB}/")
    return len(liste)


def flux_des_semaines() -> list[dict]:
    """Un élément RSS par semaine figée (les SEMAINES_DANS_LE_FLUX dernières), de la plus récente à la plus ancienne."""
    items = []
    for cle, s in semaines()[:SEMAINES_DANS_LE_FLUX]:
        adresse = f"{URL_SITE}/{DOSSIER_WEB}/{cle}/"
        items.append({"source": "KiosKe", "title": titre_semaine(s), "link": adresse,
                      "guid": adresse, "summary": resume(s), "content": "",
                      "date": datetime.fromisoformat(s["fin"])})
    return items


def flux_des_editos() -> list[dict]:
    """Éléments RSS des éditos datés (menu/Éditos/, en-tête « date »)."""
    from .menu import charger_arbre, flux_du_menu
    return [i for i in flux_du_menu(charger_arbre()) if "/menu/editos/" in i["link"]]
