// Checks the advice on the site's real data: node tests/test_advice.mjs (after build_site.py)
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

await import('../site/advice.js');
const read = f => JSON.parse(fs.readFileSync(new URL(`../site/data/${f}.json`, import.meta.url)));
const F = read('forecast'), D = read('scouting'), A = globalThis.Advice, TEAMS = Object.keys(D.teams);
const at = (cap = D.room.cap, exp = 35) => A.use(F, D, {cap, exp});
at();

test('each free agent lands with one team at most', () => {
  for (const cap of [D.room.cap - 15, D.room.cap, D.room.cap + 10]) {
    at(cap);
    const seen = {};
    for (const t of TEAMS) for (const p of A.signings(t)) {
      assert.ok(!seen[p.id], `${p.name} signed by ${seen[p.id]} and ${t}`);
      seen[p.id] = t;
      assert.equal(A.landing(p).team, t);
      assert.notEqual(p.team, t, `${p.name} listed as an outside signing by his own team`);
      assert.ok(!A.landing(p).others.includes(t));
    }
  }
  at();
});

test('a team never lets a player go and still keeps him, or the reverse', () => {
  for (const t of TEAMS) for (const {p, call} of A.market().teams[t].own) {
    if (call !== 'Let him go') assert.equal(A.landing(p).team, t, `${p.name}: ${call}, but he lands elsewhere`);
    for (const x of TEAMS) if (x !== t && call !== 'Let him go') assert.ok(!A.signings(x).includes(p), p.name);
  }
});

test('nobody hurt, barely used or outplayed is a recommended signing', () => {
  for (const t of TEAMS) for (const p of A.signings(t)) {
    assert.ok(!p.ir, `${t} told to sign ${p.name}, who is on injured reserve`);
    assert.ok(!A.thin(p), `${t} told to sign ${p.name}, who barely played`);
    assert.ok(A.quality(p) >= 45, `${t} told to sign ${p.name}, quality ${A.quality(p)}`);
    assert.ok(A.verdict(p, t)[0] > 0, `${t} told to sign ${p.name}, but the site calls that not realistic`);
  }
});

test('teams stay within their cap room and spread the signings around', () => {
  for (const t of TEAMS) {
    const s = A.signings(t).filter(p => p.pos !== 'QB'), spend = s.reduce((a, p) => a + .5 * A.real(p, t), 0);
    assert.ok(spend <= A.usable(t) + .01, `${t} spends ${spend.toFixed(1)} of ${A.usable(t).toFixed(1)}`);
    assert.equal(new Set(A.signings(t).map(p => p.pos)).size, A.signings(t).length, `${t} doubles up at a position`);
  }
});

test('no quarterback is signed over a settled starter', () => {
  for (const t of TEAMS) if (A.starterQB(t).chance >= .6) assert.ok(!A.signings(t).some(p => p.pos === 'QB'), t);
});

test('a likely playoff team is never told to tear it down or sell', () => {
  for (const t of TEAMS) if (F.teams[t].playoffs >= .5) {
    assert.notEqual(A.way(t).key, 'tear', t);
    assert.equal(A.trades()[t].sell.length, 0, `${t} told to listen on a veteran in a playoff race`);
  }
});

test('close calls say so', () => {
  for (const t of TEAMS) {
    const w = A.way(t), P = D.plans.teams[t];
    assert.equal(A.advise(t).confidence.startsWith('This one is close'), w.close);
    if (!w.close && P.other) assert.ok(P.sure[P.best] >= .6, `${t} is presented as clear at ${P.sure[P.best]}`);
  }
});

test('a veteran is bought by one team, and only from a team that would listen', () => {
  const T = A.trades(), seen = new Set();
  for (const t of TEAMS) for (const v of T[t].buy) {
    assert.ok(!seen.has(v.id), v.name);
    seen.add(v.id);
    assert.ok(T[v.team].sell.some(x => x.id === v.id));
  }
});

test('few snaps are pulled toward average, and injuries count', () => {
  const p = {...D.free_agents.find(p => p.pos === 'QB'), skills: {passing: 95, accuracy: 95}, impact: 60, ir: false}, w = {passing: .5, accuracy: .5};
  assert.ok(A.faFit({...p, share: .2}, w, p.team) < A.faFit({...p, share: .9}, w, p.team));
  assert.ok(A.faFit({...p, share: .9, ir: true}, w, p.team) < A.faFit({...p, share: .9}, w, p.team));
});

test('the market can run without a team, for a user who plays general manager', () => {
  const t = 'NYJ', p = D.free_agents.find(p => p.team !== t && p.type === 'Unrestricted'), m = A.market({skip: [t], taken: [p.id]});
  assert.equal(m.teams[t], undefined);
  assert.equal(m.land[p.id], undefined);
  assert.ok(Object.values(m.land).every(x => x.team !== t));
  assert.equal(A.market().land[p.id] !== undefined, true);
});

test('every team opens with a line of its own', () => {
  const said = TEAMS.map(t => A.facts(t) + A.way(t).why);
  assert.equal(new Set(said).size, TEAMS.length);
  for (const s of said) assert.ok(!/undefined|NaN|null/.test(s), s);
});

test('every plan reads cleanly', () => {
  for (const t of TEAMS) {
    const s = JSON.stringify([A.advise(t), A.arrivals(t).slice(0, 5).map(x => x[1]), D.free_agents.map(p => A.landText(p))]);
    assert.ok(!/undefined|NaN|\[object/.test(s), `${t}: ${s.match(/.{40}(undefined|NaN|\[object).{20}/)?.[0]}`);
    assert.ok(A.advise(t).steps.length >= 2, t);
  }
});
