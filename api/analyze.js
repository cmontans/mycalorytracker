// Función serverless de Vercel: recibe la foto y pide a Claude la estimación.
// Variables de entorno necesarias: ANTHROPIC_API_KEY y APP_PASSWORD.
// Opcional: MODEL (por defecto claude-haiku-5-5).

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "method" });

  // Contraseña propia para que nadie más gaste tu clave de la API.
  if (!process.env.APP_PASSWORD || req.headers["x-app-key"] !== process.env.APP_PASSWORD) {
    return res.status(401).json({ error: "unauthorized" });
  }

  const { image, note } = req.body || {};
  if (typeof image !== "string" || image.length < 100 || image.length > 3000000) {
    return res.status(400).json({ error: "image" });
  }
  const extra = typeof note === "string" ? note.slice(0, 200) : "";

  const prompt =
    "Eres un nutricionista. Mira la foto de esta comida y estima el total del plato completo " +
    "(calorías y proteína en gramos), calculando las raciones a ojo." +
    (extra ? " Nota del usuario: " + extra : "") +
    ' Responde SOLO con JSON, sin texto extra ni markdown: ' +
    '{"nombre":"nombre corto del plato","kcal":numero,"proteina_g":numero,"nota":"una frase breve con la suposición principal"}';

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.MODEL || "claude-haiku-5-5",
        max_tokens: 300,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
              { type: "text", text: prompt },
            ],
          },
        ],
      }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: "api", detail: data && data.error && data.error.message });

    const text = (data.content || []).map((b) => b.text || "").join("");
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return res.status(502).json({ error: "parse" });
    return res.status(200).json(JSON.parse(match[0]));
  } catch (e) {
    return res.status(500).json({ error: "fail" });
  }
};
