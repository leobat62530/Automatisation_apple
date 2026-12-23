// Un même bien peut être sur plusieurs portails, ou retiré puis reposté pour paraître neuf.
(() => {
  const V = (globalThis.Vigie ??= {});
  const words = (s) => new Set(V.norm(s).split(' ').filter((w) => w.length > 3));
  V.similarity = (a, b) => {
    const A = words(a), B = words(b);
    if (A.size < 12 || B.size < 12) return null; // trop court pour conclure
    let n = 0; for (const w of A) if (B.has(w)) n++;
    return n / (A.size + B.size - n);
  };

  // Score de ressemblance ; >= 6 : probablement le même bien
  V.sameScore = (x, y) => {
    const a = V.eff(x), b = V.eff(y);
    if (x.key === y.key || (x.notSame || []).includes(y.key) || (y.notSame || []).includes(x.key)) return 0;
    if (!a.zip || a.zip !== b.zip || !a.surface || !b.surface) return 0;
    if (a.type && b.type && a.type !== b.type) return 0;
    if (a.rooms && b.rooms && a.rooms !== b.rooms) return 0;
    const ds = Math.abs(a.surface - b.surface);
    if (ds > Math.max(0.7, a.surface * 0.02)) return 0; // arrondis d'un portail à l'autre
    const lo = (l) => Math.min(...l.prices.map((p) => p.p)), hi = (l) => Math.max(...l.prices.map((p) => p.p));
    // Plus petit écart entre les deux historiques de prix
    const gap = Math.max(0, Math.max(lo(x), lo(y)) / Math.min(hi(x), hi(y)) - 1);
    if (gap > 0.25) return 0;
    let s = ds < 0.6 ? 2 : 1;
    if (a.rooms && b.rooms) s += 1;
    if (gap < 0.005) s += 3; else if (gap < 0.05) s += 2; else if (gap < 0.12) s += 1;
    if (a.land && b.land) s += Math.abs(a.land - b.land) <= Math.max(2, a.land * 0.02) ? 3 : -3;
    if (a.dpe && b.dpe) s += a.dpe === b.dpe ? 1 : -2;
    const sim = V.similarity(a.description, b.description);
    if (sim != null) s += sim >= 0.5 ? 4 : sim >= 0.3 ? 2 : -2;
    return s;
  };

  // -> Map(key -> [annonces du même bien, elle comprise])
  V.group = (listings) => {
    const parent = new Map(listings.map((l) => [l.key, l.key]));
    const root = (k) => { while (parent.get(k) !== k) k = parent.get(k); return k; };
    const byZip = Map.groupBy ? Map.groupBy(listings, (l) => V.eff(l).zip) : listings.reduce((m, l) => { const z = V.eff(l).zip; m.set(z, [...(m.get(z) || []), l]); return m; }, new Map());
    for (const [zip, ls] of byZip) {
      if (!zip) continue;
      const s = ls.filter((l) => V.eff(l).surface).sort((a, b) => V.eff(a).surface - V.eff(b).surface);
      for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
        if (V.eff(s[j]).surface > V.eff(s[i]).surface * 1.03 + 1) break;
        if (V.sameScore(s[i], s[j]) >= 6) parent.set(root(s[i].key), root(s[j].key));
      }
    }
    const groups = new Map();
    for (const l of listings) { const r = root(l.key); groups.set(r, [...(groups.get(r) || []), l]); }
    return new Map(listings.map((l) => [l.key, groups.get(root(l.key))]));
  };
})();
