"""Récupération des flux RSS (feedparser)."""
from __future__ import annotations

import concurrent.futures as cf
import json
import sys
import time
import urllib.error
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse

import feedparser

from .config import CACHE_DIR, PAUSE_429_DEFAUT, PAUSE_429_MAX
from .reseau import http_get
from .texte import strip_html

# Sites en pause après un 429 (trop de requêtes) : {site: heure de fin, en secondes depuis 1970}.
# La pause vaut pour le site entier : plusieurs flux d'un même site partagent sa limite de débit.
# Les articles déjà récupérés restent en base (historique) : une pause ne fait rien disparaître de la page.
PAUSES_FLUX = CACHE_DIR / "pauses_flux.json"

def rss_image(entry) -> str | None:
    """Image fournie directement par le flux (media:thumbnail, media:content, enclosure)."""
    for m in entry.get("media_thumbnail") or []:
        if m.get("url"):
            return m["url"]
    for m in entry.get("media_content") or []:
        if m.get("url") and (m.get("medium") == "image" or (m.get("type") or "").startswith("image/")):
            return m["url"]
    for link in entry.get("links") or []:
        if link.get("rel") == "enclosure" and (link.get("type") or "").startswith("image/"):
            return link.get("href")
    return None


def site_du_flux(url: str) -> str:
    """Clé de pause : le nom d'hôte, sans « www. » (www.exemple.fr et exemple.fr ont la même limite)."""
    return (urlparse(url).hostname or url).removeprefix("www.")


def duree_retry_after(entete: str | None, maintenant: float) -> int:
    """Secondes d'attente demandées par Retry-After : un nombre de secondes ou une date HTTP.
    En-tête absent ou illisible : PAUSE_429_DEFAUT. Résultat borné par PAUSE_429_MAX, jamais négatif."""
    secondes = None
    texte = (entete or "").strip()
    if texte.isdigit():
        secondes = int(texte)
    elif texte:
        try:
            date = parsedate_to_datetime(texte)
            if date.tzinfo is None:   # « -0000 » : date sans fuseau, à lire en UTC
                date = date.replace(tzinfo=timezone.utc)
            secondes = int(date.timestamp() - maintenant)
        except (TypeError, ValueError, IndexError):
            secondes = None
    if secondes is None:
        secondes = PAUSE_429_DEFAUT
    return max(0, min(secondes, PAUSE_429_MAX))


def demande_une_pause(exc: Exception) -> str | None:
    """Valeur de Retry-After (chaîne vide si absent) quand la réponse demande d'attendre : 429, ou 503 avec Retry-After.
    None pour toute autre erreur (elle reste une erreur ordinaire, sans pause)."""
    if not isinstance(exc, urllib.error.HTTPError):
        return None
    retry_after = exc.headers.get("Retry-After") if exc.headers else None
    if exc.code == 429:
        return retry_after or ""
    if exc.code == 503 and retry_after:
        return retry_after
    return None


def lire_pauses() -> dict[str, float]:
    try:
        donnees = json.loads(PAUSES_FLUX.read_text(encoding="utf-8"))
    except (OSError, ValueError):   # absent ou abîmé : aucune pause
        return {}
    return {str(k): float(v) for k, v in donnees.items() if isinstance(v, (int, float))} if isinstance(donnees, dict) else {}


def ecrire_pauses(pauses: dict[str, float]) -> None:
    """Écriture atomique (fichier temporaire puis remplacement) : un build interrompu ne laisse pas un JSON coupé."""
    if not pauses and not PAUSES_FLUX.exists():
        return
    PAUSES_FLUX.parent.mkdir(parents=True, exist_ok=True)
    temporaire = PAUSES_FLUX.with_suffix(".tmp")
    temporaire.write_text(json.dumps(pauses, indent=1, sort_keys=True), encoding="utf-8")
    temporaire.replace(PAUSES_FLUX)


def _heure(fin: float) -> str:
    return datetime.fromtimestamp(fin).strftime("%d/%m %H:%M")


def load_feed(url: str, names: dict[str, str], pauses: dict[str, float] | None = None) -> list[dict]:
    """Articles d'un flux. Avec « pauses », un site en pause n'est pas interrogé, et un 429 (ou un 503 avec
    Retry-After) y ajoute le site jusqu'à la fin de l'attente demandée, au lieu de redemander au prochain build."""
    site = site_du_flux(url)
    if pauses is not None and pauses.get(site, 0) > time.time():
        # Pause posée pendant ce build par un autre flux du même site : on ne l'interroge pas non plus
        print(f"[flux] {url} : site {site} en pause jusqu'à {_heure(pauses[site])}", file=sys.stderr)
        return []
    try:
        data, _ = http_get(url)
    except Exception as exc:  # réseau, timeout, HTTP 4xx/5xx
        retry_after = demande_une_pause(exc)
        if retry_after is not None and pauses is not None:
            maintenant = time.time()
            fin = maintenant + duree_retry_after(retry_after, maintenant)
            pauses[site] = max(pauses.get(site, 0), fin)
            print(f"[flux] {url} : {exc} → site {site} en pause jusqu'à {_heure(pauses[site])}"
                  f" (Retry-After : {retry_after or 'absent'})", file=sys.stderr)
        else:
            print(f"[flux] {url} : {exc}", file=sys.stderr)
        return []

    parsed = feedparser.parse(data)
    source = names.get(url) or parsed.feed.get("title", url)
    items = []
    for entry in parsed.entries:
        link = entry.get("link")
        if not link:
            continue
        t = entry.get("published_parsed") or entry.get("updated_parsed")
        summary_html = entry.get("summary", "")
        items.append({
            "title": entry.get("title") or "Sans titre",
            "link": link,
            "date": datetime(*t[:6], tzinfo=timezone.utc) if t else None,
            "source": source,
            "summary": strip_html(summary_html, limit=280),
            "content": strip_html(summary_html, limit=None),
            "image": rss_image(entry),
            "key": url,
        })
    print(f"[flux] {source} : {len(items)} article(s)")
    return items


def charger_flux(urls: list[str], names: dict[str, str], workers: int = 6) -> list[dict]:
    """Articles de tous les flux, sauf ceux des sites en pause (429). Met à jour data/cache/pauses_flux.json :
    pauses finies et sites qui ne sont plus dans les sources retirés, nouvelles pauses ajoutées."""
    maintenant = time.time()
    sites = {site_du_flux(u) for u in urls}
    pauses = {s: fin for s, fin in lire_pauses().items() if fin > maintenant and s in sites}
    a_lire = [u for u in urls if site_du_flux(u) not in pauses]
    for site, fin in sorted(pauses.items()):
        nb = sum(1 for u in urls if site_du_flux(u) == site)
        print(f"   • {site} en pause (429) jusqu'à {_heure(fin)} : {nb} flux non lu(s)")
    items: list[dict] = []
    with cf.ThreadPoolExecutor(max_workers=workers) as pool:
        for feed_items in pool.map(lambda u: load_feed(u, names, pauses), a_lire):
            items.extend(feed_items)
    ecrire_pauses(pauses)
    return items
