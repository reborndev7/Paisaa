package com.paisaa.tracker.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.Platform
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.monthKeyNow
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.preparePost
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.client.statement.bodyAsText
import io.ktor.utils.io.readUTF8Line
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private data class Msg(val fromUser: Boolean, val text: String, val meme: Meme? = null)

/** Hide reasoning: drop complete <think>…</think> blocks and anything after an unclosed <think>. */
internal fun stripThink(s: String): String {
    val r = s.replace(Regex("<think>[\\s\\S]*?</think>"), "")
    val open = r.indexOf("<think>")
    return (if (open >= 0) r.substring(0, open) else r).trim()
}

// Opening line, one picked at random each time the chat opens.
private val GREETINGS = listOf(
    "Ask me where your money went. Spoiler: you were there.",
    "I've seen your transactions. We need to talk. You go first.",
    "Bhai, your bank balance called. It wants answers. Ask away.",
    "Ask me anything about your money. I'll be honest. Brutally honest.",
    "Your salary came in and left like a guest who didn't like the food. Want to know where it went?",
    "I read your ledger so your CA doesn't have to cry. What's the question?",
    "Kharcha ho gaya, ab hisaab bhi ho jaaye? Ask me anything.",
    "Every rupee leaves a trail. I follow it. Where do we start?",
    "Your cards have been busy. Want the highlights or the full horror?",
    "Real numbers, no judgement. Okay, a little judgement. Ask away.",
    "I've got your spends, your SIPs and your excuses. Ask me anything.",
    "Month-end crisis or mid-month crisis? Either way, I've got the numbers.",
)
// Shown while the answer loads: starts on a random line, moves to the next every 2.5s.
private val LOADING_LINES = listOf(
    "digging through your money…",
    "asking your cards what happened…",
    "reconciling your excuses…",
    "auditing the damage…",
    "counting the chai-sutta budget…",
    "calculating regret, please wait…",
)

private val SUGGESTIONS = listOf("Where did my money go this month?", "Am I saving enough?", "Biggest spends last week?", "How are my investments doing?")

/** "paisaa bolega" — the MemeBotWidget chat, streaming from /api/ai/chat (SSE) with the user's real data as context. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun ChatScreen(contentPadding: PaddingValues) {
    val messages = remember { mutableStateListOf(Msg(false, GREETINGS.random())) }
    var input by remember { mutableStateOf("") }
    var job by remember { mutableStateOf<Job?>(null) }
    val session = remember { "app-" + Platform.secureRandomBytes(8).joinToString("") { (it.toInt() and 0xFF).toString(16).padStart(2, '0') } }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    // Personal opening line from the user's data; keep the canned one if it isn't back in ~4.5s,
    // hide amounts is on, or the user already asked something.
    LaunchedEffect(Unit) {
        if (com.paisaa.tracker.data.Privacy.hidden) return@LaunchedEffect
        val line = withTimeoutOrNull(4_500) {
            runCatching {
                Api.client.preparePost("${Api.BASE}/ai/greeting") {
                    Api.token?.let { bearerAuth(it) }
                    contentType(ContentType.Application.Json)
                    setBody(JsonObject(mapOf("private" to JsonPrimitive(false))))
                }.execute { resp -> if (resp.status.isSuccess()) Api.json.parseToJsonElement(resp.bodyAsText()).jsonObject["line"]?.jsonPrimitive?.contentOrNull else null }
            }.getOrNull()
        }
        if (!line.isNullOrBlank() && messages.size == 1) messages[0] = Msg(false, line)
    }
    LaunchedEffect(messages.size, messages.lastOrNull()?.text?.length) { if (messages.isNotEmpty()) list.animateScrollToItem(messages.size - 1) }

    fun send(text: String) {
        val q = text.trim(); if (q.isEmpty() || job != null) return
        messages += Msg(true, q); input = ""
        messages += Msg(false, "…")
        val idx = messages.size - 1
        job = scope.launch {
            var raw = ""
            try {
                Api.client.preparePost("${Api.BASE}/ai/chat") {
                    Api.token?.let { bearerAuth(it) }
                    contentType(ContentType.Application.Json)
                    setBody(JsonObject(mapOf("message" to JsonPrimitive(q), "session_id" to JsonPrimitive(session), "month_key" to JsonPrimitive(monthKeyNow()), "private" to JsonPrimitive(com.paisaa.tracker.data.Privacy.hidden))))
                }.execute { resp ->
                    if (!resp.status.isSuccess()) {
                        // Show the server's reason (daily AI limit, rate limit) when it sends one.
                        val reason = runCatching { Api.json.parseToJsonElement(resp.bodyAsText()).jsonObject["error"]?.jsonPrimitive?.contentOrNull }.getOrNull()
                        messages[idx] = Msg(false, reason ?: "Couldn't reach the AI right now (HTTP ${resp.status.value}).")
                        return@execute
                    }
                    val ch = resp.bodyAsChannel()
                    while (true) {
                        val line = ch.readUTF8Line() ?: break
                        if (!line.startsWith("data:")) continue
                        val payload = line.removePrefix("data:").trim()
                        if (payload == "[DONE]") break
                        val piece = runCatching { Api.json.parseToJsonElement(payload).jsonObject["content"]?.jsonPrimitive?.contentOrNull }.getOrNull() ?: continue
                        raw += piece
                        stripThink(raw).takeIf { it.isNotEmpty() }?.let { messages[idx] = Msg(false, it) }
                    }
                }
                if (stripThink(raw).isEmpty() && messages[idx].text == "…") messages[idx] = Msg(false, "(No response — is the AI service running?)")
            } catch (e: Exception) {
                if (messages[idx].text == "…") messages[idx] = Msg(false, "Could not reach the AI right now.")
            } finally { job = null }
            // Meme under the answer, like the website. Only for real answers, not error notes.
            val answer = stripThink(raw)
            if (answer.isNotEmpty()) runCatching { buildMeme(q, answer) }.getOrNull()?.let { m -> if (idx < messages.size) messages[idx] = messages[idx].copy(meme = m) }
        }
    }

    // The input row already sits above the bottom nav (contentPadding). Consume that first so the
    // keyboard adds only what it covers beyond it; stacking both left a big gap and a squeezed list.
    Column(Modifier.fillMaxSize().consumeWindowInsets(contentPadding).imePadding()) {
        Box(Modifier.padding(horizontal = Dim.gutter)) { ScreenTitle("Paisaa bolega") }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(horizontal = Dim.gutter, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            itemsIndexed(messages) { _, m ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (m.fromUser) Arrangement.End else Arrangement.Start, verticalAlignment = Alignment.Bottom) {
                    if (!m.fromUser) { Mascot(34.dp); Spacer(Modifier.width(6.dp)) }
                    val shape = RoundedCornerShape(20.dp, 20.dp, if (m.fromUser) 6.dp else 20.dp, if (m.fromUser) 20.dp else 6.dp)
                    Box(Modifier.widthIn(max = 300.dp).glass(shape, tint = if (m.fromUser) p.accent else null, elevation = 4.dp).padding(horizontal = 14.dp, vertical = 11.dp)) {
                        if (m.text == "…") TypingDots()
                        else Text(if (m.fromUser) AnnotatedString(m.text) else markdown(m.text.replace(EMOJI, "").replace(Regex("  +"), " ")), color = if (m.fromUser) p.accentDeep else p.text,
                            fontSize = 14.5.sp, lineHeight = 21.sp, fontFamily = fonts.body)
                    }
                }
                m.meme?.let { MemeImage(it) }
            }
            if (messages.size == 1) item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp, start = 40.dp)) {
                    SUGGESTIONS.forEach { s -> GlassChip(s, onClick = { send(s) }) }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = Dim.gutter, end = Dim.gutter, top = 6.dp, bottom = contentPadding.calculateBottomPadding() - 8.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).height(Dim.control + 4.dp).glass(RoundedCornerShape(Dim.radiusSm), elevation = 6.dp).padding(horizontal = 18.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    if (input.isEmpty()) FitText("Ask about your money", bodyStyle().copy(color = p.text3))
                    BasicTextField(input, { input = it }, singleLine = true, textStyle = bodyStyle(), cursorBrush = SolidColor(p.accent), modifier = Modifier.fillMaxWidth())
                }
            }
            Spacer(Modifier.width(10.dp))
            Box(Modifier.size(Dim.control + 4.dp).glass(CircleShape, tint = p.accent, elevation = 8.dp)
                .pressable({ if (job != null) { job?.cancel(); job = null } else send(input) }), contentAlignment = Alignment.Center) {
                AnimatedIcon(if (job != null) Glyph.Stop else Glyph.Send, 20.dp, p.accentDeep, replayKey = job != null)
            }
        }
    }
}

/** Meme under an AI answer; swaps to the plain fallback image if memegen fails to load. */
@Composable
private fun MemeImage(meme: Meme) {
    var url by remember(meme) { mutableStateOf(meme.url) }
    coil3.compose.AsyncImage(url, "Meme", Modifier.padding(start = 40.dp, top = 8.dp).widthIn(max = 280.dp).fillMaxWidth()
        .clip(RoundedCornerShape(Dim.radiusSm)), contentScale = androidx.compose.ui.layout.ContentScale.FillWidth,
        onError = { if (url != meme.fallback) url = meme.fallback })
}

/** Icons only in the app: strip emoji from AI replies. */
private val EMOJI = Regex("[\\x{1F000}-\\x{1FAFF}\\x{2600}-\\x{27BF}\\x{2B00}-\\x{2BFF}\\x{FE0F}\\x{200D}\\x{20E3}]")

/** Three dots bouncing in sequence while the AI is thinking. */
@Composable
private fun TypingDots() {
    val t = rememberInfiniteTransition()
    Row(Modifier.height(20.dp), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(3) { i ->
            val y by t.animateFloat(0f, 1f, infiniteRepeatable(tween(900, delayMillis = i * 150, easing = LinearEasing), RepeatMode.Restart))
            val lift = (kotlin.math.sin(y * 6.2832f).coerceAtLeast(0f)) * 6f
            Box(Modifier.offset(y = (-lift).dp).size(7.dp).clip(CircleShape).background(p.text2))
        }
        var line by remember { mutableStateOf(LOADING_LINES.indices.random()) }
        LaunchedEffect(Unit) { while (true) { delay(2_500); line = (line + 1) % LOADING_LINES.size } }
        Spacer(Modifier.width(4.dp))
        Text(LOADING_LINES[line], color = p.text2, fontSize = 12.sp, fontFamily = fonts.body)
    }
}

/** Minimal markdown for AI replies: **bold**, *italic*, `code`, "- "/"* " bullets and "#" headings. */
internal fun markdown(src: String): AnnotatedString = buildAnnotatedString {
    src.lines().forEachIndexed { li, raw ->
        if (li > 0) append('\n')
        var line = raw
        val heading = line.trimStart().startsWith("#")
        if (heading) line = line.trimStart().trimStart('#').trimStart()
        val bullet = Regex("^\\s*[-*]\\s+").find(line)
        if (bullet != null) { append("•  "); line = line.substring(bullet.range.last + 1) }
        if (heading) pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
        var i = 0
        while (i < line.length) {
            when {
                line.startsWith("**", i) -> {
                    val end = line.indexOf("**", i + 2)
                    if (end > 0) { withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(line.substring(i + 2, end)) }; i = end + 2 } else { append("**"); i += 2 }
                }
                line[i] == '`' -> {
                    val end = line.indexOf('`', i + 1)
                    if (end > 0) { withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(line.substring(i + 1, end)) }; i = end + 1 } else { append('`'); i++ }
                }
                line[i] == '*' && i + 1 < line.length && line[i + 1] != ' ' -> {
                    val end = line.indexOf('*', i + 1)
                    if (end > 0) { withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(line.substring(i + 1, end)) }; i = end + 1 } else { append('*'); i++ }
                }
                else -> { append(line[i]); i++ }
            }
        }
        if (heading) pop()
    }
}
