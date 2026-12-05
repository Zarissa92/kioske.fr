// Bouton retour : revient TOUJOURS à la catégorie parente
// Navigation Précédent/Suivant : préserve le param 'from'
document.addEventListener('DOMContentLoaded', () => {
  if (document.body.dataset.page !== 'article') return;   // page d'article seulement (bundle commun)
  const params = new URLSearchParams(window.location.search);
  // Retour vers une adresse du site seulement (ni autre site, ni javascript:) : cheminInterne (accueil_favoris.js)
  // compare l'origine de l'adresse résolue. L'ancien test sur le deuxième caractère laissait passer
  // « ?from=/%09/exemple.org » : le bouton Retour menait à un autre site (audit du 2026-12-04).
  const fromParam = cheminInterne(params.get('from'));

  // Bouton retour
  const btnRetour = document.getElementById('btn-retour');
  if (btnRetour) {
    const returnUrl = fromParam || '/site/';
    btnRetour.addEventListener('click', () => {
      window.location.href = returnUrl;
    });
    if (fromParam && fromParam.includes('/categories/')) {
      btnRetour.textContent = '← Retour à la catégorie';
    }
  }

  // Boutons Précédent/Suivant : ajouter le param 'from' aux liens
  if (fromParam) {
    document.querySelectorAll('.nav-prev, .nav-next').forEach(btn => {
      const href = btn.getAttribute('href');
      if (href && !href.includes('from=')) {
        btn.setAttribute('href', href.split('?')[0] + '?from=' + encodeURIComponent(fromParam));
      }
    });
  }
});

