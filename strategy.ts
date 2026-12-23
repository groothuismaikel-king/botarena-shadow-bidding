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
//
// Invariants (for a moment inside the brief's bounds: order 1..30,
// size 1..5, ceiling 8..28, capacity 0..24, seat 1 or 2):
//
// - Validity: a non-null return is always a whole number in
//   [3*size + 1, ceiling] and is only returned when size <= capacity.
//   The lower end is enforced by the final clamp, the upper end both
//   by that clamp and by the target itself: with v >= shadow and
//   alpha < 1, the target per unit never exceeds v, so
//   cost + target*size never exceeds the ceiling before flooring.
//   Conversely, whenever size > capacity or ceiling <= 3*size — the
//   moments where no valid bid exists — the return is always null.
// - Selectivity: a bid is only returned when the order's best possible
//   profit per unit, v = (ceiling - 3*size) / size, is at least the
//   shadow price. The shadow price lies in (0, 4.4] points per unit:
//   it falls as capacity grows relative to the orders left
//   (capacity / (ordersLeft * 2.6), with ordersLeft = 31 - order, so
//   30 down to 1 across the duel) and rises as that ratio shrinks.
//   With the full 24 units at order 1 it is about 2.7 points/unit;
//   near order 30 with units still unspent it decays toward zero, so
//   leftover capacity is not wasted guarding against orders that
//   will never come. The 24-unit starting capacity is therefore
//   spent only on orders clearing a bar that tracks scarcity, never
//   merely because a valid bid exists.
// - Margin: alpha lies between about 0.907 (order 1) and the 0.97 cap
//   (reached in the last orders), so the target profit per unit sits
//   between the shadow price and v, much nearer v. Flooring can shave
//   less than one point off the bid, and the clamp can only lift a
//   floored bid to cost + 1, which the ceiling still allows because
//   a bid is only attempted when ceiling > cost.
// - Determinism and seat: the result depends only on order, size,
//   ceiling and capacity. Seat is part of the moment but is not read,
//   so both seats answer a given moment identically and seat 1's tie
//   priority is left to the arena. There is no internal capacity
//   count to drift from the arena's: each moment's capacity is taken
//   as given, which also keeps shuffled single moments and whole
//   duel records on exactly the same code path.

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
