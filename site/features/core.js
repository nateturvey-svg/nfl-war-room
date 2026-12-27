// Shared by the pages in this folder: extra data, saved choices and a few small helpers. Loads after app.js.
self.FX = (() => {
  const { S, $, esc } = WR,
    KEY = 'war-room-mine',
    blank = () => ({ picks: {}, cup: {}, watch: {}, gm: {}, mock: { seed: 0, set: {}, swaps: [] }, cmp: [] });
  let X = null;
  // Everything the visitor chose here. It lives on S so it survives a live page update, and in the browser between visits.
  function mine() {
    if (!S.x) {
      S.x = blank();
      try {
        const o = JSON.parse(localStorage.getItem(KEY) || '{}');
        for (const k in S.x) if (o[k] && typeof o[k] === 'object') S.x[k] = o[k];
        S.x.mock = { ...blank().mock, ...S.x.mock };
      } catch {}
    }
    return S.x;
  }
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(mine()));
    } catch {}
  };
  fetch('data/extras.json')
    .then((r) => {
      if (!r.ok) throw 0;
      return r.json();
    })
    .then((x) => {
      X = x;
    })
    .catch(() => {
      X = false;
    })
    .then(() => {
      if (WR.D) WR.draw();
    });
  const sig = (x) => 1 / (1 + Math.exp(-x)),
    sum = (a) => a.reduce((x, y) => x + y, 0),
    short = (t) => esc(WR.last(t));
  // A page that needs extras.json shows one plain line until it arrives.
  const page = (id, o, draw) =>
    WR.addPage(id, {
      ...o,
      draw() {
        const el = $('p-' + id);
        if (X) draw(el);
        else
          el.innerHTML = `<h2>${o.title || o.label}</h2><p>${X === null ? 'Loading…' : 'This page’s numbers didn’t load. Refresh to try again.'}</p>`;
      },
    });
  const table = (head, rows, cls = '') =>
    `<div class="scroll"><table class="${cls}"><thead><tr>${head.map((h) => (h[0] === '#' ? `<th class="n">${h.slice(1)}` : `<th>${h}`)).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  const move = (a, b, up = 'good', down = 'bad') => {
    const d = Math.round(100 * b) - Math.round(100 * a);
    return d ? ` <span class="small ${d > 0 ? up : down}">${d > 0 ? '+' : '−'}${Math.abs(d)}</span>` : '';
  };
  const and = (a) => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
  const when = (d) =>
    new Date(d.length > 10 ? d : d + 'T12:00').toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  return {
    mine,
    keep,
    page,
    table,
    sig,
    sum,
    short,
    move,
    and,
    when,
    get X() {
      return X;
    },
  };
})();
