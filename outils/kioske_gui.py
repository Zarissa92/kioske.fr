"""Application graphique locale du KiosKe (tkinter, bibliothèque standard seulement), en onglets :

- « Réglages » : kioske.cfg (parametres_gui.py, logique dans cfg_editeur.py) ;
- « Éditos » : écrire et modifier les éditos de menu/Éditos/ (editos_gui.py, logique dans edito_editeur.py).

Lancement, avec le Python du projet :
    venv_blog/bin/python outils/kioske_gui.py

Chaque onglet a son propre bouton « Enregistrer ». En quittant, l'application prévient s'il reste des
modifications non enregistrées dans l'un des onglets. Outil local, jamais lancé sur le serveur.
"""
from __future__ import annotations

import sys
import tkinter as tk
from pathlib import Path
from tkinter import messagebox, ttk

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from outils.editos_gui import Editos  # noqa: E402
from outils.parametres_gui import Parametres  # noqa: E402


class Application(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("KiosKe : outils")
        self.minsize(820, 560)
        self.geometry("1000x700")
        self.onglets = ttk.Notebook(self)
        self.onglets.pack(fill="both", expand=True, padx=8, pady=(8, 0))
        self.pages = {
            "Réglages (kioske.cfg)": Parametres(self.onglets),
            "Éditos": Editos(self.onglets),
        }
        for titre, page in self.pages.items():
            self.onglets.add(page, text=titre)
        bas = ttk.Frame(self, padding=8)
        bas.pack(fill="x")
        ttk.Button(bas, text="Quitter", command=self._quitter).pack(side="right")
        self.protocol("WM_DELETE_WINDOW", self._quitter)

    def _quitter(self) -> None:
        en_cours = [titre for titre, page in self.pages.items() if page.modifie()]
        if en_cours and not messagebox.askyesno(
                "Quitter", "Modifications non enregistrées dans : " + ", ".join(en_cours) + ".\nQuitter quand même ?",
                parent=self):
            return
        self.destroy()


def main() -> None:
    Application().mainloop()


if __name__ == "__main__":
    main()
