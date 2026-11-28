package com.paisaa.tracker.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.User
import com.paisaa.tracker.res.Res
import com.paisaa.tracker.res.ic3d_tile_people
import com.paisaa.tracker.res.ic3d_tile_recurring
import com.paisaa.tracker.res.ic3d_tile_settings
import com.paisaa.tracker.res.ic3d_tile_trends
import org.jetbrains.compose.resources.painterResource

/** Screens outside the tab bar: the AI chat (pig button) and the profile-picture menu entries. */
enum class MorePage(val title: String) {
    Chat("Paisaa bolega"), Trends("Trends"), People("People"), Recurring("Recurring"), Settings("Settings"),
}

/** A MorePage shown over the tabs, with a back button. */
@Composable
fun MorePageScreen(user: User, page: MorePage, contentPadding: PaddingValues, onBack: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(top = contentPadding.calculateTopPadding())) {
        GlassIconButton(Glyph.Back, onBack, Modifier.padding(start = Dim.gutter, top = 4.dp, bottom = 4.dp), contentDescription = "Back")
        val inner = PaddingValues(bottom = contentPadding.calculateBottomPadding())
        when (page) {
            MorePage.Recurring -> RecurringScreen(inner)
            MorePage.Trends -> TrendsScreen(inner)
            MorePage.Chat -> ChatScreen(inner)
            MorePage.People -> PeopleScreen(inner)
            MorePage.Settings -> SettingsScreen(user, inner)
        }
    }
}

/** Menu under the profile picture. The AI chat is left out: it has its own button in the tab bar. */
@Composable
fun ProfileMenu(expanded: Boolean, onDismiss: () -> Unit, onOpen: (MorePage) -> Unit) {
    DropdownMenu(expanded, onDismiss, containerColor = p.surface, shape = RoundedCornerShape(Dim.radius)) {
        MorePage.entries.filter { it != MorePage.Chat }.forEach { mp ->
            val art = when (mp) {
                MorePage.Trends -> Res.drawable.ic3d_tile_trends; MorePage.People -> Res.drawable.ic3d_tile_people
                MorePage.Recurring -> Res.drawable.ic3d_tile_recurring; else -> Res.drawable.ic3d_tile_settings
            }
            DropdownMenuItem(
                { Text(mp.title, fontFamily = fonts.body, fontWeight = FontWeight.Medium, fontSize = 16.sp, color = p.text) },
                { onDismiss(); onOpen(mp) },
                leadingIcon = { Image(painterResource(art), null, Modifier.size(32.dp)) },
                modifier = Modifier.height(56.dp),
            )
        }
    }
}
