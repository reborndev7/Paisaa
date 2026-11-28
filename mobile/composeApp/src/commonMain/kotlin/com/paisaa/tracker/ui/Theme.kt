package com.paisaa.tracker.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.Platform
import com.paisaa.tracker.res.Res
import com.paisaa.tracker.res.bricolage_bold
import com.paisaa.tracker.res.bricolage_extrabold
import com.paisaa.tracker.res.jakarta_bold
import com.paisaa.tracker.res.jakarta_medium
import com.paisaa.tracker.res.jakarta_regular
import com.paisaa.tracker.res.jakarta_semibold
import com.paisaa.tracker.res.jbmono_bold
import com.paisaa.tracker.res.jbmono_medium
import org.jetbrains.compose.resources.Font

/** The web app's CSS tokens (frontend/src/index.css), light and dark. */
@Immutable
data class Palette(
    val bg: Color, val bg2: Color, val surface: Color, val surface2: Color, val surface3: Color,
    val border: Color, val text: Color, val text2: Color, val text3: Color,
    val accent: Color, val accentDeep: Color, val accentLight: Color, val onAccent: Color,
    val success: Color, val danger: Color, val dangerLight: Color, val warning: Color,
    val tintSage: Color, val tintPeach: Color, val tintLavender: Color, val tintBlue: Color,
    val ctaBg: Color, val ctaFg: Color, val expenseBar: Color, val selection: Color, val isDark: Boolean,
)

// Cool, serene palette: periwinkle-blue canvas, frosted white glass, azure accent, navy ink.
val LightPalette = Palette(
    bg = Color(0xFFE6EDF9), bg2 = Color(0xFFDCE6F6), surface = Color(0xFFFFFFFF), surface2 = Color(0xFFEFF4FB),
    surface3 = Color(0xFFE3EBF7), border = Color(0xFFD6E0EF), text = Color(0xFF13233B), text2 = Color(0xFF5A6A84),
    text3 = Color(0xFF94A1B8), accent = Color(0xFF3A86E8), accentDeep = Color(0xFF1D5CB5), accentLight = Color(0xFFE1ECFC),
    onAccent = Color.White, success = Color(0xFF1FA56B), danger = Color(0xFFE05A5A), dangerLight = Color(0xFFFCE9E9),
    warning = Color(0xFFDDA03B), tintSage = Color(0xFFDDF3E8), tintPeach = Color(0xFFDDEBFB),
    tintLavender = Color(0xFFE4E6FB), tintBlue = Color(0xFFDAF0F7), ctaBg = Color(0xFF3A86E8), ctaFg = Color.White,
    expenseBar = Color(0xFFB7C8EE), selection = Color(0xFF3A86E8), isDark = false,
)

// Neutral dark gray (no blue cast); azure stays only as the accent. Same scale as the website's dark theme.
val DarkPalette = Palette(
    bg = Color(0xFF121212), bg2 = Color(0xFF171717), surface = Color(0xFF1C1C1C), surface2 = Color(0xFF232323),
    surface3 = Color(0xFF2C2C2C), border = Color(0xFF333333), text = Color(0xFFEDEDED), text2 = Color(0xFFA6A6A6),
    text3 = Color(0xFF737373), accent = Color(0xFF5AA2F5), accentDeep = Color(0xFFB7D6FB), accentLight = Color(0xFF1F2733),
    onAccent = Color.White, success = Color(0xFF4FD19A), danger = Color(0xFFF07B7B), dangerLight = Color(0xFF2C1C1C),
    warning = Color(0xFFE9C062), tintSage = Color(0xFF17261F), tintPeach = Color(0xFF2A2119),
    tintLavender = Color(0xFF221F2C), tintBlue = Color(0xFF1C2430), ctaBg = Color(0xFF5AA2F5), ctaFg = Color.White,
    expenseBar = Color(0xFF4A5A73), selection = Color(0xFF4C93EC), isDark = true,
)

@Immutable
data class Fonts(val body: FontFamily, val display: FontFamily, val mono: FontFamily)

val LocalPalette = staticCompositionLocalOf { LightPalette }
val LocalFonts = staticCompositionLocalOf { Fonts(FontFamily.Default, FontFamily.Default, FontFamily.Monospace) }

/** "light" | "dark" | null (follow the phone). Saved like the website's paisaa:theme. */
object ThemePref {
    val mode = mutableStateOf(Platform.getPref("theme"))
    fun set(v: String?) { Platform.setPref("theme", v); mode.value = v }
}

@Composable
fun PaisaaTheme(content: @Composable () -> Unit) {
    val dark = when (ThemePref.mode.value) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    val p = if (dark) DarkPalette else LightPalette
    val fonts = Fonts(
        body = FontFamily(
            Font(Res.font.jakarta_regular, FontWeight.Normal), Font(Res.font.jakarta_medium, FontWeight.Medium),
            Font(Res.font.jakarta_semibold, FontWeight.SemiBold), Font(Res.font.jakarta_bold, FontWeight.Bold),
        ),
        display = FontFamily(Font(Res.font.bricolage_bold, FontWeight.Bold), Font(Res.font.bricolage_extrabold, FontWeight.ExtraBold)),
        mono = FontFamily(Font(Res.font.jbmono_medium, FontWeight.Medium), Font(Res.font.jbmono_bold, FontWeight.Bold)),
    )
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = p.accent, onPrimary = p.onAccent, background = p.bg, onBackground = p.text,
        surface = p.surface, onSurface = p.text, surfaceVariant = p.surface2, onSurfaceVariant = p.text2,
        outline = p.border, error = p.danger, secondaryContainer = p.accentLight, onSecondaryContainer = p.accentDeep,
        surfaceContainer = p.surface, surfaceContainerHigh = p.surface, surfaceContainerHighest = p.surface2,
    )
    CompositionLocalProvider(LocalPalette provides p, LocalFonts provides fonts) {
        MaterialTheme(
            colorScheme = scheme,
            typography = MaterialTheme.typography.run {
                copy(
                    bodyLarge = bodyLarge.copy(fontFamily = fonts.body), bodyMedium = bodyMedium.copy(fontFamily = fonts.body),
                    bodySmall = bodySmall.copy(fontFamily = fonts.body), labelLarge = labelLarge.copy(fontFamily = fonts.body),
                    labelMedium = labelMedium.copy(fontFamily = fonts.body), labelSmall = labelSmall.copy(fontFamily = fonts.body),
                    titleMedium = titleMedium.copy(fontFamily = fonts.body), titleLarge = titleLarge.copy(fontFamily = fonts.display),
                )
            },
            content = content,
        )
    }
}

/** Headings: the body sans at semibold with slightly tight tracking (clean, not heavy). */
@Composable
fun displayStyle(size: Int, weight: FontWeight = FontWeight.SemiBold) = TextStyle(
    fontFamily = LocalFonts.current.body, fontWeight = weight, fontSize = size.sp,
    letterSpacing = (-0.02 * size).sp, lineHeight = (size * 1.15).sp, color = LocalPalette.current.text,
)
