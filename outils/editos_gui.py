"""Onglet « Éditos » de l'application outils/kioske_gui.py : écrire et modifier les éditos (menu/Éditos/).

À gauche, la liste des éditos (le plus récent en haut) ; à droite, le titre, la date, la description et le
texte en Markdown, avec une barre d'outils Markdown au-dessus du texte et les mêmes balises au clic droit.
« Aperçu » (ou F5) ouvre la page telle que le site l'affichera (edito_apercu.py). Rien n'est écrit avant « Enregistrer » ; l'ancienne version d'un édito modifié est gardée
dans <nom>.md.bak. La logique (lecture, validation, écriture) est dans edito_editeur.py.
Après un enregistrement : reconstruire le site (bin/build_site.py), puis publier.
"""
from __future__ import annotations

import sys
import tkinter as tk
import webbrowser
from datetime import date
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from outils import edito_apercu  # noqa: E402
from outils import edito_editeur as ee  # noqa: E402

TABLEAU = "\n| Colonne 1 | Colonne 2 |\n|---|---|\n| texte | texte |\n"


class Editos(ttk.Frame):
    def __init__(self, parent, dossier: Path = ee.DOSSIER_EDITOS):
        super().__init__(parent, padding=8)
        self.dossier = dossier
        self.editos: list[ee.Edito] = []
        self.courant: ee.Edito | None = None      # édito affiché (chemin None : nouveau, pas encore écrit)
        self.reference = ""                       # texte du fichier tel qu'affiché au chargement
        self.titre = tk.StringVar()
        self.date = tk.StringVar()
        self.description = tk.StringVar()
        self.nom = tk.StringVar()
        self.statut = tk.StringVar()
        self._construire()
        self._recharger_liste()
        if self.editos:
            self._afficher(self.editos[0])
        else:
            self._nouveau()

    # ---------- construction ----------
    def _construire(self) -> None:
        self.columnconfigure(1, weight=1)
        self.rowconfigure(0, weight=1)

        gauche = ttk.Frame(self)
        gauche.grid(row=0, column=0, sticky="ns", padx=(0, 10))
        gauche.rowconfigure(1, weight=1)
        ttk.Label(gauche, text="Éditos", font=("TkDefaultFont", 10, "bold")).grid(row=0, column=0, sticky="w")
        self.liste = tk.Listbox(gauche, width=30, exportselection=False, activestyle="none")
        self.liste.grid(row=1, column=0, sticky="ns")
        defil = ttk.Scrollbar(gauche, orient="vertical", command=self.liste.yview)
        defil.grid(row=1, column=1, sticky="ns")
        self.liste.config(yscrollcommand=defil.set)
        self.liste.bind("<<ListboxSelect>>", lambda _e: self._choisir())
        ttk.Button(gauche, text="Nouvel édito", command=self._demander_nouveau).grid(
            row=2, column=0, columnspan=2, sticky="ew", pady=(6, 0))

        droite = ttk.Frame(self)
        droite.grid(row=0, column=1, sticky="nsew")
        droite.columnconfigure(1, weight=1)
        droite.rowconfigure(5, weight=1)
        champs = (("Titre", self.titre), ("Date (jj/mm/aaaa)", self.date),
                  ("Description", self.description), ("Fichier", self.nom))
        for ligne, (libelle, var) in enumerate(champs):
            ttk.Label(droite, text=libelle, font=("TkDefaultFont", 10, "bold")).grid(
                row=ligne, column=0, sticky="w", pady=3)
            saisie = ttk.Entry(droite, textvariable=var)
            saisie.grid(row=ligne, column=1, sticky="ew", padx=(10, 0), pady=3)
            if var is self.nom:
                self.saisie_nom = saisie
            var.trace_add("write", lambda *_: self._maj_statut())
        self._barre_outils(droite).grid(row=4, column=0, columnspan=2, sticky="ew", pady=(6, 2))

        zone = ttk.Frame(droite)
        zone.grid(row=5, column=0, columnspan=2, sticky="nsew")
        zone.columnconfigure(0, weight=1)
        zone.rowconfigure(0, weight=1)
        self.texte = tk.Text(zone, wrap="word", undo=True, font=("TkFixedFont", 11), padx=8, pady=6)
        self.texte.grid(row=0, column=0, sticky="nsew")
        defil_texte = ttk.Scrollbar(zone, orient="vertical", command=self.texte.yview)
        defil_texte.grid(row=0, column=1, sticky="ns")
        self.texte.config(yscrollcommand=defil_texte.set)
        self.texte.bind("<<Modified>>", self._texte_modifie)
        self.menu_contextuel = self._menu_contextuel()
        self.texte.bind("<Button-3>", self._ouvrir_menu)
        self.texte.bind("<Shift-F10>", self._ouvrir_menu)
        self.texte.bind("<Menu>", self._ouvrir_menu)
        for touche, action in (("<Control-b>", self._gras), ("<Control-i>", self._italique),
                               ("<Control-k>", self._inserer_lien), ("<F5>", self._apercu)):
            self.texte.bind(touche, lambda _e, a=action: (a(), "break")[1])
        self.bind_all("<F5>", lambda _e: self._apercu() if self.winfo_ismapped() else None)

        barre = ttk.Frame(self)
        barre.grid(row=1, column=0, columnspan=2, sticky="ew", pady=(8, 0))
        ttk.Label(barre, textvariable=self.statut).pack(side="left")
        ttk.Button(barre, text="Annuler les modifications", command=self._annuler).pack(side="right", padx=6)
        ttk.Button(barre, text="Enregistrer", command=self._enregistrer).pack(side="right")
        ttk.Button(barre, text="Aperçu (F5)", command=self._apercu).pack(side="right", padx=6)

    # ---------- balises Markdown : barre d'outils et clic droit ----------
    def _balises(self) -> list:
        """(libellé, action, raccourci) ; None sépare les groupes. Partagé par la barre et le clic droit."""
        return [
            ("Titre 2", lambda: self._prefixe("## "), ""), ("Titre 3", lambda: self._prefixe("### "), ""), None,
            ("Gras", self._gras, "Ctrl+B"), ("Italique", self._italique, "Ctrl+I"),
            ("Code", lambda: self._entourer("`", "`", "code"), ""), None,
            ("Lien", self._inserer_lien, "Ctrl+K"), ("Image", self._inserer_image, ""), None,
            ("• Liste", lambda: self._prefixe("- "), ""), ("1. Liste", lambda: self._prefixe(None), ""),
            ("Citation", lambda: self._prefixe("> "), ""), None,
            ("Bloc de code", lambda: self._entourer("\n```\n", "\n```\n", "code"), ""),
            ("Tableau", lambda: self._inserer(TABLEAU), ""),
            ("Séparateur", lambda: self._inserer("\n\n---\n\n"), ""),
        ]

    def _barre_outils(self, parent) -> ttk.Frame:
        barre = ttk.Frame(parent)
        style = ttk.Style(self)
        style.configure("Outil.TButton", padding=(4, 1))
        for balise in self._balises():
            if balise is None:
                ttk.Separator(barre, orient="vertical").pack(side="left", fill="y", padx=4, pady=2)
                continue
            libelle, action, _ = balise
            ttk.Button(barre, text=libelle, style="Outil.TButton", command=action).pack(side="left", padx=1)
        return barre

    def _menu_contextuel(self) -> tk.Menu:
        menu = tk.Menu(self, tearoff=False)
        for balise in self._balises():
            if balise is None:
                menu.add_separator()
                continue
            libelle, action, raccourci = balise
            menu.add_command(label=libelle, command=action, accelerator=raccourci)
            if libelle == "Image":
                menu.add_command(label="Image (adresse web)", command=self._image_web)
        menu.add_separator()
        for libelle, evenement, raccourci in (("Couper", "<<Cut>>", "Ctrl+X"), ("Copier", "<<Copy>>", "Ctrl+C"),
                                              ("Coller", "<<Paste>>", "Ctrl+V"), ("Annuler", "<<Undo>>", "Ctrl+Z"),
                                              ("Rétablir", "<<Redo>>", "Ctrl+Y")):
            menu.add_command(label=libelle, accelerator=raccourci,
                             command=lambda e=evenement: self.texte.event_generate(e))
        menu.add_command(label="Tout sélectionner", accelerator="Ctrl+A",
                         command=lambda: self.texte.tag_add("sel", "1.0", "end-1c"))
        menu.add_separator()
        menu.add_command(label="Aperçu", accelerator="F5", command=self._apercu)
        return menu

    def _ouvrir_menu(self, evenement) -> str:
        self.texte.focus_set()
        if evenement.x_root or evenement.y_root:
            x, y = evenement.x_root, evenement.y_root
        else:                                            # clavier (Menu, Maj+F10) : au curseur
            boite = self.texte.bbox("insert") or (0, 0, 0, 0)
            x, y = self.texte.winfo_rootx() + boite[0], self.texte.winfo_rooty() + boite[1] + boite[3]
        if evenement.num == 3 and not self.texte.tag_ranges("sel"):
            self.texte.mark_set("insert", f"@{evenement.x},{evenement.y}")   # clic droit : le curseur suit
        try:
            self.menu_contextuel.tk_popup(x, y)
        finally:
            self.menu_contextuel.grab_release()
        return "break"

    def _selection(self) -> tuple[str, str] | None:
        try:
            return self.texte.index("sel.first"), self.texte.index("sel.last")
        except tk.TclError:
            return None

    def _entourer(self, avant: str, apres: str, exemple: str) -> None:
        """Entoure la sélection ; sans sélection, insère un exemple sélectionné (à remplacer en tapant)."""
        zone = self._selection()
        if zone:
            choisi = self.texte.get(*zone)
            self.texte.delete(*zone)
            self.texte.mark_set("insert", zone[0])
        else:
            choisi = exemple
        debut = self.texte.index("insert")
        self.texte.insert("insert", avant + choisi + apres)
        self.texte.tag_remove("sel", "1.0", "end")
        premier = f"{debut}+{len(avant)}c"
        self.texte.tag_add("sel", premier, f"{premier}+{len(choisi)}c")
        self.texte.mark_set("insert", f"{premier}+{len(choisi)}c")
        self.texte.focus_set()
        self._maj_statut()

    def _gras(self) -> None:
        self._entourer("**", "**", "texte en gras")

    def _italique(self) -> None:
        self._entourer("*", "*", "texte en italique")

    def _prefixe(self, prefixe: str | None) -> None:
        """Ajoute un préfixe au début de chaque ligne sélectionnée (ou de la ligne du curseur).
        None : liste numérotée (1. 2. 3.). Un titre remplace un titre déjà présent."""
        zone = self._selection() or (self.texte.index("insert"), self.texte.index("insert"))
        premiere = int(zone[0].split(".")[0])
        derniere = int(zone[1].split(".")[0])
        if derniere > premiere and zone[1].endswith(".0"):
            derniere -= 1                                # sélection jusqu'au début de la ligne suivante
        for n, ligne in enumerate(range(premiere, derniere + 1), start=1):
            ajout = prefixe if prefixe is not None else f"{n}. "
            if ajout.startswith("#"):
                actuel = self.texte.get(f"{ligne}.0", f"{ligne}.end")
                dieses = len(actuel) - len(actuel.lstrip("#"))
                if dieses:
                    fin = dieses + (1 if actuel[dieses:dieses + 1] == " " else 0)
                    self.texte.delete(f"{ligne}.0", f"{ligne}.{fin}")
            self.texte.insert(f"{ligne}.0", ajout)
        self.texte.focus_set()
        self._maj_statut()

    def _image_web(self) -> None:
        self._entourer("![", "](https://)", "description de l'image")

    def _apercu(self) -> None:
        edito = self._saisie()
        try:
            fichier = edito_apercu.ecrire(edito, self.dossier)
        except OSError as erreur:
            messagebox.showerror("Aperçu impossible", str(erreur), parent=self)
            return
        if not webbrowser.open(fichier.as_uri()):
            messagebox.showinfo("Aperçu", f"Ouvre ce fichier dans ton navigateur :\n{fichier}", parent=self)

    # ---------- état ----------
    def _saisie(self) -> ee.Edito:
        """L'édito tel qu'il est dans les champs (les autres clés du bloc de tête sont reprises)."""
        autres = self.courant.autres if self.courant else []
        return ee.Edito(titre=self.titre.get(), date=self.date.get(), description=self.description.get(),
                        corps=self.texte.get("1.0", "end-1c"), autres=list(autres),
                        chemin=self.courant.chemin if self.courant else None)

    def modifie(self) -> bool:
        """Vrai si l'édito affiché a des modifications non enregistrées."""
        if self.courant is None:
            return False
        nom_change = self.courant.chemin is not None and self.nom.get() != self.courant.chemin.name
        return ee.texte(self._saisie()) != self.reference or nom_change

    def _maj_statut(self) -> None:
        if self.courant is None:
            return
        etat = "modifications non enregistrées" if self.modifie() else "enregistré"
        if self.courant.chemin is None:
            etat = "nouveau, pas encore enregistré"
        self.statut.set(f"{self.nom.get() or '?'} : {etat}")

    def _texte_modifie(self, _evenement=None) -> None:
        if self.texte.edit_modified():
            self.texte.edit_modified(False)
            self._maj_statut()

    def _recharger_liste(self, choisir: Path | None = None) -> None:
        self.editos = ee.lister(self.dossier)
        self.liste.delete(0, "end")
        for e in self.editos:
            jour = e.date_lue()
            prefixe = jour.strftime("%d/%m/%Y") if jour else "sans date"
            self.liste.insert("end", f"{prefixe}  {e.titre or e.chemin.stem}")
        if choisir is not None:
            for i, e in enumerate(self.editos):
                if e.chemin == choisir:
                    self.liste.selection_clear(0, "end")
                    self.liste.selection_set(i)
                    self.liste.see(i)

    def _afficher(self, edito: ee.Edito) -> None:
        self.courant = edito
        self.titre.set(edito.titre)
        self.date.set(edito.date)
        self.description.set(edito.description)
        self.nom.set(edito.chemin.name if edito.chemin else ee.nom_fichier(edito.date_lue() or date.today(),
                                                                           self.dossier))
        self.texte.delete("1.0", "end")
        self.texte.insert("1.0", edito.corps.rstrip("\n"))
        self.texte.edit_reset()
        self.texte.edit_modified(False)
        self.reference = ee.texte(self._saisie())
        self._maj_statut()
        if edito.chemin is not None:
            self._recharger_liste(choisir=edito.chemin)
        else:
            self.liste.selection_clear(0, "end")

    def _confirmer_abandon(self) -> bool:
        return not self.modifie() or messagebox.askyesno(
            "Modifications non enregistrées",
            "L'édito affiché a des modifications non enregistrées. Les abandonner ?", parent=self)

    # ---------- actions ----------
    def _choisir(self) -> None:
        selection = self.liste.curselection()
        if not selection:
            return
        edito = self.editos[selection[0]]
        if self.courant is not None and edito.chemin == self.courant.chemin:
            return
        if not self._confirmer_abandon():
            self._recharger_liste(choisir=self.courant.chemin if self.courant else None)
            return
        self._afficher(ee.lire_fichier(edito.chemin))

    def _demander_nouveau(self) -> None:
        if self._confirmer_abandon():
            self._nouveau()

    def _nouveau(self) -> None:
        aujourd_hui = date.today()
        self._afficher(ee.Edito(titre=ee.titre_par_defaut(aujourd_hui), date=ee.date_du_jour(aujourd_hui),
                                corps="## Hello\n\n\n\n*Zaza*\n"))
        self.texte.focus_set()

    def _annuler(self) -> None:
        if self.courant is None:
            return
        if self.courant.chemin is None:
            self._nouveau()
        else:
            self._afficher(ee.lire_fichier(self.courant.chemin))

    def _inserer(self, morceau: str) -> None:
        self.texte.insert("insert", morceau)
        self.texte.focus_set()
        self._maj_statut()

    def _inserer_lien(self) -> None:
        self._entourer("[", "](https://)", "texte du lien")

    def _inserer_image(self) -> None:
        source = filedialog.askopenfilename(
            parent=self, title="Choisir une image",
            filetypes=[("Images", " ".join("*" + e for e in sorted(ee.EXTENSIONS_IMAGES))), ("Tous", "*")])
        if not source:
            return
        try:
            lien = ee.copier_image(Path(source), self.dossier)
        except (ValueError, OSError) as erreur:
            messagebox.showerror("Image refusée", str(erreur), parent=self)
            return
        self._inserer(f"![{Path(source).stem}]({lien})")

    def _enregistrer(self) -> None:
        edito = self._saisie()
        nom = self.nom.get().strip()
        if not nom.endswith(".md"):
            nom += ".md"
        if not ee.nom_valide(nom):
            messagebox.showerror("Nom refusé", "Le nom du fichier doit finir par .md, sans « / », et ne pas "
                                 "commencer par « . » ou « _ » (le build l'ignorerait).", parent=self)
            return
        cible = self.dossier / nom
        ancien = self.courant.chemin if self.courant else None
        if cible != ancien and cible.exists():
            messagebox.showerror("Nom déjà pris", f"{nom} existe déjà : choisir un autre nom.", parent=self)
            return
        if not self.modifie() and cible == ancien:
            messagebox.showinfo("Rien à enregistrer", "Aucune modification.", parent=self)
            return
        try:
            sauvegarde = ee.enregistrer(edito, cible)
            if ancien is not None and ancien != cible:     # renommage : l'ancien fichier garde une copie .bak
                ee.nom_sauvegarde(ancien).write_bytes(ancien.read_bytes())
                ancien.unlink()
        except ValueError as erreur:
            messagebox.showerror("Édito refusé", str(erreur), parent=self)
            return
        except OSError as erreur:
            messagebox.showerror("Enregistrement impossible", str(erreur), parent=self)
            return
        self._afficher(ee.lire_fichier(cible))
        complement = f"\nAncienne version : {sauvegarde.name}" if sauvegarde else ""
        messagebox.showinfo("Enregistré", (
            f"{nom} enregistré.{complement}\n\n"
            "Pour le mettre en ligne : reconstruire (bin/build_site.py), puis publier."), parent=self)
