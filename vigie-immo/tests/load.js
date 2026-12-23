for (const f of ['sites', 'parse', 'history', 'match', 'market', 'insights']) require(`../src/core/${f}.js`);
module.exports = globalThis.Vigie;
