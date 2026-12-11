export type Metric = 'count' | 'airportShare' | 'averageFare' | 'eventCount' | 'depthShare';
export type Row = { id: string; date: string; zone: number | null; fareCents: number | null; depthKm?: number | null };
export type Snapshot = {
  id: string; label: string; rows: Row[];
  kind?: 'earthquake';
  fields: { zone: boolean; fare: boolean; depth?: boolean }; origin: 'public extract' | 'simulation' | 'local CSV';
};
export type Bounds = { from?: string; to?: string };
export type Plan = { metric: Metric; zones?: number[]; depthKm?: number; bounds: Bounds; expected: number; decimals: number };
export type Decision = { scope: string; depthKm: number };
export type Clarification = { question: string; scopes: number[] };
export type Reading = { numerator: number; denominator: number; value: number; excluded: number };
export type Trace = { step: string; detail: string; ms: number };
export type Claim = {
  id: number; text: string; status: 'Verified' | 'Changed' | 'Needs clarification' | 'Cannot verify';
  plan?: Plan; old?: Reading; current?: Reading; replacement?: string; reason: string;
  clarification?: Clarification; answeredDepth?: number;
  trace: Trace[]; changes?: Array<{id: string; from: string; to: string}>;
};
export const metricLabels: Record<Metric, string> = {
  count: 'Trip count', airportShare: 'Airport pickup share', averageFare: 'Average fare',
  eventCount: 'Earthquake count', depthShare: 'Share by depth'
};
const airportIds = [132, 138];
const acceptedShapes: Record<Exclude<Metric, 'eventCount' | 'depthShare'>, RegExp> = {
  count: /^(?:(?:the )?(?:extract|sample|snapshot|dataset) (?:recorded|contains?|logged) # (?:eligible )?trips|(?:a total of )?# (?:eligible )?trips were logged|there were # trips|(?:the )?(?:trip count|number of trips|total trips) (?:was|is|equals?) #|# eligible trips(?: were recorded)?)\.?$/i,
  airportShare: /^(?:(?:the )?(?:share|percentage|percent|proportion) of pickups (?:at|in) (?:JFK|LaGuardia)(?: (?:or|and) (?:JFK|LaGuardia))? (?:was|is|equals?) #%|#% of pickups (?:were|are) at (?:JFK|LaGuardia)(?: (?:or|and) (?:JFK|LaGuardia))?|(?:JFK|LaGuardia)(?: (?:or|and) (?:JFK|LaGuardia))? accounted for #% of pickups)\.?$/i,
  averageFare: /^(?:(?:the )?(?:average|mean) (?:trip )?fare (?:was|is|equals?) #|(?:the )?(?:trip )?fare averaged #|on average, (?:the )?(?:trip )?fare came to #)\.?$/i
};
export const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T00:00:00Z')) &&
  new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;

export function splitReport(report: string): string[] {
  return report.trim().split(/\n+|(?<=[.!?])\s+(?=[A-Z“"'])/).map(line => line.trim()).filter(Boolean);
}

type TaxiMetric = keyof typeof acceptedShapes;
const isCount = (metric: Metric) => metric === 'count' || metric === 'eventCount';
const isShare = (metric: Metric) => metric === 'airportShare' || metric === 'depthShare';
function metrics(text: string): TaxiMetric[] {
  const choices: TaxiMetric[] = [];
  if (/\b(?:average|mean)\s+(?:trip\s+)?fare\b|\bfare (?:averaged|came to)\b/i.test(text)) choices.push('averageFare');
  if (/\b(?:share|percent(?:age)?|proportion)\b|%/.test(text.toLowerCase()) &&
      /\b(?:airport|JFK|LaGuardia)\b/i.test(text)) choices.push('airportShare');
  if (/\b(?:trip count|number of trips|total trips)\b|\b(?:recorded|contains?|logged)\s+[\d,]+\s+(?:eligible\s+)?trips\b|\b[\d,]+\s+(?:eligible )?trips\b/i.test(text)) choices.push('count');
  return choices;
}

const periodReason = 'The date in the claim and the active period are ambiguous or incompatible. Use one ISO date or the period controls.';
function resolvePeriod(text: string, bounds: Bounds): Bounds | undefined {
  const yearsInText = text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  const theseDates = [...new Set(yearsInText)];
  const from = bounds.from || (theseDates.length === 1 ? theseDates[0] : undefined);
  const to = bounds.to || (theseDates.length === 1 ? theseDates[0] : undefined);
  if (theseDates.length > 1 || theseDates.some(date => !validDate(date)) ||
      (theseDates.length === 1 && ((bounds.from && bounds.from !== theseDates[0]) || (bounds.to && bounds.to !== theseDates[0]))) ||
      (from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
    return undefined;
  }
  return {from,to};
}
const scrubClaim = (text: string) => text.replace(/(?:\s+on)?\s*\b\d{4}-\d{2}-\d{2}\b/g, '').trim().replace(/\s+/g,' ');

type Interpretation = { plan?: Plan; reason: string; clarification?: Clarification; unavailable?: boolean };
const depthQuestion = 'Which maximum depth defines “shallow” in this report?';
const depthScope = /at a depth of (\d{1,3}) km or less|no deeper than (\d{1,3}) km/gi;
const eventCountShape = /^(?:(?:the )?(?:catalog|dataset|extract|sample|snapshot) (?:records?|contains?|lists?) # (?:eligible )?earthquakes|(?:the )?(?:earthquake count|number of earthquakes) (?:was|is|equals?) #|(?:a total of )?# earthquake(?: events|s) were recorded|there were # earthquakes)\.?$/i;
const depthShareShape = /^(?:(?:the )?(?:share|percentage|proportion) of (?:earthquakes @|shallow earthquakes) (?:was|is|equals?) #%|#% of (?:earthquakes|events) (?:were|are) (?:shallow|@)|(?:shallow (?:earthquakes|events)|(?:earthquakes|events) @) accounted for #% of (?:earthquakes|events))\.?$/i;

function interpretEarthquake(text: string, bounds: Bounds, answer?: number): Interpretation {
  const period = resolvePeriod(text, bounds);
  if (!period) return {reason: periodReason};
  const sentence = scrubClaim(text);
  if (/^(?:the )?(?:average|mean) (?:shaking intensity|number of felt reports) (?:was|is) \d+(?:\.\d+)?\.?$/i.test(sentence)) {
    return {unavailable: true, reason: 'This check needs shaking intensity or felt-report data. The earthquake verifier supports event counts and depth shares.'};
  }
  const count = /\b(\d{1,3}(?:,\d{3})+|\d+)\b/g;
  const rawCount = sentence.match(count);
  if (rawCount?.length === 1 && eventCountShape.test(sentence.replace(count, '#'))) {
    const expected = Number(rawCount[0].replaceAll(',', ''));
    if (Number.isSafeInteger(expected)) {
      return {plan:{metric:'eventCount', bounds:period,expected,decimals:0},reason:'Count earthquake records in the selected UTC dates.'};
    }
  }
  const limits = [...sentence.matchAll(depthScope)].map(match => Number(match[1] ?? match[2]));
  const percents = [...sentence.matchAll(/(\d+(?:\.\d{1,4})?)\s*%/g)];
  const shape = sentence.replace(depthScope,'@').replace(/\d+(?:\.\d+)?\s*%/g,'#%');
  if (limits.length <= 1 && percents.length === 1 && Number(percents[0][1]) <= 100 && depthShareShape.test(shape)) {
    const depthKm = limits[0] ?? answer;
    if (depthKm === undefined) return {reason:depthQuestion,clarification:{question:depthQuestion,scopes:[10,70]}};
    if (depthKm <= 700) {
      const raw = percents[0][1];
      return {plan:{metric:'depthShare', bounds:period, depthKm, expected:Number(raw), decimals:raw.split('.')[1]?.length ?? 0},
        reason:'Count events at or below the upper depth limit among events with a known depth.'};
    }
  }
  return {reason:'Use one earthquake count or depth share, with an explicit unit and supported scope.'};
}

export function decisionScope(text: string, before: Snapshot, active: Snapshot, bounds: Bounds): string {
  return JSON.stringify([text,before.id,active.id,bounds.from ?? '',bounds.to ?? '']);
}

export function interpret(text: string, bounds: Bounds = {}): { plan?: Plan; reason: string } {
  const candidates = metrics(text);
  if (candidates.length !== 1) return { reason: candidates.length > 1
    ? 'This sentence combines metrics. Put each calculation in a separate sentence.'
    : 'Name the exact metric: trip count, average fare, or share of pickups at JFK or LaGuardia.' };
  const metric = candidates[0];
  if (/\b(?:fare including tips|fare including tolls|total paid|drop[- ]?offs?|arrivals?|flat fare|per (?:mile|passenger)|excluding (?:JFK|LaGuardia)|not (?:JFK|LaGuardia))\b/i.test(text)) {
    return { reason: 'The scope uses a field or exclusion this calculation does not support. Specify the supported pickup or meter fare metric.' };
  }
  const period = resolvePeriod(text, bounds);
  if (!period) return {reason: periodReason};
  const scrub = scrubClaim(text);
  const raw = metric === 'airportShare' ? [...scrub.matchAll(/(-?[\d,.]+)\s*%/g)].map(m => m[1])
    : metric === 'averageFare' ? [...scrub.matchAll(/(?:USD\s*|\$)(-?[\d,.]+)/gi)].map(m => m[1])
    : [...scrub.matchAll(/\b(\d[\d,]*)\b/g)].map(m => m[1]);
  if (raw.length !== 1) return { reason: 'Give this claim one numeric value with its unit.' };
  if (raw[0].includes(',') && !/^\d{1,3}(,\d{3})+(\.\d+)?\.?$/.test(raw[0])) {
    return { reason: 'Use standard thousands grouping and a period for the decimal point.' };
  }
  const value = raw[0].replaceAll(',', '').replace(/\.$/, '');
  if (!/^\d+(\.\d{1,4})?$/.test(value)) return { reason: 'Use a non-negative numeric value with up to four decimal places.' };
  const expected = Number(value);
  if (!Number.isFinite(expected) || (metric === 'airportShare' && expected > 100)) {
    return { reason: 'This numeric value is outside the metric’s valid range.' };
  }
  let zones: number[] | undefined;
  if (metric === 'airportShare') {
    zones = [(/\bJFK\b/i.test(text) ? 132 : 0), (/\bLaGuardia\b/i.test(text) ? 138 : 0)].filter(Boolean);
    if (!zones.length || /\bNewark\b/i.test(text)) return { reason: 'Name JFK, LaGuardia, or both. This fixture has no generic airport flag.' };
  }
  if (/\b(?:only|exclude|except|weekend|weekday|borough|passenger|tip|toll|tax|rain|month|week|day)\b/i.test(scrub)) {
    return { reason: 'This claim includes an additional filter or period. Use supported controls and an explicit metric.' };
  }
  const placeholder = metric === 'airportShare' ? scrub.replace(/[\d,.]+\s*%/, '#%')
    : metric === 'averageFare' ? scrub.replace(/(?:USD\s*|\$)[\d,]+(?:\.\d+)?/i, '#')
    : scrub.replace(/\b\d[\d,]*\b/, '#');
  if (!acceptedShapes[metric].test(placeholder)) {
    return { reason: 'The wording adds an unsupported condition or denominator. Try “The average fare was $18.50.” or “The share of pickups at JFK was 4%.”' };
  }
  return { plan: { metric, zones, bounds: period, expected, decimals: value.split('.')[1]?.length ?? 0 },
    reason: 'Resolved one metric, one value and an explicit data scope.' };
}

export function evaluate(plan: Plan, snapshot: Snapshot): Reading {
  if (plan.metric === 'airportShare' && (!snapshot.fields.zone || !plan.zones?.length ||
      plan.zones.some(zone => !airportIds.includes(zone)))) throw new Error('Pickup zone is unavailable or the airport scope is unsupported.');
  if (plan.metric === 'averageFare' && !snapshot.fields.fare) throw new Error('A mapped fare amount column is required.');
  if ((plan.metric === 'eventCount' || plan.metric === 'depthShare') !== (snapshot.kind === 'earthquake')) {
    throw new Error('The plan does not match the snapshot schema.');
  }
  if (plan.metric === 'depthShare' && (!snapshot.fields.depth || !Number.isInteger(plan.depthKm) ||
      plan.depthKm! < 0 || plan.depthKm! > 700)) throw new Error('A mapped depth in kilometers and a valid depth limit are required.');
  const {from, to} = plan.bounds;
  const rows = snapshot.rows.filter(row => (!from || row.date >= from) && (!to || row.date <= to));
  if (!rows.length) throw new Error('There are no rows in the selected period.');
  if (isCount(plan.metric)) return { numerator: rows.length, denominator: 1, value: rows.length, excluded: 0 };
  if (plan.metric === 'depthShare') {
    const depths = rows.map(row => row.depthKm).filter((depth): depth is number => depth != null && Number.isFinite(depth));
    if (!depths.length) throw new Error('No events in this period have a known depth.');
    const hits = depths.filter(depth => depth <= plan.depthKm!).length;
    return {numerator:hits,denominator:depths.length,value:100 * hits / depths.length,excluded:rows.length-depths.length};
  }
  if (plan.metric === 'airportShare') {
    const usable = rows.filter(row => row.zone !== null);
    if (!usable.length) throw new Error('No rows in this period have a valid pickup zone.');
    const hits = usable.filter(row => plan.zones!.includes(row.zone!)).length;
    return { numerator: hits, denominator: usable.length, value: 100 * hits / usable.length,
      excluded: rows.length - usable.length };
  }
  const priced = rows.filter(row => row.fareCents !== null);
  if (!priced.length) throw new Error('No rows in this period have a valid fare amount.');
  const cents = priced.reduce((sum, row) => sum + row.fareCents!, 0);
  return { numerator: cents, denominator: priced.length, value: cents / priced.length / 100,
    excluded: rows.length - priced.length };
}

export function valueText(metric: Metric, value: number, decimals = 2): string {
  const number = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: isCount(metric) ? 0 : decimals,
    minimumFractionDigits: isCount(metric) ? 0 : decimals
  }).format(value);
  return isShare(metric) ? number + '%' : metric === 'averageFare' ? '$' + number : number;
}

export function replaceValue(text: string, plan: Plan, value: number): string {
  let done = false;
  const next = valueText(plan.metric, value, isCount(plan.metric) ? 0 : Math.max(2, plan.decimals));
  const pattern = isShare(plan.metric) ? /[\d,.]+\s*%/g
    : plan.metric === 'averageFare' ? /(?:USD\s*|\$)[\d,]+(?:\.\d+)?/gi
    : /\b\d{4}-\d{2}-\d{2}\b|\b\d[\d,]*\b/g;
  return text.replace(pattern, found => {
    if (done || /^\d{4}-\d{2}-\d{2}$/.test(found)) return found;
    done = true;
    return next;
  });
}

function changedRows(plan: Plan, before: Snapshot, after: Snapshot): Claim['changes'] {
  const selected = (row: Row) => (!plan.bounds.from || row.date >= plan.bounds.from) &&
    (!plan.bounds.to || row.date <= plan.bounds.to);
  const oldRows = new Map(before.rows.filter(selected).map(row => [row.id, row]));
  const newRows = new Map(after.rows.filter(selected).map(row => [row.id, row]));
  const format = (row?: Row) => !row ? 'Not in snapshot' : plan.metric === 'airportShare'
    ? row.zone === null ? 'Unknown pickup zone' : 'Zone ' + row.zone
    : plan.metric === 'depthShare' ? row.depthKm == null ? 'Unknown depth' : row.depthKm + ' km'
    : plan.metric === 'averageFare' ? row.fareCents === null ? 'Missing fare' : valueText('averageFare', row.fareCents / 100)
      : 'Included';
  const rows: NonNullable<Claim['changes']> = [];
  for (const id of new Set([...oldRows.keys(), ...newRows.keys()])) {
    const a = oldRows.get(id), b = newRows.get(id);
    if (plan.metric === 'airportShare' && a && b && a.zone !== null && b.zone !== null &&
        plan.zones!.includes(a.zone) === plan.zones!.includes(b.zone)) continue;
    if (plan.metric === 'depthShare' && a?.depthKm != null && b?.depthKm != null &&
        (a.depthKm <= plan.depthKm!) === (b.depthKm <= plan.depthKm!)) continue;
    const from = format(a), to = format(b);
    if (from !== to) rows.push({id, from, to});
    if (rows.length === 16) break;
  }
  return rows;
}

export function runReview(report: string, before: Snapshot, active: Snapshot, bounds: Bounds = {},
  overrides: Record<number, string> = {}, decisions: Record<number, Decision> = {}): Claim[] {
  if (report.length > 5000) throw new Error('Keep report text below 5,000 characters.');
  const lines = splitReport(report);
  if (!lines.length || lines.length > 20) throw new Error('Paste between one and 20 separate claims.');
  return lines.map((text, id) => {
    const trace: Trace[] = [];
    const start = performance.now();
    const input = overrides[id] ?? text;
    const decision = decisions[id];
    const answer = decision?.scope === decisionScope(input,before,active,bounds) && [10,70].includes(decision.depthKm)
      ? decision.depthKm : undefined;
    const parsed: Interpretation = before.kind === 'earthquake'
      ? interpretEarthquake(input,bounds,answer) : interpret(input,bounds);
    if (answer !== undefined) trace.push({step:'Clarification',detail:'Reviewer selected a maximum depth of '+answer+' km.',ms:0});
    trace.push({step:'Interpret',detail:parsed.reason,ms:performance.now()-start});
    if (!parsed.plan) return {id,text,status:parsed.unavailable?'Cannot verify':'Needs clarification',reason:parsed.reason,
      clarification:parsed.clarification,trace};
    const plan = parsed.plan;
    try {
      const begin = performance.now();
      const old = evaluate(plan, before), current = evaluate(plan, active);
      trace.push({step:'Calculate',detail:metricLabels[plan.metric] + ' · ' + before.id.slice(0,8) + ' → ' + active.id.slice(0,8),ms:performance.now()-begin});
      const equalAtPrecision = (value: number) => isCount(plan.metric) ? value === plan.expected
        : valueText(plan.metric,value,plan.decimals) === valueText(plan.metric,plan.expected,plan.decimals);
      const changed = !equalAtPrecision(current.value);
      const previousWasValid = equalAtPrecision(old.value);
      trace.push({step:'Check',detail:changed ? 'Claim outside stated precision' : 'Claim agrees at stated precision',ms:0});
      const rewrite = answer !== undefined && plan.metric === 'depthShare' && ![...input.matchAll(depthScope)].length;
      const qualified = rewrite
        ? input.replace(/shallow (earthquakes|events)|shallow/gi, (_, noun: string | undefined) =>
            noun ? noun+' at a depth of '+answer+' km or less' : 'at a depth of '+answer+' km or less')
        : input;
      return {id,text,plan,answeredDepth:rewrite?answer:undefined,status:changed?'Changed':'Verified',old,current,trace,
        reason:changed ? previousWasValid ? 'The sentence matched the baseline. The active calculation differs.'
          : 'The stated value does not match the active calculation; it also differed from the baseline.'
          : 'The stated value agrees with the active snapshot at its stated precision.',
        replacement:changed || rewrite ? replaceValue(qualified,plan,current.value) : undefined,
        changes:changed ? changedRows(plan,before,active) : []};
    } catch(error) {
      const reason = error instanceof Error ? error.message : 'Calculation unavailable.';
      trace.push({step:'Calculate',detail:reason,ms:0});
      return {id,text,plan,status:'Cannot verify',reason,trace};
    }
  });
}
