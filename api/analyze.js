// Función serverless de Vercel: recibe la foto y pide a Claude la estimación.
// Variables de entorno necesarias: ANTHROPIC_API_KEY y APP_PASSWORD.
// Opcional: MODEL (por defecto claude-haiku-5-5).

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body);
  }
  if (Buffer.isBuffer(req.body)) {
    return JSON.parse(req.body.toString("utf8"));
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });

  // Contraseña propia para que nadie más gaste tu clave de la API.
  const expectedPassword = (process.env.APP_PASSWORD || "").trim();
  const receivedPassword = String(req.headers["x-app-key"] || "").trim();
  if (!expectedPassword || receivedPassword !== expectedPassword) {
    return res.status(401).json({ error: "unauthorized" });
  }

  const apiKey = (process.env.ANTHROPIC_API_KEY || "").trim();
  if (!apiKey) {
    console.error("Missing ANTHROPIC_API_KEY");
    return res.status(500).json({ error: "config", detail: "Falta ANTHROPIC_API_KEY en Vercel." });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return res.status(400).json({ error: "body", detail: "Cuerpo JSON inválido." });
  }

  const { image, note } = body || {};
  if (typeof image !== "string" || image.length < 100 || image.length > 3000000) {
    return res.status(400).json({ error: "image", detail: "Imagen ausente o demasiado grande." });
  }
  const extra = typeof note === "string" ? note.slice(0, 200) : "";

  const prompt =
    "Eres un nutricionista. Mira la foto de esta comida y estima el total del plato completo " +
    "(calorías y proteína en gramos), calculando las raciones a ojo." +
    (extra ? " Nota del usuario: " + extra : "") +
    ' Responde SOLO con JSON, sin texto extra ni markdown: ' +
    '{"nombre":"nombre corto del plato","kcal":numero,"proteina_g":numero,"nota":"una frase breve con la suposición principal"}';

  const model = (process.env.MODEL || "claude-haiku-5-5").trim();
  const payload = {
    model,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: prompt },
        ],
      },
    ],
  };

  // Claude 5.5 activa adaptive thinking por defecto; desactivarlo evita que
  // agote max_tokens o tarde demasiado antes de emitir el JSON.
  if (/^claude-[a-z]+-5(?:-|$)/.test(model)) {
    payload.thinking = { type: "disabled" };
  }

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const detail = (data && data.error && data.error.message) || `Anthropic HTTP ${r.status}`;
      console.error("Anthropic API error:", r.status, detail);
      return res.status(502).json({ error: "api", detail });
    }

    const text = (data.content || [])
      .filter((b) => b && b.type === "text" && typeof b.text === "string")
      .map((b) => b.text)
      .join("");
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      console.error("Unparseable model response:", data.stop_reason, text.slice(0, 200));
      return res.status(502).json({
        error: "parse",
        detail: `La IA no devolvió JSON válido (stop_reason: ${data.stop_reason || "desconocido"}).`,
      });
    }
    try {
      return res.status(200).json(JSON.parse(match[0]));
    } catch (parseErr) {
      console.error("JSON.parse error:", parseErr.message, match[0].slice(0, 200));
      return res.status(502).json({ error: "parse", detail: "JSON mal formado en la respuesta de la IA." });
    }
  } catch (e) {
    console.error("Analyze failed:", e);
    return res.status(500).json({ error: "fail", detail: e && e.message ? e.message : "Error interno" });
  }
};
