package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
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
import io.ktor.utils.io.readUTF8Line
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private data class Msg(val fromUser: Boolean, val text: String)

/** Hide reasoning: drop complete <think>…</think> blocks and anything after an unclosed <think>. */
internal fun stripThink(s: String): String {
    val r = s.replace(Regex("<think>[\\s\\S]*?</think>"), "")
    val open = r.indexOf("<think>")
    return (if (open >= 0) r.substring(0, open) else r).trim()
}

private val SUGGESTIONS = listOf("Where did my money go this month?", "Am I saving enough?", "Biggest spends last week?", "How are my investments doing?")

/** "paisaa bolega" — the MemeBotWidget chat, streaming from /api/ai/chat (SSE) with the user's real data as context. */
@Composable
fun ChatScreen(contentPadding: PaddingValues) {
    val messages = remember { mutableStateListOf(Msg(false, "Hey — ask anything about your money. I'll dig into your actual transactions and give you a real answer.")) }
    var input by remember { mutableStateOf("") }
    var job by remember { mutableStateOf<Job?>(null) }
    val session = remember { "app-" + Platform.secureRandomBytes(8).joinToString("") { (it.toInt() and 0xFF).toString(16).padStart(2, '0') } }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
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
                    setBody(JsonObject(mapOf("message" to JsonPrimitive(q), "session_id" to JsonPrimitive(session), "month_key" to JsonPrimitive(monthKeyNow()))))
                }.execute { resp ->
                    if (!resp.status.isSuccess()) { messages[idx] = Msg(false, "Couldn't reach the AI right now (HTTP ${resp.status.value})."); return@execute }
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
        }
    }

    Column(Modifier.fillMaxSize().imePadding()) {
        Column(Modifier.padding(horizontal = 20.dp)) {
            Text("paisaa bolega", style = displayStyle(30))
            Text("Ask anything about your money", color = p.text2, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp, bottom = 8.dp))
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            itemsIndexed(messages) { _, m ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (m.fromUser) Arrangement.End else Arrangement.Start) {
                    Text(m.text, color = if (m.fromUser) p.onAccent else p.text, fontSize = 14.sp, lineHeight = 20.sp,
                        modifier = Modifier.widthIn(max = 300.dp).clip(RoundedCornerShape(18.dp))
                            .background(if (m.fromUser) p.accent else p.surface).padding(horizontal = 14.dp, vertical = 10.dp))
                }
            }
            if (messages.size == 1) item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                    SUGGESTIONS.forEach { s ->
                        Text(s, color = p.accentDeep, fontWeight = FontWeight.SemiBold, fontSize = 13.sp,
                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(p.accentLight)
                                .clickable { send(s) }.padding(horizontal = 14.dp, vertical = 8.dp))
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = contentPadding.calculateBottomPadding() + 8.dp),
            verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(input, { input = it }, Modifier.weight(1f), placeholder = { Text("Ask about your money…", color = p.text3) },
                shape = RoundedCornerShape(24.dp), maxLines = 4,
                colors = OutlinedTextFieldDefaults.colors(unfocusedBorderColor = p.border, focusedBorderColor = p.accent,
                    unfocusedContainerColor = p.surface, focusedContainerColor = p.surface))
            Spacer(Modifier.padding(4.dp))
            FilledIconButton({ if (job != null) { job?.cancel(); job = null } else send(input) },
                colors = IconButtonDefaults.filledIconButtonColors(containerColor = p.accent, contentColor = p.onAccent)) {
                Icon(if (job != null) Icons.Rounded.Stop else Icons.AutoMirrored.Rounded.Send, if (job != null) "Stop" else "Send")
            }
        }
    }
}
