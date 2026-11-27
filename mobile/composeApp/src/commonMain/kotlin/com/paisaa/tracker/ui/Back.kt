package com.paisaa.tracker.ui

import androidx.compose.runtime.Composable

/** System back gesture/button (Android). iOS gets a no-op actual later. */
@Composable
expect fun SystemBack(enabled: Boolean, onBack: () -> Unit)
