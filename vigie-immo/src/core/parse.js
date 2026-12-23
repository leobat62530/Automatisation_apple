// Lecture d'une annonce. Trois sources, de la plus fiable à la moins fiable :
// données structurées de la page, balises meta, puis texte affiché.
(() => {
  const V = (globalThis.Vigie ??= {});
  const SP = '[ \\u00a0\\u202f]';
  const num = (s) => Number(String(s).replace(/[ \u00a0\u202f]/g, '').replace(',', '.'));
  const PRICE_MIN = 10_000, PRICE_MAX = 30_000_000;
  const okPrice = (p) => (Number.isFinite(p) && p >= PRICE_MIN && p <= PRICE_MAX ? Math.round(p) : null);
  const okSurface = (s) => (Number.isFinite(s) && s >= 8 && s <= 2000 ? s : null);
  V.norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  // Prix de vente : ignore les €/m² et les €/mois
  V.prices = (text) => {
    const re = new RegExp(`(?<![\\d.,])(\\d{1,3}(?:[ \\u00a0\\u202f.]\\d{3})+|\\d{5,8})(?:,\\d{1,2})?\\s*(?:€|euros?\\b|EUR\\b)(?!\\s*(?:/|par\\b)\\s*(?:m|an))`, 'gi');
    return [...String(text || '').matchAll(re)].map((m) => okPrice(num(m[1].replace(/\./g, '')))).filter(Boolean);
  };

  const OUTSIDE = /(terrain|parcelle|jardin|cour|terrasse|balcon|cave|s[ée]jour|salon|garage|sous-sol|d[ée]pendances?|chambre|cuisine|grenier|combles)/i;
  V.surfaces = (text) => {
    const re = new RegExp(`(?<![\\w.,])(\\d{1,3}(?:${SP}\\d{3})+|\\d{1,5}(?:[.,]\\d{1,2})?)\\s*m(?:²|2|\\u00b2)(?!\\w)`, 'gi');
    const out = { surface: null, land: null };
    const t = String(text || '');
    for (const m of t.matchAll(re)) {
      const v = num(m[1]);
      const before = t.slice(Math.max(0, m.index - 28), m.index).split(/[\n,;.·•|]|m²/).pop();
      const after = t.slice(m.index + m[0].length).match(/^\s*(?:de |d')?([^\n,;.·•|]{0,14})/)?.[1] || '';
      const hit = (before.match(OUTSIDE) || after.match(new RegExp('^' + OUTSIDE.source, 'i')) || [])[1];
      if (hit) { if (/terrain|parcelle|jardin/i.test(hit) && v >= 10) out.land ??= v; continue; }
      if (out.surface == null) out.surface = okSurface(v);
    }
    return out;
  };

  V.rooms = (text) => {
    const m = String(text || '').match(/(?<![\d,.])(\d{1,2})\s*(?:pi[èe]ces?|p\.|p(?![\w²]))/i) || String(text || '').match(/\b[TF](\d)\b/);
    const n = m ? +m[1] : null;
    return n >= 1 && n <= 30 ? n : null;
  };

  V.type = (text) => {
    const m = V.norm(text).match(/\b(maison|villa|pavillon|longere|corps de ferme|fermette|chalet|manoir|chateau|hotel particulier|propriete|appartement|studio|duplex|triplex|loft|terrain|immeuble|parking|garage|local commercial)s?\b/);
    if (!m) return null;
    if (/maison|villa|pavillon|longere|ferme|chalet|manoir|chateau|hotel|propriete/.test(m[1])) return 'maison';
    if (/appartement|studio|plex|loft/.test(m[1])) return 'appartement';
    return 'autre';
  };

  V.place = (text) => {
    const t = String(text || '');
    const NAME = "([A-ZÀ-Ý][\\wÀ-ÿ'’]+(?:[ -](?:[A-ZÀ-Ý][\\wÀ-ÿ'’]*|\\d{1,2}(?:er|e|ème)?|le|la|les|de|du|des|en|sur|sous|lès|lez|et|aux?|d'[A-ZÀ-Ý][\\wÀ-ÿ]+)){0,6})";
    let m = t.match(new RegExp(`${NAME}\\s*\\(?\\s*((?:0[1-9]|[1-8]\\d|9[0-8])\\d{3})\\b(?!\\s*(?:€|m²))`));
    if (m) return { city: cleanCity(m[1]), zip: m[2] };
    m = t.match(new RegExp(`(?<![\\d ])((?:0[1-9]|[1-8]\\d|9[0-8])\\d{3})[ ,-]+${NAME}`));
    if (m) return { city: cleanCity(m[2]), zip: m[1] };
    // « Arras (62) » : le département seul ; l'arrière-plan retrouvera le code postal
    m = t.match(new RegExp(`${NAME}\\s*\\((\\d{2}|2[AB]|97\\d)\\)`));
    if (m) { const city = cleanCity(m[1]); return { city, zip: V.zipOfArrondissement(city), dept: m[2] }; }
    return { city: null, zip: null };
  };
  V.zipOfArrondissement = (city) => {
    const m = String(city).match(/^(Paris|Lyon|Marseille)\s+(\d{1,2})\s*(?:er|e|[èe]me)?\b/i);
    return m ? { paris: '750', lyon: '690', marseille: '130' }[m[1].toLowerCase()] + m[2].padStart(2, '0') : null;
  };
  const cleanCity = (c) => c.replace(/^(?:.*\b(?:à|À|A)\s+)/, '').replace(/^(?:Maison|Appartement|Vente|Achat|Studio|Villa)\s+/i, '').trim();

  const MONTHS = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec'];
  V.published = (text, now = Date.now()) => {
    const t = String(text || '');
    const head = '(?:publi[ée]e?|mise? en ligne|en ligne|parue?|d[ée]pos[ée]e?)\\s*(?:sur [^\\n]{1,20} )?';
    let m = t.match(new RegExp(`${head}(?:le|depuis le|:)?\\s*(\\d{1,2})[/.](\\d{1,2})[/.](\\d{4})`, 'i'));
    let d = null;
    if (m) d = new Date(+m[3], +m[2] - 1, +m[1], 12).getTime();
    if (!m && (m = t.match(new RegExp(`${head}(?:le|depuis le|:)?\\s*(\\d{1,2})(?:er)?\\s+([a-zéûôA-Z]{3,9})\\.?\\s+(\\d{4})`, 'i')))) {
      const mo = MONTHS.findIndex((x) => V.norm(m[2]).startsWith(x));
      if (mo >= 0) d = new Date(+m[3], mo, +m[1], 12).getTime();
    }
    if (!m && (m = t.match(new RegExp(`${head}(?:il y a|depuis)\\s*(\\d{1,3})\\s*(jour|semaine|mois)`, 'i')))) {
      d = now - m[1] * { jour: 1, semaine: 7, mois: 30 }[m[2].toLowerCase()] * 864e5;
    }
    return d && d <= now + 864e5 && d > Date.UTC(2005, 0) ? Math.min(d, now) : null;
  };

  V.dpe = (text) => {
    const m = String(text || '').match(/(?:\bDPE|[Cc]lasse\s+(?:[éeÉE]nergie|[éeÉE]nerg[ée]tique)|[éeÉE]tiquette\s+[éeÉE]nergie)\s*(?:\([^)]{0,30}\))?\s*(?:actuel|class[ée]e?)?\s*:?\s*([A-G])(?![\wÀ-ÿ'’])/);
    return m ? m[1] : null;
  };

  // --- Données structurées -------------------------------------------------
  const walk = (o, fn, depth = 0) => {
    if (!o || typeof o !== 'object' || depth > 14) return;
    fn(o);
    for (const k in o) walk(o[k], fn, depth + 1);
  };
  const jsonOf = (el) => { try { return JSON.parse(el.textContent); } catch { return null; } };
  const time = (s) => { const t = s ? Date.parse(String(s).replace(' ', 'T')) : NaN; return Number.isFinite(t) ? t : null; };

  // leboncoin livre ses annonces dans __NEXT_DATA__
  const fromLbc = (ad) => {
    const at = Object.fromEntries((ad.attributes || []).map((a) => [a.key, a]));
    const n = (k) => (at[k]?.value != null ? num(at[k].value) : null);
    const kind = { 1: 'maison', 2: 'appartement' }[at.real_estate_type?.value];
    const grade = String(at.energy_rate?.value || '').toUpperCase();
    return {
      title: ad.subject || null,
      price: okPrice(num(Array.isArray(ad.price) ? ad.price[0] : ad.price)),
      oldPrice: okPrice(n('old_price')),
      surface: okSurface(n('square')), land: n('land_plot_surface'), rooms: n('rooms'), bedrooms: n('bedrooms'),
      type: kind || (at.real_estate_type ? 'autre' : V.type(ad.subject)),
      city: ad.location?.city || null, zip: ad.location?.zipcode || null,
      dpe: /^[A-G]$/.test(grade) ? grade : null,
      publishedAt: time(ad.first_publication_date),
      description: ad.body || null,
      photo: ad.images?.urls?.[0] || ad.images?.thumb_url || null,
      seller: { pro: 'pro', private: 'particulier' }[ad.owner?.type] || null,
    };
  };

  const lbcAds = (doc) => {
    const el = doc.getElementById('__NEXT_DATA__');
    const map = new Map();
    if (el) walk(jsonOf(el), (o) => { if (o.list_id && o.subject && (!o.category_id || String(o.category_id) === '9')) map.set(String(o.list_id), o); });
    return map;
  };

  // Figaro Immobilier (Nuxt) : un grand tableau où chaque valeur est l'indice d'une autre
  const figaroAds = (doc) => {
    const el = doc.getElementById('__NUXT_DATA__'), a = el && jsonOf(el), map = new Map();
    if (!Array.isArray(a)) return map;
    const at = (o, k) => (o && typeof o === 'object' && o[k] >= 0 ? a[o[k]] : null) ?? null;
    for (const o of a) {
      if (!o || typeof o !== 'object' || Array.isArray(o) || !('transaction' in o && 'location' in o && 'price' in o)) continue;
      const loc = at(o, 'location'), grade = at(at(o, 'dpe'), 'energyCategory'), rooms = at(o, 'roomCount'), zip = String(at(loc, 'postalCode') || '');
      const sale = at(o, 'transaction') === 'vente';
      map.set(String(at(o, 'id')), {
        price: sale ? okPrice(+at(o, 'price')) : null, notSale: !sale, oldPrice: okPrice(+at(o, 'priceBefore')),
        surface: okSurface(+at(o, 'area')), land: +at(o, 'areaGround') || null, rooms: (Array.isArray(rooms) ? +a[rooms[0]] : 0) || null, bedrooms: +at(o, 'bedRoomCount') || null,
        type: V.type(at(o, 'type')), city: String(at(loc, 'city') || '').replace(/\s*\(.*$/, '') || null, zip: /^\d{5}$/.test(zip) ? zip : null,
        dpe: /^[A-G]$/.test(grade) ? grade : null, publishedAt: time(at(o, 'firstPublicationDate')), description: at(o, 'description'),
        seller: { professionnel: 'pro', particulier: 'particulier' }[at(o, 'origin')] || null,
        // Latitude et longitude sont ignorées : souvent le centre-ville, et contradictoires pour un même bien
      });
    }
    return map;
  };

  // Ces blocs pèsent jusqu'à 1 Mo : on ne les relit pas à chaque passage
  const cache = new WeakMap();
  const structured = (doc, siteId) => {
    const el = doc.getElementById({ leboncoin: '__NEXT_DATA__', figaro: '__NUXT_DATA__' }[siteId] || '');
    if (!el) return new Map();
    if (!cache.has(el)) cache.set(el, siteId === 'figaro' ? figaroAds(doc) : new Map([...lbcAds(doc)].map(([k, ad]) => [k, fromLbc(ad)])));
    return cache.get(el);
  };

  const fromJsonLd = (doc) => {
    const out = {};
    const set = (k, v) => { if (v != null && v !== '' && out[k] == null) out[k] = v; };
    for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) {
      walk(jsonOf(el), (o) => {
        const t = [].concat(o['@type'] || []).join(' ');
        if (/Offer/.test(t) || (o.price && o.priceCurrency)) set('price', okPrice(num(o.price ?? o.lowPrice)));
        if (/Product|RealEstateListing|Residence|House|Apartment|Accommodation|Place/.test(t)) {
          set('title', typeof o.name === 'string' ? o.name : null);
          set('description', typeof o.description === 'string' ? o.description : null);
          set('surface', okSurface(num(o.floorSize?.value)));
          const r = o.numberOfRooms?.value ?? o.numberOfRooms; set('rooms', r ? +r || null : null);
          if (/House/.test(t)) set('type', 'maison'); if (/Apartment/.test(t)) set('type', 'appartement');
          const im = [].concat(o.image || [])[0]; set('photo', typeof im === 'string' ? im : im?.url);
        }
        // L'adresse d'une agence n'est pas celle du bien
        if (/PostalAddress/.test(t) === false && o.address?.postalCode && !/Agent|Organization|Business/.test(t)) {
          set('zip', String(o.address.postalCode)); set('city', o.address.addressLocality);
        }
        set('publishedAt', time(o.datePosted));
      });
    }
    return out;
  };

  // Texte visible, un nœud par ligne ; `skip` écarte des sous-arbres
  V.textOf = (root, skip = () => false) => {
    const live = [], struck = [];
    const go = (n, s) => {
      if (n.nodeType === 3) { const t = n.nodeValue.replace(/\s*\n\s*/g, ' ').trim(); if (t) (s ? struck : live).push(t); return; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|VIGIE-CHIP|VIGIE-PANEL)$/i.test(n.nodeName) || skip(n)) return;
      const cls = typeof n.className === 'string' ? n.className : '';
      const st = s || /^(S|DEL|STRIKE)$/.test(n.nodeName) || /line-through|strike|old-?price|price-?before|prix-?barre/i.test(cls);
      for (const c of n.childNodes) go(c, st);
      if (n.nodeName === 'SUP' && /^2$/.test(live.at(-1)) && live.length > 1) { live.pop(); live.push(live.pop() + '²'); }
    };
    go(root, false);
    return { live: live.join('\n'), struck: struck.join('\n') };
  };

  V.readText = ({ live, struck = '' }, now) => {
    const all = V.prices(live);
    const price = all[0] ?? null;
    const old = V.prices(struck).find((p) => price && p > price && p < price * 2) ?? null;
    const { surface, land } = V.surfaces(live);
    return { price, oldPrice: old, surface, land, rooms: V.rooms(live), type: V.type(live), ...V.place(live), dpe: V.dpe(live), publishedAt: V.published(live, now) };
  };

  const merge = (...parts) => {
    const out = {};
    for (const p of parts) for (const k in p) if (out[k] == null && p[k] != null && p[k] !== '') out[k] = p[k];
    return out;
  };

  const heading = (box) => { const h = box.querySelector('h2,h3,h4'); return h && V.textOf(h).live.replace(/\s+/g, ' ').trim(); };

  const adLinks = (doc, base) => {
    const out = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      let id = null;
      try { id = V.identify(new URL(a.getAttribute('href'), base).href); } catch { /* lien invalide */ }
      if (id) out.push([a, id]);
    }
    return out;
  };

  // Cartes d'annonces : le plus grand bloc autour du lien qui ne parle que de cette annonce
  V.extractCards = (doc, url, { exceptKey, now } = {}) => {
    const links = adLinks(doc, url);
    const keyOf = new Map(links);
    const facts = structured(doc, V.siteOf(url)?.id); // retrouvées par identifiant : jamais périmées
    const cards = new Map();
    for (const [a, id] of links) {
      if (id.key === exceptKey || cards.has(id.key)) continue;
      let box = a;
      for (let up = a.parentElement, i = 0; up && up !== doc.body && i < 10; up = up.parentElement, i++) {
        if ([...up.querySelectorAll('a[href]')].some((x) => keyOf.has(x) && keyOf.get(x).key !== id.key)) break;
        if (/^(MAIN|BODY|HTML)$/.test(up.nodeName)) break;
        box = up;
      }
      const text = V.textOf(box);
      if (text.live.length > 4000) continue;
      const known = facts.get(id.id) || {};
      if (known.notSale) continue;
      const data = merge(known, V.readText(text, now));
      if (!data.price) continue;
      const title = data.title || a.getAttribute('title') || heading(box) || a.getAttribute('aria-label') || null;
      delete data.notSale;
      cards.set(id.key, { box, snap: { ...id, ...data, title: title && title.slice(0, 160), source: 'card' } });
    }
    return [...cards.values()];
  };

  // Page d'une annonce. trustScripts=false après une navigation interne : le JSON de la page est alors périmé.
  V.extractDetail = (doc, url, { any = false, trustScripts = true, now } = {}) => {
    const id = any ? V.identifyAny(url) : V.identify(url);
    if (!id) return null;
    const meta = (p) => doc.querySelector(`meta[property="${p}"],meta[name="${p}"]`)?.getAttribute('content') || '';
    const ad = structured(doc, id.site).get(id.id);
    if (ad?.notSale) return null;
    const ld = trustScripts ? fromJsonLd(doc) : {};
    const h1 = doc.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim() || '';
    const head = trustScripts ? V.readText({ live: [h1, meta('og:title'), doc.title, meta('og:description'), meta('description')].join('\n') }, now) : V.readText({ live: h1 + '\n' + doc.title }, now);
    // On écarte les « annonces similaires » et le pied de page du texte lu
    const others = new Set(V.extractCards(doc, url, { exceptKey: id.key }).map((c) => c.box));
    const body = V.readText(V.textOf(doc.querySelector('main') || doc.body, (n) => others.has(n) || /^(FOOTER|NAV|ASIDE)$/.test(n.nodeName)), now);
    // Le prix affiché prime sur les balises meta, parfois en retard d'une baisse
    const data = merge(ad || {}, ld, { price: body.price, oldPrice: body.oldPrice, publishedAt: body.publishedAt, dpe: body.dpe }, head, body);
    if (!data.price) return null;
    if (data.oldPrice && data.oldPrice <= data.price) data.oldPrice = null;
    delete data.notSale;
    return { ...id, ...data, title: (data.title || h1 || meta('og:title') || doc.title || '').slice(0, 160), description: (data.description || '').slice(0, 4000) || null, photo: data.photo || (trustScripts && meta('og:image')) || null, source: 'detail' };
  };

  V.isGone = (doc) => /annonce\s+(?:n['’]est plus|n['’]existe plus|a [ée]t[ée] (?:supprim|d[ée]sactiv)|d[ée]sactiv[ée]e|introuvable|expir[ée]e|indisponible)|page (?:demand[ée]e )?n['’]existe plus|bien n['’]est plus (?:disponible|en vente)|cette annonce est (?:d[ée]sactiv|expir)/i.test((doc.querySelector('main') || doc.body)?.textContent?.slice(0, 20000) || '');
})();
