package com.fireon.lumi

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Mood
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import android.content.Context
import org.json.JSONArray

private val Night = Color(0xFF101018)
private val Panel = Color(0xFF1B1B28)
private val Panel2 = Color(0xFF242438)
private val Violet = Color(0xFF9B8CFF)
private val Mint = Color(0xFF8EE6C3)
private val Muted = Color(0xFFA5A4B8)
private val Ink = Color(0xFFF4F1FF)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LumiApp(getSharedPreferences("lumi", Context.MODE_PRIVATE)) }
    }
}

private data class LumiTask(val title: String, val done: Boolean = false)

@Composable
private fun LumiApp(prefs: android.content.SharedPreferences) {
    var tab by remember { mutableStateOf(0) }
    var tasks by remember {
        mutableStateOf(loadTasks(prefs))
    }
    var ideas by remember {
        mutableStateOf(loadIdeas(prefs))
    }
    var mood by remember { mutableStateOf(prefs.getString("mood", "") ?: "") }
    var taskInput by remember { mutableStateOf("") }
    var ideaInput by remember { mutableStateOf("") }
    var win by remember { mutableStateOf(prefs.getString("win", "") ?: "") }
    var winInput by remember { mutableStateOf("") }

    fun saveTasks() {
        val arr = JSONArray()
        tasks.forEach { arr.put(org.json.JSONObject().put("title", it.title).put("done", it.done)) }
        prefs.edit().putString("tasks", arr.toString()).apply()
    }
    fun saveIdeas() {
        val arr = JSONArray()
        ideas.forEach { arr.put(it) }
        prefs.edit().putString("ideas", arr.toString()).apply()
    }

    MaterialTheme(
        colorScheme = darkColorScheme(
            background = Night, surface = Panel, primary = Violet,
            secondary = Mint, onBackground = Ink, onSurface = Ink,
            onPrimary = Night
        )
    ) {
        Scaffold(
            containerColor = Night,
            bottomBar = {
                NavigationBar(containerColor = Panel) {
                    NavigationBarItem(selected = tab == 0, onClick = { tab = 0 },
                        icon = { Icon(Icons.Default.Mood, null) }, label = { Text("Главная") })
                    NavigationBarItem(selected = tab == 1, onClick = { tab = 1 },
                        icon = { Icon(Icons.Default.Check, null) }, label = { Text("Дела") })
                    NavigationBarItem(selected = tab == 2, onClick = { tab = 2 },
                        icon = { Icon(Icons.Default.Lightbulb, null) }, label = { Text("Идеи") })
                }
            }
        ) { padding ->
            when (tab) {
                0 -> HomeScreen(
                    padding, tasks, mood, win, winInput,
                    onMood = { mood = it; prefs.edit().putString("mood", it).apply() },
                    onWinInput = { winInput = it },
                    onSaveWin = { if (winInput.isNotBlank()) { win = winInput.trim(); prefs.edit().putString("win", win).apply(); winInput = "" } },
                    onGoTasks = { tab = 1 }
                )
                1 -> TasksScreen(padding, tasks, taskInput, { taskInput = it }, {
                    if (taskInput.isNotBlank()) { tasks = tasks + LumiTask(taskInput.trim()); taskInput = ""; saveTasks() }
                }, { index ->
                    tasks = tasks.mapIndexed { i, t -> if (i == index) t.copy(done = !t.done) else t }
                    saveTasks()
                }, { index -> tasks = tasks.filterIndexed { i, _ -> i != index }; saveTasks() })
                else -> IdeasScreen(padding, ideas, ideaInput, { ideaInput = it }, {
                    if (ideaInput.isNotBlank()) { ideas = listOf(ideaInput.trim()) + ideas; ideaInput = ""; saveIdeas() }
                }, { index -> ideas = ideas.filterIndexed { i, _ -> i != index }; saveIdeas() })
            }
        }
    }
}

@Composable
private fun HomeScreen(
    padding: PaddingValues, tasks: List<LumiTask>, mood: String, win: String, winInput: String,
    onMood: (String) -> Unit, onWinInput: (String) -> Unit, onSaveWin: () -> Unit, onGoTasks: () -> Unit
) {
    val completed = tasks.count { it.done }
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(padding),
        contentPadding = PaddingValues(start = 22.dp, end = 22.dp, top = 28.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        item {
            Text("L U M I", color = Violet, fontSize = 13.sp, fontWeight = FontWeight.Bold, letterSpacing = 4.sp)
            Spacer(Modifier.height(12.dp))
            Text("Привет! ✦", color = Ink, fontSize = 32.sp, fontWeight = FontWeight.Bold)
            Text("Не обязательно успеть всё. Достаточно одного маленького шага.", color = Muted, fontSize = 14.sp)
        }
        item {
            Surface(color = Panel, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("ТВОЙ ДЕНЬ", color = Muted, fontSize = 11.sp, letterSpacing = 2.sp)
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text("$completed", color = Mint, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                        Text(" / ${tasks.size} дел выполнено", color = Muted, modifier = Modifier.padding(start = 8.dp, bottom = 6.dp))
                        Spacer(Modifier.weight(1f))
                        Text("✦", color = Violet, fontSize = 25.sp)
                    }
                    LinearProgressIndicator(
                        progress = { if (tasks.isEmpty()) 0f else completed.toFloat() / tasks.size },
                        modifier = Modifier.fillMaxWidth().height(7.dp),
                        color = Mint, trackColor = Panel2
                    )
                    Text("Даже маленький прогресс — это прогресс.", color = Muted, fontSize = 12.sp)
                }
            }
        }
        item {
            SectionTitle("Как ты сегодня?")
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("😊" to "Хорошо", "😐" to "Нормально", "😴" to "Устал", "🌧️" to "Тяжело").forEach { (emoji, label) ->
                    val selected = mood == label
                    Surface(
                        color = if (selected) Violet.copy(alpha = .22f) else Panel,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.weight(1f).clickable { onMood(label) }
                    ) {
                        Column(Modifier.padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(emoji, fontSize = 21.sp)
                            Text(label, color = if (selected) Ink else Muted, fontSize = 10.sp)
                        }
                    }
                }
            }
        }
        item {
            SectionTitle("Маленькая победа дня")
            Surface(color = Panel, shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(if (win.isBlank()) "Что хорошего у тебя сегодня получилось?" else "Сегодня получилось:", color = Muted, fontSize = 13.sp)
                    if (win.isNotBlank()) Text(win, color = Mint, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(
                        value = winInput, onValueChange = onWinInput,
                        placeholder = { Text("Даже что-то совсем небольшое…", color = Muted) },
                        modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp),
                        colors = fieldColors()
                    )
                    Button(onClick = onSaveWin, enabled = winInput.isNotBlank(), colors = ButtonDefaults.buttonColors(containerColor = Violet), modifier = Modifier.align(Alignment.End)) {
                        Text("Сохранить")
                    }
                }
            }
        }
        item {
            Surface(color = Panel, shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth().clickable { onGoTasks() }) {
                Row(Modifier.padding(18.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Твои дела", color = Ink, fontWeight = FontWeight.SemiBold)
                        Text("Без гонки и чувства вины", color = Muted, fontSize = 12.sp)
                    }
                    Text("Открыть  →", color = Violet, fontSize = 13.sp)
                }
            }
        }
    }
}

@Composable
private fun TasksScreen(
    padding: PaddingValues, tasks: List<LumiTask>, input: String, onInput: (String) -> Unit,
    onAdd: () -> Unit, onToggle: (Int) -> Unit, onDelete: (Int) -> Unit
) {
    Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 22.dp).padding(top = 28.dp)) {
        Text("Твои дела", color = Ink, fontSize = 29.sp, fontWeight = FontWeight.Bold)
        Text("Выбирай главное. Остальное подождёт.", color = Muted, fontSize = 13.sp)
        Spacer(Modifier.height(18.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(value = input, onValueChange = onInput, placeholder = { Text("Добавить дело…", color = Muted) }, modifier = Modifier.weight(1f), shape = RoundedCornerShape(16.dp), colors = fieldColors(), singleLine = true)
            Spacer(Modifier.width(8.dp))
            FilledIconButton(onClick = onAdd, enabled = input.isNotBlank(), colors = IconButtonDefaults.filledIconButtonColors(containerColor = Violet)) { Icon(Icons.Default.Add, "Добавить", tint = Night) }
        }
        Spacer(Modifier.height(18.dp))
        if (tasks.isEmpty()) {
            EmptyState("Пока здесь тихо", "Добавь одно небольшое дело — или оставь день свободным.")
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(9.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                itemsIndexed(tasks) { index, task ->
                    Surface(color = Panel, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.padding(horizontal = 14.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(checked = task.done, onCheckedChange = { onToggle(index) }, colors = CheckboxDefaults.colors(checkedColor = Mint, uncheckedColor = Muted))
                            Text(task.title, color = if (task.done) Muted else Ink, modifier = Modifier.weight(1f), fontSize = 14.sp)
                            IconButton(onClick = { onDelete(index) }) { Icon(Icons.Default.Close, "Удалить", tint = Muted) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun IdeasScreen(
    padding: PaddingValues, ideas: List<String>, input: String, onInput: (String) -> Unit,
    onAdd: () -> Unit, onDelete: (Int) -> Unit
) {
    Column(Modifier.fillMaxSize().padding(padding).padding(horizontal = 22.dp).padding(top = 28.dp)) {
        Text("Коробка идей", color = Ink, fontSize = 29.sp, fontWeight = FontWeight.Bold)
        Text("Записывай всё, что не хочется потерять.", color = Muted, fontSize = 13.sp)
        Spacer(Modifier.height(18.dp))
        OutlinedTextField(value = input, onValueChange = onInput, placeholder = { Text("Внезапная идея…", color = Muted) }, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), colors = fieldColors())
        Spacer(Modifier.height(8.dp))
        Button(onClick = onAdd, enabled = input.isNotBlank(), colors = ButtonDefaults.buttonColors(containerColor = Violet), modifier = Modifier.align(Alignment.End)) {
            Icon(Icons.Default.Add, null); Spacer(Modifier.width(6.dp)); Text("Сохранить идею")
        }
        Spacer(Modifier.height(12.dp))
        if (ideas.isEmpty()) EmptyState("Пока ни одной идеи", "Это место для будущих проектов, внезапных мыслей и маленьких мечтаний.")
        else LazyColumn(verticalArrangement = Arrangement.spacedBy(9.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
            itemsIndexed(ideas) { index, idea ->
                Surface(color = Panel, shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Star, null, tint = Violet)
                        Spacer(Modifier.width(10.dp))
                        Text(idea, color = Ink, modifier = Modifier.weight(1f), fontSize = 14.sp)
                        IconButton(onClick = { onDelete(index) }) { Icon(Icons.Default.Close, "Удалить", tint = Muted) }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text, color = Ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
}

@Composable
private fun EmptyState(title: String, subtitle: String) {
    Column(Modifier.fillMaxWidth().padding(top = 34.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text("✦", color = Violet, fontSize = 32.sp)
        Spacer(Modifier.height(8.dp))
        Text(title, color = Ink, fontWeight = FontWeight.SemiBold)
        Text(subtitle, color = Muted, fontSize = 12.sp)
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = Violet, unfocusedBorderColor = Panel2,
    focusedTextColor = Ink, unfocusedTextColor = Ink,
    cursorColor = Violet, focusedLabelColor = Violet
)

private fun loadTasks(prefs: android.content.SharedPreferences): List<LumiTask> = try {
    val arr = JSONArray(prefs.getString("tasks", "[]"))
    (0 until arr.length()).map { i ->
        val item = arr.getJSONObject(i)
        LumiTask(item.optString("title"), item.optBoolean("done"))
    }
} catch (_: Exception) { emptyList() }

private fun loadIdeas(prefs: android.content.SharedPreferences): List<String> = try {
    val arr = JSONArray(prefs.getString("ideas", "[]"))
    (0 until arr.length()).map { arr.getString(it) }
} catch (_: Exception) { emptyList() }
