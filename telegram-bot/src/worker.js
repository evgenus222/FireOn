const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

async function tg(env, method, body) {
  const r = await fetch(API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await r.json();
  if (!data.ok) console.error("Telegram API error", method, data);
  return data;
}
const esc = (s = "") => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const kb = rows => ({ inline_keyboard: rows });
const SITE_URL = "https://evgenus222.github.io/FireOn/";
const menu = {
  keyboard: [[{text:"📝 Подать заявку"}],[{text:"💬 Задать вопрос"}]],
  resize_keyboard: true
};
const siteLink = { reply_markup: kb([[{text:"🌐 Открыть сайт FIREON",url:SITE_URL}]]) };
async function sendSiteLink(env, chat_id) {
  return say(env, chat_id, "🌐 Сайт сервера FIREON:", siteLink);
}
const adminMenu = {
  keyboard: [[{text:"🆕 Новые заявки"},{text:"🔎 На рассмотрении"}],[{text:"✅ Принятые"},{text:"❌ Отклонённые"}]],
  resize_keyboard: true,
  is_persistent: true
};
async function say(env, chat_id, text, extra = {}) {
  return tg(env, "sendMessage", { chat_id, text, parse_mode:"HTML", ...extra });
}
function mediaLabel(m) {
  if (m.photo) return "изображение";
  if (m.video) return "видео";
  if (m.audio) return "аудио";
  if (m.voice) return "голосовое сообщение";
  if (m.video_note) return "видеосообщение";
  if (m.animation) return "анимация";
  if (m.document) return "файл";
  if (m.sticker) return "стикер";
  return "вложение";
}
function hasMedia(m) {
  return !!(m.photo || m.video || m.audio || m.voice || m.video_note || m.animation || m.document || m.sticker);
}
async function forwardMedia(env, m, targetChat, threadId = null) {
  const extra = threadId ? {message_thread_id:threadId} : {};
  return tg(env, "copyMessage", {chat_id:targetChat, from_chat_id:m.chat.id, message_id:m.message_id, ...extra});
}
async function state(env, uid, step, data = "") {
  await env.DB.prepare("INSERT INTO sessions(user_id,step,data) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET step=excluded.step,data=excluded.data")
    .bind(uid, step, data).run();
}
async function getState(env, uid) {
  return await env.DB.prepare("SELECT step,data FROM sessions WHERE user_id=?").bind(uid).first();
}
async function clearState(env, uid) {
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(uid).run();
}
async function isAdmin(env, uid, chatId) {
  const personal = (env.ADMIN_IDS || "").split(",").map(x=>x.trim()).filter(Boolean).includes(String(uid));
  const group = env.ADMIN_GROUP_ID && String(chatId) === String(env.ADMIN_GROUP_ID);
  return personal || !!group;
}
async function createPersonTopic(env, user, nickname = "") {
  const groupId = String(env.ADMIN_GROUP_ID || "");
  if (!groupId) throw new Error("ADMIN_GROUP_ID is not configured");
  const displayName = [user.first_name || "",user.last_name || ""].join(" ").trim() || (user.username ? "@"+user.username : String(user.id));
  const topic = await tg(env,"createForumTopic",{chat_id:groupId,name:("👤 "+(nickname ? nickname+" · " : "")+displayName).slice(0,120)});
  if (!topic.ok) {
    await say(env,groupId,"⚠️ Не удалось создать личную тему для "+esc(displayName)+". Ошибка Telegram: "+esc(topic.description || "неизвестная ошибка")+". Проверь право «Управление темами» у бота.");
    return {chatId:groupId,threadId:null};
  }
  const route = {chatId:groupId,threadId:topic.result.message_thread_id};
  await env.DB.prepare("INSERT OR REPLACE INTO user_topics(user_id,chat_id,thread_id) VALUES(?,?,?)").bind(user.id,route.chatId,route.threadId).run();
  return route;
}
async function getPersonTopic(env, user, nickname = "") {
  const groupId = String(env.ADMIN_GROUP_ID || "");
  if (!groupId) throw new Error("ADMIN_GROUP_ID is not configured");
  const saved = await env.DB.prepare("SELECT chat_id,thread_id FROM user_topics WHERE user_id=?").bind(user.id).first();
  if (saved) return {chatId:saved.chat_id,threadId:saved.thread_id};
  const old = await env.DB.prepare("SELECT t.chat_id,t.thread_id FROM application_topics t JOIN applications a ON a.id=t.application_id WHERE a.user_id=? ORDER BY a.id DESC LIMIT 1").bind(user.id).first();
  if (old) {
    await env.DB.prepare("INSERT OR REPLACE INTO user_topics(user_id,chat_id,thread_id) VALUES(?,?,?)").bind(user.id,old.chat_id,old.thread_id).run();
    return {chatId:old.chat_id,threadId:old.thread_id};
  }
  return createPersonTopic(env,user,nickname);
}
async function sendToPersonTopic(env, user, nickname, text, extra = {}) {
  let route = await getPersonTopic(env,user,nickname);
  let sent = await say(env,route.chatId,text,{...(route.threadId ? {message_thread_id:route.threadId} : {}),...extra});
  if (!sent.ok && route.threadId) {
    // Telegram topic may have been deleted while its ID remained in D1.
    await env.DB.prepare("DELETE FROM user_topics WHERE user_id=?").bind(user.id).run();
    route = await createPersonTopic(env,user,nickname);
    sent = await say(env,route.chatId,text,{...(route.threadId ? {message_thread_id:route.threadId} : {}),...extra});
  }
  return {route,sent};
}
async function newApplication(env, user, answers) {
  const r = await env.DB.prepare("INSERT INTO applications(user_id,username,nickname,about,social,source,status,created_at) VALUES(?,?,?,?,?,?, 'new',datetime('now'))")
    .bind(user.id, user.username || "", answers[0], answers[1], answers[2], answers[3]).run();
  const id = r.meta.last_row_id;
  const card = `🆕 <b>Новая заявка #${id}</b>\nИгрок: ${esc(user.first_name || "")} ${user.username ? "(@" + esc(user.username) + ")" : ""}\nTelegram ID: <code>${user.id}</code>\n\n<b>Ник:</b> ${esc(answers[0])}\n<b>О себе:</b> ${esc(answers[1])}\n<b>Общение:</b> ${esc(answers[2])}\n<b>Откуда узнал:</b> ${esc(answers[3])}\n\nСтатус: новая`;
  const markup = kb([[{text:"👀 Взять на рассмотрение",callback_data:`review:${id}`},{text:"✉️ Уточнить",callback_data:`ask:${id}`}],[{text:"✅ Принять",callback_data:`approve:${id}`},{text:"❌ Отклонить",callback_data:`reject:${id}`}],[{text:"💬 Ответить",callback_data:`reply:${id}`}],[{text:"🔒 Закрыть заявку",callback_data:`close:${id}`} ]]);
  const delivery = await sendToPersonTopic(env,user,answers[0],card,{reply_markup:markup});
  const {chatId:groupId,threadId} = delivery.route;
  if (!delivery.sent.ok) throw new Error("Could not post application card: "+(delivery.sent.description || "Telegram API error"));
  await env.DB.prepare("INSERT OR REPLACE INTO application_topics(application_id,chat_id,thread_id) VALUES(?,?,?)").bind(id,String(groupId),threadId || 0).run();
  // Сохраняем маршрут для всех сообщений игрока, пока заявка открыта.
  await env.DB.prepare("INSERT INTO pending_questions(user_id,application_id,chat_id,thread_id) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET application_id=excluded.application_id,chat_id=excluded.chat_id,thread_id=excluded.thread_id").bind(user.id,id,String(groupId),threadId).run();
  // Reply-клавиатура вызывается командой /admin, а не дублируется на каждую заявку.
  await say(env, user.id, "Спасибо! Заявка отправлена администрации FIREON. Мы напишем тебе сюда, когда рассмотрим её.", {reply_markup:menu});
  await sendSiteLink(env, user.id);
}
async function adminList(env, chat, status = "new") {
  const rows = await env.DB.prepare("SELECT id,nickname,status,created_at FROM applications WHERE status=? ORDER BY id DESC LIMIT 20").bind(status).all();
  if (!rows.results.length) return say(env, chat, "Заявок с таким статусом пока нет.");
  for (const a of rows.results) await say(env, chat, `<b>#${a.id} · ${esc(a.nickname)}</b>\nСтатус: ${esc(a.status)} · ${esc(a.created_at)}`, {reply_markup:kb([[{text:"Открыть",callback_data:`open:${a.id}`} ]])});
}
async function openApp(env, chat, id, threadId) {
  const a = await env.DB.prepare("SELECT * FROM applications WHERE id=?").bind(id).first();
  if (!a) return say(env, chat, "Заявка не найдена.", threadId ? {message_thread_id:threadId} : {});
  const text = `<b>Заявка #${a.id}</b> · ${esc(a.status)}\nНик: ${esc(a.nickname)}\nTelegram ID: <code>${a.user_id}</code>\nUsername: @${esc(a.username)}\n\nО себе: ${esc(a.about)}\nОбщение: ${esc(a.social)}\nОткуда узнал: ${esc(a.source)}`;
  const markup = kb([[{text:"👀 Рассматриваю",callback_data:`review:${id}`},{text:"✉️ Уточнить",callback_data:`ask:${id}`}],[{text:"✅ Принять",callback_data:`approve:${id}`},{text:"❌ Отклонить",callback_data:`reject:${id}`}],[{text:"💬 Ответить",callback_data:`reply:${id}`}],[{text:"🔒 Закрыть заявку",callback_data:`close:${id}`} ]]);
  const user = {id:a.user_id,username:a.username,first_name:""};
  const delivery = await sendToPersonTopic(env,user,a.nickname,text,{reply_markup:markup});
  if (!delivery.sent.ok) return say(env,chat,"Не удалось открыть заявку #"+id+" в теме игрока: "+esc(delivery.sent.description || "ошибка Telegram"));
  await env.DB.prepare("INSERT OR REPLACE INTO application_topics(application_id,chat_id,thread_id) VALUES(?,?,?)").bind(id,String(delivery.route.chatId),delivery.route.threadId || 0).run();
  return delivery.sent;
}
async function handleMessage(env, m) {
  const chat = m.chat.id, uid = m.from.id, text = (m.text || "").trim();
  if (text === "/id") return say(env, chat, `Твой Telegram ID: <code>${uid}</code>`);
  if (text === "/groupid" || text.startsWith("/groupid@")) return say(env, chat, `ID этого чата: <code>${chat}</code>`);
  if (text === "/start") {
    await clearState(env, uid);
    await say(env, chat, "Привет! Это бот сервера <b>FIREON</b>. Здесь можно подать заявку или связаться с администрацией.", {reply_markup:menu});
    return sendSiteLink(env, chat);
  }
  if (await isAdmin(env, uid, chat) && text.startsWith("/admin")) {
    await say(env, chat, "<b>Панель FIREON</b>", {reply_markup:kb([[{text:"🆕 Новые",callback_data:"list:new"},{text:"🔎 На рассмотрении",callback_data:"list:review"}],[{text:"✅ Принятые",callback_data:"list:approved"},{text:"❌ Отклонённые",callback_data:"list:rejected"}]])});
    return say(env, chat, "Панель администратора:", {reply_markup:adminMenu});
  }
  if (await isAdmin(env, uid, chat) && (text === "🆕 Новые заявки" || text === "🔎 На рассмотрении" || text === "✅ Принятые" || text === "❌ Отклонённые")) {
    const status = text === "🆕 Новые заявки" ? "new" : text === "🔎 На рассмотрении" ? "review" : text === "✅ Принятые" ? "approved" : "rejected";
    return adminList(env, chat, status);
  }
  if (await isAdmin(env, uid, chat) && text.startsWith("/find ")) {
    const q = text.slice(6).trim();
    const rows = await env.DB.prepare("SELECT id,nickname,status FROM applications WHERE nickname LIKE ? OR username LIKE ? OR CAST(user_id AS TEXT) LIKE ? ORDER BY id DESC LIMIT 10").bind("%"+q+"%","%"+q.replace(/^@/,"")+"%","%"+q+"%").all();
    if (!rows.results.length) return say(env, chat, "Ничего не найдено.");
    for (const a of rows.results) await say(env, chat, `#${a.id} · ${esc(a.nickname)} · ${esc(a.status)}`, {reply_markup:kb([[{text:"Открыть",callback_data:`open:${a.id}`} ]])});
    return;
  }
  if (text === "📝 Подать заявку" || text === "/apply") {
    const existing = await env.DB.prepare("SELECT id,status FROM applications WHERE user_id=? AND status IN ('new','review') ORDER BY id DESC LIMIT 1").bind(uid).first();
    if (existing) return say(env,chat,`У тебя уже есть заявка #${existing.id} со статусом «${esc(existing.status)}». Дождись ответа администрации.`);
    await state(env,uid,"apply_nick","");
    return say(env,chat,"Начнём заявку в FIREON!\n\nНапиши свой ник в Minecraft.");
  }
  if (text === "💬 Задать вопрос") { await getPersonTopic(env,m.from); await state(env,uid,"support",""); return say(env,chat,"Напиши вопрос одним сообщением. Я передам его администрации."); }
  if (await isAdmin(env,uid,chat) && text.startsWith("/close ")) {
    const closeId=Number(text.slice(7).trim());
    if (!Number.isInteger(closeId) || closeId<=0) return say(env,chat,"Использование: /close НОМЕР_ЗАЯВКИ");
    const a=await env.DB.prepare("SELECT user_id FROM applications WHERE id=?").bind(closeId).first();
    if (!a) return say(env,chat,"Заявка не найдена.");
    await env.DB.prepare("UPDATE applications SET status='rejected',updated_at=datetime('now') WHERE id=?").bind(closeId).run();
    await env.DB.prepare("DELETE FROM pending_questions WHERE user_id=? AND application_id=?").bind(a.user_id,closeId).run();
    await say(env,a.user_id,"Заявка FIREON #"+closeId+" закрыта администрацией. Теперь ты можешь подать новую заявку или задать вопрос.");
    return say(env,chat,"Заявка #"+closeId+" закрыта.");
  }
  const s = await getState(env, uid);
  if (s?.step?.startsWith("apply_")) {
    const answers = s.data ? JSON.parse(s.data) : [];
    answers.push(text);
    const steps = ["apply_nick","apply_about","apply_social","apply_source"];
    const prompts = ["Напиши свой ник в Minecraft.","Коротко расскажи о себе: интересы, опыт игры и любые факты, которые считаешь важными.","Как ты относишься к общению с другими игроками и совместной игре?","Где ты узнал о FIREON?"];
    if (answers.length < 4) {
      await state(env,uid,steps[answers.length],JSON.stringify(answers));
      return say(env,chat,prompts[answers.length]);
    }
    await clearState(env,uid);
    return newApplication(env,m.from,answers);
  }
  if (s?.step === "support") {
    const msg = `💬 <b>Сообщение игрока</b>\nОт: ${esc(m.from.first_name || "")} ${m.from.username ? "(@" + esc(m.from.username) + ")" : ""}\nID: <code>${uid}</code>`;
    const delivery = await sendToPersonTopic(env,m.from,"",msg,{reply_markup:kb([[{text:"Ответить",callback_data:`supportreply:${uid}`} ]])});
    const route = delivery.route;
    if (!delivery.sent.ok) return say(env,chat,"Не получилось передать вопрос администрации. Попробуй ещё раз.");
    if (hasMedia(m)) {
      const copied = await forwardMedia(env,m,route.chatId,route.threadId);
      if (!copied.ok) return say(env,chat,"Не получилось передать вложение администрации. Попробуй ещё раз.");
    } else {
      await say(env,route.chatId,esc(text),route.threadId ? {message_thread_id:route.threadId} : {});
    }
    return say(env,chat,"Сообщение передано администрации. Ответ придёт сюда.");
  }

  if (s?.step === "admin_reply" && await isAdmin(env, uid, chat)) {
    const payload = JSON.parse(s.data || "{}");
    // Принимаем следующее сообщение администратора после нажатия «Уточнить».
    // Не все клиенты Telegram передают reply_to_message вместе с ForceReply.
    const appId = Number(payload.appId);
    const app = await env.DB.prepare("SELECT user_id FROM applications WHERE id=?").bind(appId).first();
    if (!app) { await clearState(env,uid); return say(env,chat,"Заявка не найдена."); }
    const sent = hasMedia(m)
      ? await forwardMedia(env,m,app.user_id)
      : await say(env, app.user_id, "💬 <b>Сообщение от администрации FIREON:</b>\n\n"+esc(text));
    if (!sent.ok) {
      console.error("Could not deliver admin message to applicant", sent);
      await clearState(env,uid);
      return say(env,chat,"❌ Не удалось отправить сообщение игроку. Telegram сообщает: "+esc(sent.description || "неизвестная ошибка"),payload.threadId ? {message_thread_id:payload.threadId} : {});
    }
    await env.DB.prepare("INSERT INTO messages(application_id,sender_id,body,created_at) VALUES(?,?,?,datetime('now'))").bind(appId,uid,hasMedia(m) ? "[Вложение: "+mediaLabel(m)+"] "+(m.caption || "") : text).run();
    await env.DB.prepare("INSERT INTO pending_questions(user_id,application_id,chat_id,thread_id) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET application_id=excluded.application_id,chat_id=excluded.chat_id,thread_id=excluded.thread_id").bind(app.user_id,appId,String(chat),payload.threadId || null).run();
    await clearState(env,uid);
    return say(env,chat,"Сообщение отправлено игроку.",payload.threadId ? {message_thread_id:payload.threadId} : {});
  }
  if (s?.step === "support_admin_reply" && await isAdmin(env, uid, chat)) {
    const target = Number(s.data);
    if (hasMedia(m)) {
      const copied = await forwardMedia(env,m,target);
      if (!copied.ok) return say(env,chat,"Не удалось отправить вложение игроку: "+esc(copied.description || "ошибка Telegram"));
    } else {
      await say(env,target,"💬 <b>Ответ администрации FIREON:</b>\n\n"+esc(text));
    }
    await clearState(env,uid);
    return say(env,chat,"Ответ отправлен игроку.");
  }
  const pending = await env.DB.prepare("SELECT application_id,chat_id,thread_id FROM pending_questions WHERE user_id=?").bind(uid).first();
  if (pending && chat !== Number(pending.chat_id)) {
    const body = hasMedia(m) ? "[Вложение: "+mediaLabel(m)+"] "+(m.caption || "") : text;
    await env.DB.prepare("INSERT INTO messages(application_id,sender_id,body,created_at) VALUES(?,?,?,datetime('now'))").bind(pending.application_id,uid,body).run();
    const delivery = await sendToPersonTopic(env,m.from,"",`📩 <b>Сообщение игрока по заявке #${pending.application_id}</b>`);
    const route = delivery.route;
    if (!delivery.sent.ok) return say(env,chat,"Не получилось передать сообщение администрации. Попробуй ещё раз.");
    await env.DB.prepare("UPDATE pending_questions SET chat_id=?,thread_id=? WHERE user_id=?").bind(String(route.chatId),route.threadId,uid).run();
    await env.DB.prepare("UPDATE application_topics SET chat_id=?,thread_id=? WHERE application_id=?").bind(String(route.chatId),route.threadId || 0,pending.application_id).run();
    const extra = route.threadId ? {message_thread_id:route.threadId} : {};
    if (hasMedia(m)) {
      const copied = await forwardMedia(env,m,pending.chat_id,pending.thread_id);
      if (!copied.ok) return say(env,chat,"Не получилось передать вложение администрации. Попробуй отправить его ещё раз.");
    } else {
      await say(env,pending.chat_id,esc(text),extra);
    }
    // Не удаляем маршрут: все последующие сообщения и вложения идут в эту тему до решения по заявке.
    return say(env,chat,"Сообщение передано администрации FIREON.");
  }
  // Не отвечаем на произвольные сообщения: это убирает спам во время обсуждений.
  return;
}
async function handleCallback(env, q) {
  const uid=q.from.id, chat=q.message.chat.id, data=q.data || "";
  if (data.startsWith("supportreply:") && await isAdmin(env,uid,chat)) {
    await state(env,uid,"support_admin_reply",data.split(":")[1]);
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"Напиши ответ следующим сообщением."});
    return say(env,chat,"Напиши ответ игроку следующим сообщением.",{reply_markup:{force_reply:true,selective:true}});
  }
  if (!await isAdmin(env,uid,chat)) return tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"Нет доступа."});
  const [action, raw] = data.split(":");
  const id=Number(raw);
  if (action==="list") { await adminList(env,chat,raw); }
  if (action==="open") { await openApp(env,chat,id,q.message.message_thread_id); }
  if (action==="close") {
    const a=await env.DB.prepare("SELECT user_id FROM applications WHERE id=?").bind(id).first();
    if (!a) return tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"Заявка не найдена."});
    await env.DB.prepare("UPDATE applications SET status='rejected',updated_at=datetime('now') WHERE id=?").bind(id).run();
    await env.DB.prepare("DELETE FROM pending_questions WHERE user_id=? AND application_id=?").bind(a.user_id,id).run();
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"Заявка закрыта."});
    await say(env,a.user_id,"Заявка FIREON #"+id+" закрыта администрацией. Теперь ты можешь подать новую заявку или задать вопрос.");
    return openApp(env,chat,id,q.message.message_thread_id);
  }
  if (action==="review" || action==="approve" || action==="reject") {
    const status = action==="review"?"review":action==="approve"?"approved":"rejected";
    await env.DB.prepare("UPDATE applications SET status=?,updated_at=datetime('now') WHERE id=?").bind(status,id).run();
    const a=await env.DB.prepare("SELECT user_id,nickname FROM applications WHERE id=?").bind(id).first();
    if (a && action==="approve") {
      await env.DB.prepare("DELETE FROM pending_questions WHERE user_id=?").bind(a.user_id).run();
      await say(env,a.user_id,"🎉 <b>Статус заявки FIREON: ПРИНЯТА</b>\n\nТвоя заявка одобрена!\nIP: <code>fireon.gomc.fun</code>\nЧат: https://t.me/+qu6QnK_L-b04Yjcy\nКанал: https://t.me/fireon_mc\nСайт: "+SITE_URL+"\n\nНе забудь ознакомиться с правилами. Хорошей игры!");
    }
    if (a && action==="reject") {
      await env.DB.prepare("DELETE FROM pending_questions WHERE user_id=?").bind(a.user_id).run();
      await say(env,a.user_id,"Статус заявки FIREON: <b>ОТКЛОНЕНА</b>\n\nСпасибо за интерес к FIREON. К сожалению, сейчас мы не можем принять заявку. Желаем найти подходящий сервер!");
    }
    const statusLabel = status==="approved" ? "ПРИНЯТА" : status==="rejected" ? "ОТКЛОНЕНА" : "НА РАССМОТРЕНИИ";
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:`Заявка #${id}: ${statusLabel}`});
    return openApp(env,chat,id,q.message.message_thread_id);
  }
  if (action==="reply" || action==="ask") {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:action==="ask"?"Напиши уточняющий вопрос.":"Напиши сообщение игроку."});
    const prompt = await say(env,chat,`Напиши сообщение для игрока по заявке #${id} следующим сообщением.`,{...(q.message.message_thread_id ? {message_thread_id:q.message.message_thread_id} : {}),reply_markup:{force_reply:true,selective:true}});
    await state(env,uid,"admin_reply",JSON.stringify({appId:id,threadId:q.message.message_thread_id || null,promptMessageId:prompt.result?.message_id})); 
    return prompt;
  }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method==="GET" && url.pathname==="/") return new Response("FIREON Telegram bot is running.");
    if (request.method==="GET" && url.pathname==="/setup") {
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FIREON bot setup</title><main style="font:16px system-ui;max-width:520px;margin:12vh auto;padding:24px"><h2>Подключение Telegram</h2><p>Введи WEBHOOK_SECRET, сохранённый в Cloudflare. Значение отправится только этому Worker.</p><form id="f"><input id="s" type="password" autocomplete="off" required placeholder="WEBHOOK_SECRET" style="box-sizing:border-box;width:100%;padding:12px"><button style="margin-top:12px;padding:10px 16px">Подключить Telegram</button></form><pre id="out" style="white-space:pre-wrap"></pre><script>document.getElementById('f').addEventListener('submit',async e=>{e.preventDefault();const out=document.getElementById('out');out.textContent='Подключаю…';try{const r=await fetch('/setup',{method:'POST',headers:{'X-Setup-Secret':document.getElementById('s').value}});const j=await r.json();out.textContent=JSON.stringify(j,null,2);if(j.ok)document.getElementById('s').value='';}catch(err){out.textContent='Ошибка запроса: '+err;}});</script></main>`,{headers:{"content-type":"text/html; charset=utf-8"}});
    }
    if (request.method==="POST" && url.pathname==="/check") {
      if (!env.WEBHOOK_SECRET || request.headers.get("X-Setup-Secret")!==env.WEBHOOK_SECRET) return new Response("Forbidden",{status:403});
      const [me, hook, db] = await Promise.all([
        tg(env,"getMe",{}),
        tg(env,"getWebhookInfo",{}),
        env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()
      ]);
      return Response.json({
        bot: me.ok ? {ok:true, username:me.result.username, first_name:me.result.first_name} : {ok:false, description:me.description},
        webhook: hook.ok ? {ok:true, url_set:!!hook.result.url, pending_update_count:hook.result.pending_update_count, last_error_message:hook.result.last_error_message || null, last_error_date:hook.result.last_error_date || null} : {ok:false, description:hook.description},
        database: {ok:true, tables:db.results.map(x=>x.name)},
        admin_ids_configured: !!(env.ADMIN_IDS || "").trim()
      });
    }
    if (request.method==="POST" && url.pathname==="/setup") {
      if (!env.WEBHOOK_SECRET || request.headers.get("X-Setup-Secret")!==env.WEBHOOK_SECRET) return new Response("Forbidden",{status:403});
      if (!env.BOT_TOKEN) return new Response("BOT_TOKEN is missing",{status:500});
      const result = await tg(env,"setWebhook",{
        url: url.origin,
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ["message","callback_query"]
      });
      return Response.json(result,{status:result.ok?200:502});
    }
    if (request.method!=="POST") return new Response("Method not allowed",{status:405});
    if (env.WEBHOOK_SECRET && request.headers.get("X-Telegram-Bot-Api-Secret-Token")!==env.WEBHOOK_SECRET) return new Response("Forbidden",{status:403});
    const update=await request.json();
    try {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS application_topics (application_id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, thread_id INTEGER NOT NULL)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS pending_questions (user_id INTEGER PRIMARY KEY, application_id INTEGER NOT NULL, chat_id TEXT NOT NULL, thread_id INTEGER)").run();
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS user_topics (user_id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, thread_id INTEGER NOT NULL)").run();
      if (update.message) await handleMessage(env,update.message);
      if (update.callback_query) await handleCallback(env,update.callback_query);
    } catch(e) { console.error(e); }
    return new Response("ok");
  }
};