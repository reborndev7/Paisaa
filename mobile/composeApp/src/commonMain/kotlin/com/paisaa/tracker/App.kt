package com.paisaa.tracker

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.automirrored.rounded.ShowChart
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.AuthState
import com.paisaa.tracker.data.Auth
import com.paisaa.tracker.data.User
import com.paisaa.tracker.ui.ErrorBox
import com.paisaa.tracker.ui.HomeScreen
import com.paisaa.tracker.ui.LedgerScreen
import com.paisaa.tracker.ui.MorePage
import com.paisaa.tracker.ui.MoreScreen
import com.paisaa.tracker.ui.SystemBack
import com.paisaa.tracker.ui.Toast
import com.paisaa.tracker.ui.LoadingBox
import com.paisaa.tracker.ui.LoginScreen
import com.paisaa.tracker.ui.PaisaaTheme
import com.paisaa.tracker.ui.displayStyle
import com.paisaa.tracker.ui.p

private enum class Tab(val label: String, val icon: ImageVector) {
    Home("Home", Icons.Rounded.Home),
    Ledger("Ledger", Icons.AutoMirrored.Rounded.ReceiptLong),
    Holdings("Holdings", Icons.AutoMirrored.Rounded.ShowChart),
    Wealth("Wealth", Icons.Rounded.AccountBalance),
    More("More", Icons.Rounded.MoreHoriz), // Trends, People, Settings
}

@Composable
fun App() {
    // Startup check is kicked off by the platform entry point (MainActivity), which
    // knows whether this launch is the sign-in redirect.
    val state by Auth.state.collectAsState()
    PaisaaTheme {
        Box(Modifier.fillMaxSize().background(p.bg)) {
            when (val s = state) {
                AuthState.Loading -> LoadingBox(Modifier.fillMaxSize())
                is AuthState.SignedOut -> LoginScreen(s.error)
                is AuthState.Offline -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { ErrorBox(s.error) { Auth.refresh() } }
                is AuthState.SignedIn -> MainShell(s.user)
            }
        }
    }
}

@Composable
private fun MainShell(user: User) {
    var tab by rememberSaveable { mutableStateOf(Tab.Home) }
    var morePage by rememberSaveable { mutableStateOf<MorePage?>(null) }
    SystemBack(enabled = morePage != null || tab != Tab.Home) {
        if (morePage != null) morePage = null else tab = Tab.Home
    }
    Scaffold(
        containerColor = p.bg,
        snackbarHost = { SnackbarHost(Toast.host) },
        bottomBar = {
            NavigationBar(containerColor = p.surface, tonalElevation = 0.dp) {
                Tab.entries.forEach { t ->
                    NavigationBarItem(
                        selected = tab == t, onClick = { if (tab == t && t == Tab.More) morePage = null; tab = t },
                        icon = { Icon(t.icon, null) },
                        label = { Text(t.label, fontSize = 11.sp, fontWeight = if (tab == t) FontWeight.Bold else FontWeight.Medium) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = p.accentDeep, selectedTextColor = p.accentDeep, indicatorColor = p.accentLight,
                            unselectedIconColor = p.text2, unselectedTextColor = p.text2,
                        ),
                    )
                }
            }
        },
    ) { padding ->
        when (tab) {
            Tab.Home -> HomeScreen(user, padding) { tab = Tab.Ledger }
            Tab.Ledger -> LedgerScreen(padding)
            Tab.More -> MoreScreen(user, padding, morePage to { morePage = it })
            else -> ComingSoon(tab.label, padding)
        }
    }
}

/** Placeholder until that tab's phase lands. */
@Composable
private fun ComingSoon(title: String, padding: PaddingValues) {
    Column(
        Modifier.fillMaxSize().padding(padding).padding(24.dp),
        verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(title, style = displayStyle(28))
        Text("Coming in the next build.", color = p.text2, modifier = Modifier.padding(top = 8.dp))
    }
}
