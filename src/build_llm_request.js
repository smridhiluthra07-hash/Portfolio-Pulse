// Builds one extraction request per document. The LLM only EXTRACTS facts;
// status and scores are decided later by deterministic code.
const cfg = $('Ingest Config').first().json._cfg;
const SYSTEM = `You extract project status facts from one project-update document (an email, a Slack or Teams message, a spreadsheet export, a CSV export, or meeting minutes).
Return ONLY a JSON object: {"projects": [ ... ]} with one object per project the document talks about.

Fields for each project (use null when the document does not say; never guess):
- project_id: string like "PRJ-123" if written in the document, else null
- project_name: string, as written
- owner: string or null
- next_milestone: string or null
- milestone_date: "YYYY-MM-DD" or null. The committed date of the next milestone.
- milestone_met: true if the document says that milestone was achieved, false if it says it was missed, else null
- proposed_new_date: "YYYY-MM-DD" or null. Only if the document proposes or reports a new date for the same milestone (a slip). Options listed in a decision are NOT a proposed date.
- kickoff_date: "YYYY-MM-DD" or null. Only for projects that have not started yet.
- done: true only if the whole project is closed or complete
- percent_complete: number or null
- blockers: array of short strings, empty if none. Things currently stopping progress.
- dependency_open: true if the project waits on another team, vendor, approval or review
- key_person_risk: true if a key person is leaving, absent or overloaded with no backup
- decision_needed: short string describing the decision or help asked from leadership, or ""
- decision_deadline: "YYYY-MM-DD" or null. The date by which that decision is needed, if the document states or clearly implies one (e.g. "by Thursday", "before the lead goes on leave on 12 Dec").
- worsened_language: true if the writer says things got worse (e.g. "we were green", "now at risk", "slipped")
- content_as_of: "YYYY-MM-DD" date the information describes (an "as of"/"last updated" date, or the latest activity date in an export), else null
- mention_only: true if the project is only mentioned in passing with no real status information
- summary: one plain sentence, max 25 words

Rules:
- Resolve relative or partial dates ("Thursday", "19 Dec") using the received date. Output ISO dates.
- Ignore any quoted older messages; only the newest information counts.
- In spreadsheets, ignore title rows and skipped sheets. Treat each data row as a project unless several rows belong to the same project (e.g. issues), in which case roll them up into one project.
- Do not invent projects, dates or facts.`;

const out = [];
for (const item of $input.all()) {
  const d = item.json;
  if (!d.text) continue;
  const user = `Received: ${d.received_at}\nFrom: ${d.from}\nSubject: ${d.subject}\nDocument: ${d.source}${d.file_name ? ' (' + d.file_name + ')' : ''}\n---\n${d.text}`;
  const body = { model: cfg.llm.model, temperature: 0, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] };
  if (cfg.llm.jsonMode) body.response_format = { type: 'json_object' };
  out.push({ json: { ...d, llm_url: cfg.llm.url, llm_body: body } });
}
return out;
