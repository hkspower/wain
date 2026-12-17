import { HANDLING as H } from "./handling";

/**
 * A 1-10 handling rating, worked out from the same numbers the engine
 * reads, so the bar in the garage is the car and not a separate opinion.
 *
 * What it counts, in order of weight:
 *   - cornering grip: the car's own figure times the global corner scale
 *     (the number the engine really uses for lateral grip), plus its
 *     downforce, quoted at the reference speed;
 *   - steering response: a faster-answering rack turns in sooner;
 *   - understeer: a diff or part that adds push costs a little, one that
 *     removes it earns a little.
 *
 * Power and top speed are NOT in it. Handling is how the car turns, and
 * the other bars already say how fast it goes.
 */
export interface HandlingInput {
  gripAccel: number;
  downforce: number;
  steerRate: number;
  understeerMult: number;
}

/** The roster's own band, raw score at rating 1 and at rating 10. */
const RAW_MIN = 14;
const RAW_MAX = 37;
/** Steering rate of a stock car, the 1.0 of the response factor. */
const STOCK_STEER = 14.3;

export function handlingRaw(fx: HandlingInput): number {
  const lateral = fx.gripAccel * H.cornerGripScale + fx.downforce;
  const response = Math.pow(fx.steerRate / STOCK_STEER, 0.25);
  const push = Math.pow(Math.max(0.1, fx.understeerMult), 0.15);
  return (lateral * response) / push;
}

/** 1.0 to 10.0, one decimal. */
export function handlingRating(fx: HandlingInput): number {
  const t = (handlingRaw(fx) - RAW_MIN) / (RAW_MAX - RAW_MIN);
  // Square root: the two supercars sit far above everyone else, so a
  // straight line packed the other fifteen cars into 1 to 5. The root
  // gives the ordinary cars the room and keeps the order.
  const r = 1 + 9 * Math.sqrt(Math.min(1, Math.max(0, t)));
  return Math.round(r * 10) / 10;
}
