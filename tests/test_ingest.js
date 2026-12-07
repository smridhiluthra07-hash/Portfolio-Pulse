// Runs the seeder -> trigger-shaped emails -> split -> unzip -> text, and checks each of the 8 formats.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { runNode, compressionNode } = require('./harness');
const NOW = new Date('2026-12-09T09:00:00Z');

(async () => {
  const seeds = await runNode('seed_emails.js', { now: NOW });
  assert.strictEqual(seeds.length, 8, '8 sample emails');
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  // routing: 6 to Gmail, 1 to Outlook, 1 to Slack
  assert.deepStrictEqual(seeds.map((x) => x.json.channel), ['gmail', 'gmail', 'gmail', 'gmail', 'gmail', 'gmail', 'gmail', 'slack']);
  assert.strictEqual(seeds[2].json.to, 'YOUR_DEMO_ADDRESS@outlook.com');

  // what each source's trigger/node would emit, then its normalizer
  const gmailItems = [], outlookRaw = [], slackRaw = [];
  seeds.forEach((s, i) => {
    if (s.json.channel === 'slack') { slackRaw.push({ json: { type: 'message', user: 'U07DEMO', text: s.json.message, ts: String(NOW.getTime() / 1000 + i) } }); return; }
    if (s.json.to.endsWith('@outlook.com')) { outlookRaw.push({ json: { id: `AAMkOut${i + 1}`, subject: s.json.subject, receivedDateTime: NOW.toISOString(),
      from: { emailAddress: { name: 'Sara Okafor', address: 'sara@example.com' } },
      body: { contentType: 'html', content: `<html><body><div>${s.json.message.replace(/\n/g, '<br>')}</div></body></html>` } } }); return; }
    gmailItems.push({
      json: { id: `msg${i + 1}`, subject: s.json.subject, date: NOW.toISOString(), from: { text: 'Sender <sender@example.com>' },
        ...(s.json.email_type === 'html' ? { html: s.json.message, text: '' } : { text: s.json.message, html: false }) },
      ...(s.binary ? { binary: { attachment_0: { ...s.binary.att, fileExtension: s.binary.att.fileName.split('.').pop() } } } : {}),
    });
  });
  const store = {};
  const fromOutlook = await runNode('normalize_outlook.js', { input: outlookRaw });
  const fromSlack = await runNode('normalize_slack.js', { input: [...slackRaw, { json: { type: 'message', subtype: 'channel_join', ts: '1', text: 'joined' } }], staticData: store });
  assert.strictEqual(fromSlack.length, 1, 'join messages skipped');
  const again = await runNode('normalize_slack.js', { input: slackRaw, staticData: store });
  assert.strictEqual(again.length, 0, 'Slack messages are not processed twice');
  const emails = [...gmailItems, ...fromOutlook, ...fromSlack];
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  for (const s of seeds) if (s.binary) fs.writeFileSync(path.join(__dirname, 'out', s.binary.att.fileName), Buffer.from(s.binary.att.data, 'base64'));

  const configured = await runNode('ingest_config.js', { input: emails });
  const docs = await runNode('split_documents.js', { input: configured });
  assert.strictEqual(docs.length, 11, '8 bodies + 3 attachments');
  const zipDocs = docs.filter((d) => d.json.kind === 'zip');
  const plainDocs = docs.filter((d) => d.json.kind !== 'zip');
  assert.strictEqual(zipDocs.length, 2);
  assert.ok(zipDocs.every((d) => d.binary.file.fileExtension === 'zip'));

  const plain = await runNode('body_to_text.js', { input: plainDocs });
  const office = await runNode('office_to_text.js', { input: compressionNode(zipDocs) });
  const all = [...plain, ...office];
  const byId = Object.fromEntries(all.map((d) => [d.json.doc_id, d.json.text]));
  fs.writeFileSync(path.join(__dirname, 'out', 'extracted_texts.json'), JSON.stringify(byId, null, 2));

  // format checks
  assert.match(byId['msg2#body'], /Gemini Partner API \(PRJ-107\) \| Ana Morales \| On track \| API go-live/, 'HTML table -> pipe rows');
  assert.ok(!/on track/i.test(byId['msg4#body']), 'reply thread: quoted "on track" history removed');
  assert.match(byId['msg4#body'], /31 test cases/);
  const x = byId['msg5#infra_tracker.xlsx'];
  assert.match(x, /PRJ-103 \| Cobalt Data Lake \| Mei Lin Tan \| Production cutover \| 2026-12-11/, 'xlsx rows');
  assert.ok(!/Green, no issues/.test(x) && /skipped/.test(x), 'Archive sheet skipped');
  assert.match(byId['msg6#jira_export.csv'], /DEL-12,Payment gateway integration/);
  const w = byId['msg7#steerco_minutes.docx'];
  assert.match(w, /production network configuration/); assert.match(w, /Send vendor escalation draft \| M\. Tan/, 'docx table rows');
  const slackDoc = Object.keys(byId).find((k) => k.startsWith('slack:'));
  assert.match(byId[slackDoc], /gemini go-live slips to 20 Dec from 15 Dec/);
  assert.match(byId['outlook:AAMkOut3#body'], /Apple rejected the iOS build/, 'Outlook HTML body -> text');
  assert.strictEqual(all.find((d) => d.json.doc_id === slackDoc).json.source, 'slack_message');
  assert.strictEqual(all.find((d) => d.json.doc_id === 'outlook:AAMkOut3#body').json.source, 'outlook_email');

  // LLM request building
  const reqs = await runNode('build_llm_request.js', { input: all, nodes: { 'Ingest Config': configured } });
  assert.strictEqual(reqs.length, 11);
  assert.ok(reqs.every((r) => r.json.llm_body.messages.length === 2 && r.json.llm_url.startsWith('https://')));

  // parser on a messy LLM reply (code fences + prose)
  const fake = { choices: [{ message: { content: 'Sure!\n```json\n{"projects":[{"project_id":null,"project_name":"customer app v2","milestone_date":"2026-12-14","blockers":["iOS build rejected"],"decision_needed":"Android-only or hold","worsened_language":true}]}\n```' } }] };
  const parsed = await runNode('parse_extraction.js', { json: fake, item: { 'Build LLM Request': reqs[2] }, nodes: { 'Ingest Config': configured } });

  // Teams normalizer (switched off in the demo, tested here)
  const teams = await runNode('normalize_teams.js', { input: [
    { json: { id: 't1', messageType: 'message', createdDateTime: NOW.toISOString(), from: { user: { displayName: 'Dev Lead' } }, body: { contentType: 'html', content: '<p>Kestrel: legal review still pending</p>' } } },
    { json: { id: 't2', messageType: 'systemEventMessage', body: { content: 'x' } } }], staticData: {} });
  assert.strictEqual(teams.length, 1); assert.strictEqual(teams[0].json.id, 'teams:t1');

  // Gmail and Outlook emails get marked as read; chat messages don't
  const marks = await runNode('unique_ids.js', { input: [{ json: { message_id: 'msg1' } }, { json: { message_id: 'msg1' } }, { json: { message_id: 'slack:1.2' } }, { json: { message_id: 'outlook:AAMk' } }] });
  assert.deepStrictEqual(marks.map((m) => [m.json.mailbox, m.json.message_id]), [['gmail', 'msg1'], ['outlook', 'AAMk']], 'Gmail and Outlook marked read, Slack skipped, prefix removed');
  const ex = JSON.parse(parsed.json.extraction_json);
  assert.strictEqual(ex[0].key, 'PRJ-105', 'name-only mention mapped to registry ID');
  assert.deepStrictEqual(Object.keys(parsed.json).sort(), ['doc_id', 'extraction_json', 'message_id', 'received_at', 'source']);
  console.log('ingest tests passed: 8 formats -> 11 documents -> text -> LLM requests -> parsed rows');
})().catch((e) => { console.error(e); process.exit(1); });
