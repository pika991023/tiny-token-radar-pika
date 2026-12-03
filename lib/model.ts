// The token radar's model, v2 (radar-2): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// rankable pre-token protocol below the floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed
// into the ranked board. Rankable follows the house's own watchlist rule: pre-token, not an exchange,
// not a versioned pool, not a wrapped, staked or bridged product of a token that already trades.
// A protocol "records no token" — the snapshot's record is not proof it has none.
//
// Implied value has three parts, all from the snapshot's own figures:
//
//   comps     = 10 ^ (a + b * log10(tvl_usd) + categoryOffset)
//               a log-log comparables curve fitted on the snapshot's own traded protocols
//               (n = 128 with a market cap and a TVL), category intercepts shrunk by n/(n+8).
//   odds      = launch odds from the snapshot's own cohorts: the share of protocols in the same
//               age bucket and category that record a token, shrunk toward the global share
//               (Beta-style, prior weight 20), capped at [0.02, 0.60]. A cohort is a propensity
//               read, not a prediction of whether or when a token is issued.
//   growth    = 1 + clamp(change_7d, -60, 120) / 100 * 0.5
//   implied   = max(1, round(comps * odds * growth))
//
// The fit is recomputed from the snapshot on every run, so the numbers are never hand-picked and
// never a hardcoded list of names: the same functions score every row. Held-out validation
// (5-fold, split by slug hash) is computed the same way and reported in the dashboard, next to
// the house starter's 0.25 x TVL rule and a median-ratio rule, so a reader can see what the fit
// is worth instead of taking it on trust.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted comparables curve: log10(mcap) = a + b * log10(tvl) + category offset. */
export interface CompsFit {
  a: number;
  b: number;
  r2: number;
  resid_sd: number;
  n: number;
  offsets: Record<string, number>;
}

/** One cohort cell of the launch-odds table. */
export interface CohortCell {
  bucket: string;
  category: string | null;
  n: number;
  launched: number;
  odds: number;
}

/** Held-out validation, 5-fold by slug hash, median absolute log10 error. */
export interface Validation {
  folds: number;
  traded_n: number;
  model_median_err: number;
  starter_median_err: number;
  ratio_median_err: number;
  model_r2: number;
  starter_r2: number;
  ratio_r2: number;
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** Age buckets, in days, for the launch-odds cohorts. */
export const AGE_BUCKETS: Array<[number, number, string]> = [
  [0, 180, '<180d'],
  [180, 365, '180-365d'],
  [365, 730, '1-2y'],
  [730, 1095, '2-3y'],
  [1095, Number.POSITIVE_INFINITY, '3y+'],
];

/** Prior weight for the cohort shrinkage, and the odds cap. */
const ODDS_PRIOR_WEIGHT = 20;
const ODDS_MIN = 0.02;
const ODDS_MAX = 0.6;

/** Growth clamp and weight, as the starter states them. */
const GROWTH_FLOOR = -60;
const GROWTH_CAP = 120;
const GROWTH_WEIGHT = 0.5;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  fitted_value_usd: number;
  launch_odds: number;
  launch_cohort_n: number;
  launch_cohort_launched: number;
  growth_multiplier: number;
  model: {
    comps_a: number;
    comps_b: number;
    category_offset: number;
    growth_pct: number;
    growth_multiplier: number;
    launch_odds: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  fitted_value_usd: number;
  launch_odds: number;
  launch_cohort_n: number;
  launch_cohort_launched: number;
  growth_multiplier: number;
  on_watchlist: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One traded protocol's point for the methodology scatter chart. */
export interface CompsPoint {
  x: number;
  y: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  fit: CompsFit;
  validation: Validation;
  cohorts: CohortCell[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  comps: CompsPoint[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The age bucket a protocol's age falls in; null when the age is unknown (an unknown age belongs
 * to no cohort: the snapshot says nothing about when the protocol started). */
function ageBucket(age: number | null): (typeof AGE_BUCKETS)[number] | null {
  if (age === null) return null;
  for (const bucket of AGE_BUCKETS) if (age >= bucket[0] && age < bucket[1]) return bucket;
  return AGE_BUCKETS[AGE_BUCKETS.length - 1]!;
}

/** Ordinary least squares on (x, y): returns [intercept, slope]. */
function ols(xs: number[], ys: number[]): [number, number] {
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) * (xs[i]! - mx);
  }
  const b = sxx === 0 ? 0 : sxy / sxx;
  return [my - b * mx, b];
}

/** The protocols with a token that trades and a TVL: the comparables the curve is fitted on. */
export function tradedProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/**
 * Fit the comparables curve on the traded protocols: log10(mcap) on log10(tvl), then shrunk
 * category intercepts (a category with n traded protocols gets its mean residual times n/(n+8),
 * so a thin category barely moves the line and a thick one earns its offset).
 */
export function fitComps(traded: SnapshotProtocol[]): CompsFit {
  const xs = traded.map((p) => Math.log10(p.tvl_usd));
  const ys = traded.map((p) => Math.log10(p.mcap_usd!));
  const [a, b] = ols(xs, ys);
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let ssRes = 0;
  let ssTot = 0;
  const residByCat = new Map<string, number[]>();
  for (let i = 0; i < traded.length; i++) {
    const r = ys[i]! - (a + b * xs[i]!);
    ssRes += r * r;
    ssTot += (ys[i]! - my) * (ys[i]! - my);
    const cat = traded[i]!.category ?? 'Other';
    const list = residByCat.get(cat) ?? [];
    list.push(r);
    residByCat.set(cat, list);
  }
  const offsets: Record<string, number> = {};
  for (const [cat, rs] of [...residByCat.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (rs.length >= 8) {
      const mean = rs.reduce((s, r) => s + r, 0) / rs.length;
      offsets[cat] = round4(mean * (rs.length / (rs.length + 8)));
    }
  }
  // Recompute the residual spread with the offsets applied.
  let ssRes2 = 0;
  for (let i = 0; i < traded.length; i++) {
    const r = ys[i]! - (a + b * xs[i]! + (offsets[traded[i]!.category ?? 'Other'] ?? 0));
    ssRes2 += r * r;
  }
  return {
    a: round4(a),
    b: round4(b),
    r2: round4(1 - ssRes2 / ssTot),
    resid_sd: round4(Math.sqrt(ssRes2 / traded.length)),
    n: traded.length,
    offsets,
  };
}

/** The fitted market cap of a protocol's TVL under the comparables curve. */
export function fittedValue(tvlUsd: number, category: string | null, fit: CompsFit): number {
  if (tvlUsd <= 0) return 1;
  const off = fit.offsets[category ?? 'Other'] ?? 0;
  return Math.pow(10, fit.a + fit.b * Math.log10(tvlUsd) + off);
}

/** The global launched share: protocols in the snapshot that record a token. */
function globalLaunchRate(snapshot: Snapshot): number {
  const launched = snapshot.protocols.filter((p) => p.mcap_usd !== null).length;
  return launched / snapshot.protocols.length;
}

/**
 * Launch odds for one protocol: the share of protocols in its (age bucket, category) cell that
 * record a token, shrunk toward the global share with a prior weight of 20. A thin cell falls
 * back to its age bucket alone; an unknown age uses the 1-2y bucket. Capped at [0.02, 0.60].
 */
export function launchOdds(p: SnapshotProtocol, snapshot: Snapshot, asOf: string): { odds: number; n: number; launched: number } {
  const global = globalLaunchRate(snapshot);
  const shrink = (n: number, launched: number): number => {
    const odds = (launched + ODDS_PRIOR_WEIGHT * global) / (n + ODDS_PRIOR_WEIGHT);
    return Math.min(ODDS_MAX, Math.max(ODDS_MIN, odds));
  };
  // An unknown age belongs to no cohort: the global launched share applies.
  const bucket = ageBucket(ageDays(asOf, p.listed_at));
  if (bucket === null) {
    const launched = snapshot.protocols.filter((q) => q.mcap_usd !== null).length;
    return { odds: round4(shrink(snapshot.protocols.length, launched)), n: snapshot.protocols.length, launched };
  }
  const inBucket = (q: SnapshotProtocol): boolean => {
    const qb = ageBucket(ageDays(asOf, q.listed_at));
    return qb !== null && qb[2] === bucket[2];
  };
  const cell = snapshot.protocols.filter((q) => inBucket(q) && (q.category ?? 'Other') === (p.category ?? 'Other'));
  if (cell.length >= 10) {
    const launched = cell.filter((q) => q.mcap_usd !== null).length;
    return { odds: round4(shrink(cell.length, launched)), n: cell.length, launched };
  }
  const bucketAll = snapshot.protocols.filter((q) => inBucket(q));
  const launched = bucketAll.filter((q) => q.mcap_usd !== null).length;
  return { odds: round4(shrink(bucketAll.length, launched)), n: bucketAll.length, launched };
}

/** The launch-odds table for the methodology section: every (bucket, category) cell with n >= 10. */
export function cohortTable(snapshot: Snapshot, asOf: string): CohortCell[] {
  const global = globalLaunchRate(snapshot);
  const shrink = (n: number, launched: number): number => {
    const odds = (launched + ODDS_PRIOR_WEIGHT * global) / (n + ODDS_PRIOR_WEIGHT);
    return Math.min(ODDS_MAX, Math.max(ODDS_MIN, odds));
  };
  const cells: CohortCell[] = [];
  for (const bucket of AGE_BUCKETS) {
    const inBucket = snapshot.protocols.filter((q) => {
      const qb = ageBucket(ageDays(asOf, q.listed_at));
      return qb !== null && qb[2] === bucket[2];
    });
    const launchedAll = inBucket.filter((q) => q.mcap_usd !== null).length;
    cells.push({ bucket: bucket[2], category: null, n: inBucket.length, launched: launchedAll, odds: round4(shrink(inBucket.length, launchedAll)) });
    const byCat = new Map<string, SnapshotProtocol[]>();
    for (const q of inBucket) {
      const cat = q.category ?? 'Other';
      const list = byCat.get(cat) ?? [];
      list.push(q);
      byCat.set(cat, list);
    }
    for (const [cat, list] of [...byCat.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
      if (list.length >= 10) {
        const launched = list.filter((q) => q.mcap_usd !== null).length;
        cells.push({ bucket: bucket[2], category: cat, n: list.length, launched, odds: round4(shrink(list.length, launched)) });
      }
    }
  }
  return cells;
}

/** A deterministic fold for a slug: sum of its bytes, mod 5. */
function foldOf(slug: string): number {
  let s = 0;
  for (let i = 0; i < slug.length; i++) s = (s + slug.charCodeAt(i)) % 5;
  return s;
}

/** Median of a list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Held-out validation: 5-fold by slug hash. The model (curve + shrunk offsets, fitted per fold),
 * the house starter's 0.25 x TVL rule, and a median mcap/TVL ratio rule each predict the held-out
 * market caps; the error is the absolute log10 error. A smaller median error is a better model.
 */
export function validate(traded: SnapshotProtocol[]): Validation {
  const modelErr: number[] = [];
  const starterErr: number[] = [];
  const ratioErr: number[] = [];
  const ratios = traded.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const medRatio = ratios[Math.floor(ratios.length / 2)]!;
  // Full-fit R2 for the model and the starter rule.
  const xs = traded.map((p) => Math.log10(p.tvl_usd));
  const ys = traded.map((p) => Math.log10(p.mcap_usd!));
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  const ssTot = ys.reduce((s, y) => s + (y - my) * (y - my), 0);
  const fullFit = fitComps(traded);
  let ssModel = 0;
  let ssStarter = 0;
  let ssRatio = 0;
  for (const p of traded) {
    const fit = fittedValue(p.tvl_usd, p.category, fullFit);
    ssModel += (Math.log10(p.mcap_usd!) - Math.log10(fit)) ** 2;
    ssStarter += (Math.log10(p.mcap_usd!) - Math.log10(0.25 * p.tvl_usd)) ** 2;
    ssRatio += (Math.log10(p.mcap_usd!) - Math.log10(medRatio * p.tvl_usd)) ** 2;
  }
  for (let k = 0; k < 5; k++) {
    const train = traded.filter((p) => foldOf(p.slug) !== k);
    const test = traded.filter((p) => foldOf(p.slug) === k);
    if (test.length === 0) continue;
    const fit = fitComps(train);
    for (const p of test) {
      const actual = Math.log10(p.mcap_usd!);
      modelErr.push(Math.abs(actual - Math.log10(fittedValue(p.tvl_usd, p.category, fit))));
      starterErr.push(Math.abs(actual - Math.log10(0.25 * p.tvl_usd)));
      ratioErr.push(Math.abs(actual - Math.log10(medRatio * p.tvl_usd)));
    }
  }
  return {
    folds: 5,
    traded_n: traded.length,
    model_median_err: round4(median(modelErr)),
    starter_median_err: round4(median(starterErr)),
    ratio_median_err: round4(median(ratioErr)),
    model_r2: round4(1 - ssModel / ssTot),
    starter_r2: round4(1 - ssStarter / ssTot),
    ratio_r2: round4(1 - ssRatio / ssTot),
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories the house's watchlist rule excludes as wrapped, staked or bridged products. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchange names a protocol name must not begin with, per the watchlist rule. */
const EXCHANGE_NAMES = new Set(['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini']);

/** A whole word 'wrapped', 'staked' or 'staking' in a name, in any case. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool,
 * and not a wrapped, staked or bridged product of a token that already trades. This follows the
 * house's watchlist rule, minus parentProtocol, which the snapshot does not carry.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  const first = p.name.split(/\s+/)[0] ?? '';
  if (EXCHANGE_NAMES.has(first)) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The three multipliers and the implied value one protocol gets. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  snapshot: Snapshot,
  fit: CompsFit,
): { implied: number; fitted: number; odds: number; oddsN: number; oddsLaunched: number; growthPct: number; growthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(GROWTH_CAP, Math.max(GROWTH_FLOOR, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * GROWTH_WEIGHT;
  const fitted = fittedValue(protocol.tvl_usd, protocol.category, fit);
  const { odds, n, launched } = launchOdds(protocol, snapshot, asOf);
  const implied = Math.max(1, Math.round(fitted * odds * growthMult));
  return { implied, fitted: Math.round(fitted), odds, oddsN: n, oddsLaunched: launched, growthPct, growthMult: round4(growthMult), age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: CompsFit): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor, by TVL.
  // Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, snapshot, fit);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    fitted_value_usd: s.fitted,
    launch_odds: s.odds,
    launch_cohort_n: s.oddsN,
    launch_cohort_launched: s.oddsLaunched,
    growth_multiplier: s.growthMult,
    model: {
      comps_a: fit.a,
      comps_b: fit.b,
      category_offset: round4(fit.offsets[s.p.category ?? 'Other'] ?? 0),
      growth_pct: s.growthPct,
      growth_multiplier: s.growthMult,
      launch_odds: s.odds,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Gas for one transaction on a chain, in dollars. */
function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 'about $8 of gas';
  if (c === 'solana') return 'about $0.50 of gas';
  if (c === 'bitcoin') return 'about $4 of gas';
  if (c === 'base' || c === 'arbitrum' || c === 'optimism' || c === 'polygon' || c === 'zksync era' || c === 'linea') return 'about $1 of gas';
  return 'about $2 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the borrow position open.`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position in range.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Deposit $${capital} of USDC into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  if (c.includes('bridge') || c.includes('canonical bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('governance')) return `Lock $${capital} of assets in ${name}'s governance on ${chain} and vote once.`;
  if (c.includes('chain')) return `Use $${capital} of USDC in ${name}'s app on ${chain} and keep the position open.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's weekly qualifying action. */
function weeklyActionFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Repay or top up a small amount, so the position shows fresh activity.';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'Swap a small amount through the pool, so the position shows fresh activity.';
  if (c.includes('yield aggregator') || c.includes('yield')) return 'Claim or compound a small amount of the vault yield.';
  if (c.includes('bridge') || c.includes('canonical bridge')) return 'Bridge a small amount back or forth, so the route shows fresh activity.';
  if (c.includes('staking') || c.includes('restak')) return 'Restake a small amount of the rewards the position earns.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return 'Adjust the hedge by a small amount, so the account shows fresh activity.';
  if (c.includes('prediction')) return 'Place one small market position.';
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return 'Rebalance a small amount between the vaults the curator offers.';
  if (c.includes('rwa')) return 'Check the yield accrual and mint a small top-up if the asset allows it.';
  if (c.includes('governance')) return 'Vote on one open proposal.';
  return 'Make one qualifying action, such as a deposit, a borrow, a swap or a vote.';
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list
 * of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyActionFor(p),
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow, onWatchlist: boolean): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    fitted_value_usd: row.fitted_value_usd,
    launch_odds: row.launch_odds,
    launch_cohort_n: row.launch_cohort_n,
    launch_cohort_launched: row.launch_cohort_launched,
    growth_multiplier: row.growth_multiplier,
    on_watchlist: onWatchlist,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const traded = tradedProtocols(snapshot);
  const fit = fitComps(traded);
  const validation = validate(traded);
  const cohorts = cohortTable(snapshot, snapshot.as_of);
  const board = buildBoard(snapshot, fit);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const comps: CompsPoint[] = traded
    .map((p) => ({ x: round3(Math.log10(p.tvl_usd)), y: round3(Math.log10(p.mcap_usd!)) }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    fit,
    validation,
    cohorts,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, snapshot.watchlist.includes(r.slug))),
    live,
    comps,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
