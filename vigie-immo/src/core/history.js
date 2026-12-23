// Mémoire d'une annonce : prix successifs, modifications, disparition.
(() => {
  const V = (globalThis.Vigie ??= {});
  const FIELDS = ['title', 'surface', 'land', 'rooms', 'bedrooms', 'type', 'city', 'zip', 'insee', 'dpe', 'description', 'photo', 'seller', 'url'];
  const WATCHED = ['surface', 'land', 'rooms', 'dpe', 'title', 'description'];

  // Les corrections de l'utilisateur priment sur ce qui a été lu
  V.eff = (l) => ({ ...l, ...Object.fromEntries(Object.entries(l.manual || {}).filter(([, v]) => v != null && v !== '')) });

  const differs = (f, a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) >= 1 : V.norm(a) !== V.norm(b));

  // -> { listing, events } ; events : new | drop | rise | change | back
  V.observe = (old, snap, now = Date.now()) => {
    const events = [];
    if (!old) {
      const l = { key: snap.key, id: snap.id, site: snap.site, siteName: snap.siteName, firstSeen: now, lastSeen: now, publishedAt: snap.publishedAt || null, price: snap.price, prices: [], changes: [], fav: false, status: 'online', detailed: snap.source === 'detail' };
      for (const f of FIELDS) l[f] = snap[f] ?? null;
      // Ancien prix barré par le portail : la baisse a eu lieu avant nous, sa date est inconnue
      if (snap.oldPrice > snap.price) l.prices.push({ t: snap.publishedAt || now, p: snap.oldPrice, portal: true });
      l.prices.push({ t: now, p: snap.price });
      return { listing: l, events: [{ kind: 'new' }] };
    }
    const l = { ...old, prices: [...old.prices], changes: [...old.changes], lastSeen: Math.max(now, old.lastSeen) };
    if (l.status === 'offline') { l.status = 'online'; l.changes.push({ t: now, field: 'status', from: 'offline', to: 'online' }); l.offlineAt = null; events.push({ kind: 'back' }); }

    const last = l.prices.at(-1).p;
    const jump = Math.abs(snap.price / last - 1);
    // Un écart énorme lu sur une simple vignette est une erreur de lecture, pas une affaire
    if (snap.price !== last && !(snap.source === 'card' && jump > 0.5)) {
      l.prices.push({ t: now, p: snap.price });
      l.price = snap.price;
      events.push({ kind: snap.price < last ? 'drop' : 'rise', from: last, to: snap.price });
    }
    if (snap.publishedAt) l.publishedAt = Math.min(l.publishedAt || Infinity, snap.publishedAt);

    const detail = snap.source === 'detail';
    for (const f of FIELDS) {
      const v = snap[f];
      if (v == null || v === '') continue;
      if (detail && old.detailed && WATCHED.includes(f) && old[f] != null && differs(f, old[f], v)) {
        l.changes.push({ t: now, field: f, from: old[f], to: v });
        events.push({ kind: 'change', field: f });
      }
      if (detail || l[f] == null) l[f] = v;
    }
    l.detailed ||= detail;
    return { listing: l, events };
  };

  V.markOffline = (l, now = Date.now()) => (l.status === 'offline' ? l : { ...l, status: 'offline', offlineAt: now, changes: [...l.changes, { t: now, field: 'status', from: 'online', to: 'offline' }] });

  // Import d'une sauvegarde : on réunit les deux historiques au lieu d'en écraser un
  V.mergeListing = (a, b) => {
    if (!a) return b;
    const [older, newer] = a.lastSeen <= b.lastSeen ? [a, b] : [b, a];
    const uniq = (xs, k) => [...new Map(xs.map((x) => [k(x), x])).values()].sort((x, y) => x.t - y.t);
    const prices = uniq([...a.prices, ...b.prices], (x) => x.t + ':' + x.p).filter((x, i, xs) => !i || x.p !== xs[i - 1].p);
    const pub = [a.publishedAt, b.publishedAt].filter(Boolean);
    return { ...older, ...newer, manual: { ...older.manual, ...newer.manual }, fav: a.fav || b.fav, notes: newer.notes || older.notes, prices, price: newer.price, changes: uniq([...a.changes, ...b.changes], (x) => x.t + x.field), firstSeen: Math.min(a.firstSeen, b.firstSeen), publishedAt: pub.length ? Math.min(...pub) : null };
  };
})();
