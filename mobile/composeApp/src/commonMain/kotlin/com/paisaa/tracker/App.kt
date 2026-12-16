package com.paisaa.tracker

import com.paisaa.tracker.ui.Dim
import com.paisaa.tracker.ui.labelStyle
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.Outbox
import androidx.compose.animation.core.animateFloatAsState
import com.paisaa.tracker.ui.ExpenseSheet
import com.paisaa.tracker.ui.IncomeSheet
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import com.paisaa.tracker.ui.PaymentPopupCard
import com.paisaa.tracker.ui.ResumeTick
import com.paisaa.tracker.data.EmailAlerts
import com.paisaa.tracker.data.PendingTxn
import com.paisaa.tracker.data.ReviewQueue
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.SnackbarHost
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Auth
import com.paisaa.tracker.data.AuthState
import com.paisaa.tracker.data.User
import androidx.compose.foundation.Image
import org.jetbrains.compose.resources.painterResource
import com.paisaa.tracker.res.Res
import com.paisaa.tracker.res.ai_pig
import com.paisaa.tracker.ui.AnimatedIcon
import com.paisaa.tracker.ui.ErrorBox
import com.paisaa.tracker.ui.FitText
import com.paisaa.tracker.ui.Glyph
import com.paisaa.tracker.ui.HoldingsScreen
import com.paisaa.tracker.ui.HomeScreen
import com.paisaa.tracker.ui.LedgerScreen
import com.paisaa.tracker.ui.LightField
import com.paisaa.tracker.ui.LoginScreen
import com.paisaa.tracker.ui.MorePage
import com.paisaa.tracker.ui.MorePageScreen
import com.paisaa.tracker.ui.PaisaaTheme
import com.paisaa.tracker.ui.SkeletonScreen
import com.paisaa.tracker.ui.SystemBack
import com.paisaa.tracker.ui.Toast
import com.paisaa.tracker.ui.UpdatePrompt
import com.paisaa.tracker.ui.WealthScreen
import com.paisaa.tracker.ui.fonts
import com.paisaa.tracker.ui.glass
import com.paisaa.tracker.ui.p
import com.paisaa.tracker.ui.pressable
import androidx.compose.animation.core.Animatable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import com.paisaa.tracker.ui.Backdrop
import com.paisaa.tracker.ui.LiquidGlass
import com.paisaa.tracker.ui.backdropSource
import com.paisaa.tracker.ui.liquidAccent
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Spacer
import com.paisaa.tracker.ui.rememberBackdrop
import kotlin.math.abs
import kotlin.math.roundToInt

private enum class Tab(val label: String, val icon: Glyph) {
    Home("Home", Glyph.Home), Ledger("Ledger", Glyph.Ledger), Holdings("Holdings", Glyph.Holdings),
    Wealth("Wealth", Glyph.Wealth),
}

@Composable
fun App() {
    val state by Auth.state.collectAsState()
    PaisaaTheme {
        Box(Modifier.fillMaxSize()) {
            LightField()
            when (val s = state) {
                AuthState.Loading -> Box(Modifier.fillMaxSize().padding(WindowInsets.statusBars.asPaddingValues()).padding(20.dp)) { SkeletonScreen() }
                is AuthState.SignedOut -> LoginScreen(s.error)
                is AuthState.Offline -> Box(Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) { ErrorBox(s.error) { Auth.refresh() } }
                is AuthState.SignedIn -> MainShell(s.user)
            }
            UpdatePrompt()
        }
    }
}

@Composable
private fun MainShell(user: User) {
    var tab by rememberSaveable { mutableStateOf(Tab.Home) }
    var morePage by rememberSaveable { mutableStateOf<MorePage?>(null) }
    // From the payment popup (SMS or email): show the Ledger with a pre-filled sheet on top, whatever tab was open.
    LaunchedEffect(PendingTxn.value) { if (PendingTxn.value != null) { tab = Tab.Ledger; morePage = null } }
    SystemBack(enabled = morePage != null || tab != Tab.Home) { if (morePage != null) morePage = null else tab = Tab.Home }
    val backdrop = rememberBackdrop()
    val top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val bottomInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val content = PaddingValues(top = top + 12.dp, bottom = bottomInset + 116.dp)

    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().backdropSource(backdrop)) {
            LightField()
            // Swipe left/right moves between the bottom-nav tabs; tapping a tab slides to it.
            val pager = rememberPagerState(initialPage = tab.ordinal) { Tab.entries.size }
            LaunchedEffect(tab) { if (pager.settledPage != tab.ordinal) pager.animateScrollToPage(tab.ordinal) }
            LaunchedEffect(pager) { snapshotFlow { pager.settledPage }.collect { tab = Tab.entries[it] } }
            HorizontalPager(pager, Modifier.fillMaxSize(), userScrollEnabled = morePage == null) { i ->
                when (Tab.entries[i]) {
                    Tab.Home -> HomeScreen(user, content, openLedger = { tab = Tab.Ledger }, openPage = { morePage = it })
                    Tab.Ledger -> LedgerScreen(content)
                    Tab.Holdings -> HoldingsScreen(content)
                    Tab.Wealth -> WealthScreen(content)
                }
            }
            // Chat and the profile-menu screens sit over the tabs; a tab tap or Back closes them.
            morePage?.let { mp -> Box(Modifier.fillMaxSize()) { LightField(); MorePageScreen(user, mp, content) { morePage = null } } }
        }
        // Status-bar scrim: solid behind the clock, then a short fade so scrolling content slips under it.
        val scrimH = top + 28.dp
        val solid = (top / scrimH).coerceIn(0f, 1f)
        Box(Modifier.fillMaxWidth().height(scrimH).background(Brush.verticalGradient(
            0f to p.bg.copy(alpha = 0.96f), solid to p.bg.copy(alpha = 0.88f), 1f to p.bg.copy(alpha = 0f))))
        PendingTxn.value?.let { t ->
            val close = { PendingTxn.value = null }
            androidx.compose.runtime.key(t) { if (t.credit) IncomeSheet(null, t, close) else ExpenseSheet(null, t, onDismiss = close) }
        }
        // Toasts sit above the sync/offline pill when it's showing, never on top of it.
        SnackbarHost(Toast.host, Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset + if (Outbox.items.isNotEmpty() || Api.offline) 144.dp else 96.dp))
        // Offline queue: retry on resume and every 20 s while anything is waiting; a tap on the pill retries now.
        val syncScope = rememberCoroutineScope()
        val syncNow: () -> Unit = {
            syncScope.launch {
                val n = Outbox.flush { op, why -> Toast.show("Couldn't sync \"${op.label.ifBlank { "entry" }}\": $why") }
                if (n > 0) Toast.show("Synced $n ${if (n == 1) "entry" else "entries"}")
            }
        }
        LaunchedEffect(ResumeTick.value) { while (true) { if (Outbox.items.isNotEmpty()) syncNow(); kotlinx.coroutines.delay(20_000) } }
        val pending = Outbox.items.size
        if (pending > 0 || Api.offline) {
            Row(Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset + 100.dp).height(36.dp)
                .glass(RoundedCornerShape(Dim.radiusSm), elevation = 8.dp).pressable(syncNow).padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically) {
                AnimatedIcon(Glyph.Refresh, 16.dp, if (Api.offline) p.warning else p.accentDeep)
                Spacer(Modifier.width(8.dp))
                FitText(when {
                    pending > 0 && Api.offline -> "Offline · $pending waiting to sync"
                    pending > 0 -> "$pending waiting to sync"
                    else -> "Offline · showing saved data"
                }, labelStyle().copy(color = p.text, fontSize = 13.sp))
            }
        }
        // Card/bank email alerts (Gmail script → backend): same popup as SMS, shown inside the app.
        val scope = rememberCoroutineScope()
        LaunchedEffect(ResumeTick.value) { EmailAlerts.refresh() }
        EmailAlerts.queue.firstOrNull()?.let { (id, txn) ->
            Box(Modifier.align(Alignment.TopCenter).padding(top = top)) {
                androidx.compose.runtime.key(id) {
                    PaymentPopupCard(txn,
                        onAdd = { ReviewQueue.consume(txn); PendingTxn.value = txn; scope.launch { EmailAlerts.done(id); EmailAlerts.refresh() } },
                        onIgnore = { scope.launch { EmailAlerts.done(id) } })
                }
            }
        }
        GlassTabBar(tab, morePage == MorePage.Chat, backdrop, Modifier.align(Alignment.BottomCenter).padding(start = 16.dp, end = 16.dp, bottom = bottomInset + 14.dp),
            onAi = { morePage = MorePage.Chat }) {
            morePage = null
            tab = it
        }
    }
}

/**
 * Liquid-glass tab bar: an icon-only capsule that refracts the content behind it, the active tab marked by
 * a glossy blue orb that springs between tabs (stretching with speed), plus a separate round glass button
 * for the AI assistant.
 */
@Composable
private fun GlassTabBar(selected: Tab, aiOpen: Boolean, backdrop: Backdrop, modifier: Modifier, onAi: () -> Unit, onSelect: (Tab) -> Unit) {
    val shadow = Color(0xFF3A5E99).copy(alpha = if (p.isDark) 0.45f else 0.18f)
    Row(modifier.fillMaxWidth().height(72.dp), verticalAlignment = Alignment.CenterVertically) {
        BoxWithConstraints(Modifier.weight(1f).fillMaxHeight().shadow(16.dp, RoundedCornerShape(22.dp), ambientColor = shadow, spotColor = shadow)) {
            LiquidGlass(backdrop, Modifier.fillMaxSize(), cornerRadius = 22.dp, refraction = 26.dp, blur = 7.dp, frost = 0.38f)
            // Measured on the icons themselves (25dp): the pill's inline padding (edge to first/last icon) equals its block
            // padding (top/bottom edge to icon); the icons share the space between evenly. Lens and tap areas are centred on each icon.
            val n = Tab.entries.size
            val orb = 56.dp
            val icon = 25.dp
            val pad = (maxHeight - icon) / 2
            val gap = (maxWidth - pad * 2 - icon * n) / (n - 1)
            fun centre(i: Int) = pad + icon / 2 + (icon + gap) * i
            val target = with(LocalDensity.current) { (centre(selected.ordinal) - orb / 2).toPx() }
            val x = remember { Animatable(target) }
            // While the AI chat is open the lens stays put and fades out: the pig button is the selection then.
            LaunchedEffect(target, aiOpen) { if (!aiOpen) x.animateTo(target, spring(0.6f, 360f)) }
            val lensAlpha by animateFloatAsState(if (aiOpen) 0f else 1f, tween(180))
            val stretch = (abs(x.velocity) / 3600f).coerceAtMost(0.45f)
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                // Selection is a clear magnifying lens sliding over the bar, not a painted pill.
                LiquidGlass(backdrop, Modifier.offset { IntOffset(x.value.roundToInt(), 0) }
                    .graphicsLayer { scaleX = 1f + stretch; scaleY = 1f - stretch * 0.3f; alpha = lensAlpha }
                    .size(orb), cornerRadius = 16.dp, refraction = 12.dp, blur = 2.dp, magnify = 1.18f,
                    tint = p.accent.copy(alpha = 0.16f), frost = 0.30f)
            }
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                Tab.entries.forEach { t ->
                    val on = !aiOpen && t == selected
                    Box(Modifier.offset(x = centre(t.ordinal) - orb / 2).size(orb).clip(RoundedCornerShape(16.dp)).pressable({ onSelect(t) }), contentAlignment = Alignment.Center) {
                        AnimatedIcon(t.icon, 25.dp, if (on) p.accentDeep else p.text, stroke = if (on) 2.2f else 1.8f, replayKey = on)
                    }
                }
            }
        }
        Spacer(Modifier.width(12.dp))
        // Glass pig: the artwork's blue body is translucent, so the refracted content shows through it.
        val aiScale by animateFloatAsState(if (aiOpen) 1.06f else 1f, tween(200))
        val ring by animateFloatAsState(if (aiOpen) 1f else 0f, tween(200))
        Box(Modifier.size(72.dp).graphicsLayer { scaleX = aiScale; scaleY = aiScale }
            .shadow(if (aiOpen) 22.dp else 16.dp, RoundedCornerShape(20.dp), ambientColor = shadow, spotColor = shadow).clip(RoundedCornerShape(20.dp)).pressable(onAi),
            contentAlignment = Alignment.Center) {
            LiquidGlass(backdrop, Modifier.fillMaxSize(), cornerRadius = 20.dp, refraction = 16.dp, blur = 8.dp, frost = 0.25f)
            Image(painterResource(Res.drawable.ai_pig), "Paisaa bolega", Modifier.fillMaxSize())
            // Selected: accent ring, same role as the lens on the tabs.
            if (ring > 0f) Box(Modifier.fillMaxSize().border(2.5.dp, p.accent.copy(alpha = ring), RoundedCornerShape(20.dp)))
        }
    }
}
