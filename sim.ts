// Local proof: seeded duel simulation, validity fuzz, determinism.
//
//   node sim.ts
//
// A duel is 30 orders (size 1-5, ceiling 8-28), each bot starts with 24
// capacity units, cost is 3 points per unit, the lowest valid bid wins
// and seat 1 takes ties. The same orders are played twice with seats
// swapped; the score is total profit (bid - cost) over both playings.
// Opponents are archetypes written for this test, not copies of anyone's
// entry. Everything is seeded, so the table below reproduces exactly.

import { chooseBid } from "./strategy.ts";

type Bot = (order: number, size: number, ceiling: number, capacity: number, seat: number) => number | null;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ours: Bot = (order, size, ceiling, capacity, seat) =>
  chooseBid({ order, size, ceiling, capacity, seat });

const valid = (size: number, ceiling: number, capacity: number) =>
  size <= capacity && ceiling > 3 * size;

const opponents: Record<string, Bot> = {
  // Bids one above cost on everything it can take.
  sprint: (_o, s, c, cap) => (valid(s, c, cap) ? 3 * s + 1 : null),
  // Bids the ceiling on everything it can take.
  ceiling: (_o, s, c, cap) => (valid(s, c, cap) ? c : null),
  // Halfway between cost and ceiling.
  midpoint: (_o, s, c, cap) => (valid(s, c, cap) ? 3 * s + 1 + Math.floor((c - 3 * s - 1) / 2) : null),
  // Fixed margin target that rises as its capacity gets scarce.
  adaptive: (o, s, c, cap) => {
    if (!valid(s, c, cap)) return null;
    const ratio = cap / (31 - o);
    const t = ratio > 1.2 ? 1.0 : ratio > 0.6 ? 2.0 : 3.2;
    const bid = Math.floor(3 * s + t * s);
    return bid <= c ? Math.max(3 * s + 1, bid) : null;
  },
  // Only contests large orders.
  bigOnly: (_o, s, c, cap) =>
    s >= 3 && valid(s, c, cap) ? 3 * s + 1 + Math.floor((c - 3 * s - 1) * 0.35) : null,
  // Selective but always bids the ceiling (v >= 2 points/unit).
  selectiveCeiling: (_o, s, c, cap) =>
    valid(s, c, cap) && (c - 3 * s) / s >= 2 ? c : null,
  // A shadow-price bot with gentler parameters (alpha 0.35): a cousin,
  // included so the table is not only against naive archetypes.
  shadowCousin: (o, s, c, cap) => {
    if (!valid(s, c, cap)) return null;
    const v = (c - 3 * s) / s;
    const left = Math.max(1, 31 - o);
    const shadow = 3.2 * Math.exp(-1.6 * (cap / (left * 2.2)));
    if (v < shadow) return null;
    const t = shadow + 0.35 * (v - shadow);
    return Math.max(3 * s + 1, Math.min(c, Math.floor(3 * s + t * s)));
  },
};

function randomBot(seed: number): Bot {
  const r = rng(seed);
  return (_o, s, c, cap) => {
    if (!valid(s, c, cap) || r() < 0.2) return null;
    return 3 * s + 1 + Math.floor(r() * (c - 3 * s));
  };
}

function playing(orders: [number, number][], a: Bot, b: Bot, seatA: number): [number, number] {
  let capA = 24, capB = 24, scoreA = 0, scoreB = 0;
  orders.forEach(([size, ceiling], i) => {
    const order = i + 1;
    const bidA = a(order, size, ceiling, capA, seatA);
    const bidB = b(order, size, ceiling, capB, seatA === 1 ? 2 : 1);
    const okA = bidA !== null && bidA > 3 * size && bidA <= ceiling && size <= capA;
    const okB = bidB !== null && bidB > 3 * size && bidB <= ceiling && size <= capB;
    let winner: "A" | "B" | null = null;
    if (okA && okB) winner = bidA! < bidB! ? "A" : bidB! < bidA! ? "B" : seatA === 1 ? "A" : "B";
    else if (okA) winner = "A";
    else if (okB) winner = "B";
    if (winner === "A") { scoreA += bidA! - 3 * size; capA -= size; }
    if (winner === "B") { scoreB += bidB! - 3 * size; capB -= size; }
  });
  return [scoreA, scoreB];
}

const DUELS = 4000;
console.log(`duels per opponent: ${DUELS} (each = 2 seat-swapped playings of 30 orders)`);
console.log("opponent           win-rate  avg profit ours  avg profit theirs");
for (const name of [...Object.keys(opponents), "randomSeeded"]) {
  let wins = 0, draws = 0, sumA = 0, sumB = 0;
  for (let d = 0; d < DUELS; d++) {
    const r = rng(20261223 + d * 7919);
    const orders: [number, number][] = Array.from({ length: 30 }, () => [
      1 + Math.floor(r() * 5),
      8 + Math.floor(r() * 21),
    ]);
    const opp1 = name === "randomSeeded" ? randomBot(0x9e37 + d) : opponents[name];
    const opp2 = name === "randomSeeded" ? randomBot(0x51f7 + d) : opponents[name];
    const [a1, b1] = playing(orders, ours, opp1, 1);
    const [a2, b2] = playing(orders, ours, opp2, 2);
    const A = a1 + a2, B = b1 + b2;
    sumA += A; sumB += B;
    if (A > B) wins++; else if (A === B) draws++;
  }
  console.log(
    `${name.padEnd(18)} ${(((wins + 0.5 * draws) / DUELS) * 100).toFixed(1).padStart(6)}%` +
    `  ${(sumA / DUELS).toFixed(1).padStart(15)}  ${(sumB / DUELS).toFixed(1).padStart(17)}`,
  );
}

// Validity fuzz: every combination once, plus 20,000 seeded random moments.
let checked = 0, invalid = 0, bids = 0;
const check = (order: number, size: number, ceiling: number, capacity: number, seat: number) => {
  const bid = chooseBid({ order, size, ceiling, capacity, seat });
  checked++;
  if (bid !== null) {
    bids++;
    if (!Number.isInteger(bid) || bid <= 3 * size || bid > ceiling || size > capacity) invalid++;
  } else if (size <= capacity && ceiling === 3 * size + 1) {
    // exactly one valid bid exists; passing is allowed, just counted
  }
};
for (let size = 1; size <= 5; size++)
  for (let ceiling = 8; ceiling <= 28; ceiling++)
    for (let capacity = 0; capacity <= 24; capacity++)
      for (const order of [1, 15, 30])
        for (const seat of [1, 2]) check(order, size, ceiling, capacity, seat);
const fr = rng(987654321);
for (let i = 0; i < 20000; i++)
  check(1 + Math.floor(fr() * 30), 1 + Math.floor(fr() * 5), 8 + Math.floor(fr() * 21),
    Math.floor(fr() * 25), 1 + Math.floor(fr() * 2));
console.log(`fuzz: ${checked} moments, ${bids} bids, ${invalid} invalid`);

// Determinism: hash the answers to the full combination sweep twice.
const sweepHash = (): string => {
  let h = 0x811c9dc5;
  for (let size = 1; size <= 5; size++)
    for (let ceiling = 8; ceiling <= 28; ceiling++)
      for (let capacity = 0; capacity <= 24; capacity++) {
        const bid = chooseBid({ order: 15, size, ceiling, capacity, seat: 1 });
        const s = bid === null ? "pass" : String(bid);
        for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193); }
      }
  return (h >>> 0).toString(16).padStart(8, "0");
};
console.log(`determinism: sweep hash run1=${sweepHash()} run2=${sweepHash()}`);
