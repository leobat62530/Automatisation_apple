const V = globalThis.Vigie, $ = (id) => document.getElementById(id);
const send = async (m) => { const r = await chrome.runtime.sendMessage(m); if (r?.error) throw new Error(r.error); if (r?.ok?.error) throw new Error(r.ok.error); return r?.ok; };
const say = (t) => { $('msg').textContent = t; };
const number = (s) => { const n = Number(String(s).replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.')); return n > 0 ? n : null; };
$('open').onclick = () => send({ do: 'open' });

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!/^https?:/.test(tab?.url || '')) return say('Ouvre une annonce ou une page de recherche pour commencer.');
  $('search').hidden = !!V.identify(tab.url);
  $('name').value = (tab.title || '').slice(0, 80);
  $('search').onsubmit = async (e) => { e.preventDefault(); try { await send({ do: 'addSearch', name: $('name').value, url: tab.url }); say('Recherche ajoutée à ta tournée.'); } catch (x) { say(x.message); } };

  // Lecture de la page active, y compris sur un site que l'extension ne connaît pas
  let snap = null;
  try {
    const files = ['sites', 'parse'].map((f) => `/src/core/${f}.js`);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files });
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => globalThis.Vigie.extractDetail(document, location.href, { any: true }) });
    snap = r.result;
  } catch { return say('Cette page ne se laisse pas lire.'); }
  if (V.siteOf(tab.url) && !V.identify(tab.url)) return say('Page de recherche : les annonces affichées sont enregistrées toutes seules.');

  const id = V.identifyAny(tab.url), known = await V.store.get(id.key), e = known ? V.eff(known) : {};
  say(known ? 'Bien déjà enregistré. Corrige ce qui a été mal lu.' : snap ? 'Vérifie ce qui a été lu.' : 'Rien lu automatiquement : complète à la main.');
  $('ad').hidden = false;
  $('ad-title').textContent = snap?.title || tab.title || '';
  $('price').value = snap?.price ?? e.price ?? '';
  for (const f of ['surface', 'type', 'rooms', 'city', 'zip']) $(f).value = e[f] ?? snap?.[f] ?? '';
  $('ad').onsubmit = async (ev) => {
    ev.preventDefault();
    const price = number($('price').value);
    if (!price) return say('Indique le prix.');
    const typed = { surface: number($('surface').value), rooms: number($('rooms').value), type: $('type').value || null, city: $('city').value.trim() || null, zip: $('zip').value.trim() || null };
    // Seul ce qui diffère de la lecture devient une correction durable
    const read = known || snap || {}, fields = Object.fromEntries(Object.entries(typed).filter(([k, v]) => v !== (read[k] ?? null)));
    try {
      await send({ do: 'observe', snaps: [{ ...id, title: tab.title, ...snap, price, source: 'detail' }] });
      if (Object.keys(fields).length) await send({ do: 'manual', key: id.key, fields });
      await send({ do: 'fav', key: id.key, on: true });
      say('Bien suivi.');
    } catch (x) { say(x.message); }
  };
})();
