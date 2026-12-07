// Email bodies and CSV/TXT attachments -> clean text for the LLM.
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const strip = (s) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').trim();

function htmlToText(html) {
  let h = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  // tables become pipe-separated rows so the LLM sees the structure
  h = h.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, r) => {
    const cells = [...r.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => strip(c[1]));
    return '\n' + cells.join(' | ') + '\n';
  });
  h = h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|h\d|li|table)>/gi, '\n');
  return decode(h.replace(/<[^>]+>/g, '')).split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n');
}

// Drop quoted history in replies: only the newest message counts.
function stripQuoted(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^On .{4,200}wrote:\s*$/.test(l.trim())) break;
    if (/^-{2,}\s*Original Message/i.test(l.trim())) break;
    if (/^From:\s.+/i.test(l.trim()) && lines.slice(i + 1, i + 4).some((n) => /^(Sent|Date):\s/i.test(n.trim()))) break;
    if (/^\s*>/.test(l)) continue;
    out.push(l);
  }
  return out.join('\n');
}
const tidy = (t) => t.replace(/\n{3,}/g, '\n\n').trim();

const out = [];
const items = $input.all();
for (let i = 0; i < items.length; i++) {
  const d = items[i].json;
  let text = '';
  if (d.kind === 'body') {
    const raw = (d.body_html && /<table/i.test(d.body_html)) ? htmlToText(d.body_html)
      : (d.body_text || (d.body_html ? htmlToText(d.body_html) : ''));
    text = tidy(stripQuoted(raw));
  } else {
    const buf = await this.helpers.getBinaryDataBuffer(i, 'file');
    text = tidy(buf.toString('utf8'));
  }
  const { body_text, body_html, kind, ...meta } = d;
  if (text) out.push({ json: { ...meta, text: text.slice(0, 15000) } });
}
return out;
