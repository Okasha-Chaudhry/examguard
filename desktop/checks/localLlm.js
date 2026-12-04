// Local LLM check: is an AI model running on this PC (Ollama, LM Studio, GPT4All, Jan, llama.cpp ...)?
// These programs open a small web server. We ask each usual port for its list of models.
// A normal web server (like a React dev server) does not answer in this format, so it is not flagged.

const TIMEOUT_MS = 800;

async function getJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null; // nothing listening, or not JSON
  }
}

// [{ port, server, models: ['llama3', ...] }]
async function findLocalLlms(ports) {
  const results = await Promise.all(ports.map(async (port) => {
    const base = `http://127.0.0.1:${port}`;

    // Ollama: GET /api/tags -> { models: [{ name }] }
    const ollama = await getJson(`${base}/api/tags`);
    if (ollama && Array.isArray(ollama.models)) {
      return { port, server: 'Ollama', models: ollama.models.map((m) => m.name) };
    }

    // OpenAI-compatible servers (LM Studio, GPT4All, Jan, llama.cpp, vLLM ...): GET /v1/models
    const openai = await getJson(`${base}/v1/models`);
    if (openai && openai.object === 'list' && Array.isArray(openai.data)) {
      return { port, server: 'OpenAI-compatible AI server', models: openai.data.map((m) => m.id) };
    }
    return null;
  }));
  return results.filter(Boolean);
}

module.exports = { findLocalLlms };
