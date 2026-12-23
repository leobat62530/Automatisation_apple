// Installe l'extension dans un vrai Chromium et rejoue une histoire sur de faux portails.
// Usage : node tests/e2e.js [dossier des captures]
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { chromium } = require('playwright'), assert = require('node:assert/strict'), path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const ext = path.resolve(__dirname, '..'), out = process.argv[2];

const sold = ['id_mutation,date_mutation,nature_mutation,valeur_fonciere,adresse_numero,adresse_nom_voie,id_parcelle,type_local,surface_reelle_bati,nombre_pieces_principales,surface_terrain,longitude,latitude',
  ...Array.from({ length: 30 }, (_, i) => `m${i},2025-0${1 + (i % 9)}-10,Vente,${200000 + i * 1000},${i + 1},RUE TEST,P${i},Maison,${100 + (i % 20)},5,250,2.77,50.29`)].join('\n');
let price = 249000, gone = false, cuts = 1;
const lbc = () => gone ? "<main><h1>Cette annonce n'est plus disponible</h1></main>" : `<main><h1>Maison brique Arras</h1><p>${price.toLocaleString('fr-FR')} €</p></main><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { ad: { list_id: 111, subject: 'Maison brique Arras', category_id: '9', body: 'Belle maison', price: [price], first_publication_date: new Date(Date.now() - 95 * 864e5).toISOString(), attributes: [{ key: 'real_estate_type', value: '1' }, { key: 'square', value: '110' }, { key: 'rooms', value: '5' }], location: { city: 'Arras', zipcode: '62000' } } } } })}</script>`;
const seloger = `<main>${[[1234567, 239000, 110, 5], [7654321, 180000, 82, 4]].map(([id, p, s, r]) => `<article style="border:1px solid #ccc;padding:12px;margin:12px"><a href="/annonces/achat/maison/arras-62/${id}.htm"><h2>Maison</h2></a><b>${p.toLocaleString('fr-FR')} €</b><p>${r} pièces · ${s} m²</p><p>Arras (62000)</p></article>`).join('')}</main>`;

(async () => {
  // Proxy mort : tout ce qui n'est pas simulé échoue au lieu de partir sur le réseau
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vigie-'));
  const ctx = await chromium.launchPersistentContext(dir, { channel: 'chromium', headless: true, proxy: { server: 'http://127.0.0.1:9' }, viewport: { width: 1280, height: 860 }, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  const errors = [];
  ctx.on('page', (p) => { p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || /Vigie Immo/.test(m.text())) errors.push(m.text()); }); });
  const html = (body) => ({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><title>Portail</title><body style="font-family:sans-serif">${body}` });
  await ctx.route(/^https?:/, (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'geo.api.gouv.fr' && cuts-- > 0) return r.abort(); // une coupure, comme en vrai
    if (u.hostname === 'geo.api.gouv.fr') return r.fulfill({ json: [{ nom: 'Arras', code: '62041' }, { nom: 'Achicourt', code: '62004' }] });
    if (u.hostname === 'files.data.gouv.fr') return /\/2025\/.*62041\.csv$/.test(u.pathname) ? r.fulfill({ body: sold }) : r.fulfill({ status: 404, body: '' });
    if (u.hostname === 'www.leboncoin.fr') return r.fulfill(html(lbc()));
    if (u.hostname === 'www.seloger.com') return r.fulfill(html(seloger));
    if (u.hostname === 'agence.example') return r.fulfill(html('<h1>Appartement T3 à Arras (62000)</h1><p>150 000 €</p><p>65 m²</p>'));
    return r.abort();
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const base = `chrome-extension://${new URL(sw.url()).host}/src/`;
  const page = await ctx.newPage();

  await page.goto('https://www.leboncoin.fr/ad/ventes_immobilieres/111');
  const panel = page.locator('vigie-panel .box');
  await panel.waitFor(); await panel.getByText('Écart au marché').waitFor();
  assert.match(await panel.innerText(), /Prix inchangé[\s\S]*95 j[\s\S]*médiane[\s\S]*Écart au marché/);
  await panel.getByRole('button', { name: 'Suivre' }).click();

  price = 238000;
  await page.reload(); await panel.waitFor();
  assert.match(await panel.innerText(), /−11\s000\s€[\s\S]*Suivi ✓/);
  assert.doesNotMatch(await panel.innerText(), /null|false|undefined|NaN/);
  if (out) await page.screenshot({ path: path.join(out, 'panneau.png') });

  await page.goto('https://www.seloger.com/list.htm');
  await page.locator('vigie-chip').nth(1).waitFor();
  assert.equal(await page.locator('vigie-chip').count(), 2);
  if (out) await page.screenshot({ path: path.join(out, 'liste.png') });

  // L'annonce est retirée
  gone = true;
  await page.goto('https://www.leboncoin.fr/ad/ventes_immobilieres/111'); await page.waitForTimeout(1200);

  const app = await ctx.newPage();
  await app.goto(base + 'app.html');
  await app.locator('#list li').first().waitFor();
  assert.equal(await app.locator('#list li').count(), 2, 'leboncoin et SeLoger réunis en un seul bien');
  await app.locator('#list button', { hasText: '110 m²' }).click();
  await app.locator('#detail table').first().waitFor();
  const d = await app.locator('#detail').innerText();
  assert.match(d, /239\s000\s€/); assert.match(d, /Annonce disparue/); assert.match(d, /Baisse de 11\s000\s€/); assert.match(d, /Rue Test|RUE TEST/); assert.match(d, /30 ventes/); assert.doesNotMatch(d, /null|undefined|NaN/);
  await app.fill('#d-note', 'À visiter <b>samedi</b>'); await app.locator('#d-note').blur(); await app.waitForTimeout(300);
  await app.reload(); await app.locator('#list button', { hasText: '110 m²' }).click();
  assert.equal(await app.inputValue('#d-note'), 'À visiter <b>samedi</b>');

  // Recherche enregistrée, puis tournée : de vrais onglets s'ouvrent
  await app.goto(base + 'app.html#tournee');
  await app.fill('#s-name', 'Arras'); await app.fill('#s-url', 'https://www.seloger.com/list.htm'); await app.click('#add button');
  await sw.evaluate(() => { const real = chrome.tabs.create; globalThis.opened = []; chrome.tabs.create = (o) => { globalThis.opened.push(o); return real.call(chrome.tabs, { url: 'about:blank', active: false }); }; });
  await app.click('#run'); await app.waitForTimeout(500);
  assert.deepEqual(await sw.evaluate(() => globalThis.opened), [{ url: 'https://www.seloger.com/list.htm', active: false }]);

  // Sauvegarde : export puis import
  const [dl] = await Promise.all([app.waitForEvent('download'), app.click('#export')]);
  const file = path.join(dir, 'sauvegarde.json'); await dl.saveAs(file);
  assert.equal(JSON.parse(fs.readFileSync(file)).listings.length, 3);
  await app.setInputFiles('#import', file); await app.locator('#toast', { hasText: '3 annonces' }).waitFor();

  await app.goto(base + 'app.html#marche'); await app.locator('.city').first().waitFor();
  assert.match(await app.locator('.city').first().innerText(), /Arras[\s\S]*Demandé[\s\S]*Signé/);
  assert.deepEqual(errors, []);
  await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('E2E : tout passe');
})().catch((e) => { console.error(e); process.exit(1); });
