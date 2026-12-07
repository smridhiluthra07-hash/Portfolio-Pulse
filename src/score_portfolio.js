// Merges every stored extraction into one current state per project, infers status
// from dates and signals (status written in emails is never trusted), and scores attention.
const cfg = $('Brief Config').first().json._cfg;
const DAY = 86400000;
const toDate = (s) => (s ? new Date(String(s).slice(0, 10) + 'T00:00:00Z') : null);
const today = (() => { const n = (typeof __TEST_NOW__ !== 'undefined') ? __TEST_NOW__ : new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); })();
const asOf = cfg.asOf ? toDate(cfg.asOf) : today;
const days = (a, b) => Math.round((a - b) / DAY);
const RULES = { red: 3, amber: 1, milestone_overdue: 3, due_within_7_days_not_green: 2, worsened_since_last_update: 2, stale_over_14_days: 2, risk_flag: 2, decision_needed: 1 };
const RANK = { Green: 0, 'Not started': 0, Done: 0, Amber: 1, Red: 2 };

// 1. Flatten rows -> records
const records = [];
const byDoc = new Map(); // if a document was stored twice (e.g. a re-run), keep the latest copy
for (const item of $input.all()) byDoc.set(item.json.doc_id || Math.random(), item);
for (const item of byDoc.values()) {
  const row = item.json;
  let list = [];
  try { list = JSON.parse(row.extraction_json || '[]'); } catch (e) { list = []; }
  for (const p of list) {
    const effective = p.content_as_of || String(row.received_at || '').slice(0, 10);
    if (!effective || toDate(effective) > asOf) continue; // ignore info from "the future" when replaying
    records.push({ ...p, effective, received_at: row.received_at, source: row.source });
  }
}

// 2. Merge per project: identity fields fill forward; situation fields come from the newest update
const FILL = ['project_name', 'owner', 'next_milestone', 'milestone_date', 'proposed_new_date', 'kickoff_date', 'percent_complete'];
const SITUATION = ['milestone_met', 'done', 'blockers', 'dependency_open', 'key_person_risk', 'decision_needed', 'decision_deadline', 'worsened_language', 'summary'];
function merge(recs) {
  const s = { blockers: [] };
  for (const r of recs) {
    for (const f of FILL) if (r[f] !== null && r[f] !== undefined && r[f] !== '') s[f] = r[f];
    if (r.next_milestone && r.milestone_date && !r.proposed_new_date) s.proposed_new_date = null; // new milestone resets an old slip
    for (const f of SITUATION) s[f] = r[f];
    s.effective = r.effective; s.source = r.source;
  }
  return s;
}
function status(s, at) {
  if (s.done) return { status: 'Done' };
  const kickoff = toDate(s.kickoff_date);
  if (kickoff && kickoff > at) return { status: 'Not started' };
  const committed = toDate(s.milestone_date);
  const due = toDate(s.proposed_new_date) || committed;
  const overdue = !!committed && committed < at && s.milestone_met !== true;
  const daysToDue = due ? days(due, at) : null;
  const slip = committed && s.proposed_new_date ? days(toDate(s.proposed_new_date), committed) : 0;
  const stale = days(at, toDate(s.effective));
  const blocked = (s.blockers || []).length > 0;
  let st = 'Green';
  if (overdue || (blocked && daysToDue !== null && daysToDue <= 7) || slip >= 14) st = 'Red';
  else if (blocked || s.dependency_open || s.key_person_risk || slip > 0 || stale > 14) st = 'Amber';
  return { status: st, overdue, daysToDue, slip, stale, blocked };
}

const groups = {};
for (const r of records) (groups[r.key] = groups[r.key] || []).push(r);
const projects = [];
for (const [key, recs] of Object.entries(groups)) {
  recs.sort((a, b) => a.effective.localeCompare(b.effective) || String(a.received_at).localeCompare(String(b.received_at)));
  const real = recs.filter((r) => !r.mention_only);
  if (!real.length) continue;
  const cur = merge(real);
  const now = status(cur, asOf);
  let prevStatus = null;
  if (real.length > 1) { const prev = merge(real.slice(0, -1)); prevStatus = status(prev, toDate(prev.effective)).status; }
  const worsened = cur.worsened_language === true || (prevStatus !== null && RANK[now.status] > RANK[prevStatus]);
  const breakdown = {};
  if (!['Done', 'Not started'].includes(now.status)) {
    if (now.status === 'Red') breakdown.red = RULES.red;
    if (now.status === 'Amber') breakdown.amber = RULES.amber;
    if (now.overdue) breakdown.milestone_overdue = RULES.milestone_overdue;
    if (now.daysToDue !== null && now.daysToDue >= 0 && now.daysToDue <= 7 && now.status !== 'Green') breakdown.due_within_7_days_not_green = RULES.due_within_7_days_not_green;
    if (worsened) breakdown.worsened_since_last_update = RULES.worsened_since_last_update;
    if (now.stale > 14) breakdown.stale_over_14_days = RULES.stale_over_14_days;
    if (now.blocked || cur.dependency_open || cur.key_person_risk) breakdown.risk_flag = RULES.risk_flag;
    if (cur.decision_needed) breakdown.decision_needed = RULES.decision_needed;
  }
  projects.push({
    key, project_id: key.startsWith('NAME:') ? '' : key, project_name: cur.project_name, owner: cur.owner || '',
    status: now.status, previous_status: prevStatus, score: Object.values(breakdown).reduce((a, b) => a + b, 0), score_breakdown: breakdown,
    next_milestone: cur.next_milestone || '', milestone_date: cur.milestone_date || '', proposed_new_date: cur.proposed_new_date || '',
    days_to_due: now.daysToDue, days_since_update: now.stale, blockers: cur.blockers || [], decision_needed: cur.decision_needed || '',
    dependency_open: !!cur.dependency_open, key_person_risk: !!cur.key_person_risk, summary: cur.summary || '', last_update: cur.effective, updates: real.length,
    decision_deadline: cur.decision_deadline || '', kickoff_date: cur.kickoff_date || '', overdue: !!now.overdue,
  });
}
const urgency = (p) => (p.days_to_due === null ? 999 : p.days_to_due);
projects.sort((a, b) => b.score - a.score || RANK[b.status] - RANK[a.status] || urgency(a) - urgency(b) || a.project_name.localeCompare(b.project_name));

// What changed since last week: rebuild each project's status as it stood 7 days ago and compare
const weekAgo = new Date(asOf.getTime() - 7 * DAY);
const before = {};
for (const [key, recs] of Object.entries(groups)) {
  const real = recs.filter((r) => !r.mention_only && toDate(r.effective) <= weekAgo);
  if (real.length) { const st = merge(real); const r = status(st, weekAgo); before[key] = { status: r.status, stale: r.stale }; }
}
const changes = { has_history: Object.keys(before).length > 0, worse: [], better: [], quiet: [], new: [], done: [] };
for (const p of projects) {
  const was = before[p.key];
  if (!was) { changes.new.push({ project_name: p.project_name, status: p.status }); continue; }
  if (p.status === 'Done' && was.status !== 'Done') changes.done.push({ project_name: p.project_name });
  else if (p.days_since_update > 14 && was.stale <= 14) changes.quiet.push({ project_name: p.project_name, days: p.days_since_update, from: was.status, to: p.status });
  else if (RANK[p.status] > RANK[was.status]) changes.worse.push({ project_name: p.project_name, from: was.status, to: p.status });
  else if (RANK[p.status] < RANK[was.status]) changes.better.push({ project_name: p.project_name, from: was.status, to: p.status });
}
const atRisk = projects.filter((p) => p.score > 0);
const counts = { Red: 0, Amber: 0, Green: 0, 'Not started': 0, Done: 0 };
projects.forEach((p) => { counts[p.status] = (counts[p.status] || 0) + 1; });
const monday = new Date(asOf.getTime() - ((asOf.getUTCDay() + 6) % 7) * DAY);
const top3 = atRisk.slice(0, 3);

// Dates as people read them: "Thu 10 Dec"
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const asOfIso = asOf.toISOString().slice(0, 10);
const label = (iso) => { if (!iso) return ''; if (iso === asOfIso) return 'today'; const d = toDate(iso); return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };

for (const p of projects) {
  // Decide-by = the earliest date that matters: a deadline stated in the update, or the milestone itself
  if (p.decision_needed) {
    const due = p.proposed_new_date || p.milestone_date;
    const cands = [p.decision_deadline, due].filter((d) => d && d >= asOfIso).sort();
    p.decide_by = cands[0] || asOfIso; // already overdue or undated: decide now
    p.decide_by_label = label(p.decide_by);
  }
  // Plain tags that say WHY a project needs attention (max 2, most important first)
  const tagRules = [
    ['Overdue', p.overdue],
    ['Blocked', p.blockers.length > 0],
    ['Due soon', !p.overdue && p.days_to_due !== null && p.days_to_due >= 0 && p.days_to_due <= 7 && p.status !== 'Green'],
    ['Date moved', !!(p.proposed_new_date && p.milestone_date && p.proposed_new_date !== p.milestone_date)],
    ['Waiting on others', p.dependency_open],
    ['Key person away', p.key_person_risk],
    ['Gone quiet', p.days_since_update > 14],
  ];
  p.tags = p.score > 0 ? tagRules.filter(([, on]) => on).map(([t]) => t).slice(0, 2) : [];
  // Last-week context, shown as a small note on the project
  const was = before[p.key];
  p.last_week_status = was ? was.status : null;
  p.change_note = !was ? (changes.has_history ? 'first update this week' : '')
    : p.days_since_update > 14 ? `no update for ${p.days_since_update} days`
    : was.status !== p.status ? `was ${was.status} last week` : '';
}
const decisions = projects.filter((p) => p.decision_needed)
  .sort((a, b) => a.decide_by.localeCompare(b.decide_by) || b.score - a.score)
  .map((p) => ({ key: p.key, project_id: p.project_id, project_name: p.project_name, status: p.status, tags: p.tags, owner: p.owner, decision_needed: p.decision_needed, decide_by: p.decide_by, decide_by_label: p.decide_by_label }));
// Follow-ups: work that has gone quiet (no update for 14+ days) and isn't already a decision
const follow_ups = projects.filter((p) => p.days_since_update > 14 && p.status !== 'Done' && !p.decision_needed)
  .map((p) => ({ key: p.key, project_name: p.project_name, status: p.status, owner: p.owner, days: p.days_since_update,
    item: p.next_milestone, item_due: p.proposed_new_date || p.milestone_date, last_update: p.last_update }));
const turnedRed = changes.worse.filter((x) => x.to === 'Red').length;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const extras = [turnedRed ? `${plural(turnedRed, 'project', 'projects')} turned Red this week` : '', follow_ups.length ? `${follow_ups.length} ${follow_ups.length === 1 ? 'has' : 'have'} gone quiet` : ''].filter(Boolean);
const headline = decisions.length ? `${plural(decisions.length, 'decision', 'decisions')} needed, the first by ${decisions[0].decide_by_label}.` : 'No decisions needed this week.';

// The LLM only words things: a factual summary for every project needing attention, and the ask for each decision
const llmSystem = `You write a weekly leadership brief. For each project you get the facts as JSON.
For each one write:
- lead: 2 to 4 plain words naming the core problem, based on main_issue but specific where the facts allow, e.g. "Missed deadline", "Stuck on vendor", "Pushed back", "No cover", "Gone quiet". No full stop.
- summary: one short factual sentence (max 15 words) on what is wrong right now, without repeating the lead. Facts only: no requests, opinions, recommendations, or history.
- ask: ONLY if decision_needed is not empty, the decision itself in max 15 words. If there are two options, phrase it as a question ("Launch Android-only on 14 Dec, or hold both platforms?"). Do not add a deadline; it is shown separately. Otherwise "".
Write dates like "14 Dec". Never use relative words like "this Friday", "Thursday" or "next week". Never mention Red, Amber or Green.
Do not invent facts, change dates or add projects.
Return ONLY JSON: {"items":[{"project_id":"...","lead":"...","summary":"...","ask":"..."}]} in the same order.`;
const facts = atRisk.map((p) => ({ project_id: p.project_id || p.project_name, project_name: p.project_name, owner: p.owner, status: p.status,
  last_week_status: p.last_week_status, next_milestone: p.next_milestone, milestone_date: label(p.milestone_date), proposed_new_date: label(p.proposed_new_date),
  milestone_overdue: p.overdue, days_since_update: p.days_since_update, blockers: p.blockers, dependency_open: p.dependency_open, key_person_risk: p.key_person_risk,
  decision_needed: p.decision_needed, decide_by_label: p.decide_by_label || '', main_issue: (p.tags || [])[0] || '' }));
const llm_body = { model: cfg.llm.model, temperature: 0.2, messages: [{ role: 'system', content: llmSystem }, { role: 'user', content: `Today is ${asOfIso}.\n${JSON.stringify(facts, null, 1)}` }] };
if (cfg.llm.jsonMode) llm_body.response_format = { type: 'json_object' };

return [{ json: {
  as_of: asOf.toISOString().slice(0, 10), week_of: monday.toISOString().slice(0, 10), scoring_rules: RULES, counts,
  at_risk: atRisk.length, top_3: top3, next_in_line: atRisk.slice(3, 6).map((p) => ({ project_id: p.project_id, project_name: p.project_name, status: p.status, score: p.score })),
  projects, changes, decisions, follow_ups, headline, llm_url: cfg.llm.url, llm_body, brief_to: cfg.briefTo,
} }];
