// Balance check of docs/rules.md, trade included. Not game code: it re-implements the rules by hand, four bots, seat 0 stands in for
// the person with the `steady` reserve. Sums are in units of 10 000 hryvnias. The report is balance.md.
// Usage: node balance-sim.mjs [games per variant, default 5000]
//        ONLY=main|human|tempo|deal|tune node balance-sim.mjs     one block
const N = Number(process.argv[2] ?? 5000);

const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// rules.md section 9, in units of 10 000 hryvnias
const PRICES = [[60, 80], [100, 110, 130], [150, 150, 170], [190, 190, 210], [230, 230, 250], [270, 270, 290], [310, 320, 340], [380, 420]];
function makeBoard(P) {
  const L = P.ladder, F = P.floorCost;
  const street = (g, k) => { const p = PRICES[g][k], b = Math.max(2, Math.round(p / 10 - 4)); return { type: 'street', g, price: p, house: F[g], rent: L.map((m) => b * m) }; };
  const ferry = () => ({ type: 'ferry', price: 200, rent: [25, 50, 100, 200] });
  const util = () => ({ type: 'util', price: 150, rent: [4, 10] });
  const sp = (type, x = {}) => ({ type, ...x });
  return [
  sp('start'), street(0, 0), sp('card'), street(0, 1), sp('tax', { fee: 150 }), ferry(), street(1, 0), sp('card'), street(1, 1), street(1, 2),
  sp('jail'), street(2, 0), util(), street(2, 1), street(2, 2), ferry(), street(3, 0), sp('card'), street(3, 1), street(3, 2),
  sp('rest'), street(4, 0), sp('card'), street(4, 1), street(4, 2), ferry(), street(5, 0), street(5, 1), util(), street(5, 2),
  sp('gojail'), street(6, 0), street(6, 1), sp('card'), street(6, 2), ferry(), sp('card'), street(7, 0), sp('tax', { fee: 100 }), street(7, 1),
  ].map((s, i) => ({ ...s, i }));
}
const BASE = { ladder: [1, 5, 14, 32, 40, 50], floorCost: [50, 60, 100, 140, 140, 150, 160, 200] };
let BOARD = makeBoard(BASE);
if (BOARD[39].rent.join('/') !== '38/190/532/1216/1520/1900' || BOARD[1].rent.join('/') !== '2/10/28/64/80/100') throw new Error('board differs from rules.md');
const FOCUS = { second: 1.3, last: 2, broken: 0.7 };
let PROPS = BOARD.filter((s) => s.price);
const GROUP = [0, 1, 2, 3, 4, 5, 6, 7].map((g) => BOARD.filter((s) => s.g === g).map((s) => s.i));
const CARDS = [['collect', 100], ['collect', 80], ['pay', 60], ['pay', 40], ['perHouse', 25], ['moveTo', 0], ['moveTo', 5], ['jail']];
const SALARY = 200, FINE = 60, RESERVE = [150, 250, 150, 50];
const TIME = { own: 12, offer: 4, build: 3, auctionMine: 8, tradeMine: 15, tradeAnswer: 8, tradeWatch: 3 };
// seconds to watch: a bot turn (measured on the mock-up), an auction without the person (an estimate)
const TEMPO = { calm: [11, 5], usual: [7, 3], fast: [3, 1.5], instant: [0.3, 0] };

function play(P, seed) {
  const rnd = mulberry32(seed), die = () => 1 + Math.floor(rnd() * 6);
  const seats = RESERVE.map((reserve, id) => ({ id, cash: P.startCash ?? 1500, pos: 0, jail: false, out: false, reserve, lastOffer: -99 }));
  let owner = {}; const houses = {};
  let bank = 0, round = 1, turn = 0, personAlive = true;
  const st = { outAt: [], firstFull: 0, fulls: new Set(), allSold: 0, built: 0, firstBuild: 0, sec: 0, auctions: 0, decisions: 0, auctionsMine: 0, auctionSold: 0, auctionRatio: 0, trades: 0, tradesMine: 0, tradeCash: 0 };
  const START_TOTAL = seats.reduce((n, s) => n + s.cash, 0);
  const deedsOf = (id, own = owner) => PROPS.filter((s) => own[s.i] === id).map((s) => s.i);
  const inGroup = (id, g, own = owner) => GROUP[g].filter((i) => own[i] === id).length;
  const hasGroup = (id, g) => inGroup(id, g) === GROUP[g].length;
  const clock = (sec) => { if (personAlive) st.sec += sec; };
  const worth = (s) => s.cash + deedsOf(s.id).reduce((n, i) => n + BOARD[i].price + (houses[i] || 0) * (BOARD[i].house || 0), 0);

  const rentOf = (i, sum) => {
    const t = BOARD[i], o = owner[i];
    if (t.type === 'ferry') return t.rent[deedsOf(o).filter((k) => BOARD[k].type === 'ferry').length - 1];
    if (t.type === 'util') return sum * t.rent[deedsOf(o).filter((k) => BOARD[k].type === 'util').length - 1];
    const h = houses[i] || 0;
    return h ? t.rent[h] : t.rent[0] * (hasGroup(o, t.g) ? 2 : 1);
  };
  const pay = (p, amount, creditor) => {
    while (p.cash < amount) { // houses first, the most built street, tie: the higher index
      const withH = deedsOf(p.id).filter((i) => houses[i] > 0).sort((a, b) => houses[b] - houses[a] || b - a);
      if (!withH.length) break;
      const i = withH[0]; houses[i]--; const v = Math.floor(BOARD[i].house / 2); p.cash += v; bank -= v;
    }
    for (const i of deedsOf(p.id).sort((a, b) => BOARD[a].price - BOARD[b].price || a - b)) { // then deeds, cheapest first
      if (p.cash >= amount) break;
      delete owner[i]; delete houses[i]; const v = Math.floor(BOARD[i].price / 2); p.cash += v; bank -= v;
    }
    const paid = Math.min(p.cash, amount);
    p.cash -= paid; if (creditor) creditor.cash += paid; else bank += paid;
    if (paid < amount) {
      for (const i of deedsOf(p.id)) { delete owner[i]; delete houses[i]; }
      p.out = true; st.outAt.push(round); if (p.id === 0) personAlive = false;
    }
  };
  const credit = (p, n) => { p.cash += n; bank -= n; };

  // --- auction (rules.md section 7) ---
  const completes = (id, i) => BOARD[i].type === 'street' && inGroup(id, BOARD[i].g) === GROUP[BOARD[i].g].length - 1;
  const rivals = (id, i) => GROUP[BOARD[i].g].some((k) => owner[k] !== undefined && owner[k] !== id);
  const auctionValue = (s, i) => {
    const t = BOARD[i];
    if (P.focus && t.type === 'street' && !(s.id === 0 && ['buyer','greedy','passer'].includes(P.seat0))) { const n = inGroup(s.id, t.g), size = GROUP[t.g].length; return t.price * (rivals(s.id, i) ? P.focus.broken : n + 1 === size ? P.focus.last : n ? P.focus.second : 1); }
    if (t.type !== 'street') return t.price * (1 + 0.2 * deedsOf(s.id).filter((k) => BOARD[k].type === t.type).length);
    const size = GROUP[t.g].length, n = inGroup(s.id, t.g);
    let m = n + 1 === size ? 1.5 : n + 1 >= 2 ? 1.25 : 1;
    if (seats.some((o) => o.id !== s.id && !o.out && inGroup(o.id, t.g) === size - 1)) m = Math.max(m, 1.25); // keep it from a rival
    return t.price * m;
  };
  const botLimit = (s, i) => Math.min(s.cash - (completes(s.id, i) ? 0 : s.reserve), auctionValue(s, i));
  const auction = (i) => {
    const t = BOARD[i], start = Math.floor(t.price / 2), step = Math.ceil(t.price / 100) * 10;
    const order = [1, 2, 3, 4].map((k) => seats[(turn + k) % 4]).filter((s) => !s.out); // the seat in turn bids last
    const inn = new Set(order.map((s) => s.id));
    let price = 0, leader = null, idx = 0, asked = false;
    for (;;) {
      let s = null;
      for (let k = 0; k < order.length; k++) { const c = order[(idx + k) % order.length]; if (inn.has(c.id) && c !== leader) { s = c; idx = (idx + k + 1) % order.length; break; } }
      if (!s) break;
      const next = leader ? price + step : start;
      if (s.cash < next) { inn.delete(s.id); continue; }
      let bid; if (s.id === 0 && personAlive) st.decisions++;
      if (s.id === 0 && personAlive) asked = true;
      if (s.id === 0 && P.seat0 === 'shill') { // bid the bots up: stay in while some bot is still expected to outbid
        const top = Math.max(0, ...order.filter((o) => o.id !== 0 && inn.has(o.id)).map((o) => botLimit(o, i)));
        bid = next <= botLimit(s, i) || (next + step <= top && next <= s.cash);
      } else if (s.id === 0 && P.seat0 === 'passer') bid = false; else bid = next <= botLimit(s, i) * (P.auction.jitter ? 0.85 + 0.15 * rnd() : 1);
      if (bid) { price = next; leader = s; } else inn.delete(s.id);
    }
    st.auctions++; clock(asked ? TIME.auctionMine : TEMPO[P.tempo][1]); if (asked) st.auctionsMine++;
    if (leader) { if (price > leader.cash || price < start) throw new Error('bad bid'); leader.cash -= price; bank += price; owner[i] = leader.id; st.auctionSold++; st.auctionRatio += price / t.price; }
  };

  // --- trade (rules.md section 14) --- the valuation of trade/src/table-trade-core.js, written again
  const CAP = 2, MARGIN = 20, up10 = (x) => Math.ceil(x / 10 - 1e-9) * 10, down10 = (x) => Math.floor(x / 10 + 1e-9) * 10;
  const fade = () => Math.max(0, Math.min(1, (P.rounds - round) / (P.rounds / 4)));
  const position = (id, own) => deedsOf(id, own).reduce((n, i) => {
    const t = BOARD[i], k = t.type === 'street' ? inGroup(id, t.g, own) : deedsOf(id, own).filter((j) => BOARD[j].type === t.type).length;
    const m = t.type === 'street' ? (k === GROUP[t.g].length ? 3 : k > 1 ? 1.25 : 1) : t.type === 'ferry' ? [1, 1.3, 1.6, 2][k - 1] : [1, 1.3][k - 1];
    return n + t.price * (1 + (m - 1) * fade());
  }, 0);
  const tradable = (i) => BOARD[i].type !== 'street' || GROUP[BOARD[i].g].every((k) => !houses[k]);
  const listed = (a) => a.reduce((n, i) => n + BOARD[i].price, 0);
  // the most a seat adds in cash when it gives `out` and gets `got`
  const ceiling = (out, got) => down10((1 + (CAP - 1) * fade()) * listed(got) - listed(out));
  // the seat in turn asks for the one place its district lacks: for cash, else for one own place and cash, at the smallest price
  // the other seat's own rule accepts. Here every seat answers like a bot, seat 0 too, unless P.seat0 is 'loner'
  const propose = (p) => {
    if (round - p.lastOffer < 4 || (p.id === 0 && P.seat0 === 'loner')) return;
    let best = null;
    for (const t of BOARD) {
      if (t.type !== 'street' || owner[t.i] === undefined || owner[t.i] === p.id || !tradable(t.i) || inGroup(p.id, t.g) !== GROUP[t.g].length - 1) continue;
      const X = seats[owner[t.i]]; if (X.id === 0 && P.seat0 === 'loner') continue;
      const tryOn = (give) => {
        const own = { ...owner, [t.i]: p.id }; for (const i of give) own[i] = X.id;
        const mine = position(p.id, own) - position(p.id, owner), theirs = position(X.id, own) - position(X.id, owner);
        const fair = up10(Math.max(MARGIN - theirs, (mine - theirs) / 2)), most = Math.max(0, down10(X.cash - X.reserve));
        const net = Math.max(fair, -most, -ceiling([t.i], give)); // cash from p to X, below zero from X to p
        if (net > ceiling(give, [t.i]) || net > p.cash - p.reserve || mine - net < MARGIN) return;
        if (!best || mine - net > best.gain) best = { X, own, net, gain: mine - net };
      };
      tryOn([]); if (!best) for (const e of deedsOf(p.id)) if (BOARD[e].g !== t.g && tradable(e)) tryOn([e]);
    }
    if (!best) return;
    p.lastOffer = round; owner = best.own; p.cash -= best.net; best.X.cash += best.net;
    st.trades++; st.tradeCash += Math.abs(best.net);
    if (p.id === 0) { st.tradesMine++; clock(TIME.tradeMine); } else clock(best.X.id === 0 ? TIME.tradeAnswer : TIME.tradeWatch);
  };

  const land = (p, sum, depth = 0) => {
    const t = BOARD[p.pos];
    if (t.price) {
      const o = owner[t.i];
      if (o === undefined) {
        const can = p.cash >= t.price;
        if (can && p.id === 0) clock(TIME.offer);
        const h0 = p.id === 0 && ['buyer','greedy','passer','shill'].includes(P.seat0);
        const wants = h0 || !P.focus || t.type !== 'street' || !rivals(p.id, t.i) || (P.blockers ?? []).includes(p.id);
        const buys = can && (completes(p.id, t.i) || (wants && p.cash - t.price >= (p.id === 0 && P.seat0 === 'greedy' ? 0 : p.reserve))) && !(p.id === 0 && P.seat0 === 'decliner' && P.auction);
        if (buys) { p.cash -= t.price; bank += t.price; owner[t.i] = p.id; } else if (P.auction) auction(t.i);
      } else if (o !== p.id) pay(p, rentOf(t.i, sum), seats[o]);
    } else if (t.type === 'tax') pay(p, t.fee, null);
    else if (t.type === 'gojail') { p.pos = 10; p.jail = true; } else if (t.type === 'card' && depth === 0) {
      const [kind, v] = CARDS[Math.floor(rnd() * 8)];
      if (kind === 'collect') credit(p, v);
      else if (kind === 'pay') pay(p, v, null);
      else if (kind === 'perHouse') { const h = deedsOf(p.id).reduce((n, i) => n + (houses[i] || 0), 0); if (h) pay(p, v * h, null); } else if (kind === 'jail') { p.pos = 10; p.jail = true; } else { if (v <= p.pos) credit(p, SALARY); p.pos = v; land(p, sum, 1); }
    }
  };
  const build = (p) => {
    for (;;) {
      const mine = (g) => GROUP[g].filter((i) => owner[i] === p.id);
      const allowed = (g) => hasGroup(p.id, g);
      const options = BOARD.filter((s) => s.type === 'street' && owner[s.i] === p.id && allowed(s.g) && (houses[s.i] || 0) < 5
        && (houses[s.i] || 0) === Math.min(...mine(s.g).map((i) => houses[i] || 0)) && p.cash - s.house >= p.reserve);
      if (!options.length) return;
      const s = options.sort((a, b) => b.g - a.g || a.i - b.i)[0];
      p.cash -= s.house; bank += s.house; houses[s.i] = (houses[s.i] || 0) + 1; st.built++;
      if (p.id === 0) clock(TIME.build);
    }
  };

  if (P.deal) { // short game: every seat gets two places of one of the districts 2..6 as a gift, each seat its own district
    const pool = [2, 3, 4, 5, 6].filter((g) => g !== P.mine);
    for (const s of seats) {
      const g = s.id === 0 && P.mine ? P.mine : pool.splice(Math.floor(rnd() * pool.length), 1)[0], pair = [...GROUP[g]];
      pair.splice(Math.floor(rnd() * 3), 1);
      for (const i of pair) { owner[i] = s.id; if (P.dealPaid) { s.cash -= BOARD[i].price; bank += BOARD[i].price; } }
    }
  }

  for (;;) {
    const p = seats[turn];
    clock(p.id === 0 ? TIME.own : TEMPO[P.tempo][0]);
    if (P.trade) propose(p);
    let skip = false;
    if (p.jail) {
      p.jail = false;
      if (PROPS.some((s) => owner[s.i] === undefined) && p.cash - FINE >= p.reserve) pay(p, FINE, null); else skip = true;
    }
    if (!skip) {
      const sum = die() + die();
      if (p.pos + sum >= 40) credit(p, SALARY);
      p.pos = (p.pos + sum) % 40;
      land(p, sum);
      if (!p.out) build(p);
    }
    if (seats.reduce((n, s) => n + s.cash, 0) + bank !== START_TOTAL) throw new Error('money invariant broken');
    if (seats.some((s) => s.cash < 0 || !Number.isInteger(s.cash))) throw new Error('bad cash');
    GROUP.forEach((grp, g) => { const o = owner[grp[0]]; if (o !== undefined && hasGroup(o, g) && !st.fulls.has(g + ':' + o)) { st.fulls.add(g + ':' + o); st.firstFull ||= round; } });
    if (!st.firstBuild && st.built) st.firstBuild = round;
    if (!st.allSold && PROPS.every((s) => owner[s.i] !== undefined)) st.allSold = round;
    const alive = seats.filter((s) => !s.out);
    if (alive.length === 1) { st.reason = 'last'; st.winner = alive[0].id; break; }
    let next = turn; do { next = (next + 1) % 4; } while (seats[next].out);
    if (next <= turn) round++;
    turn = next;
    if (round > P.rounds) {
      st.reason = 'limit'; round = P.rounds;
      st.winner = alive.map((s) => ({ id: s.id, w: worth(s), c: s.cash })).sort((a, b) => b.w - a.w || b.c - a.c || a.id - b.id)[0].id;
      break;
    }
  }
  st.rounds = round; st.personOut = !personAlive;
  return st;
}

const q = (a, p) => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const rows = [];
function run(name, patch = {}) {
  if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
  const P = { rounds: 40, tempo: 'usual', auction: { jitter: true }, focus: FOCUS, blockers: [1], trade: true, ...BASE, ...patch }, R = [];
  BOARD = makeBoard(P); PROPS = BOARD.filter((s) => s.price);
  for (let k = 0; k < N; k++) R.push(play(P, 1000 + k));
  const pct = (f) => Math.round((100 * R.filter(f).length) / R.length) + '%', mean = (f) => R.reduce((n, r) => n + f(r), 0) / R.length;
  const min = R.map((r) => r.sec / 60), sold = R.reduce((n, r) => n + r.auctionSold, 0);
  rows.push([name,
    `${q(min, 0.1).toFixed(1)} / ${q(min, 0.5).toFixed(1)} / ${q(min, 0.9).toFixed(1)}`,
    pct((r) => r.sec >= 900 && r.sec <= 1500),
    pct((r) => r.reason === 'last'),
    `${pct((r) => r.outAt.length > 0)} (${q(R.filter((r) => r.outAt.length).map((r) => r.outAt[0]), 0.5)})`,
    pct((r) => r.personOut),
    [0, 1, 2, 3].map((i) => Math.round((100 * R.filter((r) => r.winner === i).length) / R.length)).join(' / '),
    `${pct((r) => r.firstFull > 0)} (${q(R.filter((r) => r.firstFull).map((r) => r.firstFull), 0.5)}), ${mean((r) => r.fulls.size).toFixed(1)}`,
    `${pct((r) => r.built > 0)} (${q(R.filter((r) => r.firstBuild).map((r) => r.firstBuild), 0.5)}), ${q(R.map((r) => r.built), 0.5)}`,
    `${pct((r) => r.allSold > 0)} (${q(R.filter((r) => r.allSold).map((r) => r.allSold), 0.5)})`,
    P.auction ? `${mean((r) => r.auctions).toFixed(1)} / ${mean((r) => r.auctionsMine).toFixed(1)} / ${mean((r) => r.decisions).toFixed(1)}, ${Math.round((100 * sold) / R.reduce((n, r) => n + r.auctions, 0))}%, ${(R.reduce((n, r) => n + r.auctionRatio, 0) / sold).toFixed(2)}` : '',
    P.trade ? `${mean((r) => r.trades).toFixed(1)} / ${mean((r) => r.tradesMine).toFixed(1)}, ƒ${Math.round(R.reduce((n, r) => n + r.tradeCash, 0) / Math.max(1, R.reduce((n, r) => n + r.trades, 0)))}` : '',
  ]);
}

// SHORT is the short game, the long one is the default of run(). FOCUS is what a bot pays for a place of a district, x list price:
// `second` and `last` while no rival holds a place there, `broken` when one does (nobody can complete it soon)
const SHORT = { rounds: 20, deal: true }, ALONE = { trade: false }, OLD = { focus: null, ...ALONE };
run('main: long game');
run('main: short game', SHORT);
run('main: long, nobody trades', ALONE);
run('main: short, nobody trades', { ...SHORT, ...ALONE });
run('main: long, seat 0 never trades', { seat0: 'loner' });
run('main: short, seat 0 never trades', { ...SHORT, seat0: 'loner' });
run('main: long, no auction, nobody trades', { auction: null, ...ALONE });
run('main: long, bots of the first draft (buy everything)', OLD);
run('main: short, no gift', { rounds: 20 });
run('main: short, no gift, nobody trades', { rounds: 20, ...ALONE });
run('main: short, no gift, bots of the first draft', { ...OLD, rounds: 20 });
// how a person may play: buys all and bids like the first draft; the same with no reserve; never bids; declines all; pushes bots up
for (const [n, x] of [['long', {}], ['short', SHORT]]) for (const h of ['buyer', 'greedy', 'passer', 'decliner', 'shill']) run(`human: ${n}, ${h}`, { ...x, seat0: h });
for (const [n, x] of [['long', {}], ['short', SHORT]]) for (const tempo of Object.keys(TEMPO)) run(`tempo: ${n}, ${tempo}`, { ...x, tempo });
// which dealt district is lucky: only the share of wins of seat 0 matters here
for (const g of [2, 3, 4, 5, 6]) run(`deal: short, seat 0 gets a pair of district ${g}`, { ...SHORT, mine: g });
run('tune: long, no seat blocks', { blockers: [] });
run('tune: long, every bot blocks', { blockers: [1, 2, 3] });
run('tune: long, start 20 mln', { startCash: 2000 });
run('tune: short, the pair is paid at the list price', { ...SHORT, dealPaid: true });
run('tune: long, floor cost in four steps of the mock-up', { floorCost: [50, 50, 100, 100, 150, 150, 200, 200] });

const head = ['variant', 'minutes p10 / p50 / p90', 'in 15..25 min', 'ends by last standing', 'games with a bankruptcy (first, round)', 'seat 0 bankrupt', 'wins seat 0 / 1 / 2 / 3, %', 'whole district: games (first, round), per game', 'house: games (first, round), per game', 'all deeds sold (round)', 'auctions per game all / with seat 0 / decisions of seat 0, sold, price to list', 'trades per game all / by seat 0, mean cash'];
console.log(`${N} seeded games per variant\n`);
console.log('| ' + head.join(' | ') + ' |\n|' + head.map(() => ' --- ').join('|') + '|');
for (const r of rows) console.log('| ' + r.join(' | ') + ' |');
