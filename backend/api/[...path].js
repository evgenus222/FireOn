const crypto = require("node:crypto");

const COOKIE_TTL = 60 * 60 * 12;
const ALLOWED_FILES = new Set([
  "index.html",
  "wiki.html",
  "updates.html",
  "join.html",
  "data/mechanics.json"
]);
const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif"
};

function send(res, status, data) {
  res.status(status).json(data);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return body + "." + signature;
}

function verify(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  let actual;
  try { actual = Buffer.from(parts[1], "base64url"); } catch { return null; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

function getBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}


const VOTE_FIELDS = new Set(["soul","newcomer","builder","lore-activity","moderator","lore-master","ally","helper","moment","meme","cute","duo","joke","screenshot","wild","social","best"]);
const VOTE_OPTIONS = {moderator:new Set(["Гост","Лотос","Хелферад"]),moment:new Set(["Получение рас","Телепорт на остров","Метеорит","Открытие ада","Открытие энда","Разговор с учёными","Заповеди"])};
const VOTE_FILE = "data/votes.json";
async function readVotesFile() {
  const repo=process.env.GITHUB_REPO,token=process.env.GITHUB_TOKEN;
  if(!repo||!token) throw new Error("На сервере не настроено подключение к GitHub.");
  const url="https://api.github.com/repos/"+repo+"/contents/"+VOTE_FILE+"?ref=main";
  const response=await fetch(url,{headers:githubHeaders(token)});
  if(response.status===404) return {votes:[],sha:null};
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.message||"Не удалось прочитать результаты голосования.");
  const raw=Buffer.from(String(data.content||"").replace(/\s/g,""),"base64").toString("utf8");
  const votes=JSON.parse(raw||"[]");
  if(!Array.isArray(votes)) throw new Error("Файл голосов имеет неверный формат.");
  return {votes,sha:data.sha};
}
async function appendVote(vote) {
  const repo=process.env.GITHUB_REPO,token=process.env.GITHUB_TOKEN;
  if(!repo||!token) throw new Error("На сервере не настроено подключение к GitHub.");
  const url="https://api.github.com/repos/"+repo+"/contents/"+VOTE_FILE;
  for(let attempt=0;attempt<5;attempt++) {
    const current=await readVotesFile();
    if(current.votes.some(item=>String(item.email||"").toLowerCase()===vote.email.toLowerCase())) {
      const error=new Error("С этой почты голос уже отправлен.");error.status=409;throw error;
    }
    const next=[...current.votes,vote],payload={message:"Новый голос премии FIREON",content:Buffer.from(JSON.stringify(next,null,2),"utf8").toString("base64"),branch:"main"};
    if(current.sha) payload.sha=current.sha;
    const response=await fetch(url,{method:"PUT",headers:{...githubHeaders(token),"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const data=await response.json().catch(()=>({}));
    if(response.ok) return {total:next.length};
    if(response.status===409||response.status===422) continue;
    const error=new Error(data.message||"GitHub не смог сохранить голос.");error.status=response.status;throw error;
  }
  const error=new Error("Сейчас одновременно отправляют много голосов. Попробуй ещё раз.");error.status=503;throw error;
}
async function handleVote(req,res,body) {
  if(req.method!=="POST") return send(res,405,{error:"Метод не поддерживается."});
  const nick=String(body.nick||"").trim(),email=String(body.email||"").trim();
  if(!nick||nick.length>32||/[\r\n<>]/.test(nick)) return send(res,400,{error:"Укажи игровой ник длиной до 32 символов."});
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254) return send(res,400,{error:"Укажи электронную почту в корректном формате."});
  const votes=body.votes&&typeof body.votes==="object"&&!Array.isArray(body.votes)?body.votes:{},clean={};
  for(const [key,value] of Object.entries(votes)) {
    if(!VOTE_FIELDS.has(key)||typeof value!=="string") return send(res,400,{error:"В голосовании есть некорректный ответ."});
    const answer=value.trim();
    if(answer.length>500||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(answer)) return send(res,400,{error:"Один из ответов слишком длинный или содержит недопустимые символы."});
    if(VOTE_OPTIONS[key]&&!VOTE_OPTIONS[key].has(answer)) return send(res,400,{error:"Для этой номинации нужно выбрать один из предложенных вариантов."});
    if(answer) clean[key]=answer;
  }
  const missing=[...VOTE_FIELDS].filter(key=>!clean[key]);
  if(missing.length) return send(res,400,{error:"Заполни все 17 номинаций, прежде чем отправлять голос."});
  if(clean.screenshot) {
    try { const url=new URL(clean.screenshot); if(url.protocol!=="http:"&&url.protocol!=="https:") throw new Error("invalid"); }
    catch { return send(res,400,{error:"Укажи корректную ссылку на фото или скриншот (https://…)."}); }
  }
  try {
    const result=await appendVote({id:crypto.randomUUID(),nick,email:email.toLowerCase(),votes:clean,submittedAt:new Date().toISOString()});
    return send(res,200,{ok:true,total:result.total});
  } catch(error) { return send(res,error.status||503,{error:error.message||"Не удалось сохранить голос."}); }
}

function githubHeaders(token) {
  return {
    "Accept": "application/vnd.github+json",
    "Authorization": "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "FIREON-Studio"
  };
}

async function saveFile(path, content, message, isBase64) {
  const repo = process.env.GITHUB_REPO;
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) throw new Error("На сервере не настроено подключение к GitHub.");
  const apiUrl = "https://api.github.com/repos/" + repo + "/contents/" +
    path.split("/").map(encodeURIComponent).join("/");
  const current = await fetch(apiUrl + "?ref=main", { headers: githubHeaders(token) });
  let sha;
  if (current.ok) {
    const file = await current.json();
    sha = file.sha;
  } else if (current.status !== 404) {
    throw new Error("Не удалось проверить файл в GitHub.");
  }

  const payload = {
    message: message || "Обновление сайта через FIREON Studio",
    content: isBase64 ? content : Buffer.from(content, "utf8").toString("base64"),
    branch: "main"
  };
  if (sha) payload.sha = sha;

  const result = await fetch(apiUrl, {
    method: "PUT",
    headers: { ...githubHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) {
    const error = new Error(data.message || "GitHub не принял изменения.");
    error.status = result.status;
    throw error;
  }
  return { path, commit: data.commit && data.commit.sha };
}

module.exports = async (req, res) => {
  const configuredOrigin = process.env.ALLOWED_ORIGIN || "https://evgenus222.github.io";
  let configuredOriginOnly = "";
  try { configuredOriginOnly = new URL(configuredOrigin).origin; } catch {}
  // GitHub Pages canonical origin is always allowed; normalize an optional
  // Vercel ALLOWED_ORIGIN value that may have been entered with a page path.
  const allowedOrigins = new Set(["https://evgenus222.github.io", configuredOriginOnly].filter(Boolean));
  const origin = req.headers.origin || "";
  const originAllowed = allowedOrigins.has(origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
  if (originAllowed) res.setHeader("Access-Control-Allow-Origin", origin);
  if (req.method === "OPTIONS") {
    if (!originAllowed) return res.status(403).end();
    return res.status(204).end();
  }
  if (!originAllowed) return send(res, 403, { error: "Недопустимый источник запроса." });

  const pathname = new URL(req.url, "https://fireon.invalid").pathname;
  const route = pathname.replace(/^\/api\/?/, "");
  const body = getBody(req);

  if (route === "vote/submit") return await handleVote(req,res,body);

  if (route === "login" && req.method === "POST") {
    const password = process.env.ADMIN_PASSWORD;
    const secret = process.env.SESSION_SECRET;
    if (!password || !secret) return send(res, 503, { error: "Авторизация ещё не настроена на сервере." });
    if (!safeEqual(body.password, password)) return send(res, 401, { error: "Неверный пароль." });
    const now = Math.floor(Date.now() / 1000);
    const token = sign({ sub: "evgenus222", iat: now, exp: now + COOKIE_TTL }, secret);
    return send(res, 200, { ok: true, token, login: "evgenus222" });
  }

  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const session = verify(token, process.env.SESSION_SECRET);
  if (route === "me" && req.method === "GET") {
    if (!session) return send(res, 401, { authenticated: false });
    return send(res, 200, { authenticated: true, login: session.sub });
  }
  if (route === "logout" && req.method === "POST") {
    return send(res, 200, { ok: true });
  }
  if (!session) return send(res, 401, { error: "Сессия закончилась. Войдите снова." });

  if (route === "votes" && req.method === "GET") {
    try { const data=await readVotesFile(); return send(res,200,{votes:data.votes,total:data.votes.length}); }
    catch(error) { return send(res,502,{error:error.message||"Не удалось загрузить результаты."}); }
  }

  if (route === "save" && req.method === "POST") {
    const path = String(body.path || "");
    const content = typeof body.content === "string" ? body.content : "";
    if (!ALLOWED_FILES.has(path)) return send(res, 400, { error: "Этот файл нельзя редактировать через админку." });
    if (content.length > 1500000) return send(res, 413, { error: "Файл слишком большой для публикации." });
    if (path === "data/mechanics.json") {
      try { if (!Array.isArray(JSON.parse(content))) throw new Error("invalid"); }
      catch { return send(res, 400, { error: "Публикации должны быть корректным списком JSON." }); }
    }
    try {
      const result = await saveFile(path, content, "Обновление " + path + " через FIREON Studio", false);
      return send(res, 200, { ok: true, ...result });
    } catch (error) {
      return send(res, error.status || 502, { error: error.message });
    }
  }

  if (route === "upload" && req.method === "POST") {
    const mime = String(body.mime || "").toLowerCase();
    const extension = IMAGE_TYPES[mime];
    const base64 = String(body.base64 || "").replace(/^data:[^,]+,/, "");
    const original = String(body.name || "image").toLowerCase();
    if (!extension) return send(res, 400, { error: "Поддерживаются PNG, JPG, WEBP и GIF." });
    if (!base64 || base64.length > 7 * 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(base64)) {
      return send(res, 413, { error: "Изображение должно быть меньше 5 МБ." });
    }
    const safeName = original.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "image";
    const path = "media/uploads/" + Date.now() + "-" + safeName + "." + extension;
    try {
      const result = await saveFile(path, base64, "Загрузка изображения " + path, true);
      return send(res, 200, { ok: true, ...result });
    } catch (error) {
      return send(res, error.status || 502, { error: error.message });
    }
  }

  return send(res, 404, { error: "Маршрут не найден." });
};

module.exports.config = {
  api: { bodyParser: { sizeLimit: "4.5mb" } }
};
