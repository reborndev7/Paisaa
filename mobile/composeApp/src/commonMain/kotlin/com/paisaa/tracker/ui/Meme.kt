package com.paisaa.tracker.ui

import com.paisaa.tracker.data.Api
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

/** A meme for an AI answer: memegen.link image plus a plain fallback image if memegen is down. */
data class Meme(val url: String, val fallback: String)

// Same buckets, templates and Hinglish fallbacks as the website (frontend/src/components/MemeBot.jsx).
private val TEMPLATES = mapOf(
    "overspend" to listOf("drake", "spongebob", "fine", "fry", "disastergirl", "sad-biden"),
    "win" to listOf("success", "oprah", "stonks", "rollsafe", "leo"),
    "invest" to listOf("stonks", "oprah", "buzz", "success"),
    "budget" to listOf("fry", "fine", "spongebob", "rollsafe"),
    "general" to listOf("drake", "doge", "fry", "rollsafe"),
)
private val FALLBACK = mapOf(
    "overspend" to listOf("Bhai itna kharcha?" to "Bank manager bhi tension mein hai", "Yeh haath mujhe de Thakur" to "Wallet bhi sirf yaadein bachi hain",
        "Salary aayi, gayi, mausi ban gayi" to "Mahine ka end pehle aata hai", "Babu bhaiya, ye galat baat hai" to "Phir wahi galti phir wahi tu"),
    "win" to listOf("Aaj toh raja banoge bhai" to "SIP ko bhi shaadi pe bula lo", "Mogambo khush hua" to "Plan finally kaam kar gaya bhai",
        "Bahubali ki entry ho gayi" to "Ab Maheshmati tu hi sambhalega"),
    "invest" to listOf("Compounding ka jaadu chal raha" to "Bas Zerodha pe daily mat dekha kar", "Buffett bhi proud ho jaye" to "Lekin chai pe discuss karna pehle"),
    "budget" to listOf("Budget banaya tha, kahan gaya?" to "Excel sheet rote-rote so gayi hai", "EMI calculator bhi tujhse darta hai" to "Phone usko block karne wala hai"),
    "general" to listOf("Suno ek baat batao sahi sahi" to "Yeh paisa jaata kahan hai bhai", "Such kharcha, very paisa" to "Wow much regret"),
)

private fun intentOf(q: String): String {
    val m = q.lowercase()
    return when {
        Regex("invest|sip|mutual|stock|portfolio|fund").containsMatchIn(m) -> "invest"
        Regex("budget|limit").containsMatchIn(m) -> "budget"
        Regex("cut|save|saving|reduce").containsMatchIn(m) -> "cut"
        Regex("biggest|top|most|highest").containsMatchIn(m) -> "biggest"
        Regex("compare|vs|versus|last month").containsMatchIn(m) -> "compare"
        else -> "overview"
    }
}

private fun bucketOf(intent: String, answer: String): String {
    val a = answer.lowercase()
    if (Regex("\\b(over|exceed|too much|highest|biggest|splurge|spending a lot)\\b").containsMatchIn(a)) return "overspend"
    if (Regex("\\b(saved|saving|under|low spend|well done|impressive|on track|healthy)\\b").containsMatchIn(a)) return "win"
    return when (intent) { "invest" -> "invest"; "cut", "budget" -> "budget"; "compare", "biggest" -> "overspend"; else -> "general" }
}

// A roast line that is really a data dump (₹, %, amounts) reads badly on a meme; use the fallback instead.
private fun dataDump(s: String?) = s != null && Regex("""[₹%]|rs\.?\s|rupees|\d[\d,]*\s*(l|lakh|k|cr|crore)\b|\btxns?\b|\bcategory\b""", RegexOption.IGNORE_CASE).containsMatchIn(s)

private fun memeText(t: String): String {
    val safe = t.replace(Regex("""[^\w\s.,!?%-]"""), "").trim().ifEmpty { "x" }.take(80)
    return safe.replace("-", "--").replace("_", "__").replace("?", "~q").replace("%", "~p").replace(" ", "_")
}

/** Builds the meme after the answer has streamed in, so the joke is about the actual answer. */
suspend fun buildMeme(question: String, answer: String): Meme {
    val intent = intentOf(question)
    val fact = answer.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
        .sortedByDescending { '₹' in it }.take(4).joinToString(" ").replace("**", "").take(350).ifEmpty { question.take(200) }
    val bucket = bucketOf(intent, answer)
    val roast = runCatching {
        Api.post<JsonObject>("/ai/roast", JsonObject(mapOf("intent" to JsonPrimitive(intent), "fact" to JsonPrimitive(fact))))
    }.getOrNull()
    val l1 = roast?.get("line1")?.jsonPrimitive?.contentOrNull
    val l2 = roast?.get("line2")?.jsonPrimitive?.contentOrNull
    val fb = FALLBACK.getValue(bucket).random()
    val (line1, line2) = if (!l1.isNullOrBlank() && !dataDump(l1) && !dataDump(l2)) l1 to (l2?.ifBlank { null } ?: fb.second) else fb
    val slug = TEMPLATES.getValue(bucket).random()
    return Meme(
        url = "https://api.memegen.link/images/$slug/${memeText(line1)}/${memeText(line2)}.png?width=760",
        fallback = "https://dummyimage.com/760x420/2f74e0/ffffff.png&text=" + "$line1 | $line2".take(70).replace(" ", "+"),
    )
}
