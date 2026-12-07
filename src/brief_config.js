// ===== SETTINGS FOR THE WEEKLY BRIEF (edit these) =====
const CFG = {
  briefTo: 'YOUR_EMAIL@gmail.com',
  llm: { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b', jsonMode: true },
  asOf: '', // '' = today. Set 'YYYY-MM-DD' to replay the brief as of a past date.
};
return [{ json: { _cfg: CFG } }];
