// Ce que l'historique et le marché disent d'un bien, et le levier de négociation qui en découle.
(() => {
  const V = (globalThis.Vigie ??= {});
  const DAY = 864e5;
  V.eur = (n) => Math.round(n).toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0') + '\u00a0€';
  V.pct = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + (Math.abs(x) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + '\u00a0%';
  const start = (l) => Math.min(l.publishedAt || Infinity, l.firstSeen);

  V.insight = (raw, group = [raw], market = null, now = Date.now()) => {
    const l = V.eff(raw);
    const end = l.status === 'offline' ? l.offlineAt : now;
    const first = l.prices[0].p;
    const own = start(l);
    const others = group.filter((x) => x.key !== l.key);
    const oldest = group.reduce((a, b) => (start(b) < start(a) ? b : a), raw);
    const days = Math.max(0, Math.floor((end - own) / DAY));
    const realDays = Math.max(0, Math.floor((end - start(oldest)) / DAY));
    // Repostée : même portail, une annonce plus ancienne qui n'était plus vue quand celle-ci est apparue
    const previous = others.filter((x) => x.site === l.site && x.site !== 'web' && start(x) < own - DAY && (x.status === 'offline' || (x.lastSeen <= own + DAY && x.lastSeen < l.lastSeen - DAY))).sort((a, b) => start(a) - start(b));
    // Même bien confié à une autre agence, ou publié plus tôt ailleurs : son prix de départ compte aussi
    const elder = others.filter((x) => !previous.includes(x) && start(x) < own && x.prices[0].p > first).sort((a, b) => start(a) - start(b))[0] || null;
    const startPrice = Math.max(first, previous[0]?.prices[0].p || 0, elder?.prices[0].p || 0);
    const twins = others.filter((x) => x.site === l.site && x.site !== 'web' && x.status !== 'offline' && !previous.includes(x));
    const series = [...previous.flatMap((x) => x.prices), ...l.prices];
    const dropsOf = (ps) => ps.slice(1).map((p, i) => ({ t: p.t, d: p.p - ps[i].p, undated: !!ps[i].portal })).filter((m) => m.d < 0);
    const seen = dropsOf(series), theirs = elder ? dropsOf(elder.prices) : [];
    const drops = theirs.length > seen.length ? theirs : seen;
    const live = others.filter((x) => x.status !== 'offline' && x.site !== l.site);
    const cheaper = live.filter((x) => x.price < l.price).sort((a, b) => a.price - b.price)[0] || null;
    const ppm = l.surface ? l.price / l.surface : null;
    const gap = ppm && market ? ppm / market.med - 1 : null;
    const change = l.price - startPrice;

    const why = [];
    const add = (pts, text) => why.push({ pts, text });
    if (realDays >= 180) add(28, `En vente depuis ${realDays} jours au moins`);
    else if (realDays >= 90) add(20, `En vente depuis ${realDays} jours au moins`);
    else if (realDays >= 60) add(12, `En vente depuis ${realDays} jours au moins`);
    else if (realDays >= 30) add(5, `En vente depuis ${realDays} jours au moins`);
    if (change < 0) {
      const p = change / startPrice;
      add(p <= -0.1 ? 18 : p <= -0.05 ? 13 : 8, `Prix déjà baissé de ${V.eur(-change)} (${V.pct(p)})${drops.length > 1 ? ` en ${drops.length} fois` : ''}`);
    }
    if (drops.length > 1) add(6, 'Plusieurs baisses : le vendeur cherche encore son prix');
    if (gap > 0.15) add(20, `${V.pct(gap)} au-dessus de la médiane des ventes comparables`.replace('+', ''));
    else if (gap > 0.05) add(10, `${V.pct(gap)} au-dessus de la médiane des ventes comparables`.replace('+', ''));
    if (previous.length) add(12, 'Annonce probablement retirée puis repostée');
    if (twins.length) add(6, `Probablement publié ${twins.length + 1} fois sur ${l.siteName}`);
    if (cheaper) add(10, `Probablement le même bien à ${V.eur(cheaper.price)} sur ${cheaper.siteName}`);
    if (l.dpe === 'G') add(10, 'DPE G : location interdite pour les nouveaux baux, travaux à prévoir');
    if (l.dpe === 'F') add(7, 'DPE F : location interdite à partir de 2028, travaux à prévoir');
    const score = Math.min(100, why.reduce((s, w) => s + w.pts, 0));

    return {
      days, realDays, published: !!l.publishedAt && l.publishedAt <= l.firstSeen, first, startPrice, change, changePct: change / startPrice, drops, lastDrop: drops.at(-1) || null,
      ppm, gap, atMarket: market && l.surface ? market.med * l.surface : null, others, live, twins, elder, previous, cheaper, score, level: score >= 50 ? 'fort' : score >= 25 ? 'moyen' : 'faible', why,
    };
  };

  V.median = (xs) => (xs.length ? V.quantile([...xs].sort((a, b) => a - b), 0.5) : null);

  // Statistiques par ville, sur les biens croisés (un bien présent sur 3 portails compte une fois)
  V.cityStats = (listings, groups, now = Date.now()) => {
    const seen = new Set(), cities = new Map();
    for (const raw of listings) {
      const l = V.eff(raw);
      if (!l.zip || !l.city || !['maison', 'appartement'].includes(l.type) || l.status === 'offline' || seen.has(l.key)) continue;
      for (const g of groups.get(l.key) || []) seen.add(g.key);
      const k = l.zip + V.norm(l.city) + l.type;
      if (!cities.has(k)) cities.set(k, { city: l.city, zip: l.zip, type: l.type, items: [] });
      cities.get(k).items.push({ l, i: V.insight(raw, groups.get(l.key), null, now) });
    }
    return [...cities.values()].map((c) => ({ city: c.city, zip: c.zip, type: c.type, n: c.items.length, ppm: V.median(c.items.map((x) => x.i.ppm).filter(Boolean)), surface: V.median(c.items.map((x) => x.l.surface).filter(Boolean)), days: V.median(c.items.map((x) => x.i.realDays)), dropShare: c.items.filter((x) => x.i.change < 0).length / c.items.length })).sort((a, b) => b.n - a.n);
  };
})();
