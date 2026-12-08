---
titre: Paramètres
description: Les réglages du KiosKe
ordre: 7
---

Ces réglages sont gardés dans ton navigateur : rien n'est envoyé. À quoi sert chacun : [Comment ça marche ?](/menu/fonctionnement/#ce-quon-peut-regler)

<details class="reglages" open>
<summary><h3>Thème</h3></summary>

<p>[[choix-theme]]</p>

</details>

<details class="reglages">
<summary><h3>Affichage</h3></summary>

<p><button type="button" class="menu-button" data-reglage="sobre" aria-pressed="false">✨ Mode sobre : désactivé</button></p>

<p><label for="reglage-echelle-galeries">Taille des cartes des galeries : <output id="echelle-galeries-valeur">100 %</output></label><br>
<input type="range" id="reglage-echelle-galeries" min="90" max="130" step="5" value="100"></p>

<details class="reglages">
<summary><h4>Galeries de l'accueil</h4></summary>

<p><button type="button" class="menu-button" id="btn-galerie-unes" aria-pressed="true">🖼️ Les Unes du Jour : affichée</button>
<button type="button" class="menu-button" id="btn-galerie-plus-lus" aria-pressed="true">🖼️ Les plus lus : affichée</button>
<button type="button" class="menu-button" id="btn-grande-galerie" aria-pressed="true">🖼️ Grande galerie : affichée</button>
<button type="button" class="menu-button" id="btn-galeries-blocs" aria-pressed="false">🖼️ Galeries des catégories : masquées</button></p>

<p>« Depuis ta visite » montre les articles arrivés depuis ton dernier passage (plus de 30 minutes d'absence), et un point sur les sources qui ont du nouveau. « Reprendre où tu en étais » montre tes derniers favoris pas encore lus. « L'article du jour » (la pastille « ★ Article du jour » en haut à droite de l'accueil) montre l'article le plus lu du jour, à récupérer pour ta collection (Mes favoris, onglet « Ma collection »). La date de ta visite reste dans ton navigateur : rien n'est envoyé au site. <a class="lien-aide" href="/menu/fonctionnement/#depuis-ta-derniere-visite">Comment ça marche ?</a></p>

<p><button type="button" class="menu-button" id="btn-nouveautes" aria-pressed="true">🖼️ Depuis ta visite : affichée</button>
<button type="button" class="menu-button" id="btn-reprendre" aria-pressed="true">🖼️ Reprendre où tu en étais : affiché</button>
<button type="button" class="menu-button" id="btn-article-jour" aria-pressed="true">🖼️ L'article du jour : affiché</button></p>

</details>

<details class="reglages">
<summary><h4>Galeries par catégorie</h4></summary>

<p>Elles s'affichent si « Galeries des catégories » est activé.</p>

<div id="galeries-categories" class="menu-boutons"></div>

</details>

</details>

<details class="reglages">
<summary><h3>Mon KiosKe et flux</h3></summary>

<p><a href="/site/?flux=personnaliser">Choisir les sources de Mon KiosKe</a> · <a href="/rss.html">Flux RSS</a></p>

</details>

<details class="reglages">
<summary><h3>Installation</h3></summary>

<p><button type="button" class="menu-button" data-reglage="installer">⬇ Installer l'app</button></p>

</details>

<details class="reglages">
<summary><h3>Notifications</h3></summary>

<p>La cloche 🔔 en haut de la page ouvre le panneau des notifications. <a class="lien-aide" href="/menu/fonctionnement/#les-notifications">Comment ça marche ?</a></p>

</details>

<details class="reglages">
<summary><h3>Historique</h3></summary>

<p>Une fois activé, chaque article que tu ouvres avec « Lire sur … » est noté dans ton navigateur (200 au plus). Tu les retrouves dans <a href="/menu/favoris/#lus">Mes favoris, onglet « Lus »</a>. Rien n'est envoyé au site. <a class="lien-aide" href="/menu/fonctionnement/#tes-lectures">Comment ça marche ?</a></p>

<p><button type="button" class="menu-button" data-reglage="historique" aria-pressed="false">🕘 Historique des lectures : désactivé</button></p>

</details>

<details class="reglages">
<summary><h3>Réinitialiser</h3></summary>

<p>Remet le thème, le mode sobre, les galeries, les choix de Mon KiosKe, les notifications et l'historique des lectures (désactivé) comme à la première visite. Vos favoris et les articles déjà lus sont gardés.</p>

<p><button type="button" class="menu-button" data-reglage="reinitialiser">↺ Tout remettre par défaut</button></p>

</details>
