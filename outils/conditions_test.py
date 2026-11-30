#!/usr/bin/env python3
"""Conditions de test, sur le PC seulement : un build/ où tout se voit, à ouvrir avec le serveur local.

    venv_blog/bin/python outils/conditions_test.py
    python3 -m http.server 8000 -d build        (ou : bin/kioske serveur)
    puis http://localhost:8000/conditions-test.html

Ce que fait le script :
1. un build local (--simple, sans réseau) ;
2. un faux journal nginx (data/conditions-test/acces.log, hors git, jamais envoyé) : des lectures aujourd'hui,
   pour avoir un top du jour (boutons « Récupérer », article du jour) avec des articles de chaque type de
   mythique, et des lectures sur la semaine (galerie « Les plus vus ») ;
3. un second build qui lit ce journal. L'instantané hebdomadaire des plus lus et les données de « La semaine
   du KiosKe » (semaines figées, n° 1 de chaque jour, sources connues) vont dans data/conditions-test/ : le vrai
   data/ n'est pas touché. La semaine qui vient de finir y est refigée, avec un n° 1 par jour et deux sources
   « nouvelles » ;
4. la page build/conditions-test.html : des boutons qui préparent le navigateur (date de visite, favoris,
   historique, collection de mythiques), puis des liens vers les pages à regarder.

La page de test n'existe que dans ce build/ local : le serveur construit son propre build/ (deploy/kioske.sh),
build/ n'est jamais envoyé, et nginx ne sert pas cette adresse (liste blanche). Le prochain build normal
(ou bash tests/lancer.sh) repart sans faux journal ; la page reste jusqu'à l'effacement de build/.
"""
from __future__ import annotations

import json
import random
import sys
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE))

from kioske import construction, semaine  # noqa: E402
from kioske.config import BUILD, DATA  # noqa: E402

DOSSIER = DATA / "conditions-test"
JOURNAL = DOSSIER / "acces.log"
PAGE = BUILD / "conditions-test.html"
PARIS = ZoneInfo("Europe/Paris")
MOIS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
AGENT = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"


def rediriger_donnees() -> None:
    """Les données de « La semaine du KiosKe » vont dans DOSSIER, pas dans data/ : le vrai historique n'est pas touché."""
    semaine.DOSSIER_SEMAINES = DOSSIER / "semaines"
    semaine.TOPS_DU_JOUR = DOSSIER / "tops-du-jour.json"
    semaine.SOURCES_CONNUES = DOSSIER / "sources-connues.json"
    construction.PLUS_LUS_INSTANTANE = DOSSIER / "plus-lus-semaine.json"


def preparer_semaine(arrivees: list[list], sources: list[str], top_ids: list[str]) -> None:
    """La semaine qui vient de finir, avec du contenu : un n° 1 par jour (articles du faux top) et deux sources
    « arrivées » dans la semaine. La semaine est refigée à chaque lancement du script."""
    import shutil
    shutil.rmtree(DOSSIER / "semaines", ignore_errors=True)
    fin = construction.dernier_moment_de_publication(datetime.now(PARIS))
    par_id = {a[0]: a for a in arrivees}
    types = json.loads((BUILD / "top-jour.json").read_text(encoding="utf-8")).get("types", {})
    tops = {}
    for n, art_id in enumerate(top_ids[:7]):
        a = par_id[art_id]
        jour = (fin - timedelta(days=7 - n)).strftime("%Y-%m-%d")
        tops[jour] = {"id": art_id, "titre": a[3], "source": a[6], "lien": "https://exemple.test/" + art_id,
                      "adresse": a[5], "type": types.get(art_id, "")}
    (DOSSIER / "tops-du-jour.json").write_text(json.dumps(tops, ensure_ascii=False, indent=1), encoding="utf-8")
    noms = {}
    for a in arrivees:
        noms.setdefault(sources[a[2]], a[6])
    connues = {cle: {"nom": nom, "vu": ""} for cle, nom in noms.items()}
    for cle in list(connues)[:2]:
        connues[cle]["vu"] = (fin - timedelta(days=3)).isoformat()
    (DOSSIER / "sources-connues.json").write_text(json.dumps(connues, ensure_ascii=False, indent=1), encoding="utf-8")


def construire() -> None:
    construction.construire(construction.analyser_arguments(["--simple"]))


def date_nginx(quand: datetime) -> str:
    q = quand.astimezone(PARIS)
    decalage = q.utcoffset() or timedelta(0)
    minutes = int(decalage.total_seconds() // 60)
    signe = "+" if minutes >= 0 else "-"
    return (f"{q.day:02d}/{MOIS[q.month - 1]}/{q.year}:{q.hour:02d}:{q.minute:02d}:{q.second:02d} "
            f"{signe}{abs(minutes) // 60:02d}{abs(minutes) % 60:02d}")


def ligne(ip: str, quand: datetime, adresse: str) -> str:
    return f'{ip} - - [{date_nginx(quand)}] "GET {adresse} HTTP/2.0" 200 4321 "-" "{AGENT}"\n'


def choisir_top(arrivees: list[list], types: dict[str, str], nombre: int = 10) -> list[list]:
    """Articles du faux top : au moins un par type de mythique quand il y en a, puis des articles sans type."""
    hasard = random.Random(28)
    par_type: dict[str, list[list]] = {}
    for a in arrivees:
        par_type.setdefault(types.get(a[0], ""), []).append(a)
    choix: list[list] = []
    for nom, liste in par_type.items():
        if nom:
            choix.append(hasard.choice(liste))
    reste = [a for a in arrivees if a not in choix]
    hasard.shuffle(reste)
    return (choix + reste)[:nombre]


def ecrire_journal(arrivees: list[list], types: dict[str, str]) -> list[str]:
    """Faux journal : le top du jour (le premier a le plus de lecteurs) et des lectures sur la semaine."""
    maintenant = datetime.now(PARIS)
    minuit = maintenant.replace(hour=0, minute=0, second=0, microsecond=0)
    duree = max(60, int((maintenant - minuit).total_seconds()) - 30)   # lectures entre minuit et maintenant
    hasard = random.Random(11)
    top = choisir_top(arrivees, types)
    lignes = []
    for rang, a in enumerate(top):
        for n in range(30 - 2 * rang):   # 30 lecteurs pour le n° 1, puis de moins en moins
            quand = minuit + timedelta(seconds=hasard.randrange(duree))
            lignes.append(ligne(f"198.51.100.{n + 1}", quand, a[5]))
    semaine = [a for a in arrivees if a not in top][:40]
    for rang, a in enumerate(semaine):
        for n in range(max(1, 25 - rang // 2)):
            quand = maintenant - timedelta(days=hasard.uniform(1, 6))
            lignes.append(ligne(f"203.0.113.{n + 1}", quand, a[5]))
    lignes.sort(key=lambda l: l.split("[", 1)[1])   # l'ordre n'importe pas au comptage, mais un journal est trié
    DOSSIER.mkdir(parents=True, exist_ok=True)
    JOURNAL.write_text("".join(lignes), encoding="utf-8")
    print(f"Faux journal : {len(lignes)} ligne(s), {len(top)} article(s) dans le top du jour → {JOURNAL.relative_to(RACINE)}")
    return [a[0] for a in top]


def favori(article: dict, ajoute: int) -> dict:
    """Même forme que favoriDepuisArticle (kioske/js/favoris.js)."""
    titre = article.get("title") or "Sans titre"
    return {"ajoute": ajoute, "titre": titre, "title": titre, "lien": article["link"], "url": article["url"],
            "image": article.get("image", ""), "date": article.get("date", ""), "host": article.get("host", ""),
            "source": article.get("source", ""), "summary": article.get("summary", "")}


def donnees_de_la_page(top_ids: list[str]) -> dict:
    nouveautes = json.loads((BUILD / "nouveautes.json").read_text(encoding="utf-8"))
    top_jour = json.loads((BUILD / "top-jour.json").read_text(encoding="utf-8"))
    index = json.loads((BUILD / "articles-index.json").read_text(encoding="utf-8"))
    par_id = {a["url"].split("/")[2][:12]: a for a in index if a.get("url", "").startswith("/articles/")}
    types = top_jour.get("types", {})
    top = set(top_jour.get("top", []))
    maintenant_ms = int(datetime.now(PARIS).timestamp() * 1000)

    # Favoris : 8 articles de la semaine hors du top, ajoutés à une heure d'écart
    hors_top = [a[0] for a in nouveautes["articles"] if a[0] not in top and a[0] in par_id]
    favoris = {}
    for i, art_id in enumerate(hors_top[:8]):
        article = par_id[art_id]
        favoris[article["link"]] = favori(article, maintenant_ms - (8 - i) * 3600_000)
    liens = list(favoris)
    historique = [{**favoris[liens[-1]], "lien": liens[-1], "lu": maintenant_ms - 600_000},
                  {**favoris[liens[2]], "lien": liens[2], "lu": maintenant_ms - 7200_000}]

    # Collection : deux mythiques par type (hors du top du jour, pour garder le bouton « Récupérer » de celui-ci),
    # deux sans type, et une dont le favori a été retiré (ses données viennent alors de l'index)
    par_type: dict[str, list[str]] = {}
    for art_id in par_id:
        if art_id in top:
            continue
        par_type.setdefault(types.get(art_id, ""), []).append(art_id)
    collection = [i for liste in par_type.values() for i in liste[:2]]
    favoris_collection = {par_id[i]["link"]: favori(par_id[i], maintenant_ms - 86400_000) for i in collection[:-1]}

    # Visites : la référence « il y a… », calculée sur les arrivées (minutes) du fichier des nouveautés
    arrivees = sorted({a[1] for a in nouveautes["articles"]}, reverse=True)
    milieu = arrivees[len(arrivees) // 2] * 60000 - 1 if arrivees else maintenant_ms - 86400_000
    # Les visites « il y a… » se comptent depuis la dernière arrivée : une base locale qui n'a pas reçu de flux
    # depuis des jours n'aurait sinon rien de nouveau
    derniere = arrivees[0] * 60000 if arrivees else maintenant_ms
    return {"derniereArrivee": derniere, "favoris": favoris, "historique": historique, "collection": collection,
            "favorisCollection": favoris_collection, "referenceMilieu": milieu,
            "nbArrivees": len(nouveautes["articles"]), "top": top_jour.get("top", []),
            "premier": top_jour.get("premier"), "types": {i: types.get(i, "") for i in collection}}


PAGE_HTML = """<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>Conditions de test — KiosKe (local)</title>
<style>
  body { font-family: system-ui, sans-serif; background: #111; color: #eee; max-width: 52rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
  h1 { font-size: 1.4rem; } h2 { font-size: 1.1rem; margin-top: 2rem; }
  button { font: inherit; margin: .25rem .4rem .25rem 0; padding: .35rem .8rem; border-radius: 8px; border: 1px solid #7FE5FF; background: #1b1b1b; color: #eee; cursor: pointer; }
  button:hover, button:focus-visible { background: #7FE5FF; color: #000; }
  a { color: #7FE5FF; }
  pre { background: #000; padding: .8rem; border-radius: 8px; overflow-x: auto; font-size: .8rem; white-space: pre-wrap; }
  .note { color: #aaa; font-size: .9rem; }
  #message { color: #8f8; min-height: 1.5em; }
</style>
</head>
<body>
<h1>Conditions de test du KiosKe (build local)</h1>
<p class="note">Page fabriquée par <code>outils/conditions_test.py</code>, seulement dans ce build/ local. Chaque bouton écrit dans le
stockage du navigateur pour ce site (localhost:8000) ; rien n'est envoyé. Top du jour simulé : __NB_TOP__ article(s).
Arrivées de la semaine : __NB_ARRIVEES__.</p>
<p id="message" role="status"></p>

<h2>1. Point de départ</h2>
<button data-action="effacer">Tout effacer (comme une première visite)</button>
<button data-action="preparer">Tout préparer d'un coup (visite d'hier, favoris, historique, collection)</button>

<h2>2. « Depuis ta visite » et points sur les étiquettes</h2>
<p class="note">Une nouvelle visite commence après 30 minutes sans activité : la fin de la visite d'avant sert de référence.</p>
<button data-action="visite-milieu">Visite en cours, référence au milieu des arrivées (environ la moitié est nouvelle)</button>
<button data-action="visite-6h">Dernière visite 6 h avant la dernière arrivée</button>
<button data-action="visite-1j">Dernière visite la veille de la dernière arrivée</button>
<button data-action="visite-3j">Dernière visite 3 jours avant la dernière arrivée</button>
<p class="note">Dernière arrivée dans ce build : <span id="derniere-arrivee"></span> (la base locale ne reçoit des articles
qu'avec un build complet, avec réseau).</p>
<button data-action="visite-recente">Visite en cours depuis 5 min, rien de nouveau</button>
<p class="note">À regarder : <a href="/site/">l'accueil</a> (galerie « Depuis ta visite », points, « Tout marquer comme vu » ;
ouvrir une étiquette éteint son point).</p>

<h2>3. « Reprendre où tu en étais »</h2>
<button data-action="favoris">8 favoris de test (historique désactivé)</button>
<button data-action="historique">Historique activé, 2 favoris déjà lus</button>
<button data-action="sans-favoris">Retirer les favoris</button>
<p class="note">À regarder : <a href="/site/">l'accueil</a> (bandeau en tête) et <a href="/menu/favoris/">Mes favoris</a>.</p>

<h2>4. Mythiques : collection et article du jour</h2>
<button data-action="collection">Collection de test (deux par type, deux sans type, une sans favori)</button>
<button data-action="sans-collection">Vider la collection</button>
<p class="note">À regarder : <a href="/menu/favoris/#collection">Mes favoris, onglet « Collection »</a>, et
<a href="/site/">l'accueil</a> (l'étoile en haut à droite : elle ouvre « L'article du jour » avec « Récupérer » ; après récupération, l'étoile ne brille plus).</p>

<h2>5. La semaine du KiosKe</h2>
<p class="note">Semaine figée avec un n° 1 par jour (faux top) et deux sources « nouvelles » :
<a href="/menu/semaine/">/menu/semaine/</a>, flux <a href="/rss-semaine.xml">rss-semaine.xml</a> et
<a href="/rss-editos.xml">rss-editos.xml</a>, <a href="/rss.html">page des flux</a>.</p>

<h2>6. Interrupteurs</h2>
<button data-action="tout-afficher">Tout réafficher (défaut)</button>
<button data-action="tout-masquer">Tout masquer (Depuis ta visite, Reprendre, article du jour)</button>
<p class="note">Ou dans <a href="/menu/parametres/">Paramètres</a> › Affichage › Galeries de l'accueil.</p>

<h2>État actuel du stockage</h2>
<pre id="etat"></pre>

<script type="application/json" id="donnees-test">__DONNEES__</script>
<script>
(function () {
  const D = JSON.parse(document.getElementById('donnees-test').textContent);
  const H = 3600 * 1000;
  const ecrire = (cle, valeur) => localStorage.setItem(cle, typeof valeur === 'string' ? valeur : JSON.stringify(valeur));
  const visite = (reference, activite) => ecrire('kioske_visite', { reference, activite, sources: {} });
  const message = (texte) => { document.getElementById('message').textContent = texte; montrer(); };
  function montrer() {
    const cles = Object.keys(localStorage).filter(c => c.startsWith('kioske')).sort();
    document.getElementById('etat').textContent = cles.length ? cles.map(c => {
      const v = localStorage.getItem(c);
      return c + ' = ' + (v.length > 160 ? v.slice(0, 160) + '… (' + v.length + ' caractères)' : v);
    }).join('\\n') : '(vide)';
  }
  const actions = {
    'effacer': () => { Object.keys(localStorage).filter(c => c.startsWith('kioske')).forEach(c => localStorage.removeItem(c)); return 'Stockage effacé : première visite.'; },
    'visite-milieu': () => { visite(D.referenceMilieu, Date.now() - 60000); return 'Référence au milieu des arrivées.'; },
    'visite-6h': () => { visite(D.derniereArrivee - 30 * H, D.derniereArrivee - 6 * H); return 'Dernière activité 6 h avant la dernière arrivée : au prochain chargement, nouvelle visite.'; },
    'visite-1j': () => { visite(D.derniereArrivee - 48 * H, D.derniereArrivee - 24 * H); return 'Dernière activité un jour avant la dernière arrivée : au prochain chargement, nouvelle visite.'; },
    'visite-3j': () => { visite(D.derniereArrivee - 96 * H, D.derniereArrivee - 72 * H); return 'Dernière activité 3 jours avant la dernière arrivée : au prochain chargement, nouvelle visite.'; },
    'visite-recente': () => { visite(Date.now() - 5 * 60000, Date.now() - 5 * 60000); return 'Visite en cours : rien de nouveau.'; },
    'favoris': () => {
      const favs = Object.assign(JSON.parse(localStorage.getItem('kioske_favoris') || '{}'), D.favoris);
      ecrire('kioske_favoris', favs); localStorage.removeItem('kioske_historique_actif'); localStorage.removeItem('kioske_historique');
      return Object.keys(D.favoris).length + ' favoris ajoutés, historique désactivé.';
    },
    'historique': () => {
      actions.favoris();
      ecrire('kioske_historique_actif', '1'); ecrire('kioske_historique', D.historique);
      return 'Historique activé : la dernière lecture et un autre favori sont « lus ».';
    },
    'sans-favoris': () => { localStorage.removeItem('kioske_favoris'); return 'Favoris retirés.'; },
    'collection': () => {
      const favs = Object.assign(JSON.parse(localStorage.getItem('kioske_favoris') || '{}'), D.favorisCollection);
      ecrire('kioske_favoris', favs); ecrire('kioske_mythiques', D.collection);
      return D.collection.length + ' mythiques dans la collection (types : ' + JSON.stringify(D.types) + ').';
    },
    'sans-collection': () => { localStorage.removeItem('kioske_mythiques'); return 'Collection vidée (les favoris restent).'; },
    'tout-afficher': () => { ['kioske-nouveautes', 'kioske-reprendre', 'kioske-article-jour'].forEach(c => localStorage.removeItem(c)); return 'Interrupteurs remis par défaut.'; },
    'tout-masquer': () => { ['kioske-nouveautes', 'kioske-reprendre', 'kioske-article-jour'].forEach(c => ecrire(c, '0')); return 'Les trois blocs sont masqués.'; },
    'preparer': () => { actions.effacer(); actions['visite-1j'](); actions.historique(); actions.collection(); return 'Tout est prêt : ouvre l\\'accueil.'; },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-action]');
    if (b && actions[b.dataset.action]) message(actions[b.dataset.action]());
  });
  document.getElementById('derniere-arrivee').textContent = new Date(D.derniereArrivee).toLocaleString('fr-FR');
  montrer();
})();
</script>
</body>
</html>
"""


def ecrire_page(top_ids: list[str]) -> None:
    donnees = donnees_de_la_page(top_ids)
    texte = json.dumps(donnees, ensure_ascii=False).replace("</", "<\\/")
    html = (PAGE_HTML.replace("__DONNEES__", texte).replace("__NB_TOP__", str(len(donnees["top"])))
            .replace("__NB_ARRIVEES__", str(donnees["nbArrivees"])))
    PAGE.write_text(html, encoding="utf-8")
    print(f"Page de test : {PAGE.relative_to(RACINE)}")


def main() -> None:
    print("== 1. Build local, sans journal")
    rediriger_donnees()
    construire()
    nouveautes = json.loads((BUILD / "nouveautes.json").read_text(encoding="utf-8"))
    types = json.loads((BUILD / "top-jour.json").read_text(encoding="utf-8")).get("types", {})
    if not nouveautes["articles"]:
        raise SystemExit("Aucune arrivée cette semaine dans la base locale : rien à tester.")
    print("== 2. Faux journal")
    top_ids = ecrire_journal(nouveautes["articles"], types)
    print("== 3. Build avec le faux journal")
    construction.JOURNAL_ACCES = JOURNAL
    preparer_semaine(nouveautes["articles"], nouveautes["sources"], top_ids)
    construire()
    print("== 4. Page de test")
    ecrire_page(top_ids)
    print("\nLance le serveur : python3 -m http.server 8000 -d build   (ou bin/kioske serveur)")
    print("Puis ouvre : http://localhost:8000/conditions-test.html")


if __name__ == "__main__":
    main()
