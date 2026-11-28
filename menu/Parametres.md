---
titre: Paramètres
description: Les réglages du KiosKe
ordre: 7
---

Ces réglages sont gardés dans ton navigateur : rien n'est envoyé.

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

<p><button type="button" class="menu-button" id="btn-galerie-plus-lus" aria-pressed="true">🖼️ Les plus lus : affichée</button>
<button type="button" class="menu-button" id="btn-grande-galerie" aria-pressed="true">🖼️ Grande galerie : affichée</button>
<button type="button" class="menu-button" id="btn-galeries-blocs" aria-pressed="false">🖼️ Galeries des catégories : masquées</button></p>

</details>

<details class="reglages">
<summary><h4>Galeries par catégorie</h4></summary>

<p>Elles s'affichent si « Galeries des catégories » est activé.</p>

<div id="galeries-categories" class="menu-boutons"></div>

</details>

</details>

<details class="reglages">
<summary><h3>Flux</h3></summary>

<p><a href="/site/?flux=personnaliser">Personnaliser mon flux</a> · <a href="/rss.html">Flux RSS</a></p>

</details>

<details class="reglages">
<summary><h3>Installation</h3></summary>

<p><button type="button" class="menu-button" data-reglage="installer">⬇ Installer l'app</button></p>

</details>

<details class="reglages">
<summary><h3>Notifications</h3></summary>

<p>La cloche 🔔 en haut de la page ouvre le panneau des notifications.</p>

</details>

<details class="reglages">
<summary><h3>Réinitialiser</h3></summary>

<p>Remet le thème, le mode sobre, les galeries, le flux personnalisé et les notifications comme à la première visite. Vos favoris sont gardés.</p>

<p><button type="button" class="menu-button" data-reglage="reinitialiser">↺ Tout remettre par défaut</button></p>

</details>
