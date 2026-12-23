// Chrome charge ce fichier seul ; Firefox charge la liste du manifeste avant lui.
if (typeof importScripts === 'function' && !globalThis.Vigie) {
  importScripts('core/sites.js', 'core/parse.js', 'core/history.js', 'core/match.js', 'core/market.js', 'core/insights.js', 'store.js');
}
const V = globalThis.Vigie;
const DAY = 864e5;

// Les écritures passent une par une : deux onglets ne peuvent pas s'écraser
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

// --- Marché ------------------------------------------------------------------
// Ces services publics coupent parfois une connexion : deux nouveaux essais avant de renoncer
async function get(url, missingOk = false) {
  const host = new URL(url).hostname;
  for (let i = 0; ; i++) {
    let r = null;
    try { r = await fetch(url, { signal: AbortSignal.timeout(15000) }); } catch { /* réseau coupé : on réessaie */ }
    if (r?.ok) return r;
    if (missingOk && r?.status === 404) return null;
    if (i === 2 || (r && r.status < 500 && r.status !== 429)) throw new Error(r ? `${host} a répondu ${r.status}` : `${host} ne répond pas`);
    await new Promise((ok) => setTimeout(ok, 600 * (i + 1)));
  }
}
const getJson = async (url) => (await get(url)).json();

async function inseeOf(city, zip) {
  const direct = V.arrondissement(zip);
  if (direct) return direct;
  const k = `insee:${zip}`;
  let towns = await V.store.meta(k);
  if (!towns) {
    towns = await getJson(`https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(zip)}&fields=code,nom`);
    if (towns.length) await V.store.setMeta(k, towns);
  }
  if (towns.length === 1) return towns[0].code;
  const name = (s) => V.norm(s).replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte');
  return towns.find((t) => name(t.nom) === name(city))?.code || null;
}

// Certains portails n'affichent que « Arras (62) » : on retrouve la commune, une fois par ville
async function placeOf(snap) {
  if (snap.zip || !snap.city || !snap.dept) return snap;
  const k = `town:${snap.dept}:${V.norm(snap.city)}`;
  try {
    let town = await V.store.meta(k);
    if (!town) {
      const found = await getJson(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(snap.city)}&codeDepartement=${encodeURIComponent(snap.dept)}&fields=code,nom,codesPostaux`);
      town = found.find((t) => V.norm(t.nom) === V.norm(snap.city)) || {};
      await V.store.setMeta(k, town);
    }
    if (town.codesPostaux?.length === 1) return { ...snap, zip: town.codesPostaux[0] };
    // Plusieurs codes postaux : la commune suffit pour les ventes, sauf Paris, Lyon et Marseille
    return town.code && !['75056', '69123', '13055'].includes(town.code) ? { ...snap, insee: town.code } : snap;
  } catch { return snap; }
}

const loading = new Map();
function salesOf(insee) {
  if (!loading.has(insee)) loading.set(insee, loadSales(insee).finally(() => loading.delete(insee)));
  return loading.get(insee);
}
async function loadSales(insee) {
  const cached = await V.store.sales(insee);
  if (cached && Date.now() - cached.t < 30 * DAY) return cached.rows;
  const y = new Date().getFullYear();
  try {
    const parts = await Promise.all([y, y - 1, y - 2, y - 3, y - 4, y - 5].map(async (year) => {
      const r = await get(V.dvfUrl(insee, year), true);
      return r ? V.parseDvf(await r.text()) : []; // année absente du millésime
    }));
    const rows = parts.flat();
    await V.store.putSales({ insee, t: Date.now(), rows });
    return rows;
  } catch (e) {
    if (cached) return cached.rows;
    throw e;
  }
}

// -> { market } ou { reason } : on dit toujours pourquoi il n'y a pas de comparaison
async function marketFor(raw) {
  const l = V.eff(raw);
  if (l.type && !['maison', 'appartement'].includes(l.type)) return { reason: 'Comparaison réservée aux maisons et appartements.' };
  const missing = [!l.type && 'le type', !l.surface && 'la surface', !l.zip && !l.insee && 'le code postal'].filter(Boolean);
  if (missing.length) return { reason: `Il manque ${missing.join(', ')} pour comparer.` };
  try {
    const insee = l.insee || (await inseeOf(l.city, l.zip));
    if (!insee) return { reason: `Commune non reconnue : ${l.city || '?'} ${l.zip || ''}.` };
    if (V.noDvf(insee)) return { reason: 'Les ventes de Moselle, du Bas-Rhin, du Haut-Rhin et de Mayotte ne sont pas publiées dans DVF.' };
    const market = V.market(await salesOf(insee), l);
    return market ? { market } : { reason: 'Trop peu de ventes comparables dans cette commune (moins de 5).' };
  } catch (e) {
    return { reason: `Comparaison impossible pour l'instant : ${e.message}.` };
  }
}

async function describe(l, withMarket) {
  const near = l.zip ? await V.store.byZip(l.zip) : [l];
  const group = V.group(near.some((x) => x.key === l.key) ? near : [...near, l]).get(l.key);
  const m = withMarket ? await marketFor(l) : {};
  return { listing: l, insight: V.insight(l, group, m.market || null), market: m.market || null, reason: m.reason || null };
}

// --- Alertes -----------------------------------------------------------------
async function alertDrop(l, e) {
  const icon = chrome.runtime.getURL('icons/128.png');
  const name = [V.eff(l).type, V.eff(l).surface && `${V.eff(l).surface} m²`, V.eff(l).city].filter(Boolean).join(' · ');
  if (l.fav) chrome.notifications.create(`drop:${l.key}`, { type: 'basic', iconUrl: icon, title: `Baisse de ${V.eur(e.from - e.to)}`, message: `${name} : ${V.eur(e.from)} → ${V.eur(e.to)}` });
  const n = ((await V.store.meta('unread')) || 0) + 1;
  await V.store.setMeta('unread', n);
  badge(n);
}
function badge(n) {
  chrome.action.setBadgeBackgroundColor({ color: '#ffd84a' });
  chrome.action.setBadgeText({ text: n ? String(n) : '' });
}
chrome.notifications.onClicked.addListener((id) => { openApp(id.replace(/^drop:/, '')); chrome.notifications.clear(id); });

const openApp = (key) => chrome.tabs.create({ url: chrome.runtime.getURL('src/app.html') + (key ? '?bien=' + encodeURIComponent(key) : '') });

// --- Messages ----------------------------------------------------------------
const edit = (key, fn) => serial(async () => {
  const l = await V.store.get(key);
  if (!l) return null;
  const next = fn(l);
  await V.store.put(next);
  return next;
});

async function record(snaps) {
  const out = [], done = [];
  for (const snap of snaps) {
    const { listing, events } = V.observe(await V.store.get(snap.key), snap);
    await V.store.put(listing);
    for (const e of events) if (e.kind === 'drop') await alertDrop(listing, e);
    out.push(listing);
  }
  for (const l of out) { const { insight, listing } = await describe(l, false); done.push({ key: l.key, insight, listing }); }
  return done;
}

const handlers = {
  // Annonces lues dans une page -> ce que l'on sait de chacune
  observe: async ({ snaps }) => {
    const ready = [];
    for (const snap of snaps.slice(0, 300)) if (snap?.key && snap.price > 0) ready.push(await placeOf(snap));
    return serial(() => record(ready));
  },
  detail: async ({ key, market }) => { const l = await V.store.get(key); return l ? describe(l, market) : null; },
  market: async ({ key }) => { const l = await V.store.get(key); return l ? marketFor(l) : { reason: 'Bien inconnu.' }; },
  gone: ({ key }) => edit(key, (l) => V.markOffline(l)),
  online: ({ key }) => edit(key, (l) => ({ ...l, status: 'online', offlineAt: null })),
  fav: ({ key, on }) => edit(key, (l) => ({ ...l, fav: on })),
  note: ({ key, text }) => edit(key, (l) => ({ ...l, notes: String(text).slice(0, 5000) })),
  notSame: ({ key, other }) => edit(key, (l) => ({ ...l, notSame: [...new Set([...(l.notSame || []), other])] })),
  remove: ({ key }) => serial(() => V.store.del(key)),
  manual: ({ key, fields }) => edit(key, (l) => {
    const next = { ...l, manual: { ...l.manual, ...fields } };
    if ('zip' in fields || 'city' in fields) next.insee = null;
    if ('zip' in fields && fields.zip) next.zip = fields.zip; // l'index de recherche suit la correction
    return next;
  }),
  locate: async ({ key, query }) => {
    if (!query) return edit(key, (l) => ({ ...l, manual: { ...l.manual, lat: null, lon: null, address: null, insee: null } }));
    const l = V.eff((await V.store.get(key)) || {});
    const r = await getJson(`https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent([query, l.zip, l.city].filter(Boolean).join(' '))}`);
    const f = r.features?.[0];
    if (!f || f.properties.score < 0.4) return { error: 'Adresse introuvable.' };
    const [lon, lat] = f.geometry.coordinates;
    return edit(key, (x) => ({ ...x, manual: { ...x.manual, lat, lon, address: f.properties.label, insee: f.properties.citycode } }));
  },
  addSearch: ({ name, url }) => serial(async () => {
    if (!/^https?:/.test(url)) return { error: 'Adresse invalide.' };
    const s = ((await V.store.meta('searches')) || []).filter((x) => x.url !== url);
    s.push({ name: name || url, url, t: Date.now() });
    await V.store.setMeta('searches', s);
    return s;
  }),
  delSearch: ({ url }) => serial(async () => { const s = ((await V.store.meta('searches')) || []).filter((x) => x.url !== url); await V.store.setMeta('searches', s); return s; }),
  // Ouvre de vrais onglets, à la demande de l'utilisateur, espacés de 1,5 s
  openAll: async ({ urls }) => {
    const list = urls.filter((u) => /^https?:/.test(u)).slice(0, 12);
    for (const url of list) { await chrome.tabs.create({ url, active: false }); await new Promise((r) => setTimeout(r, 1500)); }
    return list.length;
  },
  read: async () => { await V.store.setMeta('unread', 0); badge(0); return true; },
  open: ({ key }) => openApp(key),
  import: ({ data }) => serial(async () => {
    if (data?.app !== 'vigie-immo' || !Array.isArray(data.listings)) return { error: "Ce fichier n'est pas une sauvegarde Vigie Immo." };
    let n = 0;
    for (const l of data.listings) {
      if (typeof l?.key !== 'string' || !/^https?:/.test(l.url) || !Array.isArray(l.prices) || !l.prices.length || !Array.isArray(l.changes)) continue;
      await V.store.put(V.mergeListing(await V.store.get(l.key), l)); n++;
    }
    const had = (await V.store.meta('searches')) || [];
    await V.store.setMeta('searches', [...had, ...(data.searches || []).filter((s) => /^https?:/.test(s?.url) && !had.some((h) => h.url === s.url))]);
    return { n };
  }),
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const h = handlers[msg?.do];
  if (!h) return false;
  Promise.resolve().then(() => h(msg)).then((v) => reply({ ok: v ?? null }), (e) => reply({ error: e.message }));
  return true;
});
