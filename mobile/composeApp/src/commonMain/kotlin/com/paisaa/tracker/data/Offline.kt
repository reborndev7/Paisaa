package com.paisaa.tracker.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.paisaa.tracker.Platform
import kotlinx.datetime.Clock
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * Writes made while offline. Each is kept on the phone (app prefs) and replayed in order when the
 * connection is back; nothing typed is lost.
 */
object Outbox {
    @Serializable
    data class Op(val method: String, val path: String, val body: JsonElement? = null, val label: String = "", val id: Long = Clock.System.now().toEpochMilliseconds())

    private const val KEY = "outbox"
    var items by mutableStateOf(load())
        private set
    private var syncing = false

    private fun load(): List<Op> = runCatching { Api.json.decodeFromString(ListSerializer(Op.serializer()), Platform.getPref(KEY) ?: "[]") }.getOrDefault(emptyList())
    private fun store(list: List<Op>) { items = list; Platform.setPref(KEY, if (list.isEmpty()) null else Api.json.encodeToString(ListSerializer(Op.serializer()), list)) }

    fun add(op: Op) = store(items + op)
    fun clear() = store(emptyList())

    suspend fun send(op: Op) {
        val body = op.body ?: JsonObject(emptyMap())
        when (op.method) {
            "POST" -> Api.post<JsonElement>(op.path, body)
            "PUT" -> Api.put<JsonElement>(op.path, body)
            "DELETE" -> Api.delete<JsonElement>(op.path)
            else -> error("unknown method ${op.method}")
        }
    }

    /**
     * Replays queued writes oldest first. Stops at the first network failure (still offline); drops an item the
     * server rejects (e.g. validation) and reports it, so one bad entry can't block the rest. Returns how many synced.
     * ponytail: a write that reached the server but whose response was lost will be sent again (possible duplicate);
     * add a client-generated idempotency key on the BFF if that ever shows up in practice.
     */
    suspend fun flush(onRejected: (Op, String) -> Unit = { _, _ -> }): Int {
        if (syncing || items.isEmpty()) return 0
        syncing = true
        var sent = 0
        try {
            for (op in items.toList()) {
                try { send(op); sent++ }
                catch (e: ApiException) { if (e.status == 401) break; onRejected(op, e.message ?: "rejected") }
                catch (e: Exception) { break }   // no connection: keep this and everything after it
                store(items.filterNot { it.id == op.id })
            }
        } finally { syncing = false }
        if (sent > 0) DataVersion.bump()
        return sent
    }
}

/** True when an exception means "couldn't reach the server" rather than "the server said no". */
fun Throwable.isOffline(): Boolean = this !is ApiException

/**
 * Payments spotted in bank SMS that haven't been added or dismissed yet. Filled by the SMS receiver even when the
 * popup was missed or the phone was offline; shown in the Ledger's "To review" card.
 */
object ReviewQueue {
    @Serializable
    data class Item(val key: String, val txn: DetectedTxn, val at: Long = Clock.System.now().toEpochMilliseconds())

    private const val KEY = "review_queue"
    private const val MAX = 50
    var items by mutableStateOf(load())
        private set

    private fun load(): List<Item> = runCatching { Api.json.decodeFromString(ListSerializer(Item.serializer()), Platform.getPref(KEY) ?: "[]") }.getOrDefault(emptyList())
    private fun store(list: List<Item>) { items = list; Platform.setPref(KEY, if (list.isEmpty()) null else Api.json.encodeToString(ListSerializer(Item.serializer()), list)) }

    /** The receiver writes from outside the UI; call on resume to pick its additions up. */
    fun reload() { items = load() }
    fun add(key: String, txn: DetectedTxn) { if (items.none { it.key == key }) store((listOf(Item(key, txn)) + items).take(MAX)) }
    fun remove(key: String) = store(items.filterNot { it.key == key })
    fun clear() = store(emptyList())

    // One payment often arrives twice (SMS + email alert, or two SMS with different refs). Once a copy is added,
    // drop the others, including copies that arrive later. Same amount and direction within 2 h = same (SMS and
    // email name the account differently). ponytail: two real same-amount payments within 2 h prompt once.
    private const val DONE = "detect_added"
    private const val WINDOW_MS = 2 * 60 * 60 * 1000L
    private fun fp(t: DetectedTxn) = "${t.amount}|${t.credit}"
    private fun added() = Platform.getPref(DONE)?.split(',').orEmpty().mapNotNull { e ->
        e.substringAfterLast('@').toLongOrNull()?.let { e.substringBeforeLast('@') to it } }

    fun consumed(t: DetectedTxn, at: Long = Clock.System.now().toEpochMilliseconds()) =
        added().any { (f, w) -> f == fp(t) && kotlin.math.abs(w - at) < WINDOW_MS }

    /** The user is adding [t] (seen at [at]): forget every queued copy of it. */
    fun consume(t: DetectedTxn, at: Long = Clock.System.now().toEpochMilliseconds()) {
        Platform.setPref(DONE, (listOf("${fp(t)}@$at") + added().map { "${it.first}@${it.second}" }).take(20).joinToString(","))
        store(items.filterNot { fp(it.txn) == fp(t) && kotlin.math.abs(it.at - at) < WINDOW_MS })
    }
}

/**
 * GET responses kept on the phone: instant screens, fewer server/DB queries, and something to show offline.
 * ponytail: whole cache lives in one prefs entry (LRU, 60 entries, large bodies skipped); move to a file/DB if it
 * grows past a few hundred KB.
 */
object ApiCache {
    const val TTL_MS = 15_000L
    private const val KEY = "api_cache"
    private const val MAX_ENTRIES = 60
    private const val MAX_BODY = 200_000

    @Serializable
    private data class Entry(val at: Long, val body: String)

    private val map: LinkedHashMap<String, Entry> by lazy {
        LinkedHashMap(runCatching {
            Api.json.decodeFromString(kotlinx.serialization.builtins.MapSerializer(String.serializer(), Entry.serializer()),
                Platform.getPref(KEY) ?: "{}")
        }.getOrDefault(emptyMap()))
    }
    private val now get() = Clock.System.now().toEpochMilliseconds()

    fun fresh(key: String): String? = map[key]?.takeIf { now - it.at < TTL_MS }?.body
    fun stale(key: String): String? = map[key]?.body

    fun put(key: String, body: String) {
        if (body.length > MAX_BODY) return
        map.remove(key); map[key] = Entry(now, body)
        while (map.size > MAX_ENTRIES) map.remove(map.keys.first())
        persist()
    }

    /** After a write or pull-to-refresh: keep the data (for offline) but force the next read to the server. */
    fun invalidate() {
        map.entries.forEach { it.setValue(it.value.copy(at = 0)) }
        persist()
    }

    /** Sign-out: another account must never see this one's cached data. */
    fun clear() { map.clear(); Platform.setPref(KEY, null) }

    private fun persist() = Platform.setPref(KEY, Api.json.encodeToString(
        kotlinx.serialization.builtins.MapSerializer(String.serializer(), Entry.serializer()), map))
}
