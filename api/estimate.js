// Serverless function (Vercel "Node.js Function" convention: any file under
// /api becomes a route at /api/<filename>). Takes a food description typed
// by the user and asks the Anthropic API for a structured calorie/macro
// estimate, using tool-use so the reply is guaranteed valid JSON rather than
// free-form text we'd have to parse.
//
// Required environment variables (set in the Vercel project dashboard —
// never commit these to the repo):
//   ANTHROPIC_API_KEY   your Anthropic API key
//   APP_SECRET          a shared secret; must match the value baked into
//                        index.html's APP_SECRET constant

const MODEL = "claude-haiku-4-5-20251001";

const TOOL = {
  name: "log_macros",
  description: "Record the estimated nutrition facts for the described food or meal.",
  input_schema: {
    type: "object",
    properties: {
      calories: { type: "number", description: "Total estimated calories (kcal), as a whole number." },
      protein: { type: "number", description: "Estimated protein in grams." },
      carbs: { type: "number", description: "Estimated total carbohydrates in grams." },
      fat: { type: "number", description: "Estimated total fat in grams." },
      notes: {
        type: "string",
        description: "One short sentence (under 20 words) noting any assumptions made about portion size or preparation, e.g. 'Assumed 1 medium egg and 1 slice of buttered toast.' Empty string if nothing notable."
      }
    },
    required: ["calories", "protein", "carbs", "fat", "notes"]
  }
};

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-App-Secret");

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const appSecret = process.env.APP_SECRET;
  if (appSecret) {
    const provided = req.headers["x-app-secret"];
    if (provided !== appSecret) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "Server is missing its ANTHROPIC_API_KEY setting." });
    return;
  }

  let text = req.body && req.body.text;
  if (typeof text !== "string") {
    try {
      const parsed = JSON.parse(req.body || "{}");
      text = parsed.text;
    } catch (e) { /* leave undefined */ }
  }
  text = (text || "").trim();
  if (!text) {
    res.status(400).json({ error: "Describe what you ate first." });
    return;
  }
  if (text.length > 500) {
    text = text.slice(0, 500);
  }

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 400,
        system:
          "You are a nutrition estimator for a personal food-logging app. Given a short, informal " +
          "description of a food or meal, estimate reasonable total calories and macros (protein, " +
          "carbs, fat in grams) for the whole thing as described, using typical portion sizes when " +
          "the person didn't specify one. Always call the log_macros tool with your best estimate — " +
          "never ask a clarifying question. It's fine to be approximate.",
        messages: [{ role: "user", content: text }],
        tools: [TOOL],
        tool_choice: { type: "tool", name: "log_macros" }
      })
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => "");
      console.error("Anthropic API error", response.status, errBody);
      res.status(502).json({ error: "The nutrition estimator is unavailable right now." });
      return;
    }

    const data = await response.json();
    const toolUse = Array.isArray(data.content)
      ? data.content.find((block) => block.type === "tool_use")
      : null;

    if (!toolUse || !toolUse.input) {
      res.status(502).json({ error: "Got an unexpected response from the estimator." });
      return;
    }

    const out = toolUse.input;
    const clean = (n) => {
      const v = Number(n);
      return Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
    };

    res.status(200).json({
      calories: clean(out.calories),
      protein: clean(out.protein),
      carbs: clean(out.carbs),
      fat: clean(out.fat),
      notes: typeof out.notes === "string" ? out.notes.slice(0, 200) : ""
    });
  } catch (err) {
    console.error("estimate.js error", err);
    res.status(500).json({ error: "Something went wrong while estimating." });
  }
};
