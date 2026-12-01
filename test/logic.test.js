import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../shared/defaults.js';
import { apply } from '../shared/actions.js';
import { drawBracket, validateResult, groupStandings, computeOverall, computePlacements, compStatus, publicView } from '../shared/logic.js';

const run = (s, a) => apply(s, { force: true, ...a });

function setupTeamComp(s, key) {
  const ids = s.teams.map((t) => t.id);
  run(s, { type: 'comp.setParticipants', comp: key, teamIds: ids, confirmed: true });
  run(s, { type: 'comp.setGroups', comp: key, groups: [{ name: 'בית א', teamIds: ids.slice(0, 4) }, { name: 'בית ב', teamIds: ids.slice(4) }] });
  run(s, { type: 'comp.confirmGroups', comp: key });
  run(s, { type: 'comp.generateSchedule', comp: key, startTime: '09:00', interval: 10, locations: 'מגרש 1, מגרש 2' });
}

test('TT draw: 14 players, no same-class R1, byes spread', () => {
  const players = [];
  for (let t = 1; t <= 7; t++) for (let k = 0; k < 2; k++) players.push({ id: `p${t}${k}`, teamId: `t${t}` });
  for (let i = 0; i < 300; i++) {
    const { size, byes, pairs } = drawBracket(players);
    assert.equal(size, 16); assert.equal(byes, 2); assert.equal(pairs.length, 8);
    const team = (id) => players.find((p) => p.id === id)?.teamId;
    assert.equal(pairs.filter(([, b]) => b === null).length, 2);
    for (const [a, b] of pairs) { assert.ok(a); if (b) assert.notEqual(team(a), team(b)); }
    // same-class reps are in opposite halves
    const flat = pairs.flat();
    for (let t = 1; t <= 7; t++) {
      const pos = flat.map((id, i) => (team(id) === `t${t}` ? i : -1)).filter((i) => i >= 0);
      assert.ok(pos[0] < 8 !== pos[1] < 8, 'reps should be in different halves');
    }
    // one bye per half
    const byeIdx = pairs.map(([, b], i) => (b ? -1 : i)).filter((i) => i >= 0);
    assert.ok(byeIdx[0] < 4 && byeIdx[1] >= 4);
  }
});

test('TT score validation 21 / win by 2', () => {
  const c = defaultState().competitions.tabletennis;
  const g = { a: 'x', b: 'y', stage: 'r16' };
  assert.equal(validateResult(c, g, { scoreA: 21, scoreB: 15 }).winner, 'a');
  assert.equal(validateResult(c, g, { scoreA: 22, scoreB: 24 }).winner, 'b');
  assert.throws(() => validateResult(c, g, { scoreA: 21, scoreB: 20 }));
  assert.throws(() => validateResult(c, g, { scoreA: 25, scoreB: 22 }));
  assert.throws(() => validateResult(c, g, { scoreA: 19, scoreB: 10 }));
  assert.throws(() => validateResult(c, { ...g, b: 'x' }, { scoreA: 21, scoreB: 0 }));
});

test('Pochivoli 15 points, optional win by 2', () => {
  const c = defaultState().competitions.pochivoli;
  const g = { a: 'x', b: 'y', stage: 'group' };
  assert.equal(validateResult(c, g, { scoreA: 15, scoreB: 14 }).winner, 'a');
  assert.throws(() => validateResult(c, g, { scoreA: 16, scoreB: 14 }));
  c.winBy2 = true;
  assert.throws(() => validateResult(c, g, { scoreA: 15, scoreB: 14 }));
  assert.equal(validateResult(c, g, { scoreA: 16, scoreB: 14 }).winner, 'a');
});

test('Dodgeball: winner only allowed', () => {
  const c = defaultState().competitions.dodgeball;
  assert.equal(validateResult(c, { a: 'x', b: 'y', stage: 'sf' }, { winner: 'b' }).winner, 'b');
  assert.throws(() => validateResult(c, { a: 'x', b: 'y', stage: 'sf' }, {}));
  assert.throws(() => validateResult(c, { a: 'x', b: 'y', stage: 'sf' }, { scoreA: 3, scoreB: 1, winner: 'b' }));
});

test('group schedule: round robin 4+3 = 9 games, no clashes in a time slot', () => {
  const s = defaultState();
  setupTeamComp(s, 'basketball');
  const games = s.games.filter((g) => g.comp === 'basketball');
  assert.equal(games.length, 9);
  const byTime = {};
  games.forEach((g) => (byTime[g.time] ||= []).push(g));
  for (const list of Object.values(byTime)) {
    const ids = list.flatMap((g) => [g.a, g.b]);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(list.length <= 2);
  }
  // each pair once
  const pairs = new Set(games.map((g) => [g.a, g.b].sort().join()));
  assert.equal(pairs.size, 9);
});

function playAllGroups(s, key, scoreFn) {
  for (const g of s.games.filter((g) => g.comp === key && g.stage === 'group')) {
    const [a, b] = scoreFn(g);
    run(s, { type: 'game.result', id: g.id, scoreA: a, scoreB: b });
  }
}
const strength = (id) => 10 - Number(id.slice(1)); // t1 strongest

test('full team competition flow: standings, semis, final, placements, re-edit', () => {
  const s = defaultState();
  setupTeamComp(s, 'basketball');
  playAllGroups(s, 'basketball', (g) => (strength(g.a) > strength(g.b) ? [20, 10] : [10, 20]));
  const [A, B] = s.competitions.basketball.groups;
  const sa = groupStandings(s, 'basketball', A);
  assert.deepEqual(sa.rows.map((r) => r.teamId), ['t1', 't2', 't3', 't4']);
  assert.equal(sa.rows[0].pts, 9); assert.ok(sa.complete);
  run(s, { type: 'ko.createFromGroups', comp: 'basketball' });
  const ko = () => s.games.filter((g) => g.comp === 'basketball' && g.stage !== 'group');
  const sf = ko().filter((g) => g.stage === 'sf').sort((a, b) => a.slot - b.slot);
  assert.deepEqual([sf[0].a, sf[0].b, sf[1].a, sf[1].b], ['t1', 't6', 't5', 't2']);
  assert.equal(compStatus(s, 'basketball').key, 'sf');
  run(s, { type: 'game.result', id: sf[0].id, scoreA: 30, scoreB: 20 });
  run(s, { type: 'game.result', id: sf[1].id, scoreA: 18, scoreB: 25 });
  const final = ko().find((g) => g.stage === 'final');
  const third = ko().find((g) => g.stage === 'third');
  assert.deepEqual([final.a, final.b, third.a, third.b], ['t1', 't2', 't6', 't5']);
  // change SF result before final played -> final participant changes
  run(s, { type: 'game.result', id: sf[1].id, scoreA: 30, scoreB: 25 });
  assert.equal(final.b, 't5'); assert.equal(third.b, 't2');
  run(s, { type: 'game.result', id: final.id, scoreA: 40, scoreB: 35 });
  run(s, { type: 'game.result', id: third.id, scoreA: 10, scoreB: 12 });
  const p = computePlacements(s, 'basketball');
  assert.deepEqual([p.first, p.second, p.third], ['t1', 't5', ['t2']]);
  run(s, { type: 'placements.confirm', comp: 'basketball' });
  assert.equal(compStatus(s, 'basketball').key, 'done');
  // changing SF after final played requires confirmation and cascades
  assert.throws(() => apply(s, { type: 'game.result', id: sf[1].id, scoreA: 20, scoreB: 25 }), /CONFIRM|כבר/);
  run(s, { type: 'game.result', id: sf[1].id, scoreA: 20, scoreB: 25 });
  assert.equal(final.status, 'scheduled'); assert.equal(final.b, 't2');
  assert.equal(s.competitions.basketball.placements.confirmed, false);
  // group results untouched
  assert.equal(groupStandings(s, 'basketball', A).rows[0].pts, 9);
});

test('h2h tiebreak in 3-way group', () => {
  const s = defaultState();
  setupTeamComp(s, 'pochivoli');
  const B = s.competitions.pochivoli.groups[1]; // t5,t6,t7: circular wins -> tie on points, h2h tie, diff decides
  const res = { 't5-t6': [15, 5], 't6-t7': [15, 10], 't7-t5': [15, 13] };
  playAllGroups(s, 'pochivoli', (g) => {
    const k = `${g.a}-${g.b}`, r = `${g.b}-${g.a}`;
    if (res[k]) return res[k];
    if (res[r]) return [...res[r]].reverse();
    return strength(g.a) > strength(g.b) ? [15, 0] : [0, 15];
  });
  const st = groupStandings(s, 'pochivoli', B);
  assert.deepEqual(st.rows.map((r) => r.teamId), ['t5', 't7', 't6']); // h2h diffs: t5 +8, t7 -3, t6 -5
});

test('TT full tournament & overall ranking with combined reps', () => {
  const s = defaultState();
  s.teams.forEach((t) => [0, 1].forEach((k) => run(s, { type: 'tt.addPlayer', name: `${t.name} שחקן ${k + 1}`, teamId: t.id })));
  assert.throws(() => run(s, { type: 'tt.addPlayer', name: 'עודף', teamId: 't1' }));
  run(s, { type: 'tt.generate' });
  assert.equal(publicView(s).games.filter((g) => g.comp === 'tabletennis').length, 0, 'draft hidden');
  assert.throws(() => run(s, { type: 'game.result', id: s.games[0].id, scoreA: 21, scoreB: 3 }));
  run(s, { type: 'tt.lock' });
  const tt = () => s.games.filter((g) => g.comp === 'tabletennis');
  assert.equal(tt().filter((g) => g.status === 'bye').length, 2);
  // play rounds: lower player id string wins
  const order = ['r16', 'qf', 'sf', 'third', 'final'];
  for (const st of order) {
    for (const g of tt().filter((g) => g.stage === st && g.status === 'scheduled')) {
      assert.ok(g.a && g.b, `participants set for ${st}`);
      run(s, { type: 'game.result', id: g.id, scoreA: g.a < g.b ? 21 : 10, scoreB: g.a < g.b ? 10 : 21 });
    }
  }
  const p = computePlacements(s, 'tabletennis');
  assert.ok(p.complete);
  assert.ok(p.first && p.second && p.third.length === 1);
  run(s, { type: 'placements.confirm', comp: 'tabletennis' });
  const o = computeOverall(s);
  assert.equal(o.final, false);
  const team = (pid) => s.competitions.tabletennis.players.find((x) => x.id === pid).teamId;
  const top = o.rows[0];
  assert.ok(top.total >= 50);
  assert.equal(o.rows.reduce((a, r) => a + r.total, 0), 120);
  assert.ok(team(p.first));
});

test('overall final only when all four confirmed, points & tiebreak', () => {
  const s = defaultState();
  const fake = (k, first, second, third) => (s.competitions[k].placements = { confirmed: true, first, second, third });
  fake('basketball', 't1', 't2', ['t3']);
  fake('dodgeball', 't2', 't1', ['t4']);
  fake('pochivoli', 't3', 't1', ['t2']);
  assert.equal(computeOverall(s).final, false);
  s.competitions.tabletennis.players = [{ id: 'pa', teamId: 't1' }, { id: 'pb', teamId: 't2' }, { id: 'pc', teamId: 't1' }];
  fake('tabletennis', 'pb', 'pa', ['pc']);
  const o = computeOverall(s);
  assert.equal(o.final, true);
  const r = Object.fromEntries(o.rows.map((x) => [x.teamId, x]));
  assert.equal(r.t1.total, 50 + 40 + 40 + 40 + 30); // 200
  assert.equal(r.t2.total, 40 + 50 + 30 + 50); // 170
  assert.equal(o.rows[0].teamId, 't1');
  s.settings.ttCombine = false;
  assert.equal(Object.fromEntries(computeOverall(s).rows.map((x) => [x.teamId, x])).t1.total, 170);
  // tie on total -> firsts decides
  s.settings.ttCombine = true;
  s.competitions.tabletennis.placements = { confirmed: true, first: null, second: null, third: [] };
  s.competitions.basketball.placements = { confirmed: true, first: 't5', second: 't6', third: [] };
  s.competitions.dodgeball.placements = { confirmed: true, first: 't6', second: 't5', third: [] };
  s.competitions.pochivoli.placements = { confirmed: true, first: null, second: null, third: [] };
  const o2 = computeOverall(s);
  assert.equal(o2.rows[0].tied, true);
  s.settings.overallManualOrder = ['t6', 't5'];
  assert.equal(computeOverall(s).rows[0].teamId, 't6');
});
