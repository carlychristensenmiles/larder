// Serverless function (Vercel "Node.js Function" convention: any file under
// /api becomes a route at /api/<filename>). Takes a food description and/or
// a photo of food and asks the Anthropic API for a structured calorie/macro
// estimate, using tool-use so the reply is guaranteed valid JSON rather than
// free-form text we'd have to parse.
//
// Required environment variables (set in the Vercel project dashboard —
// never commit these to the repo):
//   ANTHROPIC_API_KEY   your Anthropic API key
//   APP_SECRET          a shared secret; must match the value baked into
//                        index.html's APP_SECRET constant

const MODEL = "claude-haiku-4-5-20251001";
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_BASE64_CHARS = 8_000_000; // ~6MB of raw image data, well under the API's 10MB cap

const TOOL = {
  name: "log_macros",
  description: "Record the estimated nutrition facts for the described or photographed food or meal.",
  input_schema: {
    type: "object",
    properties: {
      foodName: {
        type: "string",
        description: "A short (under 8 words) plain-language name for what was logged, e.g. 'iced oat latte, large'. Used as the entry's title when the person didn't type one themselves (photo-only logs)."
      },
      calories: { type: "number", description: "Total estimated calories (kcal), as a whole number." },
      protein: { type: "number", description: "Estimated protein in grams." },
      carbs: { type: "number", description: "Estimated total carbohydrates in grams." },
      fat: { type: "number", description: "Estimated total fat in grams." },
      notes: {
        type: "string",
        description: "One short sentence (under 20 words) noting any assumptions made about portion size or preparation. Empty string if nothing notable."
      }
    },
    required: ["foodName", "calories", "protein", "carbs", "fat", "notes"]
  }
};

const SYSTEM_PROMPT =
  "You are a nutrition estimator for a personal food-logging app called larder. Given a short, informal " +
  "description of a food or meal, and/or a photo of it, estimate reasonable total calories and macros " +
  "(protein, carbs, fat in grams) for the whole thing, using typical portion sizes when not specified. " +
  "If given both a photo and a description, use the description to clarify anything the photo leaves " +
  "ambiguous (like an ingredient hidden inside a dish). Always call the log_macros tool with your best " +
  "estimate — never ask a clarifying question, and never comment on whether the food is a 'good' or " +
  "'bad' choice. It's fine to be approximate.";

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

  let body = req.body;
  if (typeof body !== "object" || body === null) {
    try { body = JSON.parse(body || "{}"); } catch (e) { body = {}; }
  }

  let text = typeof body.text === "string" ? body.text.trim() : "";
  if (text.length > 500) text = text.slice(0, 500);

  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  const imageMediaType = typeof body.imageMediaType === "string" ? body.imageMediaType : "";
  const hasImage = !!imageBase64;

  if (!text && !hasImage) {
    res.status(400).json({ error: "Describe what you ate, or attach a photo, first." });
    return;
  }
  if (hasImage) {
    if (!ALLOWED_IMAGE_TYPES.includes(imageMediaType)) {
      res.status(400).json({ error: "Unsupported photo format." });
      return;
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
      res.status(400).json({ error: "That photo is too large — try again and it'll be resized automatically." });
      return;
    }
  }

  const content = [];
  if (hasImage) {
    content.push({ type: "image", source: { type: "base64", media_type: imageMediaType, data: imageBase64 } });
  }
  content.push({ type: "text", text: text || "What is this food? Estimate its nutrition facts." });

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
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: content }],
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
      foodName: typeof out.foodName === "string" ? out.foodName.slice(0, 80) : "",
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
