package com.paisaa.tracker.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Auth
import com.paisaa.tracker.data.User

enum class MorePage(val title: String, val emoji: String, val sub: String) {
    Trends("Trends", "📈", "Spending patterns over time"),
    People("People", "🤝", "Loans and splits with friends"),
    Recurring("Recurring", "🔁", "Monthly bills, one-tap posting"),
    Settings("Settings", "⚙️", "Theme, account"),
}

/** Trends, People, Recurring, Settings — the tabs that don't fit the bottom bar. */
@Composable
fun MoreScreen(user: User, contentPadding: PaddingValues, page: Pair<MorePage?, (MorePage?) -> Unit>) {
    val (open, setOpen) = page
    if (open != null) {
        Column(Modifier.fillMaxSize()) {
            IconButton({ setOpen(null) }, Modifier.padding(top = contentPadding.calculateTopPadding(), start = 8.dp)) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back", tint = p.text)
            }
            val inner = PaddingValues(bottom = contentPadding.calculateBottomPadding())
            when (open) {
                MorePage.Recurring -> RecurringScreen(inner)
                MorePage.Settings -> SettingsScreen(user, inner)
                else -> Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(open.title, style = displayStyle(28))
                    Text("Coming in the next build.", color = p.text2, modifier = Modifier.padding(top = 8.dp))
                }
            }
        }
        return
    }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = contentPadding.calculateTopPadding() + 16.dp, bottom = contentPadding.calculateBottomPadding() + 24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item { Text("More", style = displayStyle(32), modifier = Modifier.padding(bottom = 8.dp)) }
        MorePage.entries.forEach { mp ->
            item {
                SoftCard(padding = 16.dp, onClick = { setOpen(mp) }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(mp.emoji, fontSize = 22.sp)
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(mp.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = p.text)
                            Text(mp.sub, fontSize = 12.sp, color = p.text2)
                        }
                        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = p.text3)
                    }
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(user: User, contentPadding: PaddingValues) {
    var confirmLogout by rememberSaveable { mutableStateOf(false) }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = contentPadding.calculateBottomPadding() + 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { Text("Settings", style = displayStyle(32)) }
        item {
            SoftCard {
                Text("Signed in as", fontSize = 12.sp, color = p.text2)
                Text(user.name ?: user.email, fontWeight = FontWeight.Bold, color = p.text, fontSize = 16.sp)
                Text(user.email, fontSize = 13.sp, color = p.text2)
            }
        }
        item {
            SoftCard {
                CardTitle("Appearance")
                val mode = ThemePref.mode.value
                SelectInput("Theme", mode ?: "system", listOf("system", "light", "dark"), { ThemePref.set(it.takeIf { v -> v != "system" }) },
                    display = { mapOf("system" to "Match phone", "light" to "Light", "dark" to "Dark")[it] ?: it })
            }
        }
        item {
            SoftCard(onClick = { confirmLogout = true }) { Text("Sign out", color = p.danger, fontWeight = FontWeight.Bold) }
        }
    }
    if (confirmLogout) ConfirmDialog("Sign out?", "You'll need to sign in with Google again on this phone. Your other devices stay signed in.", "Sign out",
        onConfirm = { Auth.logout() }, onDismiss = { confirmLogout = false })
}
