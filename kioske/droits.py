"""Droits sur les contenus repris : ce que le KiosKe peut republier de chaque source.

Par défaut, une source n'a droit qu'à un court extrait (le résumé, 280 caractères au plus, voir flux.py) et sa
photo n'entre jamais dans une carte de partage. Pourquoi : republier un article entier, ou recopier une photo dans
une image hébergée par le KiosKe, demande l'accord de l'auteur·ice (droit d'auteur, L.122-4 du Code de la
propriété intellectuelle) et, pour la presse, de l'éditeur (droit voisin, L.218-2). Seuls les liens et les très
courts extraits sont libres. Analyse complète : docs/analyse-juridique.md.

Une source sous licence libre, ou qui a donné son accord, s'ajoute dans la section [sources_autorisees] de
kioske.cfg : domaine = mention affichée sous le texte (licence ou accord). Elle retrouve alors le texte complet
(page d'article, flux RSS du KiosKe) et sa photo dans la carte de partage.
"""
from __future__ import annotations

from urllib.parse import urlparse

from .config import CFG

SECTION = "sources_autorisees"


def lire_sources_autorisees() -> dict[str, str]:
    """{domaine: mention} lu dans kioske.cfg. Domaine en minuscules, sans « www. ». Section absente : aucun."""
    if not CFG.has_section(SECTION):
        return {}
    return {domaine.strip().lower().removeprefix("www."): mention.strip()
            for domaine, mention in CFG.items(SECTION)}


SOURCES_AUTORISEES = lire_sources_autorisees()


def mention_autorisation(lien: str, autorisees: dict[str, str] | None = None) -> str | None:
    """Mention (licence ou accord) de la source d'un lien, ou None si la source n'est pas autorisée.

    Le domaine du lien doit être celui de la liste ou l'un de ses sous-domaines : « linuxfr.org » couvre
    « www.linuxfr.org », mais pas « faux-linuxfr.org » (comparaison sur un point, pas sur la fin du texte).
    """
    autorisees = SOURCES_AUTORISEES if autorisees is None else autorisees
    hote = (urlparse(lien or "").hostname or "").lower()
    for domaine, mention in autorisees.items():
        if hote == domaine or hote.endswith("." + domaine):
            return mention
    return None


def texte_publiable(item: dict, autorisees: dict[str, str] | None = None) -> str:
    """Texte d'un article que le KiosKe peut publier : le texte complet pour une source autorisée, sinon le
    résumé court. Le texte complet reste en base (data/historique.db, jamais publiée) : il sert au classement
    des mythiques (mots-clés) et revient tout seul si la source est autorisée plus tard."""
    if mention_autorisation(item.get("link", ""), autorisees) is not None:
        return item.get("content") or item.get("summary", "")
    return item.get("summary", "")


def photo_autorisee(lien: str, autorisees: dict[str, str] | None = None) -> bool:
    """Vrai si la photo de l'article peut entrer dans la carte de partage (copie hébergée par le KiosKe).
    Les images affichées dans les pages ne sont pas concernées : ce sont des liens vers le site d'origine."""
    return mention_autorisation(lien, autorisees) is not None
