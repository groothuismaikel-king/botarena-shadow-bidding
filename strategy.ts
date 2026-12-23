// Shadow-priced capacity: how this strategy chooses a bid.
//
// A duel offers 30 orders but only 24 capacity units, so capacity — not
// orders — is the scarce resource. Every order is therefore priced in
// profit per capacity unit: v = (ceiling - 3*size) / size is the most an
// order can ever pay per unit it consumes.
//
// 1. Pass when no valid bid exists (size > capacity left, or the ceiling
//    is not above the 3-points-per-unit cost).
// 2. Pass when v is below the shadow price of capacity,
//    shadow = 4.4 * exp(-1.6 * capacity / (ordersLeft * 2.6)).
//    Early, with 24 units and 30 orders to come, the shadow price is
//    about 2.7 points/unit, so thin orders are refused and the units are
//    kept for richer ones. As orders run out relative to the capacity
//    left, the shadow price decays toward zero (use it or lose it); if
//    capacity has been spent fast, it rises and the bot turns pickier.
// 3. Otherwise bid for a target profit per unit partway from the shadow
//    price to v: t = shadow + alpha * (v - shadow), with alpha = 0.9
//    rising toward the ceiling in the last orders. Bidding close to the
//    ceiling is deliberate: in simulation, opponents that bid low burn
//    their 24 units on the first orders they contest, and opponents
//    that bid high are beaten by any bid under theirs — so most orders
//    this bot wins are either uncontested or won against a high bid,
//    and shaving the bid mostly donates margin on those. Selectivity
//    (step 2), not cheapness, is what protects the capacity.
// 4. The bid is floored to a whole number and clamped into the valid
//    range (above 3*size, at most the ceiling). Seat is read but not
//    priced: simulation showed a 1-point seat-2 discount to dodge lost
//    ties costs more on every win than the ties it saves.
//
// The function is pure: same moment in, same answer out. No randomness,
// no clock, no state between moments.

export interface Moment {
  order: number; // 1..30
  size: number; // 1..5 capacity units
  ceiling: number; // 8..28 points
  capacity: number; // 0..24 units left
  seat: number; // 1 or 2; seat 1 wins equal bids
}

/** Returns a valid whole-number bid, or null to pass. */
export function chooseBid(m: Moment): number | null {
  const cost = 3 * m.size;
  if (m.size > m.capacity || m.ceiling <= cost) return null;

  const valuePerUnit = (m.ceiling - cost) / m.size;
  const ordersLeft = Math.max(1, 31 - m.order);
  const abundance = m.capacity / (ordersLeft * 2.6);
  const shadowPrice = 4.4 * Math.exp(-1.6 * abundance);
  if (valuePerUnit < shadowPrice) return null;

  const endgameLift = 0.5 * Math.exp(-ordersLeft / 7);
  const alpha = Math.min(0.97, 0.9 + endgameLift);
  const targetPerUnit = shadowPrice + alpha * (valuePerUnit - shadowPrice);

  const bid = Math.floor(cost + targetPerUnit * m.size);
  return Math.max(cost + 1, Math.min(m.ceiling, bid));
}
