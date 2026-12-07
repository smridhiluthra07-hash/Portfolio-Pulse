// Unzipped .xlsx / .docx parts (XML) -> readable text for the LLM.
const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));
const SKIP_SHEETS = /archive|old|backup|template|lookup/i;

function docxToText(xml) {
  const body = xml.replace(/<w:p\b[^>]*\/>/g, '');
  const runText = (x) => decode([...x.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g)]
    .map((m) => (m[1] !== undefined ? m[1] : m[0] === '<w:tab/>' ? ' ' : '\n')).join(''));
  const paraText = (x) => [...x.matchAll(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)].map((m) => runText(m[0]).trim()).filter(Boolean).join(' ');
  const parts = [];
  for (const m of body.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)) {
    if (m[0].startsWith('<w:tbl')) {
      for (const r of m[0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
        parts.push([...r[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((c) => paraText(c[0])).join(' | '));
      }
    } else {
      const t = runText(m[0]).trim();
      if (t) parts.push(t);
    }
  }
  return parts.join('\n');
}

function serialToIso(n) { return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10); }
function colIndex(ref) { const L = ref.replace(/\d+/g, ''); let n = 0; for (const ch of L) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }

function xlsxToText(files, find) {
  const shared = [];
  const ss = find('sharedStrings.xml');
  if (ss) for (const si of ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(decode([...si[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join('')));
  const wb = find('xl/workbook.xml') || '';
  const rels = find('workbook.xml.rels') || '';
  const relMap = {};
  for (const r of rels.matchAll(/<Relationship\b[^>]*>/g)) { const a = attrs(r[0]); relMap[a.Id] = a.Target; }
  const sheets = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((s) => attrs(s[0]));
  const out = [];
  for (const s of sheets) {
    if (SKIP_SHEETS.test(s.name || '')) { out.push(`(sheet "${s.name}" skipped)`); continue; }
    const target = (relMap[s['r:id']] || '').replace(/^\/?xl\//, '');
    const xml = find(target.split('/').pop() ? 'worksheets/' + target.split('/').pop() : '') || '';
    const rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = attrs(c[1]); const inner = c[2] || ''; let v = '';
        if (a.t === 's') v = shared[Number((inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1])] || '';
        else if (a.t === 'inlineStr') v = decode([...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));
        else v = decode((inner.match(/<v>([\s\S]*?)<\/v>/) || [, ''])[1]);
        cells[colIndex(a.r || 'A1')] = v;
      }
      if (cells.some((x) => x !== undefined && String(x).trim() !== '')) rows.push(Array.from(cells, (x) => (x === undefined ? '' : x)));
    }
    // Excel date serials -> ISO dates, for columns whose header looks like a date
    const hdrIdx = rows.findIndex((r) => r.filter((x) => String(x).trim() && isNaN(Number(x))).length >= 3);
    if (hdrIdx >= 0) {
      rows[hdrIdx].forEach((h, ci) => {
        if (!/date|due|deadline|milestone|updated|as of/i.test(String(h))) return;
        for (let ri = hdrIdx + 1; ri < rows.length; ri++) { const n = Number(rows[ri][ci]); if (rows[ri][ci] !== '' && n > 20000 && n < 80000) rows[ri][ci] = serialToIso(n); }
      });
    }
    out.push(`Sheet "${s.name}":`);
    rows.forEach((r) => out.push(r.join(' | ')));
  }
  return out.join('\n');
}

const result = [];
const items = $input.all();
for (let i = 0; i < items.length; i++) {
  const item = items[i];
  const files = {};
  for (const [key, b] of Object.entries(item.binary || {})) {
    const path = [b.directory, b.fileName || key].filter(Boolean).join('/');
    files[path] = (await this.helpers.getBinaryDataBuffer(i, key)).toString('utf8');
  }
  const find = (suffix) => { if (!suffix) return null; const k = Object.keys(files).find((p) => p === suffix || p.endsWith('/' + suffix) || p.endsWith(suffix)); return k ? files[k] : null; };
  let text = '';
  const docXml = find('word/document.xml') || find('document.xml');
  if (docXml) text = docxToText(docXml);
  else if (find('workbook.xml')) text = xlsxToText(files, find);
  const { kind, ...meta } = item.json;
  if (text.trim()) result.push({ json: { ...meta, text: text.slice(0, 15000) } });
}
return result;
