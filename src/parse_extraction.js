// (Run Once for Each Item) Parse the LLM answer, map projects to known IDs, prepare one row per document.
const meta = $('Build LLM Request').item.json;
const cfg = $('Ingest Config').first().json._cfg;
const raw = ($json.choices && $json.choices[0] && $json.choices[0].message && $json.choices[0].message.content) || '';

function parseJson(s) {
  const t = String(s).replace(/```(?:json)?/g, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
  return null;
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const isoOrNull = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

function resolve(p) {
  const id = String(p.project_id || '').toUpperCase().match(/PRJ-\d+/);
  if (id) { const r = cfg.registry.find((x) => x.id === id[0]); return { key: id[0], name: r ? r.name : p.project_name }; }
  const n = norm(p.project_name);
  for (const r of cfg.registry) {
    if (n && (n.includes(norm(r.name)) || norm(r.name).includes(n) || (r.aliases || []).some((a) => n.includes(norm(a))))) return { key: r.id, name: r.name };
  }
  return { key: 'NAME:' + n, name: p.project_name || 'Unknown project' };
}

const parsed = parseJson(raw);
const projects = (parsed && Array.isArray(parsed.projects) ? parsed.projects : []).map((p) => {
  const r = resolve(p);
  return {
    key: r.key, project_name: r.name, owner: p.owner || null, next_milestone: p.next_milestone || null,
    milestone_date: isoOrNull(p.milestone_date), milestone_met: typeof p.milestone_met === 'boolean' ? p.milestone_met : null,
    proposed_new_date: isoOrNull(p.proposed_new_date), kickoff_date: isoOrNull(p.kickoff_date), done: p.done === true,
    percent_complete: typeof p.percent_complete === 'number' ? p.percent_complete : null,
    blockers: Array.isArray(p.blockers) ? p.blockers.filter(Boolean).map(String) : [],
    dependency_open: p.dependency_open === true, key_person_risk: p.key_person_risk === true,
    decision_needed: typeof p.decision_needed === 'string' ? p.decision_needed : '', decision_deadline: isoOrNull(p.decision_deadline),
    worsened_language: p.worsened_language === true, content_as_of: isoOrNull(p.content_as_of),
    mention_only: p.mention_only === true, summary: p.summary || '',
  };
});

return { json: {
  doc_id: meta.doc_id, message_id: meta.message_id, received_at: meta.received_at, source: meta.source,
  extraction_json: JSON.stringify(projects),
} };
