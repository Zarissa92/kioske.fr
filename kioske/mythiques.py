"""Types de mythiques : couleurs d'une carte mythique selon les mots-clés de l'article.

Chaque type est une section [mythique.<nom>] de kioske.cfg : des mots-clés (`mots`) et deux couleurs (`coeur`,
`halo`), qui remplacent --neon-coeur et --neon-halo du thème sur la carte mythique (style_favoris.css s'en sert
pour la bordure, le halo et l'anneau). Le build cherche les mots dans le titre et le texte de chaque article ;
le type trouvé part dans top-jour.json (« types » : {identifiant: nom}), et mythiques.js le pose sur la carte
(data-mythique ; le jour même, aussi sur une carte du top pas encore récupérée). Premier type trouvé, dans l'ordre de kioske.cfg ; sans type, la mythique prend les couleurs de la section [mythiques] (rouge).

Recherche : sans tenir compte des majuscules ni des accents, au début d'un mot. « palestin » trouve donc
Palestine, palestinien, palestiniennes ; « gaza » ne trouve pas « magazine ». Entre guillemets, le mot entier
seulement : « "trans" » trouve « trans » mais ni « transport » ni « transition ».

Bordure (drapeau) : clé `bordure`, liste de couleurs #rrggbb (--mythique-bordure, style_favoris.css) ; sans elle,
cœur / blanc / halo / blanc. Le build répète chaque drapeau en entier pour approcher le nombre de couleurs du plus
long (egaliser) : les bandes ont à peu près la même largeur d'un type à l'autre. Le cœur et le halo gardent les
lueurs autour de la carte. Mythique sans type : section [mythiques] (coeur, halo, bordure), rouge.

Sites (clé facultative `sites`) : un article d'un de ces sites prend le type, quels que soient ses mots. Trois
formes : un nom de source sans point (« paint ») : le nom affiché de la source, en entier, sans majuscules ni
accents ; un nom de domaine (« paint.fr ») : le domaine et ses sous-domaines, « www. » ignoré, comparé à l'adresse
de l'article et à celle de son flux ; une entrée avec un « / » : un début d'adresse, sans « https:// » ni « www. »
(« youtube.com/feeds/videos.xml?channel_id=… » : une chaîne YouTube). Un site trouvé l'emporte sur les mots de tous
les types ; entre deux sites, le premier type de kioske.cfg. Il faut au moins des mots ou des sites.
"""
from __future__ import annotations

import configparser
import re
import unicodedata
from urllib.parse import urlsplit

from .config import CFG, CONFIG
from .texte import article_id

PREFIXE = "mythique."
SECTION_SANS_TYPE = "mythiques"                 # couleurs d'une mythique sans type
BLANC = "#FFFFFF"
NOM_TYPE = re.compile(r"^[a-z0-9-]+$")          # devient une valeur d'attribut et un sélecteur CSS
COULEUR = re.compile(r"^#[0-9a-fA-F]{6}$")      # seule forme acceptée : rien d'autre n'entre dans le CSS


def sans_accents(texte: str) -> str:
    """Minuscules, sans accents (é → e, ç → c) : « Palestine » et « palestiné » se comparent pareil."""
    decompose = unicodedata.normalize("NFD", texte.casefold())
    return "".join(c for c in decompose if not unicodedata.combining(c))


def adresse_nue(adresse: str) -> str:
    """« https://www.Paint.fr/a » → « paint.fr/a » : sans protocole ni « www. », hôte en minuscules."""
    adresse = adresse.strip()
    if "://" not in adresse:
        adresse = "//" + adresse
    morceaux = urlsplit(adresse)
    hote = (morceaux.hostname or "").removeprefix("www.")
    reste = adresse.split(morceaux.netloc, 1)[1] if morceaux.netloc else ""
    return hote + reste


def lire_sites(section: str, valeur: str) -> tuple[list[str], list[str]]:
    """Entrées de la clé « sites » : (noms de source sans accents, domaines et adresses sous la forme de
    adresse_nue). Une entrée sans point est un nom de source. Arrête le build sur une adresse sans hôte."""
    noms, sites = [], []
    for brut in valeur.split(","):
        brut = brut.strip()
        if not brut:
            continue
        if "." not in brut and "/" not in brut:
            noms.append(sans_accents(" ".join(brut.split())))
            continue
        site = adresse_nue(brut)
        hote = site.split("/", 1)[0]
        if not hote or "." not in hote or " " in site:
            raise SystemExit(f"{CONFIG.name} : [{section}] sites : « {brut} » : nom de source (paint), domaine (paint.fr) ou adresse attendu")
        sites.append(site)
    return noms, sites


def site_correspond(adresse: str, sites: list[str]) -> bool:
    """L'adresse est-elle sur un des sites ? Domaine : lui ou un sous-domaine. Avec « / » : début de l'adresse."""
    if not adresse:
        return False
    nue = adresse_nue(adresse)
    hote = nue.split("/", 1)[0]
    for site in sites:
        if "/" in site:
            if nue.startswith(site):
                return True
        elif hote == site or hote.endswith("." + site):
            return True
    return False


def charger_types(cfg: configparser.ConfigParser = CFG) -> list[dict]:
    """Types de kioske.cfg, dans l'ordre du fichier. S'arrête avec un message clair si une valeur est invalide."""
    types = []
    for section in cfg.sections():
        if not section.startswith(PREFIXE):
            continue
        nom = section.removeprefix(PREFIXE)
        if not NOM_TYPE.match(nom):
            raise SystemExit(f"{CONFIG.name} : [{section}] : nom en minuscules, chiffres et tirets seulement")
        mots = [sans_accents(m.strip()) for m in cfg.get(section, "mots", fallback="").split(",") if m.strip()]
        motifs = []
        for mot in mots:
            entier = len(mot) > 2 and mot.startswith('"') and mot.endswith('"')   # "mot" : mot entier seulement
            mot = mot.strip('"').strip()
            if mot:
                motifs.append(re.escape(mot) + (r"(?!\w)" if entier else ""))
        sources, sites = lire_sites(section, cfg.get(section, "sites", fallback=""))
        if not motifs and not sites and not sources:
            raise SystemExit(f"{CONFIG.name} : [{section}] : ni « mots » ni « sites » (valeurs séparées par des virgules)")
        motif = re.compile(r"(?<!\w)(?:" + "|".join(motifs) + ")") if motifs else None
        # Nom affiché (titre du groupe dans « Ma collection », collection.js) : clé `libelle`, sinon le nom
        libelle = " ".join(cfg.get(section, "libelle", fallback="").split()) or nom.capitalize()
        types.append({"nom": nom, "libelle": libelle, "mots": mots, "motif": motif, "sites": sites, "sources": sources,
                      **lire_couleurs(cfg, section)})
    return types


def lire_couleurs(cfg: configparser.ConfigParser, section: str) -> dict:
    """coeur, halo (#rrggbb) et bordure d'une section. Sans bordure : cœur, blanc, halo, blanc (le dégradé d'avant
    les drapeaux). S'arrête avec un message clair si une valeur est invalide : elles entrent toutes dans le CSS."""
    couleurs = {}
    for cle in ("coeur", "halo"):
        valeur = cfg.get(section, cle, fallback="").strip()
        if not COULEUR.match(valeur):
            raise SystemExit(f"{CONFIG.name} : [{section}] {cle} = « {valeur} » : couleur #rrggbb attendue")
        couleurs[cle] = valeur
    bordure = [c.strip() for c in cfg.get(section, "bordure", fallback="").split(",") if c.strip()]
    for c in bordure:
        if not COULEUR.match(c):
            raise SystemExit(f"{CONFIG.name} : [{section}] bordure : « {c} » : couleurs #rrggbb séparées par des virgules")
    if len(bordure) == 1:
        raise SystemExit(f"{CONFIG.name} : [{section}] bordure : au moins deux couleurs (ou rien)")
    couleurs["bordure"] = bordure or [couleurs["coeur"], BLANC, couleurs["halo"], BLANC]
    return couleurs


def charger_sans_type(cfg: configparser.ConfigParser = CFG) -> dict:
    """Couleurs d'une mythique sans type : section [mythiques] de kioske.cfg (coeur, halo, bordure)."""
    if not cfg.has_section(SECTION_SANS_TYPE):
        raise SystemExit(f"{CONFIG.name} : section [{SECTION_SANS_TYPE}] absente (couleurs d'une mythique sans type)")
    return lire_couleurs(cfg, SECTION_SANS_TYPE)


def egaliser(bordures: list[list[str]]) -> list[list[str]]:
    """Chaque drapeau répété en entier pour approcher le nombre de couleurs du plus long : les bandes ont à peu près
    la même largeur d'un type à l'autre (trans, 4 couleurs, ×3 = 12 ; lgbtqia, 11 couleurs, ×1)."""
    cible = max((len(b) for b in bordures), default=0)
    return [b * max(1, round(cible / len(b))) for b in bordures]


TYPES_MYTHIQUES = charger_types()
SANS_TYPE = charger_sans_type()


def type_du_texte(texte: str, types: list[dict] = TYPES_MYTHIQUES) -> str:
    """Nom du premier type dont un mot apparaît dans le texte, ou « »."""
    propre = sans_accents(texte)
    for t in types:
        if t["motif"] and t["motif"].search(propre):
            return t["nom"]
    return ""


def type_du_site(adresses: list[str], source: str = "", types: list[dict] = TYPES_MYTHIQUES) -> str:
    """Nom du premier type dont un site correspond à la source (nom affiché) ou à une des adresses (article,
    flux), ou « »."""
    source = sans_accents(" ".join(source.split()))
    for t in types:
        if source and source in t.get("sources", ()):
            return t["nom"]
        if t.get("sites") and any(site_correspond(a, t["sites"]) for a in adresses):
            return t["nom"]
    return ""


def types_des_articles(items: list[dict], types: list[dict] = TYPES_MYTHIQUES) -> dict[str, str]:
    """{identifiant d'article: type} pour les articles qui ont un type (les autres sont absents : fichier léger).
    D'abord les sites (nom de la source, adresse de l'article et de son flux), puis les mots : titre, résumé et texte complet ;
    les vidéos Twitch aussi (leur titre)."""
    if not types:
        return {}
    resultat = {}
    for item in items:
        nom = type_du_site([item.get("link") or "", item.get("key") or ""], item.get("source") or "", types)
        if not nom:
            texte = " ".join(item.get(c) or "" for c in ("title", "summary", "content"))
            nom = type_du_texte(texte, types)
        if nom:
            resultat[article_id(item["link"])] = nom
    return resultat


def css_types(types: list[dict] = TYPES_MYTHIQUES, sans_type: dict | None = SANS_TYPE) -> str:
    """Couleurs de chaque type, posées sur la carte mythique elle-même (elles priment sur celles du thème), et celles
    d'une mythique sans type. Chaque règle pose --mythique-bordure : style_favoris.css n'a pas de couleurs de repli."""
    regles = []
    cibles = []   # (sélecteur, couleurs)
    if sans_type:
        cibles.append((":is(.carte-mythique, .galerie-mythique, .carte-mythique-ouverte):not([data-mythique])", sans_type))
    for t in types:
        cibles.append((":is(.carte-mythique, .galerie-mythique, .carte-mythique-ouverte, .recuperable, "
                       f'.bouton-recuperer-article, .bouton-recuperer-fav)[data-mythique="{t["nom"]}"]', t))
    bordures = egaliser([c["bordure"] for _, c in cibles])
    for (selecteur, c), bordure in zip(cibles, bordures):
        # La première couleur revient à la fin : le dégradé qui tourne n'a pas de cassure
        regles.append(f'{selecteur} {{ --neon-coeur: {c["coeur"]}; --neon-halo: {c["halo"]}; '
                      f'--mythique-bordure: {", ".join(bordure + bordure[:1])}; }}')
    if not regles:
        return ""
    return ("/* Couleurs des mythiques (kioske.cfg : [mythiques] sans type, [mythique.<nom>] par type ; "
            "kioske/mythiques.py) */\n" + "\n".join(regles) + "\n")


def libelles_types(types: list[dict] | None = None, cfg: configparser.ConfigParser = CFG) -> dict[str, str]:
    """{nom du type: nom affiché}, dans l'ordre de kioske.cfg, et "" pour les mythiques sans type ([mythiques]
    libelle, « Sans type » par défaut). Part dans top-jour.json (« libelles ») : groupes de « Ma collection »."""
    types = TYPES_MYTHIQUES if types is None else types
    libelles = {t["nom"]: t.get("libelle") or t["nom"].capitalize() for t in types}
    libelles[""] = " ".join(cfg.get(SECTION_SANS_TYPE, "libelle", fallback="").split()) or "Sans type"
    return libelles
