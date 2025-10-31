import fetch from "node-fetch";

export async function debugOpenAI(_req, res) {
  const apiKey = (process.env.OPENAI_API_KEY || "").trim();
  const base   = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").trim();
  const proj   = (process.env.OPENAI_PROJECT || "").trim();
  const org    = (process.env.OPENAI_ORG || "").trim();

  if (!apiKey) {
    return res.status(200).json({
      ok: false,
      reason: "missing_api_key",
      hint: "Defina OPENAI_API_KEY no .env",
    });
  }

  const headers = {
    "Authorization": `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (proj) headers["OpenAI-Project"] = proj;
  if (org)  headers["OpenAI-Organization"] = org;

  // 1) ping leve: GET /v1/models
  try {
    const r = await fetch(`${base}/models`, { method: "GET", headers });
    const text = await r.text();
    if (!r.ok) {
      return res.status(200).json({
        ok: false,
        step: "models",
        status: r.status,
        body_preview: text.slice(0, 300),
      });
    }
  } catch (e) {
    return res.status(200).json({
      ok: false,
      step: "models_network",
      error: e?.message || String(e),
    });
  }

  // 2) chat mínimo (opcional, rápido)
  const model = (process.env.OPENAI_MODEL || "gpt-4o-mini").trim();
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "Você é um healthcheck." },
          { role: "user", content: "Responda 'ok'." },
        ],
        max_tokens: 4,
      }),
    });
    const text = await r.text();
    const ok   = r.ok;
    const body = (() => { try { return JSON.parse(text); } catch { return { raw: text?.slice(0, 300) }; } })();

    return res.status(200).json({
      ok,
      provider: "openai",
      base,
      model,
      used_headers: { project: !!proj, org: !!org },
      status: r.status,
      answer_preview: body?.choices?.[0]?.message?.content ?? body?.raw ?? null,
      body_preview: !body?.choices ? (text.slice(0, 300)) : undefined,
    });
  } catch (e) {
    return res.status(200).json({
      ok: false,
      step: "chat_network",
      error: e?.message || String(e),
    });
  }
}