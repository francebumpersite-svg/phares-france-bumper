// Notifications de l'appli (chiffre d'affaires du jour à 18 h 30, enlèvements de pièces…)
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { corps: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(d.titre || 'France Bumper', {
      body: d.corps || '',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      tag: d.tag || 'chiffre-affaires',
      renotify: true,
      data: { url: d.url || './', onglet: d.onglet || 'chiffre' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const onglet = (event.notification.data && event.notification.data.onglet) || 'chiffre';
  const cible = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href + '#' + onglet;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      for (const f of fenetres) {
        if ('focus' in f) {
          f.postMessage({ type: 'ouvrir-onglet', onglet });
          return f.focus();
        }
      }
      return self.clients.openWindow(cible);
    })
  );
});

// « Partager vers Phares » (Android) : on garde les fichiers reçus, puis on ouvre l'appli
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/partage-recu')) return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const cache = await caches.open('partage-recu');
        for (const k of await cache.keys()) await cache.delete(k);
        const fichiers = form.getAll('fichiers').filter((f) => f && typeof f !== 'string');
        const liste = [];
        let i = 0;
        for (const f of fichiers) {
          const cle = `./partage-recu/fichier-${i++}`;
          await cache.put(cle, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nom': encodeURIComponent(f.name || 'fichier') } }));
          liste.push({ cle, nom: f.name || 'fichier', type: f.type || '' });
        }
        const info = { titre: form.get('titre') || '', texte: form.get('texte') || '', lien: form.get('lien') || '', fichiers: liste, le: Date.now() };
        await cache.put('./partage-recu/info', new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } }));
      } catch (e) {
        /* rien */
      }
      return Response.redirect(new URL('./?partage=1', self.registration.scope).href, 303);
    })()
  );
});
