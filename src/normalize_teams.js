// Microsoft Teams channel messages -> the same shape as an email, so the rest of the pipeline is shared.
// Needs a work or school Microsoft 365 account (Teams APIs don't work with personal accounts).
const store = $getWorkflowStaticData('global');
const seen = new Set(store.teamsSeen || []);
const out = [];
for (const item of $input.all()) {
  const m = item.json;
  if (!m.id || seen.has(m.id) || m.deletedDateTime || (m.messageType && m.messageType !== 'message')) continue;
  const body = m.body || {};
  if (!body.content) continue;
  seen.add(m.id);
  const isHtml = String(body.contentType || '').toLowerCase() === 'html';
  out.push({ json: {
    id: 'teams:' + m.id, channel: 'teams', subject: m.subject || 'Teams message',
    date: m.createdDateTime || new Date().toISOString(),
    from: { text: (m.from && m.from.user && m.from.user.displayName) || '' },
    text: isHtml ? '' : body.content, html: isHtml ? body.content : false,
  } });
}
store.teamsSeen = [...seen].slice(-1000);
return out;
