package com.paisaa.tracker.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

import com.paisaa.tracker.Platform
import io.ktor.client.HttpClient
import io.ktor.client.request.forms.submitFormWithBinaryData
import io.ktor.client.plugins.timeout
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.patch
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

class ApiException(val status: Int, message: String) : Exception(message)

/** Request bodies go over as JsonElement so Ktor never has to guess a serializer. */
inline fun <reified B> B.toJson(): JsonElement = Api.json.encodeToJsonElement(this)

/** The same BFF the website uses — one database behind both. */
object Api {
    const val BASE = "https://paisaa-api.duckdns.org/api"

    val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        isLenient = true
        explicitNulls = false
    }

    val client = HttpClient {
        install(ContentNegotiation) { json(json) }
        install(io.ktor.client.plugins.HttpTimeout)   // per-request timeouts; uploads that the AI reads need minutes
        expectSuccess = false
    }

    var token: String?
        get() = Platform.getPref("sid")
        set(v) = Platform.setPref("sid", v)

    /** Called on any 401 so the app drops back to the login screen. */
    var onUnauthorized: () -> Unit = {}

    /** True while the last read had to fall back to cached data because the server was unreachable. */
    var offline by mutableStateOf(false)

    suspend inline fun <reified T> get(path: String, vararg params: Pair<String, Any?>): T =
        json.decodeFromString<T>(getText(path, params.toList()))

    /**
     * Cached GET: a response younger than [ApiCache.TTL_MS] is served without a request, so the server is queried at
     * most once per interval per screen. With no connection the last saved copy is served instead of an error.
     */
    suspend fun getText(path: String, params: List<Pair<String, Any?>>): String {
        val key = path + "?" + params.filter { it.second != null }.joinToString("&") { "${it.first}=${it.second}" }
        ApiCache.fresh(key)?.let { return it }
        val r = try {
            client.get(BASE + path) { auth(); params.forEach { (k, v) -> if (v != null) parameter(k, v) } }
        } catch (e: Exception) {
            ApiCache.stale(key)?.let { offline = true; return it }
            offline = true
            throw e
        }
        offline = false
        val text = r.bodyAsText()
        if (!r.status.isSuccess()) {
            if (r.status.value == 401) onUnauthorized()
            throw ApiException(r.status.value, errorMessage(text) ?: "Request failed (${r.status.value})")
        }
        ApiCache.put(key, text)
        return text
    }

    suspend inline fun <reified T> post(path: String, body: JsonElement = JsonObject(emptyMap())): T =
        decode(client.post(BASE + path) { auth(); jsonBody(body) })

    suspend inline fun <reified T> put(path: String, body: JsonElement): T =
        decode(client.put(BASE + path) { auth(); jsonBody(body) })

    suspend inline fun <reified T> patch(path: String, body: JsonElement): T =
        decode(client.patch(BASE + path) { auth(); jsonBody(body) })

    suspend inline fun <reified T> delete(path: String): T =
        decode(client.delete(BASE + path) { auth() })

    /** Multipart upload of one file plus text fields, with a long timeout (statement parsing runs an LLM). */
    suspend inline fun <reified T> upload(path: String, fileName: String, bytes: ByteArray, fields: Map<String, String> = emptyMap()): T =
        decode(client.submitFormWithBinaryData(BASE + path, io.ktor.client.request.forms.formData {
            fields.forEach { (k, v) -> append(k, v) }
            append("file", bytes, io.ktor.http.Headers.build {
                append(io.ktor.http.HttpHeaders.ContentDisposition, "filename=\"${fileName.replace("\"", "")}\"")
            })
        }) {
            auth()
            timeout { requestTimeoutMillis = 300_000; socketTimeoutMillis = 300_000 }
        })

    fun HttpRequestBuilder.auth() { token?.let { bearerAuth(it) } }

    fun HttpRequestBuilder.jsonBody(body: JsonElement) {
        contentType(ContentType.Application.Json)
        setBody(body)
    }

    suspend inline fun <reified T> decode(r: HttpResponse): T {
        val text = r.bodyAsText()
        if (!r.status.isSuccess()) {
            if (r.status.value == 401) onUnauthorized()
            throw ApiException(r.status.value, errorMessage(text) ?: "Request failed (${r.status.value})")
        }
        return json.decodeFromString<T>(text)
    }

    /** Same extraction as frontend/src/api/client.js: string error, zod fieldErrors, or formErrors. */
    fun errorMessage(body: String): String? = runCatching {
        when (val e = json.parseToJsonElement(body).jsonObject["error"]) {
            is JsonPrimitive -> e.contentOrNull
            is JsonObject -> {
                val fields = (e["fieldErrors"] as? JsonObject)?.entries
                    ?.mapNotNull { (k, v) -> (v as? JsonArray)?.takeIf { it.isNotEmpty() }?.let { "$k: ${it.joinToString { x -> (x as JsonPrimitive).content }}" } }
                    .orEmpty()
                if (fields.isNotEmpty()) fields.joinToString(" | ")
                else e["formErrors"]?.jsonArray?.joinToString { (it as JsonPrimitive).content }?.ifBlank { null }
            }
            else -> null
        }
    }.getOrNull()
}
