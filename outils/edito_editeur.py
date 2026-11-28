"""Lecture, validation et écriture des éditos (menu/Éditos/*.md), sans tkinter (testable seul).

Un édito est un document du Menu : un bloc de tête (titre, date, description) puis le texte en Markdown.
Les clés sont celles que lit kioske/menu.py : « titre » (l'ancienne clé « title », que le build ignore,
est relue puis réécrite en « titre »), « date » au format jj/mm/aaaa (le document entre alors dans le flux
RSS du Menu), « description ». Les autres clés du bloc (ordre…) sont gardées telles quelles.

Ce module n'importe pas kioske : importer kioske lit kioske.cfg et peut s'arrêter.
"""
from __future__ import annotations

import re
import shutil
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
DOSSIER_EDITOS = RACINE / "menu" / "Éditos"
DOSSIER_IMAGES = "img"          # menu/Éditos/img/ : copié tel quel dans build/menu/ par le build
EXTENSIONS_IMAGES = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif"}

MOIS = ("jan", "fev", "mar", "avr", "mai", "juin", "juil", "aou", "sep", "oct", "nov", "dec")
MOIS_LONGS = ("janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre",
              "octobre", "novembre", "décembre")

_FRONT_MATTER = re.compile(r"\A---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|\Z)", re.S)
_DATE_SLASH = re.compile(r"^(\d{2})/(\d{2})/(\d{4})$")
_DATE_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
_NOM_FICHIER = re.compile(r"^[^/\\.][^/\\]*\.md$")
CLES_GEREES = ("titre", "title", "date", "description")


@dataclass
class Edito:
    titre: str = ""
    date: str = ""                      # jj/mm/aaaa (ou aaaa-mm-jj, relu tel quel)
    description: str = ""
    corps: str = ""
    autres: list[tuple[str, str]] = field(default_factory=list)   # autres clés du bloc de tête, dans l'ordre
    chemin: Path | None = None          # None : pas encore enregistré

    def date_lue(self) -> date | None:
        return lire_date(self.date)


def lire_date(valeur: str) -> date | None:
    """jj/mm/aaaa ou aaaa-mm-jj (comme kioske/menu.py) ; None si vide ou impossible."""
    valeur = (valeur or "").strip()
    m = _DATE_SLASH.match(valeur)
    try:
        if m:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        m = _DATE_ISO.match(valeur)
        if m:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None
    return None


def date_du_jour(jour: date | None = None) -> str:
    return (jour or date.today()).strftime("%d/%m/%Y")


def titre_par_defaut(jour: date | None = None) -> str:
    jour = jour or date.today()
    return f"Édito du {jour.day} {MOIS_LONGS[jour.month - 1]} {jour.year}"


def lire_texte(texte: str, chemin: Path | None = None) -> Edito:
    """Analyse le texte d'un fichier d'édito."""
    edito = Edito(chemin=chemin)
    m = _FRONT_MATTER.match(texte)
    if not m:
        edito.corps = texte
        return edito
    meta: dict[str, str] = {}
    for ligne in m.group(1).splitlines():
        cle, deux_points, valeur = ligne.partition(":")
        if not (deux_points and cle.strip()):
            continue
        cle = cle.strip().lower()
        valeur = valeur.strip().strip("\"'")
        if cle in CLES_GEREES:
            meta[cle] = valeur
        else:
            edito.autres.append((cle, valeur))
    edito.titre = meta.get("titre") or meta.get("title", "")
    edito.date = meta.get("date", "")
    edito.description = meta.get("description", "")
    edito.corps = texte[m.end():].lstrip("\r\n")
    return edito


def lire_fichier(chemin: Path) -> Edito:
    return lire_texte(chemin.read_text(encoding="utf-8"), chemin)


def texte(edito: Edito) -> str:
    """Texte complet du fichier : bloc de tête (clés vides omises), ligne vide, corps."""
    lignes = ["---"]
    for cle, valeur in (("titre", edito.titre), ("date", edito.date), ("description", edito.description)):
        if valeur.strip():
            lignes.append(f"{cle}: {valeur.strip()}")
    lignes += [f"{cle}: {valeur}" for cle, valeur in edito.autres]
    lignes.append("---")
    corps = edito.corps.strip("\n")
    return "\n".join(lignes) + "\n\n" + (corps + "\n" if corps else "")


def valider(edito: Edito) -> list[str]:
    """Messages d'erreur (liste vide si l'édito peut être enregistré)."""
    erreurs = []
    if not edito.titre.strip():
        erreurs.append("Titre : ne peut pas être vide.")
    if edito.date.strip() and lire_date(edito.date) is None:
        erreurs.append("Date : format jj/mm/aaaa attendu (une date qui existe).")
    for nom, valeur in (("Titre", edito.titre), ("Date", edito.date), ("Description", edito.description)):
        if "\n" in valeur or "\r" in valeur:
            erreurs.append(f"{nom} : pas de saut de ligne.")
    if edito.corps.lstrip().startswith("---"):
        erreurs.append("Texte : ne doit pas commencer par « --- » (pris pour un bloc de tête).")
    return erreurs


def lister(dossier: Path = DOSSIER_EDITOS) -> list[Edito]:
    """Éditos du dossier, du plus récent au plus ancien (date du bloc de tête, sinon date du fichier).
    Les fichiers dont le nom commence par « . » ou « _ » sont ignorés, comme au build."""
    if not dossier.is_dir():
        return []
    editos = [lire_fichier(f) for f in dossier.glob("*.md")
              if f.is_file() and not f.name.startswith((".", "_"))]

    def cle(e: Edito):
        jour = e.date_lue() or datetime.fromtimestamp(e.chemin.stat().st_mtime).date()
        return (jour, e.chemin.name)
    return sorted(editos, key=cle, reverse=True)


def nom_fichier(jour: date, dossier: Path = DOSSIER_EDITOS) -> str:
    """Nom libre pour un nouvel édito, comme les existants : 27nov26.md, puis 27nov26-2.md…"""
    base = f"{jour.day:02d}{MOIS[jour.month - 1]}{jour.year % 100:02d}"
    nom, n = f"{base}.md", 2
    while (dossier / nom).exists():
        nom, n = f"{base}-{n}.md", n + 1
    return nom


def nom_valide(nom: str) -> bool:
    """Nom de fichier acceptable : se termine par .md, sans dossier, ne commence ni par « . » ni par « _ »."""
    return bool(_NOM_FICHIER.match(nom)) and not nom.startswith("_")


def nom_sauvegarde(chemin: Path) -> Path:
    """19nov26.md -> 19nov26.md.bak (ignoré par git : *.bak ; ignoré par le build : pas un .md)."""
    return chemin.with_name(chemin.name + ".bak")


def enregistrer(edito: Edito, chemin: Path) -> Path | None:
    """Écrit l'édito. Si le fichier existe, copie d'abord l'ancienne version (.bak), renvoyée.
    Lève ValueError si l'édito n'est pas valide (rien n'est écrit)."""
    erreurs = valider(edito)
    if erreurs:
        raise ValueError("\n".join(erreurs))
    chemin.parent.mkdir(parents=True, exist_ok=True)
    sauvegarde = None
    if chemin.exists():
        sauvegarde = nom_sauvegarde(chemin)
        sauvegarde.write_bytes(chemin.read_bytes())
    tmp = chemin.with_name(chemin.name + ".tmp")
    tmp.write_text(texte(edito), encoding="utf-8")
    tmp.replace(chemin)
    edito.chemin = chemin
    return sauvegarde


def copier_image(source: Path, dossier: Path = DOSSIER_EDITOS) -> str:
    """Copie une image dans menu/Éditos/img/ (sans écraser une autre image) et renvoie le lien relatif
    à mettre dans le Markdown (img/<nom>). Lève ValueError si l'extension n'est pas une image du Menu."""
    if source.suffix.lower() not in EXTENSIONS_IMAGES:
        raise ValueError("extensions acceptées : " + ", ".join(sorted(EXTENSIONS_IMAGES)))
    cible_dossier = dossier / DOSSIER_IMAGES
    cible_dossier.mkdir(parents=True, exist_ok=True)
    nom = re.sub(r"[^\w.-]+", "-", source.name).lstrip(".-_") or "image" + source.suffix.lower()
    cible = cible_dossier / nom
    n = 2
    while cible.exists() and cible.read_bytes() != source.read_bytes():
        cible = cible_dossier / f"{Path(nom).stem}-{n}{Path(nom).suffix}"
        n += 1
    if not cible.exists():
        shutil.copyfile(source, cible)
    return f"{DOSSIER_IMAGES}/{cible.name}"
