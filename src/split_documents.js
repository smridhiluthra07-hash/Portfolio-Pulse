// One message (Gmail, Outlook, Slack or Teams) can carry several "documents": the body plus attachments.
// Each document is extracted separately, so a CSV and the email text never get mixed up.
const docs = [];
for (const item of $input.all()) {
  const m = item.json;
  const base = {
    message_id: String(m.id || m.messageId || ''),
    received_at: m.date || new Date().toISOString(),
    from: (m.from && (m.from.text || (m.from.value && m.from.value[0] && m.from.value[0].address))) || '',
    subject: m.subject || '',
  };
  const SOURCE = { outlook: 'outlook_email', slack: 'slack_message', teams: 'teams_message' };
  docs.push({ json: { ...base, doc_id: `${base.message_id}#body`, source: SOURCE[m.channel] || 'email_body', kind: 'body',
    body_text: typeof m.text === 'string' ? m.text : '', body_html: typeof m.html === 'string' ? m.html : '' } });

  for (const [key, b] of Object.entries(item.binary || {})) {
    const name = b.fileName || key;
    const ext = (name.split('.').pop() || '').toLowerCase();
    let kind = null;
    if (ext === 'csv' || ext === 'txt' || ext === 'tsv') kind = 'text';
    else if (ext === 'xlsx' || ext === 'docx') kind = 'zip'; // Office files are zip archives of XML
    if (!kind) continue; // PDFs, images etc. are out of scope for v1
    const file = { ...b };
    if (kind === 'zip') file.fileExtension = 'zip'; // lets the Compression node unzip it
    docs.push({ json: { ...base, doc_id: `${base.message_id}#${name}`, source: ext, kind, file_name: name }, binary: { file } });
  }
}
return docs;
