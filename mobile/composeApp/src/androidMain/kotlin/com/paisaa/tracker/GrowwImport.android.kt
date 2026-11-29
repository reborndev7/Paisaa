package com.paisaa.tracker.ui

import java.util.zip.ZipInputStream

private const val MAX_ENTRY = 20 * 1024 * 1024   // a holdings sheet is KBs; refuse zip bombs

actual fun unzipEntries(bytes: ByteArray): Map<String, ByteArray>? = runCatching {
    buildMap {
        ZipInputStream(bytes.inputStream()).use { z ->
            while (true) {
                val e = z.nextEntry ?: break
                if (!e.isDirectory && (e.name == "xl/sharedStrings.xml" || e.name.startsWith("xl/worksheets/"))) {
                    val out = java.io.ByteArrayOutputStream(); val buf = ByteArray(8192)
                    while (true) { val n = z.read(buf); if (n < 0) break; out.write(buf, 0, n); check(out.size() <= MAX_ENTRY) }
                    put(e.name, out.toByteArray())
                }
            }
        }
    }.takeIf { it.isNotEmpty() }
}.getOrNull()
