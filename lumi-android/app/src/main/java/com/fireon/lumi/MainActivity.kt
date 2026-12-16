package com.fireon.lumi

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Timer
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val Bg = Color(0xFF11100F)
private val Surface1 = Color(0xFF201B19)
private val Surface2 = Color(0xFF2B2421)
private val Orange = Color(0xFFFF9A55)
private val Peach = Color(0xFFFFC49A)
private val Cream = Color(0xFFFFF1E5)
private val Sage = Color(0xFFB7D8B5)
private val Muted = Color(0xFFB5A69D)
private const val CHANNEL_ID = "iskra_reminders"
private const val PREFS = "iskra"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createChannel(this)
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 404)
        }
        setContent { FoxApp(getSharedPreferences(PREFS, Context.MODE_PRIVATE)) }
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        createChannel(context)
        val title = intent.getStringExtra("title") ?: "Искра напоминает"
        val body = intent.getStringExtra("body") ?: "Пора!"
        val notification = if (Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title).setContentText(body)
                .setStyle(Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true).build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(context)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title).setContentText(body).setAutoCancel(true).build()
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(intent.getIntExtra("notificationId", 1), notification)
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val arr = try { JSONArray(prefs.getString("alarms", "[]")) } catch (_: Exception) { JSONArray() }
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val at = item.optLong("at")
            if (at > System.currentTimeMillis()) scheduleAlarm(context, at, item.optString("title"), item.optString("body"), item.optInt("id"))
        }
    }
}

private fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= 26) {
        val channel = NotificationChannel(CHANNEL_ID, "Напоминания Искры", NotificationManager.IMPORTANCE_HIGH)
        channel.description = "Перерывы, планы и мягкие напоминания"
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
    }
}

private fun scheduleAlarm(context: Context, at: Long, title: String, body: String, id: Int) {
    val intent = Intent(context, ReminderReceiver::class.java).apply {
        data = Uri.parse("foxapp://reminder/$id")
        putExtra("title", title); putExtra("body", body); putExtra("notificationId", id)
    }
    val pending = PendingIntent.getBroadcast(context, id, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
}

private fun cancelAlarm(context: Context, id: Int) {
    val intent = Intent(context, ReminderReceiver::class.java).apply { data = Uri.parse("foxapp://reminder/$id") }
    val pending = PendingIntent.getBroadcast(context, id, intent,
        PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
    if (pending != null) {
        (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending)
        pending.cancel()
    }
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val arr = try { JSONArray(prefs.getString("alarms", "[]")) } catch (_: Exception) { JSONArray() }
    val kept = JSONArray()
    for (i in 0 until arr.length()) {
        val item = arr.optJSONObject(i) ?: continue
        if (item.optInt("id") != id) kept.put(item)
    }
    prefs.edit().putString("alarms", kept.toString()).apply()
}

private fun saveAlarm(context: Context, at: Long, title: String, body: String, id: Int) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val arr = try { JSONArray(prefs.getString("alarms", "[]")) } catch (_: Exception) { JSONArray() }
    val kept = JSONArray()
    for (i in 0 until arr.length()) {
        val old = arr.optJSONObject(i) ?: continue
        if (old.optInt("id") != id && old.optLong("at") > System.currentTimeMillis()) kept.put(old)
    }
    kept.put(JSONObject().put("at", at).put("title", title).put("body", body).put("id", id))
    prefs.edit().putString("alarms", kept.toString()).apply()
    scheduleAlarm(context, at, title, body, id)
}

private fun timeToday(value: String): LocalDateTime? = try {
    val time = LocalTime.parse(value.trim())
    var result = LocalDate.now().atTime(time)
    if (result.isBefore(LocalDateTime.now().plusMinutes(1))) result = result.plusDays(1)
    result
} catch (_: Exception) { null }

private data class FoxTask(val title: String, val done: Boolean = false)
private data class ChatMessage(val role: String, val content: String)
private data class BreakPlan(val name: String, val start: String, val end: String)

@Composable
private fun FoxApp(prefs: android.content.SharedPreferences) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var tab by remember { mutableIntStateOf(0) }
    var tasks by remember { mutableStateOf(loadTasks(prefs)) }
    var ideas by remember { mutableStateOf(loadStrings(prefs, "ideas")) }
    var mood by remember { mutableStateOf(prefs.getString("mood", "") ?: "") }
    var taskInput by remember { mutableStateOf("") }
    var ideaInput by remember { mutableStateOf("") }
    var reminderInput by remember { mutableStateOf("") }
    var reminderTime by remember { mutableStateOf("18:00") }
    var breakName by remember { mutableStateOf("Перерыв") }
    var breakStart by remember { mutableStateOf("13:00") }
    var breakEnd by remember { mutableStateOf("13:15") }
    var lead by remember { mutableIntStateOf(prefs.getInt("lead", 2)) }
    var breaks by remember { mutableStateOf(loadBreaks(prefs)) }
    var chatMessages by remember { mutableStateOf(loadChatMessages(prefs)) }
    var chatInput by remember { mutableStateOf("") }
    var chatBusy by remember { mutableStateOf(false) }
    var chatError by remember { mutableStateOf("") }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var toast by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(1000) } }

    fun persistTasks() {
        val arr = JSONArray()
        tasks.forEach { arr.put(JSONObject().put("title", it.title).put("done", it.done)) }
        prefs.edit().putString("tasks", arr.toString()).apply()
    }
    fun persistBreaks() {
        val arr = JSONArray()
        breaks.forEach { arr.put(JSONObject().put("name", it.name).put("start", it.start).put("end", it.end)) }
        prefs.edit().putString("breaks", arr.toString()).apply()
    }
    fun persistChat() {
        val arr = JSONArray()
        chatMessages.forEach { arr.put(JSONObject().put("role", it.role).put("content", it.content)) }
        prefs.edit().putString("chatMessages", arr.toString()).apply()
    }
    fun sendChat() {
        val message = chatInput.trim()
        if (message.isEmpty() || chatBusy) return
        chatMessages = chatMessages + ChatMessage("user", message)
        chatInput = ""
        chatError = ""
        chatBusy = true
        val reply = makeOfflineIskraReply(message, chatMessages)
        chatMessages = chatMessages + ChatMessage("assistant", reply)
        persistChat()
        chatBusy = false
    }
    fun addReminder(at: LocalDateTime, message: String) {
        val id = (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
        saveAlarm(context, at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(),
            "Эй, это Лисёнок 🦊", message.ifBlank { "Ты просил(а) напомнить. Самое время!" }, id)
        toast = "Записал! Напомню в ${at.toLocalTime()}."
    }
    fun addBreak() {
        val start = timeToday(breakStart)
        val endRaw = try { LocalDate.now().atTime(LocalTime.parse(breakEnd.trim())) } catch (_: Exception) { null }
        if (start == null || endRaw == null) { toast = "Введи время в формате ЧЧ:ММ"; return }
        var end = endRaw
        if (!end.isAfter(start)) end = end.plusDays(1)
        val item = BreakPlan(breakName.ifBlank { "Перерыв" }, start.toLocalTime().toString().take(5), end.toLocalTime().toString().take(5))
        breaks = breaks + item
        persistBreaks()
        val base = start.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val endMillis = end.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val startId = (System.currentTimeMillis() % 100000000).toInt()
        if (base - lead * 60000L > System.currentTimeMillis())
            saveAlarm(context, base - lead * 60000L, "Скоро передышка 🌿", "${item.name} начнётся через ${lead} мин.", startId)
        saveAlarm(context, base, "Перерыв начался ☀️", "Можно отвлечься и немного восстановиться.", startId + 1)
        saveAlarm(context, endMillis, "Перерыв закончился", "Когда будешь готов(а), можно возвращаться.", startId + 2)
        toast = "Перерыв добавлен. Я напомню о начале и конце."
    }

    MaterialTheme(colorScheme = darkColorScheme(
        background = Bg, surface = Surface1, primary = Orange, secondary = Sage,
        onBackground = Cream, onSurface = Cream, onPrimary = Bg
    )) {
        Scaffold(
            containerColor = Bg,
            bottomBar = {
                NavigationBar(containerColor = Surface1, contentColor = Muted) {
                    listOf("Домой", "Искра", "Перерывы", "Записки").forEachIndexed { index, label ->
                        NavigationBarItem(
                            selected = tab == index, onClick = { tab = index },
                            icon = { Icon(when(index) { 0 -> Icons.Default.Lightbulb; 1 -> Icons.Default.Favorite; 2 -> Icons.Default.Schedule; else -> Icons.Default.Check }, null) },
                            label = { Text(label, fontSize = 10.sp) },
                            colors = NavigationBarItemDefaults.colors(selectedIconColor = Orange, selectedTextColor = Peach, indicatorColor = Surface2, unselectedIconColor = Muted, unselectedTextColor = Muted)
                        )
                    }
                }
            },
            snackbarHost = { SnackbarHost(hostState = remember { SnackbarHostState() }) }
        ) { padding ->
            when (tab) {
                0 -> HomeFox(padding, tasks, mood, { mood = it; prefs.edit().putString("mood", it).apply() }, { tab = 1 }, { tab = 3 })
                1 -> ChatFox(padding, chatMessages, chatInput, { chatInput = it }, chatBusy, chatError, { chatError = "" }, ::sendChat, {
                    chatMessages = emptyList(); persistChat(); chatError = "История переписки очищена."
                }, {
                    val transcript = chatMessages.takeLast(30).joinToString("\n") { m ->
                        (if (m.role == "user") "Пользователь" else "Искра") + ": " + m.content
                    }
                    val prepared = "Привет! Продолжи со мной разговор. Я общался(ась) с Искрой — персонажем в моём приложении. Вот последние сообщения:\n\n" +
                        (transcript.ifBlank { "Пока переписки нет. Поздоровайся и предложи поговорить." }) +
                        "\n\nОтвечай естественно и дружелюбно, учитывай контекст. Не притворяйся приложением Искра."
                    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("Сообщение для ChatGPT", prepared))
                    val launch = context.packageManager.getLaunchIntentForPackage("com.openai.chatgpt")
                    try {
                        if (launch != null) context.startActivity(launch)
                        else context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://chatgpt.com/")))
                        Toast.makeText(context, "Сообщение скопировано. Вставь его в ChatGPT.", Toast.LENGTH_LONG).show()
                    } catch (_: Exception) {
                        Toast.makeText(context, "Сообщение скопировано. Открой ChatGPT и вставь его в чат.", Toast.LENGTH_LONG).show()
                    }
                })
                2 -> BreaksFox(padding, breaks, breakName, { breakName = it }, breakStart, { breakStart = it }, breakEnd, { breakEnd = it }, lead, { lead = it; prefs.edit().putInt("lead", it).apply() }, ::addBreak, reminderInput, { reminderInput = it }, reminderTime, { reminderTime = it }, {
                    val at = timeToday(reminderTime)
                    if (at == null) toast = "Введи время как 18:30" else addReminder(at, reminderInput)
                }, { minutes -> addReminder(LocalDateTime.now().plusMinutes(minutes.toLong()), reminderInput) })
                else -> NotesFox(padding, tasks, taskInput, { taskInput = it }, {
                    if (taskInput.isNotBlank()) { tasks = tasks + FoxTask(taskInput.trim()); taskInput = ""; persistTasks() }
                }, { i -> tasks = tasks.mapIndexed { index, task -> if (index == i) task.copy(done = !task.done) else task }; persistTasks() },
                    { i -> tasks = tasks.filterIndexed { index, _ -> index != i }; persistTasks() },
                    ideas, ideaInput, { ideaInput = it }, {
                        if (ideaInput.isNotBlank()) { ideas = listOf(ideaInput.trim()) + ideas; ideaInput = ""; prefs.edit().putString("ideas", JSONArray(ideas).toString()).apply() }
                    }, { i -> ideas = ideas.filterIndexed { index, _ -> index != i }; prefs.edit().putString("ideas", JSONArray(ideas).toString()).apply() })
            }
        }
        if (toast.isNotBlank()) AlertDialog(
            onDismissRequest = { toast = "" }, confirmButton = { TextButton(onClick = { toast = "" }) { Text("Понятно", color = Orange) } },
            text = { Text(toast, color = Cream) }, containerColor = Surface1
        )
    }
}

@Composable
private fun HomeFox(padding: PaddingValues, tasks: List<FoxTask>, mood: String, onMood: (String) -> Unit, onFocus: () -> Unit, onNotes: () -> Unit) {
    val done = tasks.count { it.done }
    LazyColumn(Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(22.dp), verticalArrangement = Arrangement.spacedBy(17.dp)) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("ИСКРА", color = Orange, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 4.sp)
                    Spacer(Modifier.height(6.dp))
                    Text("Твой тихий уголок.", color = Cream, fontSize = 27.sp, fontWeight = FontWeight.Bold)
                    Text("Не нужно справляться со всем сразу.", color = Muted, fontSize = 13.sp)
                }
                FoxBuddy(94)
            }
        }
        item {
            Surface(color = Surface1, shape = RoundedCornerShape(28.dp), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.padding(17.dp), verticalAlignment = Alignment.CenterVertically) {
                    FoxBuddy(68)
                    Spacer(Modifier.width(14.dp))
                    Column {
                        Text("Я — Искра 🦊", color = Peach, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text("Привет! Если хочется поговорить — я здесь. А если нет, можем просто помолчать.", color = Muted, fontSize = 13.sp)
                    }
                }
            }
        }
        item {
            Surface(color = Surface2, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("ТВОЙ РИТМ СЕГОДНЯ", color = Muted, fontSize = 10.sp, letterSpacing = 2.sp)
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text("$done", color = Sage, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                        Text(" / ${tasks.size} дел", color = Muted, modifier = Modifier.padding(start = 7.dp, bottom = 6.dp))
                        Spacer(Modifier.weight(1f))
                        Text("маленькие шаги считаются", color = Peach, fontSize = 10.sp)
                    }
                    LinearProgressIndicator(progress = { if (tasks.isEmpty()) 0f else done.toFloat() / tasks.size }, modifier = Modifier.fillMaxWidth().height(6.dp), color = Sage, trackColor = Surface1)
                }
            }
        }
        item {
            Text("Как ты сейчас?", color = Cream, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("🌞" to "Хорошо", "☁️" to "Так себе", "🌧️" to "Тяжело", "🪫" to "Нет сил").forEach { (emoji, label) ->
                    Surface(color = if (mood == label) Orange.copy(alpha = .18f) else Surface1, shape = RoundedCornerShape(15.dp), modifier = Modifier.weight(1f).clickable { onMood(label) }) {
                        Column(Modifier.padding(vertical = 11.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(emoji, fontSize = 20.sp); Text(label, color = Muted, fontSize = 9.sp)
                        }
                    }
                }
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ActionTile("Поговорить", "Я слушаю", "🦊", Modifier.weight(1f), onFocus)
                ActionTile("Выгрузить мысли", "Записать всё", "✍️", Modifier.weight(1f), onNotes)
            }
        }
    }
}

@Composable
private fun FoxBuddy(size: Int) {
    Canvas(Modifier.size(size.dp)) {
        val s = this.size.minDimension
        val cx = this.size.width / 2f
        val cy = this.size.height / 2f + s * .06f
        val r = s * .36f
        val ear = Path().apply {
            moveTo(cx - r * .78f, cy - r * .38f); lineTo(cx - r * .95f, cy - r * 1.55f); lineTo(cx - r * .12f, cy - r * .88f); close()
            moveTo(cx + r * .78f, cy - r * .38f); lineTo(cx + r * .95f, cy - r * 1.55f); lineTo(cx + r * .12f, cy - r * .88f); close()
        }
        drawPath(ear, Orange)
        drawCircle(Orange, r, Offset(cx, cy))
        drawCircle(Peach, r * .68f, Offset(cx, cy + r * .35f))
        drawCircle(Bg, r * .085f, Offset(cx - r * .35f, cy - r * .05f))
        drawCircle(Bg, r * .085f, Offset(cx + r * .35f, cy - r * .05f))
        drawCircle(Color.White, r * .025f, Offset(cx - r * .37f, cy - r * .08f))
        drawCircle(Color.White, r * .025f, Offset(cx + r * .33f, cy - r * .08f))
        val nose = Path().apply { moveTo(cx, cy + r * .22f); lineTo(cx - r * .12f, cy + r * .12f); lineTo(cx + r * .12f, cy + r * .12f); close() }
        drawPath(nose, Bg)
        drawArc(Bg, 15f, 150f, false, Offset(cx - r * .16f, cy + r * .23f), Size(r * .32f, r * .2f), style = Stroke(width = s * .018f))
        drawCircle(Peach.copy(alpha = .65f), r * .12f, Offset(cx - r * .52f, cy + r * .27f))
        drawCircle(Peach.copy(alpha = .65f), r * .12f, Offset(cx + r * .52f, cy + r * .27f))
    }
}

@Composable
private fun FocusFox(padding: PaddingValues, minutes: Int, onMinutes: (Int) -> Unit, end: Long, now: Long, onStart: () -> Unit, onStop: () -> Unit, nextTask: String) {
    val active = end > now
    val remaining = if (active) ((end - now + 999) / 1000).toInt() else 0
    Column(Modifier.fillMaxSize().padding(padding).padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(17.dp)) {
        Text("МЯГКИЙ ФОКУС", color = Orange, fontSize = 11.sp, letterSpacing = 3.sp, fontWeight = FontWeight.Bold)
        Text(if (active) "Ты уже в процессе." else "Один шаг за раз.", color = Cream, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        FoxBuddy(112)
        Surface(color = Surface1, shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth()) {
            Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(if (active) "ОСТАЛОСЬ" else "ЧТО БУДЕМ ДЕЛАТЬ?", color = Muted, fontSize = 10.sp, letterSpacing = 2.sp)
                if (active) Text(String.format("%02d:%02d", remaining / 60, remaining % 60), color = Peach, fontSize = 48.sp, fontWeight = FontWeight.Bold)
                else {
                    Text(nextTask, color = Cream, fontSize = 16.sp)
                    Spacer(Modifier.height(15.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(5, 10, 15, 25).forEach { m ->
                            FilterChip(selected = minutes == m, onClick = { onMinutes(m) }, label = { Text("$m мин") }, colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Orange, selectedLabelColor = Bg))
                        }
                    }
                }
                Spacer(Modifier.height(14.dp))
                Button(onClick = if (active) onStop else onStart, colors = ButtonDefaults.buttonColors(containerColor = if (active) Surface2 else Orange, contentColor = if (active) Cream else Bg), modifier = Modifier.fillMaxWidth()) {
                    Text(if (active) "Остановить без штрафа" else "Начать спринт")
                }
            }
        }
        Text("Можно отвлечься, передумать или остановиться. Здесь нет штрафов и серий, которые нужно беречь.", color = Muted, fontSize = 12.sp)
    }
}

@Composable
private fun BreaksFox(padding: PaddingValues, breaks: List<BreakPlan>, name: String, onName: (String) -> Unit, start: String, onStartTime: (String) -> Unit, end: String, onEndTime: (String) -> Unit, lead: Int, onLead: (Int) -> Unit, onAddBreak: () -> Unit, reminder: String, onReminder: (String) -> Unit, reminderTime: String, onReminderTime: (String) -> Unit, onAddReminder: () -> Unit, onQuick: (Int) -> Unit) {
    LazyColumn(Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text("ПЕРЕДЫШКИ И НАПОМИНАНИЯ", color = Orange, fontSize = 10.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Bold)
            Text("Я помогу не забыть.", color = Cream, fontSize = 26.sp, fontWeight = FontWeight.Bold)
            Text("Мягкие сигналы, чтобы вовремя переключиться и вернуться.", color = Muted, fontSize = 13.sp)
        }
        item {
            FormCard("Запланировать перерыв", "Лисёнок напомнит перед началом, в начале и в конце.") {
                OutlinedTextField(value = name, onValueChange = onName, label = { Text("Название") }, modifier = Modifier.fillMaxWidth(), colors = foxFieldColors())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = start, onValueChange = onStartTime, label = { Text("Начало") }, placeholder = { Text("13:00") }, modifier = Modifier.weight(1f), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii), colors = foxFieldColors())
                    OutlinedTextField(value = end, onValueChange = onEndTime, label = { Text("Конец") }, placeholder = { Text("13:15") }, modifier = Modifier.weight(1f), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii), colors = foxFieldColors())
                }
                Text("Предупредить заранее", color = Muted, fontSize = 12.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(0, 2, 5, 10).forEach { m -> FilterChip(selected = lead == m, onClick = { onLead(m) }, label = { Text(if (m == 0) "Без" else "$m мин") }, colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Orange, selectedLabelColor = Bg)) }
                }
                Button(onClick = onAddBreak, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Orange, contentColor = Bg)) { Icon(Icons.Default.Add, null); Spacer(Modifier.width(6.dp)); Text("Добавить перерыв") }
            }
        }
        item {
            FormCard("Напомнить о чём-то", "Можно поставить напоминание на время или через несколько минут.") {
                OutlinedTextField(value = reminder, onValueChange = onReminder, label = { Text("Что напомнить?") }, modifier = Modifier.fillMaxWidth(), colors = foxFieldColors())
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = reminderTime, onValueChange = onReminderTime, label = { Text("Время ЧЧ:ММ") }, modifier = Modifier.weight(1f), colors = foxFieldColors())
                    Button(onClick = onAddReminder, colors = ButtonDefaults.buttonColors(containerColor = Sage, contentColor = Bg)) { Text("Поставить") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    listOf(5, 10, 15, 30, 60).forEach { m -> SuggestionChip(onClick = { onQuick(m) }, label = { Text("+$m мин") }, colors = SuggestionChipDefaults.suggestionChipColors(labelColor = Peach)) }
                }
            }
        }
        item { Text("ТВОИ ПЕРЕРЫВЫ", color = Muted, fontSize = 10.sp, letterSpacing = 2.sp) }
        if (breaks.isEmpty()) item { Text("Пока ничего не запланировано. Можно добавить обед или короткую передышку выше.", color = Muted, fontSize = 13.sp) }
        itemsIndexed(breaks) { _, item ->
            Surface(color = Surface1, shape = RoundedCornerShape(17.dp), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Schedule, null, tint = Orange)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(item.name, color = Cream, fontWeight = FontWeight.SemiBold)
                        Text("${item.start} — ${item.end}", color = Muted, fontSize = 12.sp)
                    }
                }
            }
        }
        item { Text("Если уведомления запрещены в настройках Android, напоминания могут не появляться. Разреши уведомления для приложения.", color = Muted, fontSize = 11.sp) }
    }
}


@Composable
private fun ChatFox(
    padding: PaddingValues, messages: List<ChatMessage>,
    input: String, onInput: (String) -> Unit,
    busy: Boolean, error: String, onClearError: () -> Unit,
    onSend: () -> Unit, onClearHistory: () -> Unit, onOpenChatGPT: () -> Unit
) {
    Column(Modifier.fillMaxSize().padding(padding)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            FoxBuddy(48)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("Поговорим?", color = Cream, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                Text("Локально · ответы без интернета", color = Sage, fontSize = 11.sp)
            }
        }
        OutlinedButton(
            onClick = onOpenChatGPT,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = Peach)
        ) {
            Text("Продолжить разговор в ChatGPT ↗", fontSize = 13.sp)
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (messages.isEmpty()) item {
                Surface(color = Surface1, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        FoxBuddy(82)
                        Text("Привет! Я Искра 🦊", color = Peach, fontWeight = FontWeight.Bold, fontSize = 19.sp)
                        Text("Я пока учусь разговаривать и отвечаю офлайн — без сервера и интернета. Можем поболтать, выбрать настроение, сыграть в словесную игру или придумать что-нибудь интересное.", color = Muted, fontSize = 14.sp)
                        Text("Напиши мне что-нибудь :)", color = Cream, fontSize = 13.sp)
                    }
                }
            }
            itemsIndexed(messages) { _, message ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (message.role == "user") Arrangement.End else Arrangement.Start) {
                    Surface(color = if (message.role == "user") Surface2 else Surface1, shape = RoundedCornerShape(18.dp), modifier = Modifier.widthIn(max = 310.dp)) {
                        Column(Modifier.padding(horizontal = 14.dp, vertical = 11.dp)) {
                            if (message.role != "user") Text("ИСКРА 🦊", color = Orange, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
                            Text(message.content, color = Cream, fontSize = 14.sp)
                        }
                    }
                }
            }
            if (busy) item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(17.dp), color = Orange, strokeWidth = 2.dp)
                    Spacer(Modifier.width(9.dp))
                    Text("Искра думает…", color = Muted, fontSize = 12.sp)
                }
            }
        }
        if (error.isNotBlank()) Text(error, color = Peach, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp).clickable { onClearError() })
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.Bottom) {
            OutlinedTextField(value = input, onValueChange = onInput, placeholder = { Text("Напиши Искре…") }, modifier = Modifier.weight(1f), maxLines = 5, colors = foxFieldColors())
            Spacer(Modifier.width(8.dp))
            IconButton(onClick = onSend, enabled = input.isNotBlank() && !busy, modifier = Modifier.size(52.dp).background(Orange, CircleShape)) {
                Icon(Icons.Default.Send, "Отправить", tint = Bg)
            }
        }
        Row(Modifier.fillMaxWidth().padding(bottom = 5.dp), horizontalArrangement = Arrangement.Center) {
            TextButton(onClick = onClearHistory) { Text("Очистить историю", color = Muted, fontSize = 11.sp) }
        }
    }
}

private fun makeOfflineIskraReply(message: String, history: List<ChatMessage>): String {
    val text = message.lowercase().trim()
    val previousUser = history.dropLast(1).lastOrNull { it.role == "user" }?.content
    return when {
        listOf("привет", "хай", "здравствуй", "доброе утро", "добрый вечер").any { text.startsWith(it) } ->
            listOf("Привет-привет! 🦊 Что сегодня интересного происходит?", "О, ты заглянул! Как настроение?", "Привет! Я как раз собиралась придумать что-нибудь любопытное. Как ты?").random()
        listOf("грустно", "плохо", "тяжело", "обидно", "одиноко", "устал", "устала", "не очень").any { text.contains(it) } ->
            "Ох, звучит непросто. Не буду торопить тебя с советами. Хочешь рассказать, что случилось, или лучше отвлечёмся на что-нибудь лёгкое?"
        listOf("рад", "рада", "счастлив", "счастлива", "получилось", "ура", "классно", "круто").any { text.contains(it) } ->
            "Урааа! ✨ Расскажи подробности — хочу понять, что именно сделало этот момент таким классным!"
        listOf("спасибо", "благодарю").any { text.contains(it) } ->
            "Всегда пожалуйста! 🦊 Мне нравится быть полезной. Есть ещё что-нибудь, что хочется обсудить?"
        listOf("кто ты", "ты кто", "расскажи о себе").any { text.contains(it) } ->
            "Я Искра — маленькая любопытная лисичка-компаньон. Пока я работаю офлайн, поэтому не знаю всего на свете, но могу поддержать беседу, предложить игру или помочь разложить мысли по полочкам."
        listOf("шутк", "смешн", "анекдот").any { text.contains(it) } ->
            "Почему лисы не спорят с будильником? Потому что знают: рано или поздно он всё равно заорёт. 🦊 Хочешь ещё одну?"
        listOf("загадк", "игра", "поигра").any { text.contains(it) } ->
            "Мини-загадка! Что становится мокрее, пока сушит? Напиши свой вариант — проверим! 🌟"
        text.contains("скучно") ->
            "Давай устроим маленький выбор без последствий: придумать странний мир, сыграть в загадки или сочинить историю по трём случайным словам?"
        text.endsWith("?") ->
            "Хороший вопрос! Я сейчас офлайн и могу ошибаться, поэтому не буду притворяться всезнайкой. Могу вместе с тобой поразмышлять. Что в этом вопросе для тебя самое интересное?"
        text.length < 18 ->
            "Я тебя услышала. Расскажешь чуть подробнее? Мне хочется правильно понять, а не додумывать за тебя. 🦊"
        else ->
            "Хм, я об этом задумалась. Пока мой офлайн-мозг умеет отвечать по простым темам, но я могу поддержать разговор. " +
                if (previousUser != null) "Ты до этого говорил(а): «${previousUser.take(70)}». Это связано с тем, что ты написал(а) сейчас?" else "Что в этой мысли для тебя самое важное?"
    }
}

private fun loadChatMessages(prefs: android.content.SharedPreferences): List<ChatMessage> = try {
    val arr = JSONArray(prefs.getString("chatMessages", "[]"))
    (0 until arr.length()).mapNotNull { i ->
        arr.optJSONObject(i)?.let { ChatMessage(it.optString("role"), it.optString("content")) }
    }.filter { it.role in listOf("user", "assistant") && it.content.isNotBlank() }
} catch (_: Exception) { emptyList() }

@Composable
private fun NotesFox(padding: PaddingValues, tasks: List<FoxTask>, taskInput: String, onTaskInput: (String) -> Unit, onAddTask: () -> Unit, onToggle: (Int) -> Unit, onDeleteTask: (Int) -> Unit, ideas: List<String>, ideaInput: String, onIdeaInput: (String) -> Unit, onAddIdea: () -> Unit, onDeleteIdea: (Int) -> Unit) {
    LazyColumn(Modifier.fillMaxSize().padding(padding), contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Text("МЫСЛИ И ДЕЛА", color = Orange, fontSize = 10.sp, letterSpacing = 2.sp, fontWeight = FontWeight.Bold)
            Text("Выгрузи из головы.", color = Cream, fontSize = 26.sp, fontWeight = FontWeight.Bold)
            Text("Не нужно держать всё в памяти. Запиши — и отпусти.", color = Muted, fontSize = 13.sp)
        }
        item {
            FormCard("Следующий маленький шаг", "Не огромный список. Просто то, что можно сделать дальше.") {
                OutlinedTextField(value = taskInput, onValueChange = onTaskInput, placeholder = { Text("Например: открыть документ") }, modifier = Modifier.fillMaxWidth(), colors = foxFieldColors())
                Button(onClick = onAddTask, enabled = taskInput.isNotBlank(), modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Orange, contentColor = Bg)) { Text("Добавить дело") }
            }
        }
        itemsIndexed(tasks) { index, task ->
            Surface(color = Surface1, shape = RoundedCornerShape(15.dp), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.padding(horizontal = 10.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = task.done, onCheckedChange = { onToggle(index) }, colors = CheckboxDefaults.colors(checkedColor = Sage))
                    Text(task.title, color = if (task.done) Muted else Cream, modifier = Modifier.weight(1f), fontSize = 13.sp)
                    IconButton(onClick = { onDeleteTask(index) }) { Icon(Icons.Default.Close, "Удалить", tint = Muted) }
                }
            }
        }
        item {
            FormCard("Ловушка для идей", "Любая внезапная мысль может подождать здесь.") {
                OutlinedTextField(value = ideaInput, onValueChange = onIdeaInput, placeholder = { Text("Идея, заметка, внезапное «а что если…»") }, modifier = Modifier.fillMaxWidth(), colors = foxFieldColors())
                Button(onClick = onAddIdea, enabled = ideaInput.isNotBlank(), modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Surface2, contentColor = Peach)) { Icon(Icons.Default.Add, null); Text("Сохранить идею") }
            }
        }
        itemsIndexed(ideas) { index, idea ->
            Surface(color = Surface1, shape = RoundedCornerShape(15.dp), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Lightbulb, null, tint = Orange)
                    Spacer(Modifier.width(10.dp))
                    Text(idea, color = Cream, modifier = Modifier.weight(1f), fontSize = 13.sp)
                    IconButton(onClick = { onDeleteIdea(index) }) { Icon(Icons.Default.Close, "Удалить", tint = Muted) }
                }
            }
        }
    }
}

@Composable
private fun FormCard(title: String, subtitle: String, content: @Composable ColumnScope.() -> Unit) {
    Surface(color = Surface1, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = Cream, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            Text(subtitle, color = Muted, fontSize = 12.sp)
            content()
        }
    }
}

@Composable
private fun ActionTile(title: String, sub: String, emoji: String, modifier: Modifier, onClick: () -> Unit) {
    Surface(color = Surface1, shape = RoundedCornerShape(18.dp), modifier = modifier.clickable(onClick = onClick)) {
        Column(Modifier.padding(14.dp)) {
            Text(emoji, fontSize = 23.sp)
            Spacer(Modifier.height(8.dp))
            Text(title, color = Cream, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            Text(sub, color = Muted, fontSize = 11.sp)
        }
    }
}

@Composable
private fun foxFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = Orange, unfocusedBorderColor = Surface2,
    focusedTextColor = Cream, unfocusedTextColor = Cream,
    cursorColor = Orange, focusedLabelColor = Orange
)

private fun loadTasks(prefs: android.content.SharedPreferences): List<FoxTask> = try {
    val arr = JSONArray(prefs.getString("tasks", "[]"))
    (0 until arr.length()).map { i -> arr.getJSONObject(i).let { FoxTask(it.optString("title"), it.optBoolean("done")) } }
} catch (_: Exception) { emptyList() }

private fun loadStrings(prefs: android.content.SharedPreferences, key: String): List<String> = try {
    val arr = JSONArray(prefs.getString(key, "[]"))
    (0 until arr.length()).map { arr.getString(it) }
} catch (_: Exception) { emptyList() }

private fun loadBreaks(prefs: android.content.SharedPreferences): List<BreakPlan> = try {
    val arr = JSONArray(prefs.getString("breaks", "[]"))
    (0 until arr.length()).map { i -> arr.getJSONObject(i).let { BreakPlan(it.optString("name"), it.optString("start"), it.optString("end")) } }
} catch (_: Exception) { emptyList() }
