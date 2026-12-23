// Sur les portails : lit les annonces affichées, puis montre ce que l'on en sait.
(() => {
  if (globalThis.__vigie) return;
  globalThis.__vigie = true;
  const V = globalThis.Vigie;
  const send = async (msg) => { try { const r = await chrome.runtime.sendMessage(msg); if (r?.error) throw new Error(r.error); return r?.ok ?? null; } catch (e) { console.debug('Vigie Immo', e); return null; } };
  const put = (n, ...kids) => n.append(...kids.filter((k) => k != null && k !== false));
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); put(n, ...kids); return n; };

  const loadedOn = location.href;
  const sent = new Map(); // clé -> signature déjà enregistrée
  const sig = (s) => [s.price, s.surface, s.rooms, s.zip, s.source, s.dpe, (s.description || '').length].join('|');
  let panel = null, current = null;

  async function scan() {
    const id = V.identify(location.href);
    const trustScripts = location.href === loadedOn;
    if (id?.key !== current) { panel?.remove(); panel = null; current = id?.key ?? null; }

    if (id) {
      const snap = V.extractDetail(document, location.href, { trustScripts });
      if (snap && sent.get(id.key) !== sig(snap)) {
        sent.set(id.key, sig(snap));
        await send({ do: 'observe', snaps: [snap] });
        // D'abord l'historique, tout de suite ; les ventes signées suivent quand elles arrivent
        const d = await send({ do: 'detail', key: id.key });
        if (d && current === id.key) showPanel({ ...d, reason: 'Recherche des ventes signées…' });
        send({ do: 'detail', key: id.key, market: true }).then((m) => { if (m && current === id.key) showPanel(m); });
      } else if (!snap && V.isGone(document)) await send({ do: 'gone', key: id.key });
    }

    const cards = V.extractCards(document, location.href, { exceptKey: id?.key });
    const fresh = cards.filter((c) => sent.get(c.snap.key) !== sig(c.snap) || !c.box.querySelector('vigie-chip'));
    if (!fresh.length) return;
    for (const c of fresh) sent.set(c.snap.key, sig(c.snap));
    const known = new Map((await send({ do: 'observe', snaps: fresh.map((c) => c.snap) }) || []).map((x) => [x.key, x]));
    for (const c of fresh) if (known.has(c.snap.key)) chip(c.box, known.get(c.snap.key));
  }

  const CSS = `
    :host{all:initial}*{box-sizing:border-box;font-family:Manrope,system-ui,sans-serif}
    .chip{display:inline-flex;gap:8px;align-items:center;background:#101418;color:#fff;font-size:13px;font-weight:600;line-height:1;padding:7px 10px;border-radius:6px;margin:6px 0;white-space:nowrap}
    .chip b{background:#ffd84a;color:#101418;padding:3px 6px;border-radius:3px;margin:-3px 0}
    .box{position:fixed;right:16px;bottom:16px;z-index:2147483000;width:320px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);overflow:auto;background:#fff;color:#101418;border-radius:12px;box-shadow:0 12px 40px #10141840;font-size:14px;line-height:1.45}
    header{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;font-weight:700}
    .key{background:#ffd84a;padding:14px 16px}.key strong{display:block;font-size:26px;line-height:1.1;letter-spacing:-.02em}
    dl{display:grid;grid-template-columns:1fr auto;gap:8px 12px;margin:0;padding:14px 16px}dt{color:#4d5761}dd{margin:0;text-align:right;font-weight:700}
    ul{margin:0;padding:0 16px 12px 32px}p{margin:0;padding:0 16px 12px;color:#4d5761}
    footer{display:flex;gap:8px;padding:0 16px 16px}button{font:600 14px Manrope,system-ui,sans-serif;border:0;border-radius:8px;padding:11px 12px;cursor:pointer;background:#101418;color:#fff;flex:1}
    button.alt{background:#e9ecef;color:#101418}header button{flex:none;padding:6px 10px}button:focus-visible{outline:3px solid #2b6cff;outline-offset:2px}
    .good{color:#0a6b4d}.bad{color:#b3261e}.min>:not(header){display:none}`;
  const shadow = (tag) => { const h = document.createElement(tag); const s = h.attachShadow({ mode: 'open' }); s.append(el('style', { textContent: CSS })); return [h, s]; };

  const age = (i) => (i.realDays ? `${i.published || i.realDays > i.days ? '' : '≥ '}${i.realDays} j` : i.published ? 'nouveau' : '1re visite');

  // Vignette sur les listes : seulement si elle apprend quelque chose
  function chip(box, { insight: i }) {
    box.querySelector(':scope vigie-chip')?.remove();
    const [host, s] = shadow('vigie-chip');
    s.append(el('span', { className: 'chip', title: 'Vigie Immo' },
      i.change < 0 && el('b', { textContent: '−' + V.eur(-i.change) }),
      el('span', { textContent: age(i) }),
      i.previous.length > 0 && el('span', { textContent: 'repostée' }),
      i.cheaper && el('span', { textContent: `moins cher sur ${i.cheaper.siteName}` })));
    box.append(host);
  }

  function showPanel({ listing, insight: i, market, reason }) {
    panel?.remove();
    const [host, s] = shadow('vigie-panel');
    const root = el('section', { className: 'box', ariaLabel: 'Vigie Immo' });
    try { if (localStorage.getItem('vigie-min') === '1') root.classList.add('min'); } catch { /* stockage refusé */ }
    const rows = (...xs) => xs.filter(Boolean).flatMap(([k, v, c]) => [el('dt', { textContent: k }), el('dd', { textContent: v, className: c || '' })]);
    const star = el('button', { textContent: listing.fav ? 'Suivi ✓' : 'Suivre' });
    star.onclick = async () => { listing.fav = !listing.fav; await send({ do: 'fav', key: listing.key, on: listing.fav }); star.textContent = listing.fav ? 'Suivi ✓' : 'Suivre'; };
    const fold = el('button', { className: 'alt', textContent: root.classList.contains('min') ? 'Ouvrir' : 'Réduire' });
    fold.onclick = () => { const m = root.classList.toggle('min'); fold.textContent = m ? 'Ouvrir' : 'Réduire'; try { localStorage.setItem('vigie-min', m ? '1' : '0'); } catch { /* idem */ } };
    put(root,
      el('header', {}, 'Vigie Immo', fold),
      el('div', { className: 'key' }, el('strong', { textContent: i.change < 0 ? `−${V.eur(-i.change)}` : i.change > 0 ? `+${V.eur(i.change)}` : 'Prix inchangé' }), i.change ? `${V.pct(i.changePct)} depuis ${V.eur(i.startPrice)}` : 'depuis la première observation'),
      el('dl', {}, ...rows(
        ['En vente depuis', i.published || i.realDays > i.days ? age(i) : i.realDays < 1 ? 'date inconnue' : `au moins ${i.realDays} j`],
        i.ppm && ['Prix demandé', `${V.eur(i.ppm)}/m²`],
        market && ['Ventes signées (médiane)', `${V.eur(market.med)}/m²`],
        i.gap != null && ['Écart au marché', V.pct(i.gap), i.gap > 0.05 ? 'bad' : i.gap < -0.05 ? 'good' : ''],
        ['Levier de négociation', `${i.level} (${i.score}/100)`])),
      reason && el('p', { textContent: reason }),
      i.previous.length > 0 && el('p', { textContent: `Probablement repostée : déjà vue à ${V.eur(i.previous[0].prices[0].p)}.` }),
      i.cheaper && el('p', { textContent: `Probablement le même bien à ${V.eur(i.cheaper.price)} sur ${i.cheaper.siteName}.` }),
      el('footer', {}, star, el('button', { className: 'alt', textContent: 'Voir le détail', onclick: () => send({ do: 'open', key: listing.key }) })));
    s.append(root);
    document.body.append((panel = host));
  }

  // Les portails chargent leurs pages par morceaux : on relit après chaque accalmie
  let timer, busy = false, again = false;
  const plan = () => { clearTimeout(timer); timer = setTimeout(run, 700); };
  async function run() {
    if (busy) { again = true; return; }
    busy = true;
    try { await scan(); } catch (e) { console.debug('Vigie Immo', e); }
    busy = false;
    if (again) { again = false; plan(); }
  }
  new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => !/^VIGIE-/.test(n.nodeName)) || m.type === 'characterData')) plan(); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  let href = location.href;
  setInterval(() => { if (location.href !== href) { href = location.href; plan(); } }, 800);
  run();
})();
