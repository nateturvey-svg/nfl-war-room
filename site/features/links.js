// Makes what looks clickable clickable: team names lead to that team's plan, player names to the player page,
// and any long table can be sorted by its headers. Works on whatever the other files draw.
{
  const main = document.querySelector('main'),
    AREAS = '.todo li,td,.mk-row,.gone li,.odds span,.side .who,.gm-row,.pl-row,.dt-names',
    CLOSED = 'a,button,summary,select,label,h2,h3,.small',
    NAME = /[A-Z][\p{L}.'’-]*(?: [A-Z][\p{L}.'’-]*){1,3}/gu,
    sorted = {}; // the column each table was last sorted by, so a redraw keeps it
  let teams, queued;
  const word = (n) =>
    n
      .split(' ')
      .map((w) => w.replace(/[^\p{L}\d]/gu, ''))
      .join('-');
  const link = (href, text) => {
    const a = document.createElement('a');
    a.href = href;
    a.className = 'to';
    a.textContent = text;
    return a;
  };
  // The longest run of words that is a player's full name.
  function player(text, people) {
    const words = text.split(' ');
    for (let i = 0; i < words.length - 1; i++)
      for (let j = words.length; j > i + 1; j--) {
        const n = words
          .slice(i, j)
          .join(' ')
          .replace(/(?<!Jr|Sr)\.$/, '');
        if (people.has(n)) return n;
      }
  }
  function names(section) {
    const people = WR.people();
    teams ??= new Map(
      Object.keys(WR.F.teams).flatMap((t) => [
        [WR.nm(t), t],
        [WR.last(t), t],
      ]),
    );
    const walk = document.createTreeWalker(section, NodeFilter.SHOW_TEXT),
      found = [];
    while (walk.nextNode()) {
      const n = walk.currentNode,
        text = n.textContent.trim(),
        e = n.parentElement;
      if (text.length < 4 || !e.closest(AREAS) || e.closest(CLOSED)) continue;
      if (teams.has(text)) found.push([n, text, `#plan-${teams.get(text)}`]);
      else
        for (const [m] of text.matchAll(NAME)) {
          const p = player(m, people);
          if (p) {
            found.push([n, p, `#players-${word(p)}`]);
            break;
          }
        }
    }
    for (const [n, text, href] of found) {
      const after = n.splitText(n.textContent.indexOf(text));
      after.splitText(text.length);
      after.replaceWith(link(href, text));
    }
  }
  // "$12.5M", "<1%", "−3%", "8-6", "3rd" and plain numbers, or null for words.
  function number(s) {
    s = s.trim().replace(/−/g, '-').replace(/,/g, '');
    const rec = s.match(/^(\d+)-(\d+)(?:-(\d+))?$/);
    if (rec) return +rec[1] + (+rec[3] || 0) / 2 - rec[2] / 100;
    if (s.startsWith('<')) return 0.4;
    if (s.startsWith('>')) return 99.6;
    const m = s.match(/^([-+]?)\$?([\d.]+)/);
    return m ? (m[1] === '-' ? -1 : 1) * parseFloat(m[2]) : null;
  }
  function order(table, col, up) {
    const body = table.tBodies[0],
      rows = [...body.rows].map((r) => [r, r.cells[col]?.textContent.trim() || '']),
      nums = rows.map((x) => number(x[1])),
      byNum = nums.filter((x) => x != null).length >= rows.filter((x) => x[1]).length * 0.6;
    rows
      .map(([r, s], i) => [r, byNum ? nums[i] : s || null])
      .sort((a, b) =>
        a[1] == null || b[1] == null
          ? (a[1] == null) - (b[1] == null) // blanks last either way
          : (up ? 1 : -1) * (byNum ? a[1] - b[1] : a[1].localeCompare(b[1])),
      )
      .forEach(([r]) => body.append(r));
    [...table.tHead.rows[0].cells].forEach((h, i) =>
      i === col
        ? h.setAttribute('aria-sort', up ? 'ascending' : 'descending')
        : h.removeAttribute('aria-sort'),
    );
    return byNum;
  }
  function sortable(section) {
    for (const t of section.querySelectorAll('table:not([data-sort])')) {
      const head = t.tHead?.rows[0],
        rows = t.tBodies[0]?.rows;
      if (!head || rows.length < 8 || t.querySelector('td[colspan]')) continue;
      t.dataset.sort = '';
      const key = WR.page + [...head.cells].map((c) => c.textContent).join();
      [...head.cells].forEach((h, i) => {
        if (!h.textContent.trim()) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'by';
        b.append(...h.childNodes);
        h.append(b);
        b.onclick = () => {
          const was = h.getAttribute('aria-sort'),
            first = number(rows[0].cells[i]?.textContent || '') == null; // words start at A, numbers at the top
          const up = was ? was === 'descending' : first;
          order(t, i, up);
          sorted[key] = [i, up];
        };
      });
      if (sorted[key]) order(t, ...sorted[key]);
    }
  }
  const watch = new MutationObserver(() => {
    if (queued || !WR.D) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      const s = main.querySelector('section:not([hidden])');
      if (!s || s.id === 'p-start') return;
      watch.disconnect();
      sortable(s);
      names(s);
      watch.observe(main, { childList: true, subtree: true });
    });
  });
  watch.observe(main, { childList: true, subtree: true });
}
