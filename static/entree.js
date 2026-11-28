// Page d'entrée : avec JavaScript, on passe directement au KiosKe (/site/).
// Sans JavaScript, ce script ne tourne pas : la page d'entrée reste affichée.
// La recherche (?q=…) et l'ancre (#cat=…, #source=…) sont gardées : les anciens favoris et
// raccourcis vers la racine rouvrent le même panneau sous /site/.
location.replace('/site/' + location.search + location.hash);
