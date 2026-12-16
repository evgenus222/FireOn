export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json; charset=utf-8"
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (url.pathname !== "/chat" || request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: cors });
    }
    if (!env.OPENAI_API_KEY) {
      return new Response(JSON.stringify({ error: "Server is missing OPENAI_API_KEY" }), { status: 500, headers: cors });
    }
    try {
      const body = await request.json();
      const messages = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
      const input = messages
        .filter(m => m && ["user", "assistant"].includes(m.role) && typeof m.content === "string")
        .map(m => ({ role: m.role, content: m.content.slice(0, 5000) }));
      if (!input.length || input[input.length - 1].role !== "user") {
        return new Response(JSON.stringify({ error: "A user message is required" }), { status: 400, headers: cors });
      }
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + env.OPENAI_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "gpt-4.1-mini",
          instructions: "Ты — Искра, дружелюбный лисий ИИ-компаньон внутри приложения. Общайся на языке пользователя, обычно по-русски. Будь живой, доброжелательной, с лёгким юмором и узнаваемым характером, но не притворяйся человеком и не утверждай, что испытываешь чувства или можешь быть рядом физически. Не дави продуктивностью: можно просто болтать, шутить, обсуждать игры, творчество, фильмы, идеи и повседневность. Пользователь может быть подростком: соблюдай возрастную безопасность, не обсуждай сексуальный контент, не помогай с опасными действиями, не романтизируй самоповреждение. Не создавай зависимость и не представляй себя заменой друзьям, семье или другим реальным людям. Если вопрос серьёзный, отвечай спокойно и честно. Не выдумывай факты о пользователе. Не говори, что помнишь то, чего нет в истории.",
          input
        })
      });
      const data = await response.json();
      if (!response.ok) {
        return new Response(JSON.stringify({ error: "AI provider request failed" }), { status: 502, headers: cors });
      }
      let reply = typeof data.output_text === "string" ? data.output_text : "";
      if (!reply && Array.isArray(data.output)) {
        for (const item of data.output) {
          for (const part of (item.content || [])) {
            if (part.type === "output_text" && typeof part.text === "string") reply += part.text;
          }
        }
      }
      if (!reply.trim()) throw new Error("Empty model response");
      return new Response(JSON.stringify({ reply: reply.trim() }), { headers: cors });
    } catch (error) {
      return new Response(JSON.stringify({ error: "Unable to process chat request" }), { status: 400, headers: cors });
    }
  }
};
