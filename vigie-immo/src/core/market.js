// Prix du marché : ventes réellement signées (DVF géolocalisées, DGFiP / Etalab).
(() => {
  const V = (globalThis.Vigie ??= {});
  const DAY = 864e5;

  // Paris, Lyon et Marseille sont publiées par arrondissement
  V.arrondissement = (zip) => {
    if (/^75(0(0[1-9]|1\d|20)|116)$/.test(zip)) return '751' + zip.slice(3);
    if (/^6900[1-9]$/.test(zip)) return '6938' + zip[4];
    if (/^130(0[1-9]|1[0-6])$/.test(zip)) return '132' + zip.slice(3);
    return null;
  };
  V.dept = (insee) => (/^97/.test(insee) ? insee.slice(0, 3) : insee.slice(0, 2));
  V.noDvf = (insee) => ['57', '67', '68', '976'].includes(V.dept(insee));
  V.dvfUrl = (insee, year) => `https://files.data.gouv.fr/geo-dvf/latest/csv/${year}/communes/${V.dept(insee)}/${insee}.csv`;

  const splitCsv = (line) => {
    if (!line.includes('"')) return line.split(',');
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === ',' && !q) { out.push(cur); cur = ''; } else cur += c;
    }
    return [...out, cur];
  };

  // Une vente = plusieurs lignes (lots, parcelles, natures de culture). On ne garde que
  // les ventes d'UN seul logement : ailleurs le prix ne se ramène pas à un €/m².
  V.parseDvf = (csv) => {
    const lines = csv.split(/\r?\n/);
    const col = Object.fromEntries(splitCsv(lines[0] || '').map((h, i) => [h, i]));
    const muts = new Map();
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i]) continue;
      const r = splitCsv(lines[i]), g = (k) => r[col[k]] ?? '';
      const id = g('id_mutation');
      let m = muts.get(id);
      if (!m) muts.set(id, (m = { homes: new Map(), other: false, sale: g('nature_mutation') === 'Vente', price: +g('valeur_fonciere'), t: Date.parse(g('date_mutation')), land: new Map() }));
      const type = g('type_local');
      if (type === 'Maison' || type === 'Appartement') {
        const sig = [type, g('surface_reelle_bati'), g('nombre_pieces_principales'), g('lot1_numero'), g('adresse_numero'), g('adresse_code_voie')].join('|');
        m.homes.set(sig, { type: type.toLowerCase(), s: +g('surface_reelle_bati'), rooms: +g('nombre_pieces_principales') || null, lat: +g('latitude') || null, lon: +g('longitude') || null, addr: [g('adresse_numero'), g('adresse_nom_voie')].filter(Boolean).join(' ') });
      } else if (/Local/.test(type)) m.other = true;
      if (+g('surface_terrain')) m.land.set(g('id_parcelle') + g('nature_culture'), +g('surface_terrain'));
    }
    const out = [];
    for (const m of muts.values()) {
      if (!m.sale || m.other || m.homes.size !== 1 || !(m.price > 0) || !Number.isFinite(m.t)) continue;
      const h = [...m.homes.values()][0];
      const ppm = m.price / h.s;
      if (!(h.s >= 8) || ppm < 200 || ppm > 40000) continue; // ventes symboliques ou saisies fausses
      out.push({ t: m.t, p: Math.round(m.price), land: h.type === 'maison' ? [...m.land.values()].reduce((a, b) => a + b, 0) || null : null, ...h });
    }
    return out;
  };

  V.quantile = (sorted, q) => {
    const i = (sorted.length - 1) * q, a = Math.floor(i);
    return sorted[a] + ((sorted[a + 1] ?? sorted[a]) - sorted[a]) * (i - a);
  };
  const metres = (a, b) => {
    const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
    return Math.hypot(x, y) * 6371000;
  };

  // Ventes comparables : on part du plus proche et du plus ressemblant, on élargit s'il y en a trop peu
  V.market = (sales, target, now = Date.now()) => {
    if (!sales?.length || !['maison', 'appartement'].includes(target.type) || !target.surface) return null;
    const pool = sales.filter((s) => s.type === target.type);
    const zones = target.lat && target.lon ? [500, 1000, null] : [null];
    // DVF paraît avec 6 à 10 mois de retard : on compte à partir de la dernière vente publiée
    const latest = pool.reduce((m, s) => Math.max(m, s.t), 0);
    for (const need of [10, 5]) for (const zone of zones) for (const [band, months] of [[0.25, 24], [0.25, 36], [0.4, 36], [0.4, 60]]) {
      const c = pool.filter((s) => s.t >= latest - months * 30.44 * DAY && Math.abs(s.s / target.surface - 1) <= band && (!zone || (s.lat && metres(target, s) <= zone)));
      if (c.length < need) continue;
      const v = c.map((s) => s.p / s.s).sort((a, b) => a - b);
      const near = [...c].map((s) => ({ ...s, dist: target.lat && s.lat ? Math.round(metres(target, s)) : null })).sort((a, b) => Math.abs(a.s - target.surface) - Math.abs(b.s - target.surface) || b.t - a.t).slice(0, 6);
      return { n: c.length, zone, band, q1: V.quantile(v, 0.25), med: V.quantile(v, 0.5), q3: V.quantile(v, 0.75), from: Math.min(...c.map((s) => s.t)), to: Math.max(...c.map((s) => s.t)), near };
    }
    return null;
  };
})();
