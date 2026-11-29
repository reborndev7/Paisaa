package com.paisaa.tracker.ui

import androidx.compose.runtime.Composable

/** System file picker. Returns a launcher; [onPicked] gets the file name and bytes (null bytes if unreadable or too big). */
@Composable
expect fun rememberFilePicker(mimeTypes: List<String>, onPicked: (name: String, bytes: ByteArray?) -> Unit): () -> Unit
