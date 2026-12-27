// Be the GM: cut, keep, trade, sign and draft for one team, and watch cap room and needs move.
{
  const { S, $, esc, ord, dt, m0, m1, pct, POS, SLOTS, real, wants, faFit, last } = WR,
    { page, short, mine, keep, and, sum } = FX,
    O = OFFICE;
  const STEPS = [
    ['own', 'Your players'],
    ['trade', 'Trades'],
    ['sign', 'Free agents'],
    ['draft', 'Draft'],
    ['report', 'Report'],
  ];
  let step = 'own',
    pos = null,
    all = false,
    deal = { with: null, give: [], get: [] },
    team = null,
    made = null;
  const game = () => {
    const m = mine().gm;
    return (m[S.team] = { ...O.fresh(), ...m[S.team] });
  };
  const years = (p) =>
    [p.age && `age ${Math.floor(p.age)}`, p.end && `signed through ${p.end}`].filter(Boolean).join(', ');
  const row = (p, detail, nums, btn, cls = '') =>
    `<div class="gm-row ${cls}"><div><strong>${esc(p.name)}</strong> <span class="tag">${dt(p.pos)}</span><div class="small dim">${detail}</div></div><div class="gm-n">${nums.map(([a, b]) => `<div><b>${a}</b><span class="small dim">${b}</span></div>`).join('')}</div><div class="gm-b">${btn}</div></div>`;
  const act = (k, id, l, on, off) =>
    `<button class="chip" data-act="${k}" data-id="${esc(id)}" aria-pressed="${!!on}"${off ? ' disabled' : ''}>${l}</button>`;
  const price = (p, t) => (p.type === 'Restricted' ? `${m0(real(p, t))}` : m0(real(p, t)));
  function clean(g) {
    // drop moves that no longer make sense after a data update
    const ros = new Set(O.roster(S.team).map((p) => p.id)),
      fa = new Map(WR.D.free_agents.map((p) => [p.id, p]));
    g.trades = g.trades.filter((d) =>
      d.give
        .concat(d.get)
        .every(
          (x) =>
            x.kind !== 'player' ||
            (FX.X.contracts[d.give.includes(x) ? S.team : d.with] || []).some((c) => c[0] === x.id),
        ),
    );
    const away = new Set(g.trades.flatMap((d) => d.give.map((x) => x.id)));
    g.cut = g.cut.filter((i) => ros.has(i) && !away.has(i));
    g.sign = g.sign.filter((i) => fa.has(i) && fa.get(i).team !== S.team);
    g.resign = g.resign.filter((i) => fa.get(i)?.team === S.team);
    if (g.tag && fa.get(g.tag)?.team !== S.team) g.tag = null;
  }
  const market = (st) => {
    const f = self.Advice?.market;
    if (!f) return null;
    try {
      return f({
        skip: [S.team],
        taken: [...st.g.sign, ...st.g.resign, ...(st.g.tag ? [st.g.tag] : [])],
        cut: cutPlayers(st),
      });
    } catch (e) {
      console.error(e);
      return null;
    }
  };
  const cutPlayers = (st) =>
    st.g.cut
      .map((id) => O.card(id))
      .filter(Boolean)
      .map((p) => ({ ...p, type: 'Unrestricted', stay: 0, end: WR.D.season }));

  function own(st) {
    const g = st.g,
      ros = O.roster(S.team),
      fa = WR.D.free_agents
        .filter((p) => p.team === S.team)
        .sort((a, b) => real(b, S.team) - real(a, S.team)),
      main = ros.filter((p) => all || p.cap >= 4 || (p.impact ?? 0) >= 60),
      traded = new Set(st.gone.map((p) => p.id));
    return `<h3>Contracts running out</h3><p class="small dim">Keep them at the realistic price, or use the one franchise tag. About half of a new deal’s yearly price counts in 2027.</p>
  <div class="gm-list">${
    fa
      .slice(0, all ? 99 : 10)
      .map((p) =>
        row(
          p,
          `${years({ age: p.age })}${p.stay != null ? `, ${pct(p.stay)} chance he’d stay` : ''}`,
          [
            [m0(real(p, S.team)), 'a year'],
            [p.impact ?? 0, 'next-year grade'],
          ],
          act('resign', p.id, g.resign.includes(p.id) ? 'Kept' : 'Keep', g.resign.includes(p.id)) +
            (p.type === 'Unrestricted' && real(p, S.team) >= 8
              ? act(
                  'tag',
                  p.id,
                  g.tag === p.id ? 'Tagged' : `Tag, ${m0(WR.D.room.tags[p.pos])}`,
                  g.tag === p.id,
                )
              : ''),
          g.resign.includes(p.id) || g.tag === p.id ? 'on' : '',
        ),
      )
      .join('') || '<p class="dim">Nobody.</p>'
  }</div>
  <h3 style="margin-top:28px">Signed for ${WR.D.season + 1}</h3><p class="small dim">Dead money is what stays on your cap after a cut.</p>
  <div class="gm-list">${main
    .map((p) => {
      const s = p.cap - p.dead,
        c = g.cut.includes(p.id),
        t = traded.has(p.id) && !c;
      return row(
        p,
        years(p),
        [
          [m1(p.cap), 'cap hit'],
          [
            Math.abs(s) < 0.05
              ? 'Nothing'
              : `<span class="${s > 0 ? 'good' : 'bad'}">${m1(Math.abs(s))}</span>`,
            s > -0.05 ? 'saved if cut' : 'cost to cut',
          ],
          [m1(Math.max(0, p.dead)), 'dead money'],
        ],
        t ? '<span class="tag cold">Traded</span>' : act('cut', p.id, c ? 'Cut' : 'Cut him', c),
        c ? 'off' : '',
      );
    })
    .join('')}</div>
  <button class="chip" data-act="all">${all ? 'Show fewer' : 'Show everyone'}</button>`;
  }

  function trade(st) {
    const g = st.g,
      T = S.team,
      teams = Object.keys(WR.F.teams)
        .filter((t) => t !== T)
        .sort((a, b) => (WR.nm(a) < WR.nm(b) ? -1 : 1));
    if (!teams.includes(deal.with)) deal = { with: teams[0], give: [], get: [] };
    const W = deal.with,
      players = (t) =>
        (t === T
          ? st.roster.concat(st.got)
          : O.roster(t).filter((p) => !g.trades.some((d) => d.get.some((x) => x.id === p.id)))
        )
          .filter((p) => p.worth >= 1.5)
          .map((p) => ({ ...p, kind: 'player', v: O.value(p) }))
          .sort((a, b) => b.v - a.v);
    const picks = (t) => [
      ...st.order
        .filter((o) => o.owner === t && !g.draft[o.pick])
        .map((o) => ({ kind: 'pick', id: 'p' + o.pick, pick: o.pick, round: o.round })),
      ...MOCK.future(t).filter((x) => !g.trades.some((d) => d.give.concat(d.get).some((y) => y.id === x.id))),
    ];
    const name = (x) => (x.kind === 'player' ? x.name : MOCK.label(x)),
      pool = { give: [...players(T), ...picks(T)], get: [...players(W), ...picks(W)] };
    for (const s of ['give', 'get']) deal[s] = deal[s].filter((x) => pool[s].some((y) => y.id === x.id));
    const side = (
      s,
      t,
    ) => `<div><h3>${s === 'give' ? `The ${short(T)} send` : `The ${short(W)} send`}</h3><ul class="gm-chips">${deal[s].map((x) => `<li><span>${esc(name(x)[0].toUpperCase() + name(x).slice(1))}${x.kind === 'player' ? ` <span class="small dim">${dt(x.pos)}, ${m0(x.cap - x.left)} cap hit</span>` : ''}</span><button class="chip" data-drop="${s}" data-id="${x.id}" aria-label="Remove ${esc(name(x))}">✕</button></li>`).join('') || '<li class="dim">Nothing yet</li>'}</ul>
    <select data-add="${s}" aria-label="Add to the ${esc(last(t))} side"><option value="">Add a player or pick</option><optgroup label="Picks">${pool[
      s
    ]
      .filter((x) => x.kind !== 'player' && !deal[s].some((y) => y.id === x.id))
      .map((x) => `<option value="${x.id}">${esc(name(x)[0].toUpperCase() + name(x).slice(1))}</option>`)
      .join('')}</optgroup><optgroup label="Players">${pool[s]
      .filter((x) => x.kind === 'player' && !deal[s].some((y) => y.id === x.id))
      .map(
        (x) =>
          `<option value="${x.id}"${s === 'get' && O.untouchable(x) ? ' disabled' : ''}>${esc(x.name)}, ${dt(x.pos)}${s === 'get' && O.untouchable(x) ? ' (not for sale)' : ''}</option>`,
      )
      .join('')}</optgroup></select></div>`;
    const d = O.deal(deal.give, deal.get),
      top = Math.max(d.give, d.get, 0.001),
      full = deal.give.length && deal.get.length;
    return `<label class="row">Trade with <select data-with>${WR.opts(teams, W, WR.nm)}</select></label>
  <div class="two gm-deal">${side('give', T)}${side('get', W)}</div>
  <div class="odds" style="margin:18px 0 8px"><div><span>You send</span><span class="meter"><i style="width:${(d.give / top) * 100}%"></i></span><b>${Math.round(d.give * 1000)}</b></div><div><span>You get</span><span class="meter"><i style="width:${(d.get / top) * 100}%"></i></span><b>${Math.round(d.get * 1000)}</b></div></div>
  <p><b>${!full ? 'Add something to each side.' : d.ok ? (d.give > d.get * 1.35 ? `The ${short(W)} say yes before you finish the sentence. You’re overpaying.` : `The ${short(W)} would take it.`) : d.close ? `The ${short(W)} want a little more.` : `The ${short(W)} hang up.`}</b></p>
  <button class="chip" data-act="trade"${d.ok ? '' : ' disabled'}>Make the trade</button>
  <p class="small dim" style="margin-top:12px">The first pick in the draft is worth 1,000. Pick values come from real trades. Player values are a rough guess from age, pay and contract, and real trades often stray far from them.</p>
  ${g.trades.length ? `<h3 style="margin-top:22px">Trades made</h3><ul class="gm-chips">${g.trades.map((x, i) => `<li><span>Sent ${esc(and(x.give.map(name)))} to the ${short(x.with)} for ${esc(and(x.get.map(name)))}</span>${act('untrade', i, 'Undo')}</li>`).join('')}</ul>` : ''}`;
  }

  function sign(st) {
    const T = S.team,
      g = st.g,
      rank = WR.D.positions
        .map((p) => [p, O.after(st, p)])
        .sort((a, b) => b[1] - a[1])
        .map((x) => x[0]);
    if (!pos) pos = rank[0];
    const w = wants(T, pos, 'auto'),
      L = [...WR.D.free_agents.filter((p) => p.team !== T && p.pos === pos)]
        .map((p) => [p, faFit(p, w, T)])
        .sort((a, b) => b[1] - a[1])
        .slice(0, all ? 40 : 12),
      mk = made;
    const talk = (p) => {
      const x = mk?.land?.[p.id];
      return x?.team
        ? x.stays
          ? `Likely to stay with the ${short(p.team)}`
          : `Otherwise headed to the ${short(x.team)}`
        : p.stay != null
          ? `${pct(p.stay)} chance he stays with the ${short(p.team)}`
          : '';
    };
    return `<div class="row" style="margin-bottom:8px">${rank.map((p) => `<button class="chip" data-pos="${p}" aria-pressed="${p === pos}">${dt(p)}</button>`).join('')}</div>
  <p class="small dim">Positions run from your biggest need to your smallest. ${POS[pos]}: ${O.open(st, pos)} of ${SLOTS[pos]} starting ${SLOTS[pos] === 1 ? 'spot' : 'spots'} open. A new deal counts for about half its yearly price in the first year.</p>
  <div class="gm-list">${L.map(([p, f]) => {
    const on = g.sign.includes(p.id);
    return row(
      p,
      [
        `${last(p.team)}, ${years({ age: p.age })}${p.ir ? ', on injured reserve' : ''}${p.type === 'Restricted' ? ', restricted' : ''}`,
        talk(p),
      ]
        .filter(Boolean)
        .join('. '),
      [
        [price(p, T), 'a year'],
        [f, 'fit'],
      ],
      act('sign', p.id, on ? 'Signed' : 'Sign', on),
      on ? 'on' : '',
    );
  }).join('')}</div><button class="chip" data-act="all">${all ? 'Show fewer' : 'Show more'}</button>`;
  }

  const draftRun = (st) =>
    MOCK.run({
      rounds: 7,
      set: st.g.draft,
      order: st.order,
      hold: S.team,
      needOf: (t, p) => (t === S.team ? O.after(st, p) : WR.need(t, p)),
      stop: (o) => o.owner === S.team && !st.g.draft[o.pick],
    });
  function draft(st) {
    const T = S.team,
      g = st.g,
      r = draftRun(st),
      me = st.picks.filter((o) => g.draft[o.pick]),
      since = r.picks.filter((p) => p.team !== T).slice(-8);
    const done = me.length
      ? `<h3 style="margin-top:26px">Your class</h3><div class="gm-list">${st.rookies
          .map(({ o, p }) =>
            row(
              p,
              `${esc(p.school)}, ${ord(p.rank)} on the boards`,
              [
                [o.pick, 'pick'],
                [Math.round(O.rookieImpact(o.pick, p.pos)), 'typical grade'],
              ],
              act('undraft', o.pick, 'Undo'),
              'on',
            ),
          )
          .join('')}</div>`
      : '';
    if (!st.picks.length) return '<p>No picks this year. Trade for one.</p>';
    if (!r.at) return `<p><b>Your draft is done.</b></p>${done}`;
    const L = r.left
      .map((x) => [
        x,
        Math.log(Math.max(x.rank, r.at.pick) / x.rank) * 30 -
          (Math.max(0, x.rank - r.at.pick) * 45) / r.at.pick +
          0.35 * O.after(st, x.pos),
      ])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map((x) => x[0]);
    return `<h3>On the clock: round ${r.at.round}, pick ${r.at.pick}</h3>${since.length ? `<p class="small dim">Just taken: ${since.map((p) => `${esc(p.player.name)} (${short(p.team)}, ${p.pick})`).join(', ')}.</p>` : ''}
  <div class="row" style="margin:8px 0">${act('auto', '', 'Pick for me')}${act('autoall', '', 'Finish my draft')}</div>
  <div class="gm-list">${L.map((x) => row(x, `${esc(x.school)}. ${ord(x.rank)} on the boards${x.line ? `. ${esc(x.line)}` : ''}`, [[Math.round(O.after(st, x.pos)), `${dt(x.pos)} need`]], act('draft', x.name, 'Draft'))).join('')}</div>${done}`;
  }

  function report(st) {
    const N = WR.D.positions
        .map((p) => [p, WR.need(S.team, p), O.after(st, p), O.open(st, p)])
        .sort((a, b) => b[1] - a[1]),
      left = N.filter((x) => x[3]),
      best = [...N].sort((a, b) => b[1] - b[2] - (a[1] - a[2]))[0],
      worst = [...N].sort((a, b) => b[2] - a[2])[0],
      unused = st.picks.filter((o) => !st.g.draft[o.pick]).length,
      moves = st.lines.length;
    if (!moves) return '<p>No moves yet. Start with your own players.</p>';
    const mk = made?.land,
      lost = mk
        ? WR.D.free_agents
            .filter(
              (p) =>
                p.team === S.team && mk[p.id] && mk[p.id].team && !mk[p.id].stays && mk[p.id].team !== S.team,
            )
            .slice(0, 6)
        : [];
    return `<ul class="todo"><li>${st.room < 0 ? `You’re ${m1(-st.room)} over the cap. Cut or trade someone before the league year opens.` : `${m1(st.room)} in cap room left.`}</li>
  <li>${best[1] - best[2] >= 3 ? `Biggest fix: ${POS[best[0]].toLowerCase()}, from a need of ${Math.round(best[1])} to ${Math.round(best[2])}.` : 'Your needs have barely moved.'}</li>
  <li>${left.length ? `Starting spots still open: ${and(left.map((x) => `${x[3]} at ${POS[x[0]].toLowerCase()}`))}.` : 'Every starting spot is filled.'}</li>
  <li>Top need now: ${POS[worst[0]].toLowerCase()}.</li>${unused ? `<li>${unused} draft ${unused === 1 ? 'pick' : 'picks'} still to use.</li>` : ''}</ul>
  <h3 style="margin-top:22px">Needs, before and after</h3>${FX.table(
    ['Position', '#Before', '#After', '#Open spots'],
    N.map(
      ([p, a, b, o]) =>
        `<tr><td>${POS[p]}<td class="n">${Math.round(a)}<td class="n"><b class="${b < a - 1 ? 'good' : b > a + 1 ? 'bad' : ''}">${Math.round(b)}</b><td class="n">${o || ''}</tr>`,
    ),
  )}
  <h3 style="margin-top:22px">Where the cap went</h3>${FX.table(['Move', `#${WR.D.season + 1} cap`], [`<tr><td>Projected room<td class="n">${m1(st.start)}</tr>`, ...st.lines.map(([a, x]) => `<tr><td>${esc(a)}<td class="n ${x < 0 ? '' : 'good'}">${x >= 0 ? '+' : ''}${m1(x)}</tr>`), `<tr><td><b>Left</b><td class="n"><b class="${st.room < 0 ? 'bad' : ''}">${m1(st.room)}</b></tr>`])}
  ${lost.length ? `<h3 style="margin-top:22px">Who you let walk</h3><ul class="todo">${lost.map((p) => `<li>${esc(p.name)}, ${dt(p.pos)}, probably signs with the ${short(mk[p.id].team)}.</li>`).join('')}</ul>` : ''}`;
  }

  const VIEW = { own, trade, sign, draft, report };
  function draw(el) {
    const T = S.team;
    if (team !== T) {
      team = T;
      pos = null;
      all = false;
      deal = { with: null, give: [], get: [] };
    }
    const g = game();
    clean(g);
    const st = O.state(T, g);
    made = step === 'sign' || step === 'report' ? market(st) : null;
    const body = VIEW[step](st),
      N = WR.D.positions.map((p) => [p, WR.need(T, p), O.after(st, p)]).sort((a, b) => b[1] - a[1]),
      n = st.lines.length;
    el.innerHTML = `<h2>Be the GM</h2><p>Run the ${short(T)}’ ${WR.D.season + 1} offseason. Your moves are saved in this browser.</p>
  <div class="gm-top"><div class="gm-cap"><div class="small">Cap room</div><span class="num${st.room < 0 ? ' bad' : ''}">${m1(st.room)}</span><div class="small dim">${n ? `started at ${m1(st.start)}` : 'before any moves'}</div></div>
  <div class="gm-needs" aria-label="Need by position, before and after your moves">${N.map(([p, a, b]) => `<div title="${POS[p]}: ${Math.round(a)} before, ${Math.round(b)} now"><span class="gm-bar"><i style="height:${b}%"></i><u style="bottom:${a}%"></u></span><b class="small">${dt(p)}</b><span class="small ${b < a - 1 ? 'good' : b > a + 1 ? 'bad' : 'dim'}">${Math.round(b)}</span></div>`).join('')}</div></div>
  <p class="small dim">Bars show how badly each position needs help. The line marks where it started.</p>
  <div class="row gm-steps" style="margin:14px 0 18px">${STEPS.map(([k, l]) => `<button class="chip" data-step="${k}" aria-pressed="${k === step}">${l}</button>`).join('')}${n || g.trades.length ? '<button class="chip" data-act="reset">Start over</button>' : ''}</div>${body}`;
  }
  page('gm', { group: 'team', label: 'Be the GM' }, draw);

  const el = $('p-gm'),
    again = (at) => {
      keep();
      WR.draw();
      at && el.querySelector(at)?.focus({ preventScroll: true });
    },
    flip = (a, x) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x]);
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset,
      g = game();
    if (d.step) {
      step = d.step;
      all = false;
      return again(`[data-step="${step}"]`);
    }
    if (d.pos) {
      pos = d.pos;
      return again(`[data-pos="${pos}"]`);
    }
    if (d.drop) {
      deal[d.drop] = deal[d.drop].filter((x) => x.id !== d.id);
      return again(`[data-add="${d.drop}"]`);
    }
    const st = () => O.state(S.team, g),
      one = () => {
        const s = st(),
          r = draftRun(s);
        if (!r.at) return false;
        const best = MOCK.run({
          rounds: 7,
          set: g.draft,
          order: s.order,
          trades: false,
          needOf: (t, p) => (t === S.team ? O.after(s, p) : WR.need(t, p)),
          stop: (o) => o.pick > r.at.pick,
        }).picks.find((p) => p.pick === r.at.pick);
        const x = best && r.left.includes(best.player) ? best.player : r.left[0];
        if (!x) return false;
        g.draft[r.at.pick] = x.name;
        return true;
      };
    switch (d.act) {
      case 'all':
        all = !all;
        break;
      case 'cut':
        g.cut = flip(g.cut, d.id);
        break;
      case 'sign':
        g.sign = flip(g.sign, d.id);
        break;
      case 'resign':
        g.resign = flip(g.resign, d.id);
        if (g.tag === d.id) g.tag = null;
        break;
      case 'tag':
        g.tag = g.tag === d.id ? null : d.id;
        g.resign = g.resign.filter((x) => x !== d.id);
        break;
      case 'trade':
        g.trades.push({ with: deal.with, give: deal.give, get: deal.get });
        deal = { with: deal.with, give: [], get: [] };
        break;
      case 'untrade':
        g.trades.splice(+d.id);
        break;
      case 'draft': {
        const r = draftRun(st());
        if (r.at) g.draft[r.at.pick] = d.id;
        break;
      }
      case 'undraft':
        for (const k in g.draft) if (+k >= +d.id) delete g.draft[k];
        break;
      case 'auto':
        one();
        break;
      case 'autoall':
        while (one());
        break;
      case 'reset':
        mine().gm[S.team] = O.fresh();
        step = 'own';
        break;
      default:
        return;
    }
    again(d.id && d.act !== 'draft' ? `[data-act="${d.act}"][data-id="${CSS.escape(d.id)}"]` : null);
  };
  el.onchange = (e) => {
    const d = e.target.dataset;
    if ('with' in d) {
      deal = { with: e.target.value, give: [], get: [] };
      again('[data-with]');
    } else if (d.add && e.target.value) {
      const T = S.team,
        t = d.add === 'give' ? T : deal.with,
        id = e.target.value,
        st = O.state(T, game());
      const p = (d.add === 'give' ? st.roster.concat(st.got) : O.roster(t)).find((x) => x.id === id),
        o = st.order.find((o) => 'p' + o.pick === id),
        f = MOCK.future(t).find((x) => x.id === id);
      const x = p
        ? { ...p, kind: 'player' }
        : o
          ? { kind: 'pick', id, pick: o.pick, round: o.round }
          : f
            ? { ...f, kind: 'pick' }
            : null;
      if (x && deal[d.add].length < 6) deal[d.add].push(x);
      again(`[data-add="${d.add}"]`);
    }
  };
}
