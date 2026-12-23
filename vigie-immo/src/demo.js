// Données d'exemple, fabriquées avec le vrai moteur. Inactif dans l'extension installée.
(() => {
  const V = globalThis.Vigie, DAY = 864e5, now = Date.now(), ago = (d) => now - d * DAY;
  if (globalThis.chrome?.runtime?.id) return;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), gauss = () => rnd() + rnd() + rnd() - 1.5;
  const db = new Map();
  const URLS = { leboncoin: 'https://www.leboncoin.fr/', seloger: 'https://www.seloger.com/', bienici: 'https://www.bienici.com/', pap: 'https://www.pap.fr/' };
  // [portail, publié il y a, [[vu il y a, prix]...], bien, options]
  const add = (site, n, pub, steps, home, opt = {}) => {
    const s = V.SITES.find((x) => x.id === site), key = `${site}:demo${n}`;
    let l = null;
    steps.forEach(([d, price], i) => { l = V.observe(l, { key, id: 'demo' + n, site, siteName: s.name, url: URLS[site], price, publishedAt: pub ? ago(pub) : null, source: 'detail', city: 'Valbrune', zip: '62999', ...home, ...(i && i === opt.at ? opt.change : {}) }, ago(d)).listing; });
    if (opt.gone) l = V.markOffline(l, ago(opt.gone));
    db.set(key, { ...l, fav: !!opt.fav, notes: opt.notes || '' });
  };
  const M = (title, surface, rooms, land, dpe) => ({ title, surface, rooms, land, dpe, type: 'maison' }), A = (title, surface, rooms, dpe) => ({ title, surface, rooms, dpe, type: 'appartement' });
  const brique = M('Maison de ville en brique, jardin sud', 118, 5, 240, 'F');
  add('leboncoin', 1, 212, [[212, 279000], [170, 269000], [128, 269000]], brique, { gone: 120 });
  add('leboncoin', 2, 110, [[110, 262000], [71, 249000], [30, 249000], [2, 238000]], brique, { fav: true, notes: 'Toiture refaite en 2019 selon l’agence, à vérifier. Demander les factures de gaz.' });
  add('seloger', 3, 95, [[95, 262000], [66, 249000], [6, 242000]], brique);
  add('bienici', 4, 64, [[60, 189000], [33, 182000], [4, 174500]], A('T3 avec balcon, résidence du Parc', 67, 3, 'D'), { fav: true });
  add('seloger', 5, 148, [[140, 345000], [97, 329000], [51, 315000], [5, 299000]], M('Maison contemporaine, garage double', 142, 6, 610, 'C'), { at: 3, change: { land: 480 } });
  add('pap', 6, 12, [[11, 158000], [1, 154000]], A('T3 traversant, dernier étage', 71, 3, 'D'));
  add('leboncoin', 7, 6, [[5, 214000]], M('Maison mitoyenne rénovée', 96, 4, 130, 'D'));
  add('bienici', 8, 188, [[180, 132000], [20, 132000]], A('T2 au centre, à rafraîchir', 48, 2, 'G'));
  add('seloger', 9, 41, [[38, 228000], [9, 228000]], M('Pavillon de plain-pied', 104, 5, 520, 'E'));
  add('leboncoin', 10, 3, [[2, 99000]], A('Studio meublé proche gare', 31, 1, 'E'));
  add('pap', 11, 77, [[70, 255000], [44, 248000], [12, 248000]], M('Maison 1930, trois chambres', 121, 5, 300, 'E'), { fav: true });
  add('bienici', 12, 25, [[24, 205000], [3, 209000]], A('T4 avec terrasse et parking', 84, 4, 'B'));
  add('seloger', 13, 96, [[90, 176000], [58, 169000]], M('Maison à rénover, grand terrain', 88, 4, 900, 'G'), { gone: 21 });

  const sales = [];
  for (let i = 0; i < 620; i++) {
    const house = i % 5 < 3, s = Math.round(house ? 65 + rnd() * 100 : 24 + rnd() * 80), ppm = (house ? 2080 - (s - 100) * 4 : 2420 - (s - 60) * 6) * (1 + gauss() * 0.22);
    sales.push({ t: ago(230 + rnd() * 1300), p: Math.round((s * ppm) / 500) * 500, type: house ? 'maison' : 'appartement', s, rooms: Math.max(1, Math.round(s / 23)), land: house ? Math.round(120 + rnd() * 600) : null, lat: 50.3 + gauss() * 0.01, lon: 2.7 + gauss() * 0.015, addr: `${1 + Math.floor(rnd() * 90)} ${['rue des Tilleuls', 'rue du Moulin', 'avenue de la Gare', 'rue Basse', 'place du Marché', 'rue des Écoles'][Math.floor(rnd() * 6)]}` });
  }
  let searches = [{ name: 'Maisons Valbrune, moins de 300 000 €', url: 'https://www.leboncoin.fr/c/ventes_immobilieres' }, { name: 'T3 et T4 Valbrune', url: 'https://www.bienici.com/' }];
  const edit = (key, f) => { const l = db.get(key); if (l) db.set(key, f(l)); return db.get(key); };
  const H = {
    market: ({ key }) => { const m = V.market(sales, V.eff(db.get(key))); return m ? { market: m } : { reason: 'Trop peu de ventes comparables dans cette commune (moins de 5).' }; },
    fav: ({ key, on }) => edit(key, (l) => ({ ...l, fav: on })), note: ({ key, text }) => edit(key, (l) => ({ ...l, notes: text })),
    manual: ({ key, fields }) => edit(key, (l) => ({ ...l, manual: { ...l.manual, ...fields } })),
    notSame: ({ key, other }) => edit(key, (l) => ({ ...l, notSame: [...(l.notSame || []), other] })),
    remove: ({ key }) => db.delete(key), online: ({ key }) => edit(key, (l) => ({ ...l, status: 'online', offlineAt: null })), gone: ({ key }) => edit(key, (l) => V.markOffline(l)),
    locate: ({ key, query }) => edit(key, (l) => ({ ...l, manual: { ...l.manual, ...(query ? { lat: 50.3, lon: 2.7, address: query } : { lat: null, lon: null, address: null }) } })),
    addSearch: (s) => (searches = [...searches, s]), delSearch: ({ url }) => (searches = searches.filter((s) => s.url !== url)), read: () => true, openAll: () => ({ error: "L'ouverture des onglets marche dans l'extension installée." }),
  };
  V.demo = { all: async () => [...db.values()], searches: async () => searches, lastVisit: ago(7), send: async (m) => H[m.do]?.(m) };
})();
