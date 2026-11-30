// Thème renommé (static/theme.js, THEMES_RENOMMES) : un visiteur qui avait choisi prune_neon passe à neon_bi, et le
// nouveau nom est gardé ; un thème inconnu (supprimé, comme red_neon) laisse le thème par défaut.
const { attendre, charger, suite } = require('./outils');

(async () => {
  const t = suite('Thème renommé : prune_neon devient neon_bi');
  let r = charger('site/index.html', '/site/', { avant: w => w.localStorage.setItem('kioske-theme', 'prune_neon') });
  await attendre(150);
  t.verif('ancien choix prune_neon : thème neon_bi affiché', r.d.documentElement.dataset.theme === 'neon_bi', r.d.documentElement.dataset.theme);
  t.verif('nouveau nom gardé', r.w.localStorage.getItem('kioske-theme') === 'neon_bi');
  t.verif('feuille du thème chargée', /\/style_neon_bi\.css/.test(r.d.getElementById('theme-css-link')?.getAttribute('href') || ''));
  t.verif('aucune erreur JavaScript', r.erreurs.length === 0, r.erreurs.join(' | '));
  r = charger('site/index.html', '/site/', { avant: w => w.localStorage.setItem('kioske-theme', 'red_neon') });
  await attendre(150);
  t.verif('thème supprimé (red_neon) : thème par défaut', r.d.documentElement.dataset.theme === 'default', r.d.documentElement.dataset.theme);
  t.fin();
})();
