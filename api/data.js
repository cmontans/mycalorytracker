// Función serverless de Vercel: persistencia en la nube vía Upstash Redis / Vercel KV.
// GET  /api/data  -> devuelve el estado completo { settings, mealsByDate, weights, updatedAt }
// POST /api/data  -> aplica una acción atómica sobre el estado y devuelve el estado actualizado.

const {
  checkAuth,
  readJsonBody,
  getRedisConfig,
  loadState,
  saveState,
  sanitizeMeal,
  sanitizeWeight,
  sanitizeState,
  isValidDate,
} = require("./_lib");

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");

  if (!checkAuth(req, res)) return;

  if (!getRedisConfig()) {
    return res.status(503).json({
      error: "storage_not_configured",
      detail: "Conecta Upstash Redis en Vercel Marketplace para activar la sincronización en la nube.",
    });
  }

  try {
    if (req.method === "GET") {
      const state = await loadState();
      return res.status(200).json(state);
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "method" });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (e) {
      return res.status(400).json({ error: "body", detail: "Cuerpo JSON inválido." });
    }

    const action = body && body.action;
    const state = await loadState();

    switch (action) {
      case "add_meal": {
        if (!isValidDate(body.date)) return res.status(400).json({ error: "date" });
        const meal = sanitizeMeal(body.meal);
        if (!meal) return res.status(400).json({ error: "meal" });
        const list = state.mealsByDate[body.date] || [];
        if (!list.some((m) => m.id === meal.id)) {
          list.push(meal);
        }
        state.mealsByDate[body.date] = list;
        return res.status(200).json(await saveState(state));
      }

      case "delete_meal": {
        if (!isValidDate(body.date)) return res.status(400).json({ error: "date" });
        const list = state.mealsByDate[body.date] || [];
        const next = list.filter((m, idx) => (body.id ? m.id !== body.id : idx !== body.index));
        if (next.length) state.mealsByDate[body.date] = next;
        else delete state.mealsByDate[body.date];
        return res.status(200).json(await saveState(state));
      }

      case "clear_day": {
        if (!isValidDate(body.date)) return res.status(400).json({ error: "date" });
        delete state.mealsByDate[body.date];
        return res.status(200).json(await saveState(state));
      }

      case "set_weight": {
        if (!isValidDate(body.date)) return res.status(400).json({ error: "date" });
        const w = sanitizeWeight(body.weight);
        if (!w) return res.status(400).json({ error: "weight", detail: "Peso inválido (20–350 kg)." });
        state.weights[body.date] = w;
        return res.status(200).json(await saveState(state));
      }

      case "delete_weight": {
        if (!isValidDate(body.date)) return res.status(400).json({ error: "date" });
        delete state.weights[body.date];
        return res.status(200).json(await saveState(state));
      }

      case "update_settings": {
        const merged = sanitizeState({ ...state, settings: { ...state.settings, ...(body.settings || {}) } });
        return res.status(200).json(await saveState(merged));
      }

      case "merge_local": {
        const incoming = sanitizeState(body.data || {});
        for (const [date, list] of Object.entries(incoming.mealsByDate)) {
          const existing = state.mealsByDate[date] || [];
          const seen = new Set(existing.map((m) => m.id));
          for (const m of list) {
            if (!seen.has(m.id)) {
              existing.push(m);
              seen.add(m.id);
            }
          }
          if (existing.length) state.mealsByDate[date] = existing;
        }
        for (const [date, w] of Object.entries(incoming.weights)) {
          if (!state.weights[date] || (w.ts || 0) > (state.weights[date].ts || 0)) {
            state.weights[date] = w;
          }
        }
        return res.status(200).json(await saveState(state));
      }

      case "import_all": {
        const next = sanitizeState(body.data || {});
        return res.status(200).json(await saveState(next));
      }

      default:
        return res.status(400).json({ error: "action", detail: "Acción no reconocida." });
    }
  } catch (e) {
    console.error("Data API error:", e);
    return res.status(500).json({ error: "storage_error", detail: e && e.message ? e.message : "Error de almacenamiento" });
  }
};
