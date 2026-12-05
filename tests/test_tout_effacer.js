// « Tout effacer » sur la vraie page construite (pas de fetch simulé) : même sans notification non lue,
// il efface la mise à jour affichée, qui ne revient pas à la réouverture.
const { attendre, charger, suite } = require('./outils');

(async () => {
  const t = suite('Tout effacer : bloc Mises à jour sans notification non lue');
  const { w, d, erreurs } = charger('site/index.html', '/site/', {
    avant: (f) => {
      f.localStorage.setItem('kioske_notif_site', '1');
      f.Notification = class { static get permission() { return 'granted'; } static requestPermission() { return Promise.resolve('granted'); } };
    },
  });
  await attendre(400);
  w.ouvrirPanneauNotifications();
  await attendre(300);
  t.verif('panneau : la mise à jour est affichée', d.querySelectorAll('#notif-maj-contenu li').length > 0);
  t.verif('bouton « Tout effacer » actif', !d.getElementById('notif-tout-effacer').disabled);
  // Disposition (2026-12-04) : « Tout effacer » dans la barre fixe, hors de la zone qui défile, sinon il faut
  // défiler pour l'atteindre ; liste et mise à jour d'abord, réglages repliés à la fin.
  const panneau = d.getElementById('notifications-panneau');
  const barre = d.querySelector('#notifications-panneau > .notif-actions');
  t.verif('« Tout effacer » dans la barre fixe, hors de la zone qui défile',
    !!barre && barre.contains(d.getElementById('notif-tout-effacer')) && !d.getElementById('notif-tout-effacer').closest('.panneau-defilant'));
  t.verif('barre juste après l\'en-tête', barre && barre.previousElementSibling === panneau.querySelector('.panneau-entete'));
  const ordre = [...panneau.querySelector('.panneau-defilant').children].map(e => e.id || e.className);
  t.verif('ordre : notifications, mises à jour, réglages', JSON.stringify(ordre) === JSON.stringify(['notif-liste', 'notif-maj', 'notif-reglages']), ordre.join(','));
  t.verif('un type activé : réglages repliés', d.getElementById('notif-reglages').open === false);
  t.verif('compte affiché', d.getElementById('notif-compte').textContent === 'Rien de nouveau');
  d.getElementById('notif-tout-effacer').click();
  await attendre(300);
  t.verif('après « Tout effacer » : bloc masqué', d.getElementById('notif-maj').hidden === true);
  t.verif('après « Tout effacer » : aucun point affiché', d.querySelectorAll('#notif-maj-contenu li').length === 0);
  t.verif('après « Tout effacer » : bouton désactivé (plus rien à effacer)', d.getElementById('notif-tout-effacer').disabled === true);
  t.verif('après « Tout effacer » : annonce aux lecteurs d\'écran', d.getElementById('notif-annonce').textContent === 'Notifications effacées');
  w.closePopover();
  await attendre(100);
  w.ouvrirPanneauNotifications();
  await attendre(300);
  t.verif('réouverture : le bloc reste masqué', d.getElementById('notif-maj').hidden === true);
  t.verif('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  w.close();
  t.fin();

  // Rien d'activé : les réglages sont ouverts (sinon on ne trouve pas comment activer). Une notification datée.
  const t2 = suite('Panneau des notifications : rien d\'activé, date d\'une notification');
  const r2 = charger('site/index.html', '/site/', {
    avant: (f) => f.localStorage.setItem('kioske_notifs', JSON.stringify([
      // Rangées de la plus ancienne à la plus récente (ajouterNotif fait push) ; affichées dans l'ordre inverse
      { id: 'menu:/menu/y/', type: 'menu', titre: 'Nouveau dans Menu', texte: 'Page Y', lien: '/menu/y/', date: '2020-01-02T10:05:00Z', lue: false },
      { id: 'menu:/menu/x/', type: 'menu', titre: 'Nouveau dans Menu', texte: 'Page X', lien: '/menu/x/', date: new Date().toISOString(), lue: false },
    ])),
  });
  await attendre(400);
  r2.w.ouvrirPanneauNotifications();
  await attendre(300);
  t2.verif('rien d\'activé : réglages ouverts', r2.d.getElementById('notif-reglages').open === true);
  t2.verif('compte : 2 non lues', r2.d.getElementById('notif-compte').textContent === '2 non lues');
  t2.verif('bouton actif', !r2.d.getElementById('notif-tout-effacer').disabled);
  const dates = [...r2.d.querySelectorAll('#notif-liste .notif-date')].map(e => e.textContent);
  t2.verif('dates : « aujourd\'hui à … » et « le 02/01 à … »', dates.length === 2 && dates[0].startsWith('aujourd\'hui à ') && dates[1].startsWith('le 02/01 à '), dates.join(' | '));
  t2.verif('aucune erreur JavaScript', r2.erreurs.length === 0, r2.erreurs.join(' | '));
  r2.w.close();
  t2.fin();
})();
