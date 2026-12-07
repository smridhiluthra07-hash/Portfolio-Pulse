// DEMO SEEDER: builds 8 fictional project updates in 8 different formats and sends them
// to your sources: 6 to Gmail, 1 to Outlook, 1 to Slack. Dates are relative to today, so the
// demo always produces the same leadership brief whenever you run it.
// All names, companies and projects are invented.

const INBOX = 'YOUR_EMAIL+projects@gmail.com';   // <- same address as the Gmail Trigger filter
const USE_OUTLOOK = true;                         // false = send the Outlook sample to Gmail instead
const OUTLOOK_INBOX = 'YOUR_DEMO_ADDRESS@outlook.com';
const USE_SLACK = true;                           // false = send the Slack sample to Gmail instead
const NOW = (typeof __TEST_NOW__ !== 'undefined') ? __TEST_NOW__ : new Date();

// ---------- date helpers ----------
const T = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth(), NOW.getUTCDate()));
const addDays = (n) => new Date(T.getTime() + n * 86400000);
const iso = (n) => addDays(n).toISOString().slice(0, 10);
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const human = (n) => { const d = addDays(n); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const short = (n) => { const d = addDays(n); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

// ---------- tiny ZIP writer (stored entries) so we can build real .xlsx/.docx files ----------
const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content, 'utf8'); const nameBuf = Buffer.from(name, 'utf8'); const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, data); centrals.push(ch, nameBuf); offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6); end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, end]);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- .xlsx builder (inline strings, multiple sheets) ----------
function xlsx(sheets) {
  const colName = (i) => String.fromCharCode(65 + i);
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  sheets.forEach((s, si) => {
    const rows = s.rows.map((row, ri) => row === null ? '' : `<row r="${ri + 1}">${row.map((v, ci) => v === '' || v === null ? '' : (typeof v === 'number'
      ? `<c r="${colName(ci)}${ri + 1}"><v>${v}</v></c>`
      : `<c r="${colName(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`)).join('')}</row>`).join('');
    files[`xl/worksheets/sheet${si + 1}.xml`] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });
  return zip(files);
}

// ---------- .docx builder (paragraphs, headings, simple tables) ----------
function docx(blocks) {
  const p = (text, bold) => `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  const body = blocks.map((b) => {
    if (b.table) return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>${b.table.map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
    return p(b.text, b.bold);
  }).join('');
  return zip({
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  });
}
const bin = (buf, fileName, mimeType) => ({ data: buf.toString('base64'), fileName, mimeType });
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// ---------- the 8 sample emails ----------
const emails = [];

// 1. Fixed key: value template
emails.push({ format: '1_fixed_template', email_type: 'text', subject: 'Weekly update: Beacon Vendor Portal (PRJ-102)', message:
`Project: Beacon Vendor Portal
Project ID: PRJ-102
Owner: Tom Reyes
Next milestone: Supplier onboarding wave 2
Milestone date: ${iso(12)}
% complete: 60
Blockers: None
Decisions needed: None` });

// 2. HTML table digest, several projects in one email
const row = (cells) => `<tr>${cells.map((c) => `<td style="border:1px solid #ccc;padding:4px 8px">${c}</td>`).join('')}</tr>`;
emails.push({ format: '2_html_table', email_type: 'html', subject: 'Programme digest: 4 workstreams', message:
`<p>Hi all, digest below. Status as of ${human(-9)}.</p>
<table style="border-collapse:collapse"><tr><th>Project</th><th>Owner</th><th>Status</th><th>Next milestone</th><th>Due</th><th>Notes</th></tr>
${row(['Falcon Analytics (PRJ-106)', 'Jonas Keller', 'On track', 'Data migration dry run', short(9), '-'])}
${row(['Gemini Partner API (PRJ-107)', 'Ana Morales', 'On track', 'API go-live', short(6), '-'])}
${row(['Harbor Field App (PRJ-108)', 'Ravi Shah', 'Not started', 'Kickoff', short(14), 'Team confirmed'])}
${row(['Iris Data Quality (PRJ-109)', 'Paula Diaz', 'On track', 'UAT', short(20), '-'])}
</table><p>Thanks, PMO</p>` });

// 3. Informal free text, no project ID, signals that things got worse
emails.push({ format: '3_free_text', via: 'outlook', email_type: 'text', subject: 'quick note on the app', message:
`Hi all, quick one on the customer app v2.

We were green last week, but Apple rejected the iOS build yesterday (privacy manifest issue). The launch on ${human(5)} is now at risk, and marketing has already booked the campaign. The Android build is ready.

We need a call by Thursday: launch Android-only on ${short(5)}, or hold both platforms until iOS is approved.

Sara Okafor
Product Lead, Echo` });

// 4. Reply thread: the quoted older message ("on track") must be ignored
emails.push({ format: '4_reply_thread', email_type: 'text', subject: 'RE: Atlas CRM Migration: UAT status', message:
`Team, update on Atlas (PRJ-101).

UAT sign-off was due on ${human(-3)} and did not happen: 31 test cases are still failing, mostly in lead routing. We are proposing a new sign-off date of ${human(9)}. We need SteerCo to approve the revised date this Friday.

Priya

On ${human(-12)}, Priya Nair wrote:
> Atlas is on track. UAT sign-off planned for ${human(-3)}. No blockers.
> Priya` });

// 5. Excel attachment: header on row 4, an Archive sheet to ignore, one stale row superseded later
emails.push({ format: '5_excel_attachment', email_type: 'text', subject: 'Infra tracker export (see attached)', message: 'Attached is this week\'s infra tracker.',
  attachment: bin(xlsx([
    { name: 'Tracker', rows: [
      ['Infrastructure Programme Tracker'], [`Exported ${iso(-8)}`], null,
      ['Project ID', 'Project', 'Owner', 'Next milestone', 'Milestone date', '% complete', 'Issues', 'Last updated'],
      ['PRJ-103', 'Cobalt Data Lake', 'Mei Lin Tan', 'Production cutover', iso(2), 70, 'Vendor late on production network config', iso(-8)],
      ['PRJ-110', 'Kestrel Contract Hub', 'Omar Haddad', 'Legal sign-off on templates', iso(16), 45, 'Waiting on legal review', iso(-8)],
      ['PRJ-101', 'Atlas CRM Migration', 'Priya Nair', 'UAT sign-off', iso(-3), 85, 'None', iso(-10)],
    ] },
    { name: 'Archive', rows: [
      ['Project ID', 'Project', 'Status', 'Last updated'],
      ['PRJ-103', 'Cobalt Data Lake', 'Green, no issues', iso(-40)],
    ] },
  ]), 'infra_tracker.xlsx', XLSX_MIME) });

// 6. Jira-style CSV: issue rows must be rolled up to project level; Delta has gone quiet
const csv = [
  'Issue key,Summary,Project,Status,Assignee,Due date,Updated',
  `DEL-12,Payment gateway integration,Delta Billing Revamp,In Progress,Lin Chen,${iso(25)},${iso(-18)}`,
  `DEL-14,Invoice template redesign,Delta Billing Revamp,To Do,Lin Chen,${iso(30)},${iso(-19)}`,
  `BEA-7,Supplier onboarding form,Beacon Vendor Portal,Done,Tom Reyes,${iso(-2)},${iso(-1)}`,
  `BEA-9,Wave 2 supplier invites,Beacon Vendor Portal,In Progress,Tom Reyes,${iso(12)},${iso(-1)}`,
].join('\n');
emails.push({ format: '6_csv_export', email_type: 'text', subject: 'Jira export: DELTA and BEACON', message: 'Weekly Jira export attached.',
  attachment: bin(Buffer.from(csv, 'utf8'), 'jira_export.csv', 'text/csv') });

// 7. Word minutes: prose and a table inside an attachment; decisions to extract
emails.push({ format: '7_word_minutes', email_type: 'text', subject: 'SteerCo minutes attached', message: 'Minutes from yesterday\'s infrastructure SteerCo attached.',
  attachment: bin(docx([
    { text: `Infrastructure SteerCo: minutes (${human(-1)})`, bold: true },
    { text: 'Attendees: M. Tan, O. Haddad, programme director, finance partner' },
    { text: '1. Cobalt Data Lake (PRJ-103)', bold: true },
    { text: `The vendor has still not delivered the production network configuration. The cutover planned for ${human(2)} cannot proceed without it. Decision needed from leadership: escalate to the vendor's account director, or move the cutover to ${human(9)}. Owner: Mei Lin Tan.` },
    { text: '2. Kestrel Contract Hub (PRJ-110)', bold: true },
    { text: `Legal review of the contract templates is still outstanding. Omar Haddad (project lead) is on leave from ${human(3)} for two weeks and no backup has been named. Decision needed: approve a contractor to cover while Omar is away.` },
    { table: [['Action', 'Owner', 'Due'], ['Send vendor escalation draft', 'M. Tan', short(1)], ['Propose contractor shortlist', 'O. Haddad', short(2)]] },
  ]), 'steerco_minutes.docx', DOCX_MIME) });

// 8. Terse mobile reply: lowercase, abbreviations, a date slip and a passing mention
emails.push({ format: '8_terse_mobile', via: 'slack', email_type: 'text', subject: 'gemini', message:
`gemini go-live slips to ${short(11)} from ${short(6)}, vendor api not ready. falcon fine fyi

sent from mobile` });

return emails.map((e) => {
  const channel = e.via === 'slack' && USE_SLACK ? 'slack' : 'gmail';
  const to = e.via === 'outlook' && USE_OUTLOOK ? OUTLOOK_INBOX : INBOX;
  return {
  json: { channel, to, subject: e.subject, message: e.message, email_type: e.email_type, format: e.format, has_attachment: !!e.attachment },
  ...(e.attachment ? { binary: { att: e.attachment } } : {}),
  };
});
