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
function emailDigest(email, secret) { return crypto.createHmac("sha256", secret).update(email.trim().toLowerCase()).digest("hex"); }
async function redis(command) {
  const url = process.env.UPSTASH_REDIS_REST_URL, token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Голосование ещё не настроено: не подключено хранилище.");
  const response = await fetch(url, { method:"POST", headers:{ Authorization:"Bearer "+token, "Content-Type":"application/json" }, body:JSON.stringify(command) });
  const data = await response.json().catch(()=>({}));
  if (!response.ok || data.error) throw new Error("Ошибка хранилища голосования.");
  return data.result;
}
async function rateLimit(key, limit, seconds) {
  const n = await redis(["INCR",key]);
  if (Number(n) === 1) await redis(["EXPIRE",key,seconds]);
  return Number(n) <= limit;
}
async function sendVoteCode(email, code) {
  const apiKey=process.env.RESEND_API_KEY, from=process.env.VOTE_FROM_EMAIL;
  if(!apiKey || !from) throw new Error("Отправка писем ещё не настроена администратором.");
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({from,to:[email],subject:"Код подтверждения — Итоги года FIREON",html:"<div style='font-family:Arial,sans-serif;background:#101014;color:#f5f1eb;padding:32px;border-radius:16px'><h1 style='color:#e9b86a'>FIREON · Итоги года</h1><p>Твой код для подтверждения голосования:</p><div style='font-size:32px;letter-spacing:9px;font-weight:bold;padding:18px 0'>"+code+"</div><p>Код действует 10 минут. Если ты не запрашивал его, просто проигнорируй письмо.</p></div>"})});
  if(!response.ok) throw new Error("Не удалось отправить письмо. Проверь настройки почты.");
}
async function handleVote(req,res,route,body) {
  const secret=process.env.SESSION_SECRET;
  if(!secret) return send(res,503,{error:"Сервис голосования не настроен."});
  const email=String(body.email||"").trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) return send(res,400,{error:"Укажи корректную электронную почту."});
  const digest=emailDigest(email,secret), ip=String(req.headers["x-forwarded-for"]||"unknown").split(",")[0].trim();
  if(route==="vote/request-code" && req.method==="POST") {
    if(!await rateLimit("fireon:vote:ip:"+crypto.createHash("sha256").update(ip).digest("hex"),5,3600)) return send(res,429,{error:"Слишком много попыток. Попробуй позже."});
    if(await redis(["EXISTS","fireon:vote:used:"+digest])) return send(res,409,{error:"С этой почты голос уже отправлен."});
    if(!await rateLimit("fireon:vote:mail:"+digest,3,3600)) return send(res,429,{error:"Лимит отправки кода исчерпан. Попробуй позже."});
    const code=String(crypto.randomInt(0,1000000)).padStart(6,"0");
    await redis(["SET","fireon:vote:code:"+digest,crypto.createHmac("sha256",secret).update(code).digest("hex"),"EX",600]);
    try { await sendVoteCode(email,code); } catch(e) { await redis(["DEL","fireon:vote:code:"+digest]); return send(res,503,{error:e.message}); }
    return send(res,200,{ok:true});
  }
  if(route==="vote/verify-code" && req.method==="POST") {
    if(!await rateLimit("fireon:vote:verify:"+digest,10,600)) return send(res,429,{error:"Слишком много попыток ввода кода. Запроси новый код позже."});
    const code=String(body.code||"");
    if(!/^\d{6}$/.test(code)) return send(res,400,{error:"Введи шестизначный код."});
    if(await redis(["EXISTS","fireon:vote:used:"+digest])) return send(res,409,{error:"С этой почты голос уже отправлен."});
    const stored=await redis(["GET","fireon:vote:code:"+digest]);
    if(!stored || !safeEqual(stored,crypto.createHmac("sha256",secret).update(code).digest("hex"))) return send(res,400,{error:"Код неверный или срок его действия истёк."});
    await redis(["DEL","fireon:vote:code:"+digest]);
    const now=Math.floor(Date.now()/1000), jti=crypto.randomBytes(18).toString("hex");
    const token=sign({purpose:"vote",email:digest,jti,exp:now+900},secret);
    return send(res,200,{ok:true,token});
  }
  if(route==="vote/submit" && req.method==="POST") {
    const auth=String(req.headers.authorization||"");
    const payload=verify(auth.startsWith("Bearer ")?auth.slice(7):"",secret);
    if(!payload || payload.purpose!=="vote" || payload.email!==digest) return send(res,401,{error:"Подтверди почту перед отправкой голоса."});
    if(await redis(["EXISTS","fireon:vote:used:"+digest])) return send(res,409,{error:"С этой почты голос уже отправлен."});
    const nick=String(body.nick||"").trim();
    if(!nick || nick.length>32 || /[\r\n<>]/.test(nick)) return send(res,400,{error:"Укажи игровой ник длиной до 32 символов."});
    const votes=body.votes&&typeof body.votes==="object"&&!Array.isArray(body.votes)?body.votes:{};
    const clean={};
    for(const [key,value] of Object.entries(votes)) {
      if(!VOTE_FIELDS.has(key) || typeof value!=="string") return send(res,400,{error:"В голосовании есть некорректный ответ."});
      const answer=value.trim();
      if(answer.length>500 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(answer)) return send(res,400,{error:"Один из ответов слишком длинный или содержит недопустимые символы."});
      if(answer) clean[key]=answer;
    }
    if(!Object.keys(clean).length) return send(res,400,{error:"Выбери хотя бы одну номинацию."});
    const record=JSON.stringify({nick,votes:clean,submittedAt:new Date().toISOString()});
    const result=await redis(["SET","fireon:vote:used:"+digest,record,"NX"]);
    if(result!=="OK") return send(res,409,{error:"С этой почты голос уже отправлен."});
    await redis(["SET","fireon:vote:token:"+payload.jti,"used","EX",900]);
    return send(res,200,{ok:true});
  }
  return send(res,404,{error:"Маршрут голосования не найден."});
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
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "https://evgenus222.github.io";
  const origin = req.headers.origin || "";
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
  if (origin === allowedOrigin) res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  if (req.method === "OPTIONS") {
    if (origin !== allowedOrigin) return res.status(403).end();
    return res.status(204).end();
  }
  if (origin !== allowedOrigin) return send(res, 403, { error: "Недопустимый источник запроса." });

  const pathname = new URL(req.url, "https://fireon.invalid").pathname;
  const route = pathname.replace(/^\/api\/?/, "");
  const body = getBody(req);

  if (["vote/request-code","vote/verify-code","vote/submit"].includes(route)) {\n    try { return await handleVote(req,res,route,body); }\n    catch (error) { return send(res,503,{error:error.message || "Сервис голосования временно недоступен."}); }\n  }\n\n  if (route === "login" && req.method === "POST") {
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
