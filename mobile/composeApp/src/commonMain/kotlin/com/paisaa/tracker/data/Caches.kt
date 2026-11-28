package com.paisaa.tracker.data

import kotlinx.coroutines.sync.withLock

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** User vocabulary (categories + payment modes), cached app-wide like useVocabulary.js. */
object Vocab {
    var current by mutableStateOf<Vocabulary?>(null)
        private set

    private val lock = kotlinx.coroutines.sync.Mutex()

    suspend fun load(force: Boolean = false): Vocabulary = lock.withLock {
        current?.takeIf { !force }?.let { return it }
        runCatching { Api.get<Vocabulary>("/analytics/vocabulary") }.getOrDefault(Vocabulary()).also { current = it }
    }
}

object Settings {
    var current by mutableStateOf(UserSettings())
        private set

    suspend fun load(): UserSettings =
        runCatching { Api.get<UserSettings>("/settings") }.getOrDefault(UserSettings()).also { current = it }
}

/** Bumped after any write so every screen showing money reloads (the web reloads per hook). */
object DataVersion {
    var value by mutableIntStateOf(0)
        private set
    /** Something changed: drop cache freshness so every screen refetches. */
    fun bump() { ApiCache.invalidate(); value++ }
}

/** Income destinations — same list as ACCOUNTS in frontend/src/utils/constants.js. */
val INCOME_ACCOUNTS = listOf("HDFC", "SBI", "Cash", "Credit Card", "Jupiter CC", "Scapia", "Rupay Credit")
