// Portails reconnus : où l'on est, et si l'URL est celle d'une annonce de vente.
(() => {
  const V = (globalThis.Vigie ??= {});

  V.SITES = [
    { id: 'leboncoin', name: 'leboncoin', host: 'leboncoin.fr', ad: /\/(?:ad\/)?ventes_immobilieres\/(\d+)/, home: 'https://www.leboncoin.fr/c/ventes_immobilieres' },
    { id: 'seloger', name: 'SeLoger', host: 'seloger.com', ad: /\/annonces\/achat[^?#]*\/(\d{6,})\.htm/, home: 'https://www.seloger.com/' },
    { id: 'bienici', name: "Bien'ici", host: 'bienici.com', ad: /\/annonce\/(?:vente|achat)\/(?:[^/?#]+\/)*([^/?#]+)/, home: 'https://www.bienici.com/' },
    { id: 'logicimmo', name: 'Logic-Immo', host: 'logic-immo.com', ad: /\/detail-vente-([\w-]+?)\.htm/, home: 'https://www.logic-immo.com/' },
    { id: 'pap', name: 'PAP', host: 'pap.fr', ad: /\/annonces?\/[^?#]*-r(\d{6,})/, home: 'https://www.pap.fr/' },
    { id: 'figaro', name: 'Figaro Immobilier', host: 'immobilier.lefigaro.fr', ad: /\/annonces\/annonce-(\d+)/, home: 'https://immobilier.lefigaro.fr/' },
    { id: 'ouestfrance', name: 'Ouest-France Immo', host: 'ouestfrance-immo.com', ad: /\/(?:immobilier\/)?(?:vente|acheter)\/[^?#]*-(\d{6,})\.htm/, home: 'https://www.ouestfrance-immo.com/' },
    { id: 'paruvendu', name: 'ParuVendu', host: 'paruvendu.fr', ad: /\/immobilier\/(?:annonceimmofo\/)?vente\/[^?#]*\/([0-9A-Z]{10,})/, home: 'https://www.paruvendu.fr/immobilier/' },
    { id: 'century21', name: 'Century 21', host: 'century21.fr', ad: /\/trouver_logement\/detail\/(\d+)/, home: 'https://www.century21.fr/' },
  ];

  const hostOf = (site, host) => host === site.host || host.endsWith('.' + site.host);

  V.siteOf = (url) => {
    try { const h = new URL(url).hostname; return V.SITES.find((s) => hostOf(s, h)) || null; } catch { return null; }
  };

  // -> { key, id, site, siteName, url } si l'URL est une annonce d'un portail connu
  V.identify = (url) => {
    const site = V.siteOf(url);
    if (!site) return null;
    const u = new URL(url);
    const m = u.pathname.match(site.ad);
    if (!m) return null;
    return { key: `${site.id}:${m[1]}`, id: m[1], site: site.id, siteName: site.name, url: u.origin + u.pathname };
  };

  // N'importe quelle autre page (agence locale, notaire...) suivie à la main
  V.identifyAny = (url) => {
    const known = V.identify(url);
    if (known) return known;
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|xtor|at_)/i.test(k)) u.searchParams.delete(k);
    const host = u.hostname.replace(/^www\./, '');
    const id = u.pathname + u.search;
    return { key: `web:${host}${id}`, id, site: 'web', siteName: host, url: u.href };
  };
})();
