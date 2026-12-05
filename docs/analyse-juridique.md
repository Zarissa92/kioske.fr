# Analyse juridique du KiosKe

Analyse du 3 décembre 2026, faite à partir du code réel du dépôt et du droit français et européen. C'est une
analyse de travail, pas une consultation : pour un avis qui engage (mise en demeure, litige), il faut un·e
avocat·e en propriété intellectuelle.

**Conclusion courte** : la licence GPL et le nom ne posent pas de problème réel. Le risque sérieux venait des
contenus repris (texte intégral des articles, photos recopiées dans les cartes de partage). Les deux points sont
corrigés depuis le 3 décembre 2026 (partie 6).

## Sommaire

1. [Licence GPL v3 et dépendances](#1-licence-gpl-v3-et-dépendances)
2. [Le nom « KiosKe »](#2-le-nom-kioske)
3. [Texte des articles](#3-texte-des-articles)
4. [Images et cartes de partage](#4-images-et-cartes-de-partage)
5. [Autres points](#5-autres-points)
6. [Corrections faites](#6-corrections-faites)
7. [Ajouter une source autorisée](#7-ajouter-une-source-autorisée)

---

## 1. Licence GPL v3 et dépendances

**Conforme.** Toutes les dépendances ont une licence compatible avec la GPL v3 (liste complète dans
`docs/dependances.md`) :

| Dépendance | Licence | Compatible GPL v3 |
|---|---|---|
| feedparser, sgmllib3k, markdown | BSD | oui |
| legacy-cgi | PSF-2.0 | oui |
| yt-dlp | Unlicense (domaine public) | oui |
| Pillow | MIT-CMU | oui |
| apprise | BSD-2-Clause | oui |
| dépendances d'apprise (requests, PyYAML, click, certifi…) | Apache-2.0, MIT, BSD, ISC, MPL-2.0 | oui (Apache-2.0 et MPL-2.0 : avec la v3, pas la v2) |
| jsdom (tests) | MIT | oui |
| Playwright (tests) | Apache-2.0 | oui ; ne sort jamais du PC |
| polices Inter et Russo One | SIL OFL 1.1 | oui ; licences livrées avec (`static/fonts/OFL*.txt`) |

- Les bibliothèques Python ne sont **pas redistribuées** : `pip` les installe depuis PyPI. Le code du KiosKe
  doit seulement être compatible avec elles.
- Le JavaScript envoyé aux visiteurs est le code du KiosKe, sous GPL. Le bundle est une simple concaténation,
  non minifiée : c'est du code source lisible, ce que la GPL demande quand on transmet le programme.
- Bonne pratique (pas une obligation) : un lien vers le dépôt depuis le site.
- La GPL ne couvre pas le code exécuté seulement sur le serveur (Python) : seule l'AGPL l'exigerait.

## 2. Le nom « KiosKe »

**Risque faible.** La GPL ne dit rien des noms : c'est le droit des marques (Code de la propriété
intellectuelle, L.711-1 et suivants).

- **Caractère distinctif** (L.711-2) : pour un service de presse, « kiosque » est **descriptif**. Une graphie
  modifiée (KiosKe) ne le rend pas distinctive. Le mot ne peut guère être réservé contre un autre usage, sauf
  dans une forme bien précise (logo, combinaison).
- **Antériorités possibles** : la plus proche connue dans la presse en ligne est **LeKiosk**, renommé Cafeyn en
  2020 ; sa marque existe peut-être encore.
- **Contrefaçon** (L.713-2, L.713-3) : elle suppose un usage « dans la vie des affaires » (CJUE, *Arsenal*,
  C-206/01 ; *Google France*, C-236/08). Un site militant sans publicité ni revenu en est loin.
- **À faire pour être sûre** : chercher « kiosk », « kiosque » et « kioske » sur data.inpi.fr et sur la base de
  l'EUIPO (eSearch), dans les classes 38, 41 et 42 (télécommunications, information, services en ligne).

## 3. Texte des articles

**C'était le risque principal.** Le KiosKe republiait le texte intégral fourni par les flux RSS :

- `kioske/flux.py` le garde sans le couper (`content`, `limit=None`) ;
- `kioske/rendu_statique.py` l'affichait dans la page d'article ;
- `kioske/rss.py` le remettait dans les flux RSS du KiosKe (`rss.xml`, flux par catégorie, `plus-lus.xml`).

Seul le résumé des cartes était coupé (280 caractères). Mesure dans la base locale le 3 décembre 2026 : sur
4 599 articles, **461 dépassaient 1 500 caractères et 45 dépassaient 5 000**. Sources les plus concernées :
LinuxFr.org (≈ 12 000 caractères en moyenne pour les dépêches), Them (≈ 4 500), Le Média, BLAST, Reflets.info,
Les Couilles sur la table. Ce sont des articles complets, pas des extraits.

- **Droit d'auteur** : reproduire une œuvre sans autorisation est une contrefaçon (L.122-4, sanctions au
  L.335-3). L'exception de courte citation (L.122-5, 3° a) suppose une citation *brève*, justifiée par le but
  d'information, avec l'auteur et la source : elle ne couvre pas un article entier.
- **Droit voisin des éditeurs de presse** (L.218-1 et suivants, loi n° 2019-775) : il vise justement les
  services en ligne qui reprennent des publications de presse. Restent libres les **liens** et les **mots
  isolés ou très courts extraits** (L.218-2). La directive 2019/790 (article 15) exclut les usages privés ou non
  commerciaux d'utilisateurs individuels ; le texte français est moins net : argument de défense, pas garantie.
- **Publication d'un flux RSS** : un éditeur qui publie un flux accepte qu'il soit lu et cité. Il n'autorise pas
  pour autant à republier le texte sur un autre site. L'argument d'une « licence implicite » est fragile.
- **Statut du KiosKe** : la mainteneuse choisit les sources, le KiosKe est donc un **éditeur** et pas un
  hébergeur au sens de la LCEN (loi n° 2004-575, article 6). La procédure de retrait des mentions légales
  (`menu/Dispositions-legales.md`, « Droits et retrait ») montre la bonne foi, mais ne protège pas.
- **Exception** : LinuxFr.org publie sous licence **CC BY-SA 4.0** (à vérifier de temps en temps sur ses
  mentions légales). La reprise est permise à condition de citer l'auteur et la source et d'**indiquer la
  licence** : c'est ce que fait désormais la mention sous le texte (partie 6).

## 4. Images et cartes de partage

- **Images des pages** (cartes, panneaux, page d'article) : chargées directement depuis le site d'origine, sans
  copie (`kioske/images.py`). C'est un lien vers un contenu librement accessible, admis par la CJUE (*Svensson*,
  C-466/12 ; *BestWater*, C-348/13). **Pas de problème**, tant que le site d'origine ne bloque pas ce chargement
  (CJUE, *VG Bild-Kunst*, C-392/19 : contourner une protection change l'analyse).
- **Cartes de partage** (`kioske/previews.py`, image `og:image` des pages d'article) : elles **téléchargeaient**
  la photo de l'article, la **recadraient** et l'intégraient dans une image hébergée sur le serveur du KiosKe.
  C'est une reproduction (L.122-4) et une adaptation ; le recadrage peut aussi toucher au droit moral du
  photographe (respect de l'œuvre, L.121-1). Les agences (AFP, Getty…) poursuivent ce type d'usage. **Risque
  moyen.** Corrigé (partie 6).
- **Le format « carte Pokémon »** des cartes : une idée de mise en page n'est pas protégée. Aucun nom ni logo
  Pokémon n'apparaît sur les cartes (seulement dans des commentaires du code) : pas de problème.

## 5. Autres points

- **Twitch par yt-dlp** : question de conditions d'utilisation (contrat), pas de contrefaçon. Le risque est un
  blocage du serveur par Twitch. Les vignettes des vidéos suivent la même règle que les photos (partie 6).
- **RGPD** : pas de pistage ni de cookie de mesure ; journaux nginx au titre de l'intérêt légitime (sécurité,
  « Les plus vus »), décrits dans les mentions légales ; listes partagées gardées 30 jours. Rien d'anormal.
- **Mentions légales** (LCEN, article 6-III) : éditrice non professionnelle sous pseudonyme, identité confiée à
  l'hébergeur : conforme.

## 6. Corrections faites

Faites le 3 décembre 2026 (détail dans `CHANGELOG.md`).

| Avant | Après |
|---|---|
| Page d'article et flux RSS du KiosKe : texte intégral du flux | Résumé court (280 caractères au plus) ; texte complet seulement pour une source autorisée, avec la mention de sa licence sous le texte |
| Carte de partage : photo de l'article recopiée et recadrée | Carte avec la lettre de la source ; photo seulement pour une source autorisée |

- Règle dans `kioske/droits.py` (`texte_publiable`, `photo_autorisee`, `mention_autorisation`).
- Liste des sources autorisées : section `[sources_autorisees]` de `kioske.cfg`. Au départ : `linuxfr.org`
  (CC BY-SA 4.0).
- Le texte complet reste dans `data/historique.db`, qui n'est jamais publiée : il sert au classement des
  mythiques (mots-clés) et revient tout seul si une source est autorisée plus tard.
- Cartes : `VERSION_PREVIEW` passe de 4 à 5, toutes les cartes sont refaites au build suivant.
- Tests : classe `DroitsDesContenus` de `tests/test_python.py`.

**À faire sur le serveur** : les anciennes cartes v4 (avec photo) ne sont retirées ni par le build ni par la
publication. Après la mise en ligne, les supprimer de `build/` et de la racine web (fichiers
`img/previews/*-v4.jpg` et leurs `.jpg.gz` éventuels), sinon elles restent accessibles à leur adresse.

## 7. Ajouter une source autorisée

1. Vérifier le droit : licence libre qui permet la reprise (CC BY, CC BY-SA, Licence Art Libre…), ou **accord
   écrit** de la source (courriel). Garder la preuve. Une licence « NC » (pas d'usage commercial) convient au
   KiosKe tel qu'il est (sans publicité ni revenu) ; une licence « ND » (pas de modification) aussi, tant que le
   texte n'est pas modifié, mais pas pour la photo recadrée des cartes.
2. Ajouter une ligne dans `[sources_autorisees]` de `kioske.cfg` : le domaine du lien des articles, puis la
   mention affichée sous le texte. Exemples :

   ```ini
   linuxfr.org = licence CC BY-SA 4.0, LinuxFr.org
   exemple.org = accord du 12/01/2027
   ```

3. Le domaine couvre ses sous-domaines (`linuxfr.org` couvre `www.linuxfr.org`, pas `faux-linuxfr.org`).
4. Reconstruire : le texte complet et la photo reviennent au build suivant (pour la photo, supprimer la carte
   déjà faite de cette source dans `build/img/previews/` pour qu'elle soit refaite).
