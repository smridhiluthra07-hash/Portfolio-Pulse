// ===== SETTINGS FOR THE INGEST LANE (edit these) =====
const CFG = {
  llm: {
    // Any OpenAI-compatible endpoint with a free model works:
    //   Groq (free tier):  https://api.groq.com/openai/v1/chat/completions   model e.g. 'openai/gpt-oss-120b' (check console.groq.com/docs/models)
    //   OpenRouter (free): https://openrouter.ai/api/v1/chat/completions     model e.g. a model id ending in ':free'
    //   Ollama (local):    http://localhost:11434/v1/chat/completions         model e.g. 'llama3.1'
    url: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'openai/gpt-oss-120b', // Groq retired llama-3.3-70b-versatile in Aug 2026
    jsonMode: true, // set false if your model/provider rejects response_format
  },
  // Known projects. Lets the pipeline merge updates that use names instead of IDs.
  registry: [
    { id: 'PRJ-101', name: 'Atlas CRM Migration', aliases: ['atlas'] },
    { id: 'PRJ-102', name: 'Beacon Vendor Portal', aliases: ['beacon'] },
    { id: 'PRJ-103', name: 'Cobalt Data Lake', aliases: ['cobalt'] },
    { id: 'PRJ-104', name: 'Delta Billing Revamp', aliases: ['delta'] },
    { id: 'PRJ-105', name: 'Echo Customer App v2', aliases: ['echo', 'customer app'] },
    { id: 'PRJ-106', name: 'Falcon Analytics', aliases: ['falcon'] },
    { id: 'PRJ-107', name: 'Gemini Partner API', aliases: ['gemini'] },
    { id: 'PRJ-108', name: 'Harbor Field App', aliases: ['harbor'] },
    { id: 'PRJ-109', name: 'Iris Data Quality', aliases: ['iris'] },
    { id: 'PRJ-110', name: 'Kestrel Contract Hub', aliases: ['kestrel'] },
  ],
};
return $input.all().map((item) => ({ json: { ...item.json, _cfg: CFG }, binary: item.binary }));
