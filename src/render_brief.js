// Turns the scored portfolio (+ the LLM's lead/summary/ask lines) into a lean HTML email:
// headline, decisions (soonest deadline first), follow-ups, then a status row for every project.
// If the LLM call failed, plain-language lines are built from the facts instead.
const s = $('Score Portfolio').first().json;
const resp = $input.first().json || {};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (iso) => { if (!iso) return ''; const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const FONT = 'font-family:Arial,Helvetica,sans-serif';

let lines = [];
try {
  const raw = resp.choices[0].message.content.replace(/```(?:json)?/g, '').trim();
  lines = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)).items || [];
} catch (e) { lines = []; }
const lineFor = (p) => lines.find((x) => x && (x.project_id === p.project_id || x.project_id === p.project_name || x.project_id === p.key)) || {};
const byKey = (k) => s.projects.find((x) => x.key === k) || {};

function fallbackSummary(p) {
  const bits = [];
  if (p.overdue) bits.push(`${p.next_milestone || 'Milestone'} missed on ${fmt(p.milestone_date)}`);
  else if (p.proposed_new_date && p.milestone_date) bits.push(`${p.next_milestone || 'Milestone'} moved from ${fmt(p.milestone_date)} to ${fmt(p.proposed_new_date)}`);
  if (p.blockers.length) bits.push(p.blockers[0]);
  if (!bits.length && p.days_since_update > 14) bits.push(`no update since ${fmt(p.last_update)}`);
  if (!bits.length && p.key_person_risk) bits.push('key person unavailable');
  if (!bits.length && p.dependency_open) bits.push('waiting on another team');
  const t = bits.join('; ');
  return t ? t[0].toUpperCase() + t.slice(1) + '.' : 'Needs a closer look.';
}
const summaryFor = (p) => lineFor(p).summary || fallbackSummary(p);
const askFor = (d) => lineFor(byKey(d.key)).ask || d.decision_needed.replace(/\.$/, '') + '.';

// Each project's sentence opens with the problem in plain words (no colours, no tags)
const LEAD = { Overdue: 'Missed deadline', Blocked: 'Blocked', 'Due soon': 'Deadline close', 'Date moved': 'Pushed back',
  'Waiting on others': 'Waiting on others', 'Key person away': 'No cover', 'Gone quiet': 'Gone quiet' };
const leadFor = (p) => (lineFor(p).lead || LEAD[(p.tags || [])[0]] || 'Needs a look').replace(/[.:]+$/, '');
const muted = (t) => `<div style="font-size:12px;color:#6b7280;${FONT}">${t}</div>`;
const h3 = (t) => `<h3 style="margin:22px 0 6px;font-size:16px;${FONT}">${t}</h3>`;
const cell = 'border-top:1px solid #e5e7eb;' + FONT;

// Decisions, soonest deadline first
const decisionRows = s.decisions.map((d, i) => `<tr>
  <td style="padding:9px 4px 9px 14px;${cell};vertical-align:top;width:22px;color:#6b7280">${i + 1}.</td>
  <td style="padding:9px 14px 9px 4px;${cell}"><b>${esc(d.project_name)}</b><br>${esc(askFor(d))}
  ${muted([esc(d.owner), `<b style="color:#111827">decide by ${esc(d.decide_by_label)}</b>`].filter(Boolean).join(' · '))}</td></tr>`).join('');
const decisionsHtml = s.decisions.length
  ? `<table role="presentation" style="width:100%;border-collapse:collapse;background:#f9fafb;border:1px solid #e5e7eb;font-size:14px;${FONT}">
     <tr><td colspan="2" style="padding:12px 14px 6px;font-size:16px;font-weight:bold;${FONT}">Decisions needed (${s.decisions.length})</td></tr>${decisionRows}</table>` : '';

// Follow-ups: name the stalled work, so the reader knows what to ask about
const followRows = s.follow_ups.map((f) => `<tr><td style="padding:9px 0;${cell}">
  <b>${esc(f.project_name)}</b><br>Check in with ${esc(f.owner || 'the owner')}: ${f.item ? `${esc(f.item)}${f.item_due ? ` (due ${fmt(f.item_due)})` : ''}` : 'this project'} has had no update in ${f.days} days.</td></tr>`).join('');
const followHtml = s.follow_ups.length ? `${h3(`Follow-ups (${s.follow_ups.length})`)}<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;${FONT}">${followRows}</table>` : '';

// Status by project: one row per project, every project, most pressing first
const statusLine = (p) => {
  if (p.status === 'Not started') return ['Not started', p.kickoff_date ? `Kicks off ${fmt(p.kickoff_date)}.` : ''];
  if (p.status === 'Done') return ['Completed', ''];
  if (p.score === 0) {
    const due = p.proposed_new_date || p.milestone_date;
    return ['On track', p.next_milestone ? `${p.next_milestone}${due ? ` due ${fmt(due)}` : ''}.` : ''];
  }
  return [leadFor(p), summaryFor(p)];
};
const statusRows = s.projects.map((p) => { const [lead, text] = statusLine(p); return `<tr>
  <td width="36%" style="padding:8px 16px 8px 0;${cell};vertical-align:top;width:36%"><b>${esc(p.project_name)}</b>${p.owner ? muted(esc(p.owner)) : ''}</td>
  <td style="padding:8px 0;${cell};vertical-align:top"><b>${esc(lead)}.</b> ${esc(text)}</td></tr>`; }).join('');
const statusHtml = `${h3('Status by project')}<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;${FONT}">
  <tr><td width="36%" style="padding:0 0 4px;font-size:12px;color:#6b7280;${FONT}">Project</td><td style="padding:0 0 4px;font-size:12px;color:#6b7280;${FONT}">Status update</td></tr>${statusRows}</table>`;

const html = `<div style="${FONT};max-width:680px;color:#111827;font-size:14px;line-height:1.5">
  <p style="font-size:17px;margin:0 0 12px"><b>${esc(s.headline)}</b></p>
  ${decisionsHtml}${followHtml}${statusHtml}
</div>`;

const subject = `Leadership brief, w/c ${fmt(s.week_of)}: ${s.decisions.length ? `${s.decisions.length} decision${s.decisions.length > 1 ? 's' : ''} needed` : 'no decisions needed'}`;
return [{ json: { to: s.brief_to, subject, html } }];
