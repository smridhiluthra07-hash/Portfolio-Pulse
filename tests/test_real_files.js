// Office files saved by real tools (shared strings, date serials, deflate compression)
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { runNode, compressionNode } = require('./harness');
(async () => {
  const mk = (f) => ({ json: { doc_id: f, kind: 'zip' }, binary: { file: { data: fs.readFileSync(path.join(__dirname, 'fixtures', f)).toString('base64') } } });
  const out = await runNode('office_to_text.js', { input: compressionNode([mk('real_style.xlsx'), mk('real_style.docx')]) });
  console.log(out.map((o) => `--- ${o.json.doc_id}\n${o.json.text}`).join('\n'));
  assert.match(out[0].json.text, /Cobalt Data Lake \| Mei Lin Tan \| 2026-12-11 \| Vendor late & blocked/);
  assert.ok(/skipped/.test(out[0].json.text) && !/old \| row/.test(out[0].json.text));
  assert.match(out[1].json.text, /Call Apple \| S\. Okafor/);
  console.log('real-file tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
