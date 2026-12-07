// Feeds what a well-behaved LLM would extract from the 8 sample emails (as of Wed 9 Dec 2026)
// through the real parser, scorer and renderer, and checks the leadership view.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { runNode } = require('./harness');
const NOW = new Date('2026-12-09T09:00:00Z');
const P = (o) => ({ project_id: null, owner: null, next_milestone: null, milestone_date: null, milestone_met: null, proposed_new_date: null, kickoff_date: null,
  done: false, percent_complete: null, blockers: [], dependency_open: false, key_person_risk: false, decision_needed: '', worsened_language: false,
  content_as_of: null, mention_only: false, summary: '', ...o });
const LLM = {
  'msg1#body': [P({ project_id: 'PRJ-102', project_name: 'Beacon Vendor Portal', owner: 'Tom Reyes', next_milestone: 'Supplier onboarding wave 2', milestone_date: '2026-12-21', percent_complete: 60 })],
  'msg2#body': [
    P({ project_id: 'PRJ-106', project_name: 'Falcon Analytics', owner: 'Jonas Keller', next_milestone: 'Data migration dry run', milestone_date: '2026-12-18', content_as_of: '2026-11-30' }),
    P({ project_id: 'PRJ-107', project_name: 'Gemini Partner API', owner: 'Ana Morales', next_milestone: 'API go-live', milestone_date: '2026-12-15', content_as_of: '2026-11-30' }),
    P({ project_id: 'PRJ-108', project_name: 'Harbor Field App', owner: 'Ravi Shah', next_milestone: 'Kickoff', kickoff_date: '2026-12-23', content_as_of: '2026-11-30' }),
    P({ project_id: 'PRJ-109', project_name: 'Iris Data Quality', owner: 'Paula Diaz', next_milestone: 'UAT', milestone_date: '2026-12-29', content_as_of: '2026-11-30' })],
  'msg3#body': [P({ project_name: 'customer app v2', owner: 'Sara Okafor', next_milestone: 'Launch', milestone_date: '2026-12-14', blockers: ['Apple rejected the iOS build'],
    decision_needed: 'Launch Android-only on 14 Dec or hold both platforms', decision_deadline: '2026-12-10', worsened_language: true, summary: 'iOS build rejected; launch on 14 Dec at risk with marketing booked.' })],
  'msg4#body': [P({ project_id: 'PRJ-101', project_name: 'Atlas CRM Migration', owner: 'Priya Nair', next_milestone: 'UAT sign-off', milestone_date: '2026-12-06', milestone_met: false,
    proposed_new_date: '2026-12-18', blockers: ['31 test cases failing in lead routing'], decision_needed: 'Approve revised UAT sign-off date of 18 Dec at Friday SteerCo', decision_deadline: '2026-12-11' })],
  'msg5#infra_tracker.xlsx': [
    P({ project_id: 'PRJ-103', project_name: 'Cobalt Data Lake', owner: 'Mei Lin Tan', next_milestone: 'Production cutover', milestone_date: '2026-12-11', percent_complete: 70, blockers: ['Vendor late on production network config'], dependency_open: true, content_as_of: '2026-12-01' }),
    P({ project_id: 'PRJ-110', project_name: 'Kestrel Contract Hub', owner: 'Omar Haddad', next_milestone: 'Legal sign-off on templates', milestone_date: '2026-12-25', percent_complete: 45, dependency_open: true, content_as_of: '2026-12-01' }),
    P({ project_id: 'PRJ-101', project_name: 'Atlas CRM Migration', owner: 'Priya Nair', next_milestone: 'UAT sign-off', milestone_date: '2026-12-06', percent_complete: 85, content_as_of: '2026-11-29' })],
  'msg6#jira_export.csv': [
    P({ project_name: 'Delta Billing Revamp', owner: 'Lin Chen', next_milestone: 'Payment gateway integration', milestone_date: '2027-01-03', content_as_of: '2026-11-21' }),
    P({ project_name: 'Beacon Vendor Portal', owner: 'Tom Reyes', next_milestone: 'Wave 2 supplier invites', milestone_date: '2026-12-21', content_as_of: '2026-12-08' })],
  'msg7#steerco_minutes.docx': [
    P({ project_id: 'PRJ-103', project_name: 'Cobalt Data Lake', owner: 'Mei Lin Tan', next_milestone: 'Production cutover', milestone_date: '2026-12-11', blockers: ['Vendor has not delivered production network configuration'],
      dependency_open: true, decision_needed: 'Escalate to vendor account director or move cutover to 18 Dec', content_as_of: '2026-12-08' }),
    P({ project_id: 'PRJ-110', project_name: 'Kestrel Contract Hub', owner: 'Omar Haddad', next_milestone: 'Legal sign-off on templates', dependency_open: true, key_person_risk: true,
      decision_needed: 'Approve a contractor to cover while the lead is on leave', decision_deadline: '2026-12-12', content_as_of: '2026-12-08' })],
  'msg8#body': [
    P({ project_name: 'gemini', next_milestone: 'Go-live', milestone_date: '2026-12-15', proposed_new_date: '2026-12-20', dependency_open: true, blockers: ['Vendor API not ready'], worsened_language: true }),
    P({ project_name: 'falcon', mention_only: true })],
};

(async () => {
  const cfgIngest = await runNode('ingest_config.js', { input: [{ json: {} }] });
  const rows = [];
  for (const [doc_id, projects] of Object.entries(LLM)) {
    const meta = { json: { doc_id, message_id: doc_id.split('#')[0], received_at: NOW.toISOString(), source: doc_id.includes('.') ? doc_id.split('.').pop() : 'email_body' } };
    const resp = { choices: [{ message: { content: JSON.stringify({ projects }) } }] };
    rows.push(await runNode('parse_extraction.js', { json: resp, item: { 'Build LLM Request': meta }, nodes: { 'Ingest Config': cfgIngest } }));
  }
  const briefCfg = await runNode('brief_config.js', {});
  const [scored] = await runNode('score_portfolio.js', { input: rows, nodes: { 'Brief Config': briefCfg }, now: NOW });
  const s = scored.json;
  const table = s.projects.map((p) => `${p.project_id.padEnd(8)} ${p.project_name.padEnd(22)} ${p.status.padEnd(12)} ${String(p.score).padStart(2)}  ${Object.keys(p.score_breakdown).join(', ')}`);
  console.log(table.join('\n'));
  assert.deepStrictEqual(s.top_3.map((p) => [p.project_id, p.score]), [['PRJ-101', 11], ['PRJ-103', 10], ['PRJ-105', 10]], 'ties broken by urgency');
  assert.deepStrictEqual(s.next_in_line.map((p) => [p.project_id, p.score]), [['PRJ-107', 5], ['PRJ-110', 4], ['PRJ-104', 3]]);
  assert.deepStrictEqual(s.counts, { Red: 3, Amber: 3, Green: 3, 'Not started': 1, Done: 0 });
  assert.strictEqual(s.projects.find((p) => p.project_id === 'PRJ-101').previous_status, 'Green', 'Atlas was Green in the older Excel row');
  assert.strictEqual(s.week_of, '2026-12-07');
  // week-over-week changes (as of 2 Dec vs 9 Dec)
  const names = (arr) => arr.map((x) => x.project_name);
  assert.deepStrictEqual(names(s.changes.worse), ['Atlas CRM Migration', 'Cobalt Data Lake', 'Gemini Partner API']);
  assert.deepStrictEqual(s.changes.worse.map((x) => `${x.from}>${x.to}`), ['Green>Red', 'Amber>Red', 'Green>Amber']);
  assert.deepStrictEqual(names(s.changes.quiet), ['Delta Billing Revamp']);
  assert.deepStrictEqual(names(s.changes.new).sort(), ['Beacon Vendor Portal', 'Echo Customer App v2']);
  assert.deepStrictEqual(s.changes.better, []);

  // replay as of an earlier date: future info is ignored
  const [replay] = await runNode('score_portfolio.js', { input: rows, nodes: { 'Brief Config': [{ json: { _cfg: { ...briefCfg[0].json._cfg, asOf: '2026-12-01' } } }] }, now: NOW });
  assert.ok(replay.json.projects.every((p) => p.last_update <= '2026-12-01'));

  // decisions ordered by deadline; decide-by = earliest date that matters
  assert.deepStrictEqual(s.decisions.map((d) => [d.project_name.split(' ')[0], d.decide_by_label]),
    [['Echo', 'Thu 10 Dec'], ['Atlas', 'Fri 11 Dec'], ['Cobalt', 'Fri 11 Dec'], ['Kestrel', 'Sat 12 Dec']]);
  assert.strictEqual(s.headline, '4 decisions needed, the first by Thu 10 Dec.');
  assert.deepStrictEqual([s.follow_ups[0].item, s.follow_ups[0].item_due, s.follow_ups[0].days], ['Payment gateway integration', '2027-01-03', 18]);
  assert.deepStrictEqual(s.follow_ups.map((f) => f.project_name), ['Delta Billing Revamp']);
  const note = (n) => s.projects.find((p) => p.project_name.startsWith(n)).change_note;
  assert.strictEqual(note('Atlas'), 'was Green last week'); assert.strictEqual(note('Echo'), 'first update this week');
  assert.strictEqual(note('Delta'), 'no update for 18 days'); assert.strictEqual(note('Kestrel'), '');
  assert.strictEqual(JSON.parse(s.llm_body.messages[1].content.split('\n').slice(1).join('\n')).length, 6, 'LLM words all 6 projects needing attention');

  // render: with LLM lines, and with a failed LLM call (fallback)
  const llmOk = { choices: [{ message: { content: JSON.stringify({ items: [
    { project_id: 'PRJ-101', lead: 'Missed deadline', summary: 'UAT sign-off missed on 6 Dec; 31 test cases still failing.', ask: 'Approve the new UAT sign-off date of 18 Dec.' },
    { project_id: 'PRJ-103', lead: 'Stuck on vendor', summary: "Vendor hasn't delivered network config, so the 11 Dec cutover can't go ahead.", ask: 'Escalate to the vendor, or move cutover to 18 Dec?' },
    { project_id: 'PRJ-105', lead: 'Launch at risk', summary: 'Apple rejected the iOS build; launch on 14 Dec at risk.', ask: 'Launch Android-only on 14 Dec, or hold both platforms?' },
    { project_id: 'PRJ-107', lead: 'Pushed back', summary: 'Go-live moved from 15 to 20 Dec; vendor API not ready.', ask: '' },
    { project_id: 'PRJ-110', lead: 'No cover', summary: 'Legal review pending; project lead on leave from 12 Dec.', ask: "Approve a contractor to cover the project lead's leave." },
    { project_id: 'PRJ-104', lead: 'Gone quiet', summary: 'No activity since 21 Nov.', ask: '' }] }) } }] };
  const [ok] = await runNode('render_brief.js', { input: [{ json: llmOk }], nodes: { 'Score Portfolio': [scored] } });
  const [fb] = await runNode('render_brief.js', { input: [{ json: { error: { message: '429 rate limit' } } }], nodes: { 'Score Portfolio': [scored] } });
  const h = ok.json.html;
  const at = (t) => h.indexOf(t);
  assert.strictEqual(ok.json.subject, 'Leadership brief, w/c 7 Dec: 4 decisions needed');
  assert.ok(at('4 decisions needed, the first by Thu 10 Dec.') < at('Decisions needed (4)'));
  assert.ok(at('Decisions needed (4)') < at('Follow-ups (1)') && at('Follow-ups (1)') < at('Status by project'), 'section order');
  assert.strictEqual((h.slice(at('Status by project')).match(/<tr>/g) || []).length, 11, 'header + one row for each of the 10 projects');
  assert.ok(at('Echo Customer App v2') < at('Atlas CRM Migration'), 'decisions sorted by deadline');
  assert.match(h, /decide by Sat 12 Dec/);
  assert.match(h, /Check in with Lin Chen: Payment gateway integration \(due 3 Jan\) has had no update in 18 days\./);
  assert.match(h, /Beacon Vendor Portal<\/b>.*?<b>On track\.<\/b> Supplier onboarding wave 2 due 21 Dec\./s);
  assert.match(h, /Harbor Field App<\/b>.*?<b>Not started\.<\/b> Kicks off 23 Dec\./s);
  assert.match(h, /Delta Billing Revamp<\/b>.*?<b>Gone quiet\.<\/b> No activity since 21 Nov\./s);
  assert.ok(at('Atlas CRM Migration</b><div') < at('Harbor Field App</b>'), 'most pressing first, not-started last');
  assert.ok(!/Projects needing attention|On track:<\/b>/.test(h), 'old sections gone');
  assert.ok(!/last week|first update|updated \d|What changed|Got worse|score/i.test(h), 'no history or scoring noise');
  const tagsOf = (n) => s.projects.find((p) => p.project_name.startsWith(n)).tags;
  assert.deepStrictEqual(tagsOf('Atlas'), ['Overdue', 'Blocked']); assert.deepStrictEqual(tagsOf('Cobalt'), ['Blocked', 'Due soon']);
  assert.deepStrictEqual(tagsOf('Echo'), ['Blocked', 'Due soon']); assert.deepStrictEqual(tagsOf('Gemini'), ['Blocked', 'Date moved']);
  assert.deepStrictEqual(tagsOf('Kestrel'), ['Waiting on others', 'Key person away']); assert.deepStrictEqual(tagsOf('Delta'), ['Gone quiet']);
  assert.deepStrictEqual(tagsOf('Beacon'), []);
  assert.ok(!/\b(Red|Amber|Green)\b/.test(h), 'no traffic-light words or colours in the email');
  assert.ok(!/#FCEBEB|#FAEEDA|#EAF3DE/.test(h), 'no traffic-light colours');
  assert.match(h, /Atlas CRM Migration<\/b>.*?<b>Missed deadline\.<\/b> UAT sign-off missed on 6 Dec/s);
  assert.match(h, /Cobalt Data Lake<\/b><div.*?<b>Stuck on vendor\.<\/b>/s);
  assert.ok(!/background:#F1EFE8/.test(h), 'no tag chips');
  assert.match(fb.json.html, /<b>Missed deadline\.<\/b>/, 'fallback lead from rules when the LLM is unavailable');
  assert.match(fb.json.html, /Kestrel Contract Hub<\/b><div.*?<b>Waiting on others\.<\/b>/s);
  assert.strictEqual(JSON.parse(s.llm_body.messages[1].content.split('\n').slice(1).join('\n'))[0].main_issue, 'Overdue');
  assert.match(fb.json.html, /Approve revised UAT sign-off date of 18 Dec at Friday SteerCo\./);
  assert.match(fb.json.html, /UAT sign-off missed on 6 Dec; 31 test cases failing in lead routing\./);
  console.log('\nHeadline:', s.headline); console.log('Subject:', ok.json.subject);
  fs.writeFileSync(path.join(__dirname, 'out', 'sample_brief.html'), `<html><head><meta charset="utf-8"></head><body style="background:#fff;padding:24px">${ok.json.html}</body></html>`);
  fs.writeFileSync(path.join(__dirname, 'out', 'scored_portfolio.json'), JSON.stringify(s, null, 2));
  console.log('brief tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
