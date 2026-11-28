package com.paisaa.tracker.data

import com.paisaa.tracker.Platform
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

sealed interface AuthState {
    data object Loading : AuthState
    data class SignedOut(val error: String? = null) : AuthState
    data class SignedIn(val user: User) : AuthState
    /** Has a session but couldn't reach the server (offline) — keep the session, offer retry. */
    data class Offline(val error: String) : AuthState
}

/**
 * Google sign-in for the app (see bff/routes/auth.js):
 *  1. random verifier, kept until the browser comes back; challenge = b64url(sha256(verifier))
 *  2. browser tab → /api/auth/google?app=1&challenge=… → Google → paisaa://auth?code=…
 *  3. POST /api/auth/app/exchange { code, verifier } → { sid }, sent as Bearer from then on
 */
object Auth {
    private val _state = MutableStateFlow<AuthState>(AuthState.Loading)
    val state: StateFlow<AuthState> = _state
    private val scope = MainScope()

    init {
        Api.onUnauthorized = {
            Api.token = null
            _state.value = AuthState.SignedOut()
        }
    }

    fun refresh() = scope.launch {
        if (Api.token == null) { _state.value = AuthState.SignedOut(); return@launch }
        _state.value = AuthState.Loading
        _state.value = try {
            val me = Api.get<User>("/auth/me")
            // A session can expire without logout(), leaving the last account's cache and unsynced queue on the phone.
            // If a different account signs in, drop them before anything is shown or synced.
            val owner = Platform.getPref("owner")
            if (owner != null && owner != me.id) { ApiCache.clear(); Outbox.clear(); ReviewQueue.clear() }
            Platform.setPref("owner", me.id)
            AuthState.SignedIn(me)
        } catch (e: ApiException) {
            if (e.status == 401) AuthState.SignedOut() else AuthState.Offline(e.message ?: "Server error")
        } catch (e: Exception) {
            AuthState.Offline("Can't reach PAISAA. Check your connection.")
        }
    }

    @OptIn(ExperimentalEncodingApi::class)
    fun startLogin() {
        val b64 = Base64.UrlSafe.withPadding(Base64.PaddingOption.ABSENT)
        val verifier = b64.encode(Platform.secureRandomBytes(32)) // 43 chars
        Platform.setPref("verifier", verifier)
        val challenge = b64.encode(Platform.sha256(verifier.encodeToByteArray()))
        Platform.openUrl("${Api.BASE}/auth/google?app=1&challenge=$challenge")
    }

    /** Handles paisaa://auth?code=… from the browser. */
    fun handleRedirect(uri: String) {
        val code = uri.substringAfter("code=", "").substringBefore('&')
        val verifier = Platform.getPref("verifier")
        if (code.isEmpty() || verifier == null) {
            _state.value = AuthState.SignedOut("Sign-in didn't finish. Try again.")
            return
        }
        Platform.setPref("verifier", null)
        _state.value = AuthState.Loading
        scope.launch {
            try {
                Api.token = Api.post<ExchangeResponse>("/auth/app/exchange", ExchangeRequest(code, verifier).toJson()).sid
                refresh()
            } catch (e: Exception) {
                _state.value = AuthState.SignedOut(e.message ?: "Sign-in failed")
            }
        }
    }

    fun logout() = scope.launch {
        runCatching { Api.post<Map<String, Boolean>>("/auth/logout") }
        Api.token = null
        // Nothing of this account may leak into the next one signed in on this phone.
        ApiCache.clear(); Outbox.clear(); ReviewQueue.clear()
        _state.value = AuthState.SignedOut()
    }
}
