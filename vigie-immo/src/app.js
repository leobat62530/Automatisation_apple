(() => {
  const V = globalThis.Vigie, $ = (id) => document.getElementById(id), DAY = 864e5, demo = V.demo;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const link = (u) => (/^https?:\/\//.test(u || '') ? esc(u) : '#');
  const day = (t, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(t).toLocaleDateString('fr-FR', o);
  const dec = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const number = (s) => { const n = Number(String(s).replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.')); return n > 0 ? n : null; };
  const mem = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage refusé */ } } };

  let listings = [], groups = new Map(), homes = [], searches = [], since = 0, open = null, shown = 60, toastTimer;
  const markets = new Map(); // clé -> { market } | { reason }

  const toast = (t) => { $('toast').textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => ($('toast').textContent = ''), 4000); };
  async function send(m) {
    const r = demo ? { ok: await demo.send(m) } : await chrome.runtime.sendMessage(m);
    const err = r?.error || r?.ok?.error;
    if (err) throw new Error(err);
    return r?.ok;
  }
  const act = async (m, done) => { try { const r = await send(m); if (done) toast(done); return r ?? true; } catch (e) { toast(e.message); return null; } };

  // Un bien = toutes ses annonces ; on affiche la moins chère encore en ligne
  async function load() {
    listings = await (demo ? demo.all() : V.store.all());
    searches = (await (demo ? demo.searches() : V.store.meta('searches'))) || [];
    groups = V.group(listings);
    build();
  }
  function build() {
    const done = new Set();
    homes = [];
    for (const l of listings) {
      if (done.has(l.key)) continue;
      const g = groups.get(l.key);
      g.forEach((x) => done.add(x.key));
      const best = [...g].sort((a, b) => (a.status === 'offline') - (b.status === 'offline') || a.price - b.price || b.lastSeen - a.lastSeen)[0];
      const m = markets.get(best.key);
      homes.push({ key: best.key, raw: best, l: V.eff(best), g, fav: g.some((x) => x.fav), sites: [...new Set(g.filter((x) => x.status !== 'offline' || best.status === 'offline').map((x) => x.siteName))], i: V.insight(best, g, m?.market || null), m });
    }
  }
  const name = (l) => [l.type && l.type !== 'autre' ? cap(l.type) : 'Bien', l.surface && `${dec(l.surface)} m²`, l.rooms && `${l.rooms} p.`].filter(Boolean).join(', ');
  const place = (l) => [l.city, l.zip].filter(Boolean).join(' ') || 'Ville inconnue';
  const age = (i) => (i.realDays < 1 ? (i.published ? 'nouveau' : 'vu ce jour') : `${i.published || i.realDays > i.days ? '' : 'au moins '}${i.realDays} j`);
  const homeOf = (key) => homes.find((h) => h.g.some((x) => x.key === key));

  const spark = (l) => {
    const ps = l.prices, t0 = ps[0].t, t1 = Math.max(Date.now(), t0 + 1), lo = Math.min(...ps.map((p) => p.p)), hi = Math.max(...ps.map((p) => p.p));
    const x = (t) => ((t - t0) / (t1 - t0)) * 100, y = (p) => (hi === lo ? 17 : 3 + (1 - (p - lo) / (hi - lo)) * 28);
    return `<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${y(ps[0].p)}${ps.slice(1).map((p) => `H${x(p.t)}V${y(p.p)}`).join('')}H100"/></svg>`;
  };

  // --- Nouveautés -----------------------------------------------------------
  function news() {
    const feed = homes.filter((h) => h.raw.status !== 'offline' && h.i.lastDrop && !h.i.lastDrop.undated && h.i.lastDrop.t >= since).sort((a, b) => b.i.lastDrop.t - a.i.lastDrop.t);
    if (!listings.length) {
      $('news').innerHTML = `<div class="slab"><h1>Ta base est vide pour l'instant</h1><p>Ouvre une recherche sur leboncoin, SeLoger ou Bien'ici : chaque annonce affichée sera enregistrée ici.</p></div><ul class="feed"><li><p>L'historique démarre à la première visite. Plus tu passes, plus il devient parlant.</p></li></ul>`;
      return;
    }
    const n = feed.length;
    $('news').innerHTML = `<div class="slab"><strong>${n}</strong><h1>${n ? `bien${n > 1 ? 's ont' : ' a'} baissé de prix` : 'baisse de prix'} depuis le ${day(since, { day: 'numeric', month: 'long' })}</h1><p>${homes.filter((h) => h.raw.status !== 'offline').length} biens en vente dans ta base, vus sur ${((n) => `${n} portail${n > 1 ? 's' : ''}`)(new Set(listings.map((l) => l.siteName)).size)}.</p></div>
      <ul class="feed">${feed.slice(0, 5).map((h) => `<li><button data-open="${esc(h.key)}"><span><h3>${esc(name(h.l))}</h3><small>${esc(place(h.l))}, ${esc(age(h.i))}${h.i.realDays ? ' en vente' : ''}</small></span>${spark(h.raw)}<b>−${V.eur(-h.i.lastDrop.d)}</b></button></li>`).join('') || '<li><p>Rien de neuf. Lance ta tournée pour rafraîchir les prix.</p></li>'}</ul>`;
  }

  // --- Liste ----------------------------------------------------------------
  const F = ['q', 'type', 'max', 'min', 'site', 'sort', 'fav', 'drop', 'old', 'under', 'gone'];
  const filters = () => Object.fromEntries(F.map((k) => { const e = $('f-' + k); return [k, e.type === 'checkbox' ? e.checked : e.value]; }));
  const SORT = {
    recent: (h) => -(h.i.lastDrop?.t || 0), level: (h) => -h.i.score, drop: (h) => h.i.changePct, days: (h) => -h.i.realDays,
    gap: (h) => h.i.gap ?? 9, price: (h) => h.l.price, new: (h) => -h.raw.lastSeen,
  };
  function list() {
    const f = filters(), max = number(f.max), min = number(f.min), words = V.norm(f.q).split(' ').filter(Boolean);
    const res = homes.filter((h) => {
      const text = V.norm([h.l.city, h.l.zip, h.l.title, h.l.description, h.l.notes].join(' '));
      return (h.raw.status === 'offline') === f.gone && words.every((w) => text.includes(w)) && (!f.type || h.l.type === f.type) && (!max || h.l.price <= max) && (!min || h.l.surface >= min)
        && (!f.site || h.g.some((x) => x.siteName === f.site)) && (!f.fav || h.fav) && (!f.drop || h.i.change < 0) && (!f.old || h.i.realDays > 90) && (!f.under || (h.i.gap != null && h.i.gap < 0));
    }).sort((a, b) => SORT[f.sort](a) - SORT[f.sort](b) || b.raw.lastSeen - a.raw.lastSeen);
    $('count').textContent = res.length ? `${res.length} bien${res.length > 1 ? 's' : ''}` : listings.length ? 'Aucun bien ne correspond. Élargis les filtres.' : '';
    $('list').innerHTML = res.slice(0, shown).map((h) => `<li><button data-open="${esc(h.key)}" aria-pressed="${h.key === open}">
      <h3>${esc(name(h.l))}</h3><span class="p">${V.eur(h.l.price)}</span>
      <span class="sub">${esc(place(h.l))}, ${esc(h.sites.join(' et '))}</span><span class="d">${h.i.change < 0 ? `<span class="tag">−${V.eur(-h.i.change)}</span>` : h.i.change > 0 ? `+${V.eur(h.i.change)}` : ''}</span>
      <span class="sub">${esc(cap(age(h.i)))}${h.i.previous.length ? ', repostée' : ''}${h.i.twins.length ? `, publié ${h.i.twins.length + 1} fois` : ''}${h.fav ? ', suivi' : ''}</span><span class="sub ${h.i.gap > 0.05 ? 'bad' : h.i.gap < -0.05 ? 'good' : ''}">${h.i.gap != null ? `${V.pct(h.i.gap)} / marché` : ''}</span></button></li>`).join('');
    $('more').hidden = res.length <= shown;
    return res;
  }

  // --- Courbe de prix ---------------------------------------------------------
  let ro;
  function chart(box, h) {
    ro?.disconnect();
    const prev = [...h.i.previous, ...(h.i.elder ? [h.i.elder] : [])].map((p) => ({ prices: p.prices, end: p.offlineAt || p.lastSeen }));
    const lines = [...prev, { prices: h.raw.prices, end: h.raw.offlineAt || Date.now() }];
    const all = lines.flatMap((x) => x.prices), t0 = Math.min(...all.map((p) => p.t), h.raw.publishedAt || Infinity), t1 = Math.max(...lines.map((x) => x.end), t0 + DAY);
    const mk = h.m?.market && h.l.surface ? { lo: h.m.market.q1 * h.l.surface, mid: h.m.market.med * h.l.surface, hi: h.m.market.q3 * h.l.surface } : null;
    const vals = [...all.map((p) => p.p), ...(mk ? [mk.lo, mk.hi] : [])];
    let lo = Math.min(...vals), hi = Math.max(...vals); const pad = Math.max((hi - lo) * 0.12, hi * 0.02); lo -= pad; hi += pad;
    const draw = () => {
      const W = box.clientWidth, H = 230, L = 58, R = 8, T = 10, B = 26;
      if (!W) return;
      const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), y = (p) => T + ((hi - p) / (hi - lo)) * (H - T - B);
      const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw);
      const ticks = []; for (let v = Math.ceil(lo / step) * step; v < hi; v += step) ticks.push(v);
      const path = (s) => `M${x(s.prices[0].t)} ${y(s.prices[0].p)}${s.prices.slice(1).map((p) => `H${x(p.t)}V${y(p.p)}`).join('')}H${x(s.end)}`;
      box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Prix demandé dans le temps ; les valeurs sont dans le tableau de l'historique">
        ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${dec(v / 1000)} k€</text>`).join('')}
        ${mk ? `<rect x="${L}" width="${W - L - R}" y="${y(mk.hi)}" height="${y(mk.lo) - y(mk.hi)}" fill="var(--sun)" opacity=".35"/><line x1="${L}" x2="${W - R}" y1="${y(mk.mid)}" y2="${y(mk.mid)}" stroke="var(--mute)" stroke-dasharray="4 4"/>` : ''}
        ${lines.map((s, k) => `<path d="${path(s)}" fill="none" stroke="var(--ink)" stroke-width="2" ${k < lines.length - 1 ? 'opacity=".45"' : ''}/>${s.prices.map((p) => `<circle cx="${x(p.t)}" cy="${y(p.p)}" r="4" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/>`).join('')}`).join('')}
        <line class="x" y1="${T}" y2="${H - B}" stroke="var(--ink)" visibility="hidden"/>
        <text x="${L}" y="${H - 6}">${day(t0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${h.raw.offlineAt ? day(t1) : "aujourd'hui"}</text></svg><div class="tip" hidden></div>`;
      const svg = box.firstElementChild, tip = box.lastElementChild, cross = svg.querySelector('.x');
      svg.onpointermove = (e) => {
        const px = Math.max(L, Math.min(W - R, e.offsetX)), t = t0 + ((px - L) / (W - L - R)) * (t1 - t0);
        const s = lines.filter((q) => q.prices[0].t <= t + 1 && q.end >= t).at(-1), p = s?.prices.filter((q) => q.t <= t + 1).at(-1);
        cross.setAttribute('visibility', 'visible'); cross.setAttribute('x1', px); cross.setAttribute('x2', px);
        tip.hidden = false; tip.textContent = `${day(t)} : ${p ? V.eur(p.p) : 'prix non observé'}`;
        tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
      };
      svg.onpointerleave = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
    };
    ro = new ResizeObserver(draw); ro.observe(box);
  }

  // --- Détail -----------------------------------------------------------------
  const FIELD = { surface: 'Surface', land: 'Terrain', rooms: 'Pièces', dpe: 'DPE', title: 'Titre', description: 'Description' };
  function timeline(h) {
    const ev = [];
    for (const l of h.g) {
      if (l.publishedAt) ev.push([l.publishedAt, l.siteName, 'Annonce publiée', '']);
      l.prices.forEach((p, k) => ev.push(p.portal ? [p.t, l.siteName, 'Ancien prix barré par le portail, date exacte inconnue', V.eur(p.p)] : [p.t, l.siteName, k ? (p.p < l.prices[k - 1].p ? `Baisse de ${V.eur(l.prices[k - 1].p - p.p)}` : `Hausse de ${V.eur(p.p - l.prices[k - 1].p)}`) : 'Premier prix observé', V.eur(p.p)]));
      for (const c of l.changes) ev.push([c.t, l.siteName, c.field === 'status' ? (c.to === 'offline' ? 'Annonce disparue' : 'Annonce de retour') : c.field === 'description' ? 'Description modifiée' : `${FIELD[c.field]} : ${c.from} → ${c.to}`, '']);
    }
    return ev.sort((a, b) => b[0] - a[0]);
  }
  const args = (h) => [`${name(h.l)}, ${place(h.l)}, affiché ${V.eur(h.l.price)}`, ...h.i.why.map((w) => '- ' + w.text), h.m?.market && `- Médiane de ${h.m.market.n} ventes signées comparables : ${V.eur(h.m.market.med)}/m², soit ${V.eur(h.i.atMarket)} pour cette surface (source : DVF, DGFiP)`].filter(Boolean).join('\n');

  function detail(focus) {
    const h = open && homeOf(open), box = $('detail');
    box.classList.toggle('on', !!h && focus !== undefined || (!!h && box.classList.contains('on')));
    document.body.classList.toggle('lock', box.classList.contains('on') && matchMedia('(max-width:940px)').matches);
    if (!h) { box.innerHTML = '<p class="muted">Choisis un bien pour voir son historique.</p>'; return; }
    const { l, i, raw } = h, m = h.m?.market;
    box.innerHTML = `
      <button id="close" class="alt">Retour à la liste</button>
      <h2>${esc(name(l))}</h2><p class="muted">${esc(place(l))}${l.title ? `. ${esc(l.title)}` : ''}</p>
      <p class="big">${V.eur(l.price)}</p>
      <p class="muted">${raw.status === 'offline' ? `Annonce disparue le ${day(raw.offlineAt)}. Vendue ou retirée, rien ne permet de trancher.` : `Vu pour la dernière fois le ${day(raw.lastSeen)}.`}</p>
      <div class="actions"><button data-do="fav">${h.fav ? 'Ne plus suivre' : 'Suivre ce bien'}</button><a class="btn alt" href="${link(l.url)}" target="_blank" rel="noopener noreferrer">Ouvrir sur ${esc(l.siteName)}</a></div>
      <dl class="facts">
        <div><dt>Depuis le premier prix</dt><dd>${i.change ? `${i.change < 0 ? '−' : '+'}${V.eur(Math.abs(i.change))}` : 'Inchangé'}</dd>${i.change ? `<dd class="sub">${V.pct(i.changePct)}</dd>` : ''}</div>
        <div><dt>En vente depuis</dt><dd>${esc(cap(age(i)))}</dd>${i.realDays > i.days ? `<dd class="sub">l'annonce en affiche ${i.days}</dd>` : ''}</div>
        <div><dt>Face au marché</dt><dd class="${i.gap > 0.05 ? 'bad' : i.gap < -0.05 ? 'good' : ''}">${i.gap != null ? V.pct(i.gap) : h.m ? 'Indisponible' : 'Calcul…'}</dd>${i.ppm ? `<dd class="sub">${V.eur(i.ppm)}/m²</dd>` : ''}</div>
      </dl>
      <div class="chart"></div>
      ${m && l.surface ? `<p class="muted">Bande jaune : la moitié centrale des ventes comparables, ramenée à ${dec(l.surface)} m². Pointillé : leur médiane, ${V.eur(i.atMarket)}.</p>` : ''}
      <h2>Levier de négociation : ${i.level}, ${i.score} sur 100</h2>
      ${i.why.length ? `<ul class="why">${i.why.map((w) => `<li><span>${esc(w.text)}</span><i style="width:${(w.pts / 28) * 100}%"></i><b>${w.pts}</b></li>`).join('')}</ul><div class="actions"><button class="alt" data-do="copy">Copier les arguments</button></div>` : '<p>Aucun argument pour le moment : annonce récente, prix stable et proche du marché, ou données encore incomplètes.</p>'}
      <p class="muted">Barème maison, additionné à partir des faits ci-dessus. Ce n'est pas une estimation du bien.</p>
      ${i.others.length ? `<h2>Autres annonces, probablement le même bien</h2><ul class="rows">${i.others.map((x) => `<li><a href="${link(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.siteName)}, ${V.eur(x.price)}${x.status === 'offline' ? ', disparue' : ''}</a><button class="alt" data-do="split" data-k="${esc(x.key)}">Pas le même</button></li>`).join('')}</ul>` : ''}
      <h2>Ventes signées comparables</h2>
      ${m ? `<p class="muted">${m.n} ventes, ${m.zone ? `à moins de ${m.zone} m` : 'dans toute la commune'}, surface à ±${m.band * 100} %, de ${day(m.from, { month: 'short', year: 'numeric' })} à ${day(m.to, { month: 'short', year: 'numeric' })}. Voici les plus proches en surface.</p>
      <div class="scroll"><table><thead><tr><th>Date</th><th>Adresse</th><th class="n">Surface</th><th class="n">Prix</th><th class="n">€/m²</th></tr></thead><tbody>${m.near.map((s) => `<tr><td>${day(s.t, { month: '2-digit', year: 'numeric' })}</td><td>${esc(s.addr)}${s.dist != null ? ` (${s.dist} m)` : ''}</td><td class="n">${dec(s.s)} m²</td><td class="n">${V.eur(s.p)}</td><td class="n">${V.eur(s.p / s.s)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${esc(h.m?.reason || 'Chargement des ventes…')}</p>`}
      <form class="inline" data-form="locate"><label class="wide">Rue ou adresse, pour comparer au quartier<input id="d-addr" value="${esc(l.address || '')}"></label><button class="alt">Comparer</button></form>
      <h2>Historique complet</h2>
      <div class="scroll"><table><thead><tr><th>Date</th><th>Portail</th><th>Événement</th><th class="n">Prix</th></tr></thead><tbody>${timeline(h).map(([t, s, e, p]) => `<tr><td>${day(t)}</td><td>${esc(s)}</td><td>${esc(e)}</td><td class="n">${p}</td></tr>`).join('')}</tbody></table></div>
      <h2>Mes notes</h2><textarea id="d-note" aria-label="Mes notes">${esc(raw.notes || '')}</textarea>
      <details><summary>Corriger ou retirer ce bien</summary>
        <form class="inline" data-form="fix"><label>Surface (m²)<input id="d-surface" inputmode="decimal" value="${esc(l.surface ?? '')}"></label><label>Pièces<input id="d-rooms" inputmode="numeric" value="${esc(l.rooms ?? '')}"></label>
        <label>Type<select id="d-type">${['', 'maison', 'appartement', 'autre'].map((t) => `<option value="${t}" ${(l.type || '') === t ? 'selected' : ''}>${t ? cap(t) : 'Non précisé'}</option>`).join('')}</select></label>
        <label>Ville<input id="d-city" value="${esc(l.city || '')}"></label><label>Code postal<input id="d-zip" inputmode="numeric" pattern="\\d{5}" value="${esc(l.zip || '')}"></label><button class="alt">Enregistrer</button></form>
        <div class="actions"><button class="alt" data-do="${raw.status === 'offline' ? 'online' : 'gone'}">${raw.status === 'offline' ? 'Toujours en vente' : 'Marquer comme disparue'}</button><button class="alt" data-do="remove">Supprimer de ma base</button></div></details>`;
    chart(box.querySelector('.chart'), h);
    if (focus) { box.scrollTop = 0; box.focus({ preventScroll: true }); }
  }

  const redraw = () => { build(); news(); list(); detail(); };
  const refresh = async (forget) => { if (forget) markets.delete(forget); await load(); news(); list(); detail(); if (!$('v-marche').hidden) cities(); fill(); };

  async function show(key) {
    open = homeOf(key)?.key ?? null;
    shownRow(); detail(true);
    if (open && !markets.get(open)?.market) { const k = open; markets.set(k, await marketOf(k)); redraw(); }
  }
  const shownRow = () => document.querySelectorAll('#list [data-open]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.open === open));
  const marketOf = async (key) => { try { return (await send({ do: 'market', key })) || { reason: 'Comparaison indisponible.' }; } catch (e) { return { reason: e.message }; } };

  // Complète peu à peu l'écart au marché des biens, les suivis d'abord
  let filling = false;
  async function fill() {
    if (filling) return; filling = true;
    const todo = homes.filter((h) => h.raw.status !== 'offline' && (h.l.zip || h.l.insee) && h.l.surface).sort((a, b) => b.fav - a.fav || b.raw.lastSeen - a.raw.lastSeen).slice(0, 200).filter((h) => !markets.has(h.key));
    for (let k = 0; k < todo.length; k++) {
      markets.set(todo[k].key, await marketOf(todo[k].key));
      if (k % 25 === 24 || k === todo.length - 1) { build(); list(); if (todo.slice(0, k + 1).some((h) => h.key === open) && !document.activeElement?.matches('#detail input, #detail select, #detail textarea')) detail(); }
    }
    filling = false;
    if (!$('v-marche').hidden) cities();
  }

  $('detail').addEventListener('click', async (e) => {
    if (e.target.id === 'close') { $('detail').classList.remove('on'); document.body.classList.remove('lock'); return; }
    const b = e.target.closest('[data-do]'), h = open && homeOf(open);
    if (!b || !h) return;
    const k = b.dataset.do;
    if (k === 'copy') { try { await navigator.clipboard.writeText(args(h)); toast('Arguments copiés'); } catch { toast('Copie refusée par le navigateur'); } return; }
    if (k === 'remove') { if (b.dataset.sure) { for (const x of h.g) await act({ do: 'remove', key: x.key }); open = null; toast('Bien supprimé'); await refresh(); $('detail').classList.remove('on'); document.body.classList.remove('lock'); } else { b.dataset.sure = 1; b.textContent = 'Confirmer la suppression'; } return; }
    if (k === 'fav') { const on = !h.fav; for (const x of on ? [h.raw] : h.g.filter((y) => y.fav)) await act({ do: 'fav', key: x.key, on }); }
    if (k === 'split') await act({ do: 'notSame', key: h.key, other: b.dataset.k }, 'Biens séparés');
    if (k === 'gone' || k === 'online') await act({ do: k, key: h.key });
    refresh();
  });
  $('detail').addEventListener('submit', async (e) => {
    e.preventDefault();
    const h = homeOf(open); if (!h) return;
    if (e.target.dataset.form === 'locate') { if (await act({ do: 'locate', key: h.key, query: $('d-addr').value.trim() })) { await refresh(h.key); show(h.key); } return; }
    const typed = { surface: number($('d-surface').value), rooms: number($('d-rooms').value), type: $('d-type').value || null, city: $('d-city').value.trim() || null, zip: $('d-zip').value.trim() || null };
    const fields = Object.fromEntries(Object.entries(typed).filter(([k, v]) => v !== (h.l[k] ?? null)));
    if ('zip' in fields || 'city' in fields) fields.insee = null;
    if (await act({ do: 'manual', key: h.key, fields }, 'Correction enregistrée')) { await refresh(h.key); show(h.key); }
  });
  $('detail').addEventListener('change', async (e) => { if (e.target.id === 'd-note') { const k = open, text = e.target.value; if (await act({ do: 'note', key: k, text }, 'Note enregistrée')) { const l = listings.find((x) => x.key === k); if (l) l.notes = text; } } });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) show(b.dataset.open); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('detail').classList.remove('on'); document.body.classList.remove('lock'); } });
  $('filters').addEventListener('submit', (e) => e.preventDefault());
  $('filters').addEventListener('input', () => { shown = 60; mem.set('vigie-filters', filters()); list(); });
  $('more').onclick = () => { shown += 60; list(); };

  // --- Marché -------------------------------------------------------------------
  function cities() {
    const rows = V.cityStats(listings, groups);
    const signed = (c) => V.median(homes.filter((h) => h.l.zip === c.zip && h.l.type === c.type && V.norm(h.l.city) === V.norm(c.city) && h.m?.market).map((h) => h.m.market.med));
    const data = rows.map((c) => ({ ...c, signed: signed(c) })), top = Math.max(1, ...data.flatMap((c) => [c.ppm || 0, c.signed || 0]));
    const bar = (label, v, cls) => `<div class="bar ${cls}">${label}<span>${v ? `<i style="width:${(v / top) * 60}%"></i>${V.eur(v)}/m²` : 'inconnu'}</span></div>`;
    $('cities').innerHTML = data.map((c) => `<section class="city"><div><h2 style="margin:0">${esc(c.city)}</h2><p class="muted">${esc(c.zip)}, ${c.n} ${c.type}${c.n > 1 ? 's' : ''} croisé${c.type === 'maison' ? 'e' : ''}${c.n > 1 ? 's' : ''}</p></div><div>${bar('Demandé', c.ppm, '')}${bar('Signé', c.signed, 's')}</div><p>${c.days == null ? '' : `${Math.round(c.days)} jours en vente (médiane)<br>`}${Math.round(c.dropShare * 100)} % ont déjà baissé</p></section>`).join('') || '<p>Les villes apparaîtront dès les premières annonces enregistrées.</p>';
  }

  // --- Tournée --------------------------------------------------------------------
  function tour() {
    $('searches').innerHTML = searches.map((s) => `<li><a href="${link(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a><button class="alt" data-del="${esc(s.url)}">Retirer</button></li>`).join('') || '<li>Aucune recherche. Ajoute-la ici ou depuis l’icône de l’extension.</li>';
    $('run').disabled = !searches.length;
    const st = stale();
    $('stale').innerHTML = st.slice(0, 12).map((l) => `<li><a href="${link(l.url)}" target="_blank" rel="noopener noreferrer">${esc(name(V.eff(l)))}, ${esc(place(V.eff(l)))}</a><span class="muted">vu le ${day(l.lastSeen, { day: 'numeric', month: 'short' })}</span></li>`).join('') || '<li>Tous tes suivis sont à jour.</li>';
    $('recheck').disabled = !st.length;
    $('portals').innerHTML = V.SITES.map((s) => `<li><a href="${s.home}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></li>`).join('');
  }
  const stale = () => listings.filter((l) => l.fav && l.status !== 'offline' && Date.now() - l.lastSeen > 3 * DAY).sort((a, b) => a.lastSeen - b.lastSeen);
  $('run').onclick = () => { toast('Ouverture des onglets, un toutes les 1,5 s'); act({ do: 'openAll', urls: searches.map((s) => s.url) }); };
  $('recheck').onclick = () => { toast('Ouverture des onglets, un toutes les 1,5 s'); act({ do: 'openAll', urls: stale().map((l) => l.url) }); };
  $('add').onsubmit = async (e) => { e.preventDefault(); const r = await act({ do: 'addSearch', name: $('s-name').value.trim(), url: $('s-url').value.trim() }, 'Recherche ajoutée'); if (r) { e.target.reset(); searches = r; tour(); } };
  $('searches').onclick = async (e) => { const u = e.target.dataset?.del; if (u) { searches = (await act({ do: 'delSearch', url: u })) || searches; tour(); } };
  $('backup').hidden = !!demo;
  $('export').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'vigie-immo', v: 1, listings, searches })], { type: 'application/json' }));
    a.download = `vigie-immo-${new Date().toLocaleDateString('sv')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('import').onchange = async (e) => { try { const r = await act({ do: 'import', data: JSON.parse(await e.target.files[0].text()) }); if (r) { toast(`${r.n} annonces réunies avec ta base`); await refresh(); tour(); } } catch { toast('Fichier illisible'); } e.target.value = ''; };

  function route() {
    const v = ['biens', 'marche', 'tournee'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'biens';
    for (const x of ['biens', 'marche', 'tournee']) $('v-' + x).hidden = x !== v;
    document.querySelectorAll('.top div a').forEach((a) => (a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    if (v === 'marche') cities(); if (v === 'tournee') tour();
  }
  addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

  (async () => {
    $('demo').hidden = !demo;
    // « Depuis ta dernière visite » : au moins 24 h, au plus 30 jours
    const v = mem.get('vigie-visit') || {}, now = Date.now();
    if (demo) since = demo.lastVisit;
    else { const prev = v.last && now - v.last > DAY / 4 ? v.last : v.prev; since = Math.max(now - 30 * DAY, Math.min(prev || now - 7 * DAY, now - DAY)); mem.set('vigie-visit', { prev: since, last: now }); }
    await load();
    $('f-site').insertAdjacentHTML('beforeend', [...new Set(listings.map((l) => l.siteName))].sort().map((s) => `<option>${esc(s)}</option>`).join(''));
    const saved = mem.get('vigie-filters') || {};
    for (const k of F) if (k in saved) { const e = $('f-' + k); if (e.type === 'checkbox') e.checked = !!saved[k]; else e.value = saved[k]; }
    if (!$('f-sort').value) $('f-sort').value = 'recent';
    if (!$('f-site').value) $('f-site').value = '';
    const asked = new URLSearchParams(location.search).get('bien');
    news(); const res = list();
    open = homeOf(asked)?.key || [...res].sort((a, b) => b.i.score - a.i.score)[0]?.key || null;
    shownRow(); detail(asked && open ? true : undefined); route();
    if (!demo) send({ do: 'read' }).catch(() => {});
    fill();
  })();
})();
