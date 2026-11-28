package com.paisaa.tracker.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * PAISAA's line-icon set: 24×24 grid, round caps/joins, one stroke weight. Each entry is a list of
 * single-contour paths so they can be drawn on stroke by stroke (the micro-animation).
 */
enum class Glyph(vararg val d: String) {
    Eye("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"),
    EyeOff("M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.4 3.4", "M6.6 6.6A18 18 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6", "M9.9 9.9a3 3 0 0 0 4.2 4.2", "M3 3l18 18"),
    // navigation
    Home("M4 11 12 4l8 7", "M6 10v9h12v-9", "M10 19v-5h4v5"),
    Ledger("M6 3h12v18l-3-2-3 2-3-2-3 2z", "M9 8h6", "M9 12h6", "M9 16h3"),
    Holdings("M4 19h16", "M5 15l4-4 3 3 6-7", "M14 7h4v4"),
    Wealth("M3 9 12 4l9 5", "M5 10v8", "M9.7 10v8", "M14.3 10v8", "M19 10v8", "M3 20h18"),
    More("M6.2 12a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0", "M13.2 12a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0", "M20.2 12a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0"),
    Trends("M4 4v16h16", "M8 15l3-4 3 2 5-6"),
    People("M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7", "M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6", "M16 4.5a3 3 0 0 1 0 6", "M18 14.5c1.8.8 3 2.7 3 5"),
    Recurring("M17 3l3 3-3 3", "M4 11V9a3 3 0 0 1 3-3h13", "M7 21l-3-3 3-3", "M20 13v2a3 3 0 0 1-3 3H4"),
    Settings("M4 7h10", "M18 7h2", "M16 5v4", "M4 17h2", "M10 17h10", "M8 15v4"),
    Chat("M4 5h16v11H9l-5 4z", "M8 9.5h8", "M8 12.5h5"),
    /** AI assistant: speech bubble with a four-point spark inside. */
    Assistant("M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M12 7.2l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9z"),
    Sparkle("M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z", "M19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"),

    // actions
    Add("M12 5v14", "M5 12h14"),
    Search("M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13", "M15.5 15.5 20 20"),
    Edit("M4 20h4L19 9l-4-4L4 16z", "M13.5 6.5l4 4"),
    Trash("M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13", "M10 11v6", "M14 11v6"),
    Refresh("M20 11a8 8 0 0 0-14.3-4.9L4 8", "M4 4v4h4", "M4 13a8 8 0 0 0 14.3 4.9L20 16", "M20 20v-4h-4"),
    Swap("M4 8h14", "M15 5l3 3-3 3", "M20 16H6", "M9 13l-3 3 3 3"),
    Back("M15 5l-7 7 7 7"),
    ChevronRight("M9 5l7 7-7 7"),
    ChevronDown("M6 9l6 6 6-6"),
    Close("M6 6l12 12", "M18 6 6 18"),
    Send("M4 12 20 4l-6 16-3-7z", "M11 13l9-9"),
    Stop("M7 7h10v10H7z"),
    Calendar("M4 6h16v14H4z", "M4 10h16", "M8 3v4", "M16 3v4"),
    Check("M5 12.5l4.5 4.5L19 7"),
    Logout("M14 4h5v16h-5", "M10 8l-4 4 4 4", "M6 12h10"),
    Moon("M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"),

    // categories
    Food("M3 11h18a9 9 0 0 1-18 0z", "M8 4c0 2 1 2 1 4", "M12 3c0 2 1 2 1 4", "M16 4c0 2 1 2 1 4"),
    Coffee("M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z", "M16 10h1.5a2.5 2.5 0 0 1 0 5H16", "M8 3v3", "M12 3v3"),
    Cart("M3 4h2.5l2.2 10.5h10.6L20 8H6.6", "M10.7 19a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0", "M17.7 19a1.2 1.2 0 1 1-2.4 0a1.2 1.2 0 1 1 2.4 0"),
    Bag("M5 8h14l-1 12H6z", "M9 8V6a3 3 0 0 1 6 0v2"),
    Bolt("M13 3 5 13h6l-1 8 8-10h-6z"),
    House("M4 11 12 4l8 7", "M6 10v10h12V10", "M10 20v-6h4v6"),
    Globe("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M3 12h18", "M12 3c3 3 3 15 0 18", "M12 3c-3 3-3 15 0 18"),
    Suitcase("M4 8h16v11H4z", "M9 8V5h6v3", "M4 13h16"),
    Car("M5 16v-5l2-5h10l2 5v5", "M3 16h18", "M8.5 19a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0", "M18.5 19a1.5 1.5 0 1 1-3 0a1.5 1.5 0 1 1 3 0"),
    Fuel("M5 20V5h9v15", "M5 10h9", "M14 8l4 3v6a1.5 1.5 0 0 0 3 0V9l-3-3", "M3 20h13"),
    Card("M3 6h18v12H3z", "M3 10h18", "M7 15h4"),
    Gift("M4 10h16v10H4z", "M3 7h18v3H3z", "M12 7v13", "M12 7c-2-4-6-3-5 0", "M12 7c2-4 6-3 5 0"),
    Heart("M12 20s-7-4.5-8.5-9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 4c-1.5 4.5-8.5 9-8.5 9z"),
    Ticket("M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z", "M14 7v10"),
    Tag("M3 12V4h8l10 10-8 8z", "M8.6 7.5a1.1 1.1 0 1 1-2.2 0a1.1 1.1 0 1 1 2.2 0"),
    Cash("M3 7h18v10H3z", "M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5", "M6 10v4", "M18 10v4"),
    Brick("M3 5h18v14H3z", "M3 9.7h18", "M3 14.3h18", "M9 5v4.7", "M15 9.7v4.6", "M9 14.3V19"),
    Wallet("M3 7h16a2 2 0 0 1 2 2v9H3z", "M3 7l12-3v3", "M16 12.5h2"),
    Undo("M4 4v5h5", "M5 9a8 8 0 1 1-1 5"),
    Coin("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M15 8.5h-4.5a1.8 1.8 0 0 0 0 3.5h3a1.8 1.8 0 0 1 0 3.5H9", "M12 6.5v11"),
    Pulse("M3 12h4l2-5 4 10 2-5h6"),
    Book("M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z", "M4 19V5"),
    Phone("M7 3h10v18H7z", "M11 18h2"),
}

private val parsed = HashMap<Glyph, List<Path>>()
private fun Glyph.paths(): List<Path> = parsed.getOrPut(this) { d.map { PathParser().parsePathString(it).toPath() } }

/**
 * Draws [glyph] with a stroke-by-stroke draw-on when it first appears, replayed whenever [replayKey]
 * changes (e.g. a nav item becoming selected, a refresh being tapped).
 */
@Composable
fun AnimatedIcon(glyph: Glyph, size: Dp = 22.dp, color: Color = p.text, stroke: Float = 1.8f, replayKey: Any? = Unit,
                 modifier: Modifier = Modifier) {
    val paths = remember(glyph) { glyph.paths() }
    val progress = remember(glyph) { paths.map { Animatable(0f) } }
    LaunchedEffect(glyph, replayKey) {
        progress.forEachIndexed { i, a ->
            launch {
                a.snapTo(0f)
                delay(i * 70L)
                a.animateTo(1f, tween(420, easing = FastOutSlowInEasing))
            }
        }
    }
    val measure = remember { PathMeasure() }
    Canvas(modifier.size(size)) {
        val k = this.size.minDimension / 24f
        scale(k, pivot = androidx.compose.ui.geometry.Offset.Zero) {
            paths.forEachIndexed { i, path ->
                val t = progress[i].value
                if (t <= 0f) return@forEachIndexed
                val drawn = if (t >= 1f) path else Path().also { seg ->
                    measure.setPath(path, false)
                    measure.getSegment(0f, measure.length * t, seg, true)
                }
                drawPath(drawn, color, style = Stroke(width = stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
    }
}

/** Category → icon by keyword, so user-made categories still get a sensible glyph. */
fun categoryGlyph(cat: String?): Glyph {
    val c = cat?.lowercase()?.trim() ?: return Glyph.Tag
    return when {
        listOf("credit card", "card").any { it in c } -> Glyph.Card
        listOf("snack", "coffee", "tea", "cafe").any { it in c } -> Glyph.Coffee
        listOf("food", "lunch", "dinner", "breakfast", "restaurant", "swiggy", "zomato", "eat").any { it in c } -> Glyph.Food
        listOf("grocer", "vegetable", "mart").any { it in c } -> Glyph.Cart
        listOf("shop", "cloth", "amazon").any { it in c } -> Glyph.Bag
        listOf("mobile", "phone").any { it in c } -> Glyph.Phone
        listOf("house building", "construct", "brick").any { it in c } -> Glyph.Brick
        listOf("rent", "home", "house").any { it in c } -> Glyph.House
        "trip" in c -> Glyph.Suitcase
        listOf("travel", "flight", "holiday").any { it in c } -> Glyph.Globe
        listOf("petrol", "fuel", "diesel").any { it in c } -> Glyph.Fuel
        listOf("transport", "cab", "uber", "ola", "auto", "metro", "taxi").any { it in c } -> Glyph.Car
        listOf("bill", "electric", "utility", "recharge", "internet", "wifi").any { it in c } -> Glyph.Bolt
        listOf("invest", "sip", "stock", "mutual").any { it in c } -> Glyph.Holdings
        listOf("dividend", "cashback", "interest").any { it in c } -> Glyph.Coin
        listOf("salary", "paycheck", "income").any { it in c } -> Glyph.Wallet
        "refund" in c -> Glyph.Undo
        listOf("friend", "others", "family", "people").any { it in c } -> Glyph.People
        listOf("for me", "gift").any { it in c } -> Glyph.Gift
        listOf("date", "love").any { it in c } -> Glyph.Heart
        listOf("leisure", "movie", "entertain", "fun", "netflix").any { it in c } -> Glyph.Ticket
        listOf("atm", "cash", "withdraw").any { it in c } -> Glyph.Cash
        listOf("health", "medical", "doctor", "pharma", "gym").any { it in c } -> Glyph.Pulse
        listOf("educat", "book", "course").any { it in c } -> Glyph.Book
        listOf("transfer", "self").any { it in c } -> Glyph.Swap
        else -> Glyph.Tag
    }
}

