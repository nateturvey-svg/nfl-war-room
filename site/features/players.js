// Find anyone by name, compare two players, and keep a watch list that says what changed.
{
  const { S, $, esc, ord, dt, m0, pct, nm, cl } = WR,
    { page, short, mine, keep, when } = FX;
  let all,
    allOf,
    q = '',
    names;
  const plain = (s) =>
    s
      .normalize('NFD')
      .replace(/[^a-z0-9 ]/gi, '')
      .toLowerCase();
  function everyone() {
    // free agents first, so a player on two lists keeps his fuller entry
    if (allOf === WR.D) return all;
    const D = WR.D;
    all = new Map();
    allOf = D;
    names = new Map();
    const put = (id, x) => {
      if (all.has(id)) return;
      x.id = id;
      x.key = plain(x.name);
      all.set(id, x);
      if (!names.has(x.name)) names.set(x.name, id);
    };
    for (const p of D.free_agents) put(p.id, { ...p, kind: 'nfl', free: true });
    for (const t in D.teams)
      for (const g of D.positions) for (const p of D.teams[t][g].players) put(p.id, { ...p, kind: 'nfl' });
    for (const p of D.prospects) put('c:' + p.name, { ...p, kind: 'college' });
    if (FX.X)
      for (const t in FX.X.contracts)
        for (const c of FX.X.contracts[t])
          if (!all.has(c[0]))
            put(c[0], { name: c[1], kind: 'nfl', team: t, pos: null, spot: c[2], thin: true, skills: {} });
    return all;
  }
  const where = (x) =>
    x.kind === 'college'
      ? `${x.school}, ${ord(x.rank)} on the draft boards`
      : `${nm(x.team)}${x.age ? `, age ${Math.floor(x.age)} next season` : ''}${x.end ? (x.end > WR.D.season ? `, signed through ${x.end}` : ', contract ends this season') : ''}${x.ir ? ', on injured reserve' : ''}`;
  const skillDefs = (x) =>
    x.kind === 'college'
      ? WR.D.college_skills[x.pos] || {}
      : x.pos === 'OL'
        ? WR.D.line_skills
        : WR.D.skills[x.pos] || {};
  const tag = (x) => `<span class="tag">${esc(x.pos ? dt(x.pos) : x.spot)}</span>`;
  // What the watch list remembers and compares.
  const facts = (x) =>
    x.kind === 'college'
      ? { rank: x.rank, declared: !!x.declared }
      : { price: x.real, team: x.team, end: x.end ?? null, ir: !!x.ir, stay: x.stay ?? null };
  function diff(a, b) {
    const L = [];
    if (a.rank !== b.rank && b.rank)
      L.push(`${b.rank < a.rank ? 'Up' : 'Down'} from ${ord(a.rank)} to ${ord(b.rank)} on the boards`);
    if (!a.declared && b.declared) L.push('Declared for the draft');
    if (a.team && b.team && a.team !== b.team)
      L.push(`Moved from the ${short(a.team)} to the ${short(b.team)}`);
    if (b.end && a.end && b.end > a.end) L.push(`New deal through ${b.end}`);
    if (a.price && b.price && Math.abs(b.price - a.price) >= Math.max(0.5, a.price * 0.05))
      L.push(`Price ${b.price > a.price ? 'up' : 'down'} from ${m0(a.price)} to ${m0(b.price)} a year`);
    if ('ir' in a && a.ir !== b.ir) L.push(b.ir ? 'Went on injured reserve' : 'Back from injured reserve');
    if (a.stay != null && b.stay != null && Math.abs(b.stay - a.stay) >= 0.1)
      L.push(`Chance he stays ${b.stay > a.stay ? 'up' : 'down'} from ${pct(a.stay)} to ${pct(b.stay)}`);
    return L;
  }
  function lastWeek(x) {
    const b = FX.X && FX.X.before;
    if (!b) return null;
    if (x.kind === 'college') {
      const p = b.prospects?.[x.name];
      return p ? { rank: p[0], declared: p[1] } : null;
    }
    const p = b.free_agents?.[x.id];
    return p ? { price: p[0], stay: p[1], ir: p[2] } : null;
  }
  const star = (id, l) => {
    const on = !!mine().watch[id];
    return `<button class="star" data-star="${esc(id)}" aria-pressed="${on}" aria-label="${on ? 'Stop watching' : 'Watch'} ${esc(l)}" title="${on ? 'On your watch list' : 'Add to your watch list'}"></button>`;
  };
  const line = (x) =>
    `<div class="pl-row">${PX.helmet(x.kind === 'college' ? 'prospect' : x.team)}<div><strong>${esc(x.name)}</strong> ${tag(x)}<div class="small dim">${esc(where(x))}</div></div>${x.thin ? '<span></span>' : `<button class="chip" data-cmp="${esc(x.id)}" aria-pressed="${mine().cmp.includes(x.id)}">Compare</button>`}${star(x.id, x.name)}</div>`;
  function results() {
    const k = plain(q).trim();
    if (k.length < 2)
      return '<p class="small dim">Type at least two letters. Covers every regular, every free agent and the ranked draft prospects.</p>';
    const L = [...everyone().values()]
      .filter((x) => k.split(/\s+/).every((w) => x.key.includes(w)))
      .sort(
        (a, b) =>
          !!a.thin - !!b.thin ||
          (b.key.startsWith(k) || b.key.includes(' ' + k)) -
            (a.key.startsWith(k) || a.key.includes(' ' + k)) ||
          (b.impact ?? (b.rank ? 100 - b.rank / 3 : 0)) - (a.impact ?? (a.rank ? 100 - a.rank / 3 : 0)),
      );
    return (
      L.slice(0, 12).map(line).join('') +
        (L.length > 12 ? `<p class="small dim">${L.length - 12} more. Keep typing.</p>` : '') ||
      '<p>Nobody by that name. Check the spelling, or try the last name.</p>'
    );
  }
  function compare() {
    const P = mine()
      .cmp.map((i) => everyone().get(i))
      .filter(Boolean);
    if (!P.length) return '';
    if (P.length === 1)
      return `<h3>Compare</h3><p>${esc(P[0].name)} is in. Pick one more player to put beside him. <button class="link" data-clear>Clear</button></p>`;
    const [a, b] = P,
      rows = [],
      add = (l, f, better, show = (x) => x) => {
        const x = f(a),
          y = f(b);
        if (x == null && y == null) return;
        const w = better && x != null && y != null && x !== y ? (x > y === better > 0 ? 0 : 1) : -1;
        rows.push(
          `<tr><td class="n">${w === 0 ? '<b class="good">' : ''}${x == null ? '' : show(x)}${w === 0 ? '</b>' : ''}<th scope="row">${l}<td>${w === 1 ? '<b class="good">' : ''}${y == null ? '' : show(y)}${w === 1 ? '</b>' : ''}</tr>`,
        );
      };
    const nfl = (x) => x.kind === 'nfl',
      each = (f) => (x) => (nfl(x) ? f(x) : null),
      col = (f) => (x) => (nfl(x) ? null : f(x));
    add(
      'Projected grade, 2027'.replace('2027', WR.D.season + 1),
      each((x) => x.impact),
      1,
    );
    add(
      'Price a year',
      each((x) => x.real),
      0,
      m0,
    );
    add(
      'Age next season',
      each((x) => x.age && Math.floor(x.age)),
      -1,
    );
    add(
      'Snaps played',
      each((x) => x.share),
      1,
      (x) => pct(x),
    );
    add(
      'Signed through',
      each((x) => x.end),
      0,
    );
    add(
      'Chance he stays',
      each((x) => x.stay),
      0,
      (x) => pct(x),
    );
    add(
      'Draft boards',
      col((x) => x.rank),
      -1,
      ord,
    );
    add(
      'Size',
      col((x) => (x.ht && x.wt ? `${Math.floor(x.ht / 12)}'${x.ht % 12}", ${x.wt} lb` : null)),
      0,
    );
    add(
      'This season',
      col((x) => x.line || null),
      0,
      esc,
    );
    const A = skillDefs(a),
      B = skillDefs(b),
      K = [...new Set([...Object.keys(A), ...Object.keys(B)])],
      bar = (x, D, k) =>
        D[k] && x.skills[k] != null ? `<span class="meter"><i style="width:${x.skills[k]}%"></i></span>` : '';
    const skills = K.map((k) => {
      const u = A[k] ? a.skills[k] : null,
        v = B[k] ? b.skills[k] : null;
      if (u == null && v == null) return '';
      const w = a.kind === b.kind && u != null && v != null && u !== v ? (u > v ? 0 : 1) : -1;
      return `<div class="pl-sk"><b class="${w === 0 ? 'good' : ''}">${u == null ? '' : Math.round(u)}</b>${bar(a, A, k) || '<span></span>'}<span>${esc((A[k] || B[k]).label)}</span>${bar(b, B, k) || '<span></span>'}<b class="${w === 1 ? 'good' : ''}">${v == null ? '' : Math.round(v)}</b></div>`;
    }).join('');
    return `<h3>Compare</h3><div class="pl-vs">${P.map((x, i) => `<div>${PX.helmet(nfl(x) ? x.team : 'prospect', i === 1)}<strong>${esc(x.name)}</strong> ${tag(x)}<div class="small dim">${esc(nfl(x) ? nm(x.team) : x.school)}</div></div>`).join('')}</div>
  <table class="pl-cmp"><tbody>${rows.join('')}</tbody></table>${skills ? `<h3 style="margin:20px 0 8px;font-size:24px">Skills</h3>${skills}<p class="small dim" style="margin-top:8px">Percentiles against ${nfl(a) && nfl(b) ? 'regulars at the position' : !nfl(a) && !nfl(b) ? 'college regulars at the position' : 'regulars at the position. College and NFL numbers aren’t on the same scale'}.</p>` : ''}${a.pos !== b.pos ? '<p class="small dim">They play different positions, so compare the price and grade more than the skills.</p>' : ''}
  <button class="chip" data-clear>Clear</button>`;
  }
  function watched() {
    const W = mine().watch,
      L = Object.entries(W)
        .map(([id, w]) => ({ id, w, x: everyone().get(id) }))
        .sort((a, b) => (a.x ? 0 : 1) - (b.x ? 0 : 1));
    if (!L.length)
      return '<p>Nobody yet. Tap the star next to any player, here or on the free agent and draft pages.</p>';
    return L.map(({ id, w, x }) => {
      if (!x)
        return `<div class="pl-row">${PX.helmet('prospect')}<div><strong>${esc(w.name)}</strong><div class="small">No longer on the lists. ${id.startsWith('c:') ? 'He may have gone back to school or fallen off the boards.' : 'He may have been released or stopped playing.'}</div></div><span></span>${star(id, w.name)}</div>`;
      const since = diff(w.was, facts(x)),
        lw = lastWeek(x),
        week = lw ? diff(lw, facts(x)) : [],
        new_ = week.filter((d) => !since.includes(d));
      return `<div class="pl-row">${PX.helmet(x.kind === 'college' ? 'prospect' : x.team)}<div><strong>${esc(x.name)}</strong> ${tag(x)}${since.length || new_.length ? ' <span class="tag hot">Changed</span>' : ''}<div class="small dim">${esc(where(x))}${x.real ? `, about ${m0(x.real)} a year` : ''}</div>${since.length ? `<div class="small">Since ${when(w.at)}: ${since.join('. ')}.</div>` : ''}${new_.length ? `<div class="small">This week: ${new_.join('. ')}.</div>` : ''}${!since.length && !new_.length ? `<div class="small dim">No change since ${when(w.at)}.</div>` : ''}</div><button class="chip" data-cmp="${esc(id)}" aria-pressed="${mine().cmp.includes(id)}">Compare</button>${star(id, x.name)}</div>`;
    }).join('');
  }
  function draw(el) {
    el.innerHTML = `<h2>Players</h2><label class="small" for="pl-q">Find a player</label><input type="search" id="pl-q" autocomplete="off" placeholder="First or last name" value="${esc(q)}"><div id="pl-out">${results()}</div>
  <div id="pl-cmp" style="margin-top:26px">${compare()}</div><h3 style="margin-top:30px">Your watch list</h3><p class="small dim">Saved in this browser. It compares each player with the day you starred him.</p><div style="margin-top:8px">${watched()}</div>`;
    $('pl-q').oninput = (e) => {
      q = e.target.value;
      $('pl-out').innerHTML = results();
    };
  }
  // #players-Drew-Mestemaker opens the page with that name typed in, which is where player names across the site lead.
  let typed = [];
  page(
    'players',
    {
      group: 'bar',
      label: 'Players',
      params: [1, 2, 3, 4].map((n) => [
        () => plain(q).trim().split(/\s+/)[n - 1] || '',
        (v) => {
          if (n === 1) typed = [];
          if (v) typed.push(v);
          if (v || n === 1) q = typed.join(' ');
          return !!v;
        },
      ]),
    },
    draw,
  );

  WR.people = () => {
    everyone();
    return names;
  };
  const flip = (id) => {
    const W = mine().watch;
    if (W[id]) delete W[id];
    else {
      const x = everyone().get(id);
      if (!x) return;
      W[id] = { name: x.name, at: new Date().toISOString().slice(0, 10), was: facts(x) };
    }
    keep();
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-star]');
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.star;
    flip(id); // preventDefault keeps the card from opening
    if (WR.page === 'players') {
      WR.draw();
      $('p-players')
        .querySelector(`[data-star="${CSS.escape(id)}"]`)
        ?.focus({ preventScroll: true });
    } else {
      const n = document.createElement('template');
      n.innerHTML = star(id, mine().watch[id]?.name || everyone().get(id)?.name || '');
      b.replaceWith(n.content.firstChild);
    }
  });
  $('p-players').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const M = mine();
    if ('clear' in b.dataset) M.cmp = [];
    else if (b.dataset.cmp) {
      const id = b.dataset.cmp;
      M.cmp = M.cmp.includes(id) ? M.cmp.filter((x) => x !== id) : [...M.cmp, id].slice(-2);
    } else return;
    keep();
    WR.draw();
    if (M.cmp.length === 2 && b.dataset.cmp) $('pl-cmp').scrollIntoView({ block: 'nearest' });
  });
  // Put a star on every player card the other pages draw, whenever they redraw.
  let queued;
  const main = document.querySelector('main');
  new MutationObserver(() => {
    if (queued || !WR.D || !['draft', 'team', 'plan'].includes(WR.page)) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      everyone();
      for (const s of $('p-' + WR.page).querySelectorAll('.player>summary strong:not([data-s])')) {
        s.dataset.s = 1;
        const n = s.textContent.trim(),
          id = all.has('c:' + n) && !WR.D.free_agents.some((p) => p.name === n) ? 'c:' + n : names.get(n);
        if (id) {
          const t = document.createElement('template');
          t.innerHTML = star(id, n);
          s.after(t.content);
        }
      }
    });
  }).observe(main, { childList: true, subtree: true });
}
