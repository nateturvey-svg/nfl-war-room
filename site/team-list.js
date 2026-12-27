// The team list: a small panel sorted by division, in place of the browser's own menu.
// Mac browsers draw that menu in the size of the team name on the scoreboard, so 32 teams filled the screen.
// Works on every <select> that lists teams, also when it leaves some out. Phones keep their built-in list, which is already compact.
{
  const DIV = ['East', 'North', 'South', 'West'],
    T =
      'BUF MIA NE NYJ BAL CIN CLE PIT HOU IND JAX TEN DEN KC LAC LV DAL NYG PHI WAS CHI DET GB MIN ATL CAR NO TB ARI LA SEA SF'.split(
        ' ',
      );
  let panel = null,
    owner = null;
  const teams = (s) =>
      s?.tagName === 'SELECT' && s.options.length > 8 && [...s.options].every((o) => T.includes(o.value)),
    phone = () => matchMedia('(pointer:coarse)').matches;
  // The team bar has a clear button over it (.open-teams). Elsewhere a click on a menu's label counts as a click on the menu.
  const menuAt = (e) => {
    if (phone() || !e.target.closest) return null;
    const b = e.target.closest('.open-teams'),
      s = b ? document.getElementById(b.dataset.for) : e.target.closest('label')?.control || e.target;
    return teams(s) ? s : null;
  };
  function close(back) {
    if (!panel) return;
    panel.remove();
    panel = null;
    const o = owner;
    owner = null;
    if (back)
      (
        document.querySelector(`.open-teams[data-for="${o.id}"]`) ||
        (o.isConnected
          ? o
          : document.querySelector(
              o.id ? '#' + o.id : Object.entries(o.dataset).map(([k, v]) => `select[data-${k}="${v}"]`)[0],
            ))
      )?.focus();
  }
  function open(s) {
    close();
    owner = s;
    panel = document.createElement('div');
    panel.className = 'teams';
    panel.setAttribute('role', 'listbox');
    panel.setAttribute('aria-label', 'Teams');
    for (let d = 0; d < 8; d++) {
      const g = document.createElement('div'),
        h = document.createElement('b'),
        name = `${d < 4 ? 'AFC' : 'NFC'} ${DIV[d % 4]}`;
      h.textContent = name;
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', name);
      g.append(h);
      for (const t of T.slice(d * 4, d * 4 + 4)) {
        const b = document.createElement('button'),
          full = [...s.options].find((o) => o.value === t)?.textContent;
        if (!full) continue;
        b.type = 'button';
        b.dataset.team = t;
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', t === s.value);
        b.title = full;
        b.innerHTML = PX.helmet(t);
        b.append(full.split(' ').pop());
        g.append(b);
      }
      panel.append(g);
    }
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-team]');
      if (!b) return;
      const o = owner,
        v = b.dataset.team;
      if (o.value !== v) {
        o.value = v;
        o.dispatchEvent(new Event('change', { bubbles: true }));
      }
      close(true);
    });
    document.body.append(panel);
    const r = s.getBoundingClientRect(),
      w = panel.offsetWidth,
      h = panel.offsetHeight,
      vw = document.documentElement.clientWidth;
    panel.style.left = Math.max(12, Math.min(r.left, vw - w - 12)) + 'px';
    panel.style.top = Math.max(12, Math.min(r.bottom + 8, innerHeight - h - 12)) + 'px';
    panel.querySelector('[aria-selected=true]')?.focus({ preventScroll: true });
  }
  document.addEventListener('mousedown', (e) => {
    const s = menuAt(e);
    if (s && e.button === 0) {
      e.preventDefault();
      owner === s ? close(true) : open(s);
    } else if (panel && !panel.contains(e.target)) close();
  });
  document.addEventListener('click', (e) => {
    const s = menuAt(e);
    if (!s) return;
    e.preventDefault();
    if (!e.detail && !panel) open(s);
  }); // no detail: a screen reader pressed it
  document.addEventListener('keydown', (e) => {
    if (!panel) {
      const s = menuAt(e);
      if (s && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        open(s);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      return close(true);
    }
    if (e.key === 'Tab') return close(true);
    const all = [...panel.querySelectorAll('button')],
      i = all.indexOf(document.activeElement),
      wide = getComputedStyle(panel).gridTemplateColumns.split(' ').length;
    const G = [...panel.children].map((g) => [...g.querySelectorAll('button')]),
      g = G.findIndex((x) => x.includes(all[i])),
      k = G[g]?.indexOf(all[i]),
      at = (b) => (b ? all.indexOf(b) : i);
    let n = null;
    if (e.key === 'ArrowDown') n = at(G[g]?.[k + 1] || G[g + wide]?.[0]);
    if (e.key === 'ArrowUp') n = at(G[g]?.[k - 1] || G[g - wide]?.at(-1));
    if (e.key === 'ArrowRight') n = at(G[g + 1]?.[k] || G[g + 1]?.at(-1));
    if (e.key === 'ArrowLeft') n = at(G[g - 1]?.[k] || G[g - 1]?.at(-1));
    if (i < 0 && n !== null) n = 0;
    if (n === null && /^[a-z0-9]$/i.test(e.key)) {
      const k = (x) => x.textContent.toLowerCase().startsWith(e.key.toLowerCase());
      n = all.findIndex((x, j) => j > i && k(x));
      if (n < 0) n = all.findIndex(k);
    }
    if (n !== null) {
      e.preventDefault();
      all[n]?.focus();
    }
  });
  addEventListener(
    'scroll',
    (e) => {
      if (panel && !panel.contains(e.target)) close();
    },
    true,
  );
  addEventListener('resize', () => close());
  if (!phone())
    for (const b of document.querySelectorAll('.open-teams')) {
      const s = document.getElementById(b.dataset.for);
      s.tabIndex = -1;
      s.setAttribute('aria-hidden', 'true');
      b.setAttribute('aria-label', 'Choose your team');
      b.setAttribute('aria-haspopup', 'listbox');
    }
}
