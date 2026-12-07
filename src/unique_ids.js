// One "mark as read" per email, for Gmail and Outlook.
// Slack and Teams items are skipped: chat messages have no read state to change.
const seen = new Set();
const out = [];
for (const i of $input.all()) {
  const id = String(i.json.message_id || '');
  if (!id || seen.has(id)) continue;
  seen.add(id);
  if (id.startsWith('outlook:')) out.push({ json: { mailbox: 'outlook', message_id: id.slice(8) } });
  else if (!id.includes(':')) out.push({ json: { mailbox: 'gmail', message_id: id } });
}
return out;
