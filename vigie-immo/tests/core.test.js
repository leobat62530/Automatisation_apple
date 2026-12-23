const test = require('node:test'), assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const V = require('./load.js');
const DAY = 864e5, T0 = Date.UTC(2026, 0, 10);
const dom = (html) => new JSDOM(html).window.document;
const snap = (o = {}) => ({ key: 'leboncoin:1', id: '1', site: 'leboncoin', siteName: 'leboncoin', url: 'https://www.leboncoin.fr/ad/ventes_immobilieres/1', price: 200000, surface: 100, rooms: 4, type: 'maison', city: 'Arras', zip: '62000', source: 'detail', ...o });

test('reconnaît les annonces de chaque portail, et seulement les ventes', () => {
  const ok = {
    'https://www.leboncoin.fr/ad/ventes_immobilieres/2345678901?x=1': 'leboncoin:2345678901',
    'https://www.seloger.com/annonces/achat/maison/arras-62/centre/212345678.htm?p=1': 'seloger:212345678',
    'https://www.bienici.com/annonce/vente/arras/maison/5pieces/ag590001-3456?q=a': 'bienici:ag590001-3456',
    'https://www.pap.fr/annonces/maison-arras-62000-r439200123': 'pap:439200123',
    'https://immobilier.lefigaro.fr/annonces/annonce-71234567.html': 'figaro:71234567',
  };
  for (const [u, k] of Object.entries(ok)) assert.equal(V.identify(u)?.key, k, u);
  for (const u of ['https://www.leboncoin.fr/ad/locations/2345678901', 'https://www.leboncoin.fr/recherche?category=9', 'https://faux-leboncoin.fr/ad/ventes_immobilieres/1', 'pas une url']) assert.equal(V.identify(u), null, u);
  assert.equal(V.identifyAny('https://www.agence.fr/bien?id=3&utm_source=x#a').key, 'web:agence.fr/bien?id=3');
});

test('lit les prix sans confondre €/m², loyers et codes postaux', () => {
  assert.deepEqual(V.prices('249\u202f000 €\n2\u00a0450 €/m²'), [249000]);
  assert.deepEqual(V.prices('12 500 € / m²'), []);
  assert.deepEqual(V.prices('Arras 62000\n185 000 €'), [185000]);
  assert.deepEqual(V.prices('Prix : 1.250.000 €'), [1250000]);
  assert.deepEqual(V.prices('950 € par mois'), []);
  assert.deepEqual(V.prices('249 000\n€'), [249000]);
});

test('sépare surface habitable et terrain', () => {
  assert.deepEqual(V.surfaces('Terrain 1 200 m²\nMaison 5 pièces 118,5 m²'), { surface: 118.5, land: 1200 });
  assert.deepEqual(V.surfaces('T3 67 m² avec balcon de 8 m²'), { surface: 67, land: null });
  assert.deepEqual(V.surfaces('100 m² sur 500 m² de terrain'), { surface: 100, land: 500 });
});

test('lit ville, pièces, type, date et DPE', () => {
  assert.deepEqual(V.place('Maison à Saint-Omer (62500)'), { city: 'Saint-Omer', zip: '62500' });
  assert.deepEqual(V.place('62000 Arras'), { city: 'Arras', zip: '62000' });
  assert.equal(V.rooms('Maison 5 pièces'), 5); assert.equal(V.rooms('Appartement T3'), 3);
  assert.equal(V.type('Beau studio'), 'appartement'); assert.equal(V.type('Terrain à bâtir'), 'autre');
  assert.equal(new Date(V.published('Publiée le 3 mars 2026', Date.UTC(2026, 5, 1))).getMonth(), 2);
  assert.equal(V.published('il y a 3 jours'), null);
  assert.equal(V.dpe('Classe énergie : D'), 'D'); assert.equal(V.dpe('DPE en cours'), null);
});

test('fiche leboncoin : données structurées, ancien prix compris', () => {
  const ad = { list_id: 55, subject: 'Maison brique', category_id: '9', body: 'x', price: [238000], first_publication_date: '2026-01-02 10:00:00', attributes: [{ key: 'real_estate_type', value: '1' }, { key: 'square', value: '118' }, { key: 'rooms', value: '5' }, { key: 'energy_rate', value: 'f' }, { key: 'old_price', value: '249000' }], location: { city: 'Arras', zipcode: '62000' }, owner: { type: 'pro', name: 'Agence' } };
  const d = dom(`<h1>Maison brique</h1><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { ad } } })}</script>`);
  const s = V.extractDetail(d, 'https://www.leboncoin.fr/ad/ventes_immobilieres/55');
  assert.deepEqual([s.price, s.oldPrice, s.surface, s.rooms, s.type, s.zip, s.dpe, s.seller], [238000, 249000, 118, 5, 'maison', '62000', 'F', 'pro']);
  assert.equal(JSON.stringify(s).includes('Agence'), false, 'le nom du vendeur ne doit pas être gardé');
  // Navigation interne : le JSON parle encore de l'annonce 55, il ne doit pas servir pour la 56
  assert.equal(V.extractDetail(d, 'https://www.leboncoin.fr/ad/ventes_immobilieres/56', { trustScripts: false }), null);
});

test('fiche sans données structurées : ignore les annonces similaires', () => {
  const d = dom(`<main><h1>Appartement T3 à Arras (62000)</h1><p>174 500 €</p><p>67 m²</p><section><div><a href="/annonce/vente/arras/appartement/2pieces/zz9">Similaire</a><b>99 000 €</b> 40 m²</div></section></main>`);
  const s = V.extractDetail(d, 'https://www.bienici.com/annonce/vente/arras/appartement/3pieces/aa1');
  assert.deepEqual([s.key, s.price, s.surface, s.rooms, s.city], ['bienici:aa1', 174500, 67, 3, 'Arras']);
});

test('liste de résultats : une carte par annonce, prix barré compris', () => {
  const card = (id, p, old = '') => `<article><a href="https://www.seloger.com/annonces/achat/maison/arras-62/${id}.htm"><h2>Maison</h2></a><div><span>${p}</span>${old && `<del>${old}</del>`}</div><p>5 pièces · 118 m²</p><p>Arras (62000)</p><a href="/annonces/achat/maison/arras-62/${id}.htm">Voir</a></article>`;
  const c = V.extractCards(dom(`<main><div>${card(1111111, '240 000 €', '255 000 €')}${card(2222222, '199 000 €')}</div></main>`), 'https://www.seloger.com/list.htm');
  assert.deepEqual(c.map((x) => [x.snap.id, x.snap.price, x.snap.oldPrice ?? null, x.snap.surface, x.snap.zip]), [['1111111', 240000, 255000, 118, '62000'], ['2222222', 199000, null, 118, '62000']]);
});

test('historique : baisses, modifications discrètes, erreurs de lecture', () => {
  let r = V.observe(null, snap({ land: 500 }), T0);
  r = V.observe(r.listing, snap({ land: 500 }), T0 + DAY); assert.equal(r.listing.prices.length, 1);
  r = V.observe(r.listing, snap({ price: 190000, land: 380 }), T0 + 9 * DAY);
  assert.deepEqual(r.events.map((e) => e.kind), ['drop', 'change']);
  assert.deepEqual(r.listing.changes[0], { t: T0 + 9 * DAY, field: 'land', from: 500, to: 380 });
  r = V.observe(r.listing, snap({ price: 19000, source: 'card' }), T0 + 10 * DAY); assert.equal(r.listing.price, 190000);
  const gone = V.markOffline(r.listing, T0 + 20 * DAY);
  assert.equal(V.insight(gone, [gone], null, T0 + 99 * DAY).days, 20);
  assert.equal(V.observe(gone, snap({ price: 190000 }), T0 + 30 * DAY).listing.status, 'online');
});

test('annonce repostée : vraie ancienneté et vrai prix de départ', () => {
  const old = V.markOffline(V.observe(null, snap({ price: 220000, land: 500 }), T0).listing, T0 + 50 * DAY);
  const neu = V.observe(null, snap({ key: 'leboncoin:2', id: '2', price: 209000, land: 500 }), T0 + 60 * DAY).listing;
  const g = V.group([old, neu]).get('leboncoin:2'); assert.equal(g.length, 2);
  const i = V.insight(neu, g, null, T0 + 100 * DAY);
  assert.deepEqual([i.days, i.realDays, i.startPrice, i.change, i.previous.length], [40, 100, 220000, -11000, 1]);
  assert.equal(i.drops.length, 1, 'reposter moins cher est une baisse');
  assert.equal(V.group([{ ...old, notSame: ['leboncoin:2'] }, neu]).get('leboncoin:2').length, 1);
  // Même surface et prix voisin ne suffisent pas à conclure
  assert.equal(V.group([{ ...old, land: null }, { ...neu, land: null }]).get('leboncoin:2').length, 1);
});

test('même bien sur deux portails, mais pas deux biens voisins', () => {
  const a = V.observe(null, snap({ land: 240, dpe: 'F' }), T0).listing;
  const b = V.observe(null, snap({ key: 'seloger:9', site: 'seloger', siteName: 'SeLoger', price: 196000, land: 240, dpe: 'F' }), T0).listing;
  assert.equal(V.insight(a, V.group([a, b]).get(a.key), null, T0).cheaper.key, 'seloger:9');
  const c = V.observe(null, snap({ key: 'seloger:8', site: 'seloger', price: 214000, land: 700 }), T0).listing;
  assert.equal(V.group([a, c]).get(a.key).length, 1);
});

// Même encodage que la page réelle : un tableau plat, chaque valeur désignée par son indice
const nuxt = (...ads) => { const a = []; const put = (v) => { const i = a.push(null) - 1; a[i] = v && typeof v === 'object' ? (Array.isArray(v) ? v.map(put) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, put(x)]))) : v; return i; }; put(ads); return `<script type="application/json" id="__NUXT_DATA__">${JSON.stringify(a)}</script>`; };
const fig = (id, o = {}) => ({ id, transaction: 'vente', type: 'maison', price: 255000, area: 143, areaGround: 274, roomCount: [5], dpe: { energyCategory: 'D' }, client: { name: 'Agence Untel' }, location: { city: 'Arras (62)', postalCode: '62000', latitude: 50.29, longitude: 2.78 }, firstPublicationDate: '2026-12-07T12:53:24', origin: 'professionnel', ...o });
const figCard = (id, p, old = '') => `<article><a href="/annonces/annonce-${id}.html"><span>${p} €</span>${old && `<span class="price-before">${old} €</span>`}<h2><p>Maison</p><ul><li>5 pièces</li><li>143 m²</li></ul><span>Arras (62)</span></h2></a></article>`;
const FIG = 'https://immobilier.lefigaro.fr/annonces/';

test('Figaro : données de la page, prix d’avant baisse, locations écartées', () => {
  const d = dom(`<div>${figCard(1, '255 000')}${figCard(2, '255 000', '275 000')}${figCard(3, '12 000')}</div>${nuxt(fig('1'), fig('2', { priceBefore: 275000, firstPublicationDate: '2026-09-29T10:00:00' }), fig('3', { transaction: 'location', price: 12000 }))}`);
  const c = V.extractCards(d, FIG + 'immobilier-vente-maison-arras+62000.html').map((x) => x.snap);
  assert.deepEqual(c.map((s) => [s.id, s.price, s.oldPrice ?? null, s.surface, s.land, s.rooms, s.dpe, s.city, s.zip]), [['1', 255000, null, 143, 274, 5, 'D', 'Arras', '62000'], ['2', 255000, 275000, 143, 274, 5, 'D', 'Arras', '62000']]);
  assert.equal(c[0].title, 'Maison 5 pièces 143 m² Arras (62)');
  assert.equal(JSON.stringify(c).includes('Untel'), false); assert.equal('lat' in c[0] || 'notSale' in c[0], false);
  // La même maison chez deux agences : la plus ancienne révèle la vraie durée et la baisse
  const now = Date.UTC(2026, 11, 23), ls = c.map((s) => V.observe(null, s, now).listing), i = V.insight(ls[0], V.group(ls).get('figaro:1'), null, now);
  assert.deepEqual([i.days, i.realDays, i.startPrice, i.change, i.drops.length, i.twins.length], [15, 84, 275000, -20000, 1, 1]);
});

test('Figaro sans données de page : département lu, prix barré et annonce retirée reconnus', () => {
  const [c] = V.extractCards(dom(`<div>${figCard(1, '378 000', '399 000')}</div>`), FIG + 'x.html');
  assert.deepEqual([c.snap.price, c.snap.oldPrice, c.snap.city, c.snap.zip ?? null, c.snap.dept], [378000, 399000, 'Arras', null, '62']);
  assert.deepEqual(V.place('Paris 11ème (75)'), { city: 'Paris 11ème', zip: '75011', dept: '75' });
  assert.equal(V.isGone(dom("<p>La page demandée n'existe plus.</p>")), true);
});

test('petites surfaces : ni 14 et 15 m², ni deux studios aux textes différents', () => {
  const mots = (p) => Array.from({ length: 20 }, (_, i) => p + 'mot' + i).join(' '), s = (k, o) => V.observe(null, snap({ key: 'figaro:' + k, site: 'figaro', type: 'appartement', rooms: 1, dpe: 'D', ...o }), T0).listing;
  const size = (a, b) => V.group([a, b]).get(a.key).length;
  assert.equal(size(s(1, { surface: 14, price: 100000, description: mots('a') }), s(2, { surface: 15, price: 105000, description: mots('a') })), 1);
  assert.equal(size(s(1, { surface: 27, price: 139500, description: mots('a') }), s(2, { surface: 27, price: 137000, description: mots('b') })), 1);
  const a = s(1, { surface: 27, price: 139500, publishedAt: T0 - 2 * DAY, description: mots('a') }), b = s(2, { surface: 27, price: 139500, publishedAt: T0 - DAY / 2, description: mots('a') });
  assert.equal(size(a, b), 2);
  const i = V.insight(b, [a, b], null, T0); // les deux sont en ligne en même temps : doublon, pas repost
  assert.deepEqual([i.previous.length, i.twins.length], [0, 1]);
});

const HEAD = 'id_mutation,date_mutation,numero_disposition,nature_mutation,valeur_fonciere,adresse_numero,adresse_nom_voie,adresse_code_voie,id_parcelle,lot1_numero,type_local,surface_reelle_bati,nombre_pieces_principales,nature_culture,surface_terrain,longitude,latitude';
test('DVF : une vente en plusieurs lignes compte une fois, les ventes groupées sont écartées', () => {
  const s = V.parseDvf([HEAD,
    '1,2025-03-01,1,Vente,200000,5,RUE A,1,P1,,Maison,100,4,sols,200,2.7,50.3', '1,2025-03-01,1,Vente,200000,5,RUE A,1,P1,,Maison,100,4,jardins,300,2.7,50.3',
    '1,2025-03-01,1,Vente,200000,5,RUE A,1,P1,,Dépendance,,0,sols,200,2.7,50.3',
    '2,2025-03-01,1,Vente,500000,7,RUE A,1,P2,1,Appartement,50,2,,,2.7,50.3', '2,2025-03-01,1,Vente,500000,7,RUE A,1,P2,2,Appartement,60,3,,,2.7,50.3',
    '3,2025-03-01,1,Echange,200000,5,RUE A,1,P3,,Maison,100,4,sols,200,2.7,50.3', '4,2025-03-01,1,Vente,1,5,RUE A,1,P4,,Maison,100,4,sols,200,2.7,50.3'].join('\n'));
  assert.equal(s.length, 1); assert.deepEqual([s[0].p, s[0].s, s[0].land], [200000, 100, 500]);
});

test('marché : médiane, priorité au quartier, élargissement et refus honnête', () => {
  const mk = (n, ppm, lat) => Array.from({ length: n }, (_, k) => ({ t: T0 - k * DAY, p: (ppm + k) * 100, s: 100, type: 'maison', lat, lon: 2.7 }));
  const sales = [...mk(11, 3000, 50.3), ...mk(40, 2000, 50.4)], t = { type: 'maison', surface: 100 };
  assert.equal(V.market(sales, { ...t, lat: 50.3, lon: 2.7 }).med, 3005);
  assert.equal(V.market(sales, t).n, 51);
  assert.equal(V.market(mk(4, 2000, 50), t), null);
  assert.equal(V.market(sales, { ...t, type: 'autre' }), null);
  assert.deepEqual(['75001', '75116', '69009', '13016', '62000'].map(V.arrondissement), ['75101', '75116', '69389', '13216', null]);
  assert.match(V.dvfUrl('97105', 2025), /\/971\/97105\.csv$/);
});

test('import : deux historiques fusionnent sans perte', () => {
  const a = V.observe(null, snap(), T0).listing, b = V.observe(null, snap({ price: 190000 }), T0 + 5 * DAY).listing;
  const m = V.mergeListing({ ...a, fav: true }, b);
  assert.deepEqual([m.prices.map((p) => p.p), m.price, m.fav, m.firstSeen], [[200000, 190000], 190000, true, T0]);
});
