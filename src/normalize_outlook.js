// Outlook (Raw output) -> the same shape as the Gmail trigger, so the rest of the pipeline is shared.
return $input.all().map((item) => {
  const m = item.json;
  const body = m.body || {};
  const isHtml = String(body.contentType || '').toLowerCase() === 'html';
  const ea = (m.from && m.from.emailAddress) || {};
  return {
    json: {
      id: 'outlook:' + m.id, channel: 'outlook', subject: m.subject || '',
      date: m.receivedDateTime || new Date().toISOString(),
      from: { text: ea.address ? `${ea.name || ''} <${ea.address}>`.trim() : '' },
      text: isHtml ? '' : (body.content || m.bodyPreview || ''), html: isHtml ? body.content : false,
    },
    binary: item.binary, // attachments (Excel, Word, CSV) flow on exactly like Gmail's
  };
});
