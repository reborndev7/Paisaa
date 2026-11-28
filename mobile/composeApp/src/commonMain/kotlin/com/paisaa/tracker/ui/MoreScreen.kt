package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.paisaa.tracker.data.User
import com.paisaa.tracker.res.Res
import com.paisaa.tracker.res.ai_pig
import com.paisaa.tracker.res.ic3d_tile_trends
import com.paisaa.tracker.res.ic3d_tile_people
import com.paisaa.tracker.res.ic3d_tile_recurring
import com.paisaa.tracker.res.ic3d_tile_settings
import androidx.compose.foundation.Image
import org.jetbrains.compose.resources.painterResource

enum class MorePage(val title: String, val icon: Glyph, val tint: Long) {
    Chat("Paisaa bolega", Glyph.Assistant, 0xFF3A86E8),
    Trends("Trends", Glyph.Trends, 0xFF4FB8AE),
    People("People", Glyph.People, 0xFF8C7BEA),
    Recurring("Recurring", Glyph.Recurring, 0xFF3FA7D6),
    Settings("Settings", Glyph.Settings, 0xFF6F86B0),
}

/** Hub for the screens that don't fit the tab bar: a featured AI tile, then a 2×2 grid of big icon tiles. */
@Composable
fun MoreScreen(user: User, contentPadding: PaddingValues, page: Pair<MorePage?, (MorePage?) -> Unit>) {
    val (open, setOpen) = page
    if (open != null) {
        Column(Modifier.fillMaxSize().padding(top = contentPadding.calculateTopPadding())) {
            GlassIconButton(Glyph.Back, { setOpen(null) }, Modifier.padding(start = Dim.gutter, top = 4.dp, bottom = 4.dp), contentDescription = "Back")
            val inner = PaddingValues(bottom = contentPadding.calculateBottomPadding())
            when (open) {
                MorePage.Recurring -> RecurringScreen(inner)
                MorePage.Trends -> TrendsScreen(inner)
                MorePage.Chat -> ChatScreen(inner)
                MorePage.People -> PeopleScreen(inner)
                MorePage.Settings -> SettingsScreen(user, inner)
            }
        }
        return
    }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = contentPadding.calculateTopPadding() + 8.dp, bottom = contentPadding.calculateBottomPadding()),
        verticalArrangement = Arrangement.spacedBy(Dim.gap),
    ) {
        item { ScreenTitle("More") }
        item {
            // Featured: the assistant, with a large glossy icon.
            Row(Modifier.fillMaxWidth().height(116.dp).glass(RoundedCornerShape(Dim.radius)).pressable({ setOpen(MorePage.Chat) }).padding(horizontal = 20.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(Res.drawable.ai_pig), null, Modifier.size(80.dp))
                Spacer(Modifier.width(18.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    FitText(MorePage.Chat.title, displayStyle(20))
                    FitText("Ask about your money", labelStyle())
                }
                AnimatedIcon(Glyph.ChevronRight, 20.dp, p.text3)
            }
        }
        val rest = MorePage.entries.drop(1)
        rest.chunked(2).forEach { pair ->
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(Dim.gap)) {
                    pair.forEach { mp -> BigTile(mp, Modifier.weight(1f)) { setOpen(mp) } }
                }
            }
        }
    }
}

@Composable
private fun BigTile(mp: MorePage, modifier: Modifier, onClick: () -> Unit) {
    val c = Color(mp.tint)
    Column(modifier.height(148.dp).glass(RoundedCornerShape(Dim.radius)).pressable(onClick).padding(18.dp), verticalArrangement = Arrangement.SpaceBetween) {
        val art = when (mp) {
            MorePage.Trends -> Res.drawable.ic3d_tile_trends; MorePage.People -> Res.drawable.ic3d_tile_people
            MorePage.Recurring -> Res.drawable.ic3d_tile_recurring; else -> Res.drawable.ic3d_tile_settings
        }
        Image(painterResource(art), null, Modifier.size(64.dp))
        FitText(mp.title, displayStyle(17))
    }
}
