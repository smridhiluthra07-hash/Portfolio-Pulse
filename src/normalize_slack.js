// Slack channel messages -> the same shape as an email, so the rest of the pipeline is shared.
// Remembers which messages it has already processed between scheduled runs.
const SKIP = /^(channel_join|channel_leave|channel_topic|channel_purpose|channel_name|pinned_item)$/;
const store = $getWorkflowStaticData('global');
const seen = new Set(store.slackSeen || []);
const slackToText = (t) => String(t)
  .replace(/<(https?:[^|>]+)\|([^>]+)>/g, '$2 ($1)').replace(/<(https?:[^>]+)>/g, '$1')
  .replace(/<@([A-Z0-9]+)>/g, '@$1').replace(/<#[A-Z0-9]+\|([^>]+)>/g, '#$1').replace(/<!(here|channel|everyone)>/g, '@$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const out = [];
for (const item of $input.all()) {
  const m = item.json;
  if (!m.ts || !m.text || (m.subtype && SKIP.test(m.subtype)) || seen.has(m.ts)) continue;
  seen.add(m.ts);
  out.push({ json: {
    id: 'slack:' + m.ts, channel: 'slack', subject: 'Slack message',
    date: new Date(Number(m.ts) * 1000).toISOString(),
    from: { text: (m.user_profile && m.user_profile.real_name) || m.username || (m.bot_profile && m.bot_profile.name) || m.user || '' },
    text: slackToText(m.text), html: false,
  } });
}
store.slackSeen = [...seen].slice(-1000);
return out;
