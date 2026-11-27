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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.Auth
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.Settings
import com.paisaa.tracker.data.User
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.monthKeyNow
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

@Serializable
private data class BudgetUse(val id: String = "", val category: String = "", @SerialName("monthly_limit") val limit: Double = 0.0,
                             @SerialName("alert_pct") val alertPct: Int = 80, val spent: Double = 0.0, val pct: Int = 0)

@Serializable private data class BudgetBody(val category: String, @SerialName("monthly_limit") val limit: Double, @SerialName("alert_pct") val alertPct: Int)

@Serializable
private data class LabelItem(val id: String = "", val type: String? = null, val label: String = "", val emoji: String? = null)

@Serializable private data class NewLabel(val type: String? = null, val label: String, val emoji: String)
@Serializable private data class EditLabel(val label: String, val emoji: String)

/** frontend/src/tabs/Settings.jsx: theme, budgets, categories, payment modes, banks, account. */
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
                SelectInput("Theme", ThemePref.mode.value ?: "system", listOf("system", "light", "dark"), { ThemePref.set(it.takeIf { v -> v != "system" }) },
                    display = { mapOf("system" to "Match phone", "light" to "Light", "dark" to "Dark")[it] ?: it })
            }
        }
        item { BudgetsCard() }
        item { LabelsCard() }
        item { BanksCard() }
        item {
            SoftCard {
                CardTitle("Import & export")
                Text("Excel import, Groww holdings import and exports are on the website for now (paisaa-tracker.vercel.app → Settings). Changes show up here straight away.",
                    fontSize = 13.sp, color = p.text2, lineHeight = 19.sp)
            }
        }
        item { SoftCard(onClick = { confirmLogout = true }) { Text("Sign out", color = p.danger, fontWeight = FontWeight.Bold) } }
    }
    if (confirmLogout) ConfirmDialog("Sign out?", "You'll need to sign in with Google again on this phone. Your other devices stay signed in.", "Sign out",
        onConfirm = { Auth.logout() }, onDismiss = { confirmLogout = false })
}

@Composable
private fun rememberAction(): (String, suspend () -> Unit) -> Unit {
    val scope = rememberCoroutineScope()
    return { msg, block -> scope.launch { try { block(); Toast.show(msg); DataVersion.bump() } catch (e: Exception) { Toast.show(e.message ?: "Failed") } } }
}

@Composable
private fun BudgetsCard() {
    var budgets by remember { mutableStateOf<List<BudgetUse>>(emptyList()) }
    var adding by remember { mutableStateOf(false) }
    val act = rememberAction()
    val version = DataVersion.value
    LaunchedEffect(version) { budgets = runCatching { Api.get<List<BudgetUse>>("/analytics/budgets/${monthKeyNow()}") }.getOrDefault(budgets) }

    SoftCard {
        CardTitle("Monthly budgets") { TextButton({ adding = true }) { Text("+ Add", color = p.accentDeep, fontWeight = FontWeight.Bold) } }
        if (budgets.isEmpty()) EmptyNote("No budgets yet. Set a monthly limit per category to get alerts.")
        budgets.forEach { b ->
            val over = b.pct >= 100; val warn = b.pct >= b.alertPct
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(b.category, fontWeight = FontWeight.SemiBold, color = p.text, modifier = Modifier.weight(1f))
                Text("${fmtINR(b.spent)} / ${fmtINR(b.limit)}", fontSize = 12.sp, color = if (over) p.danger else p.text2, fontFamily = fonts.mono)
                IconButton({ act("Budget removed") { Api.delete<JsonElement>("/budgets/${b.id}") } }) { Icon(Icons.Rounded.Close, "Remove", tint = p.text3) }
            }
            Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(99.dp)).background(p.surface2)) {
                Box(Modifier.fillMaxWidth((b.pct / 100f).coerceIn(0f, 1f)).height(8.dp).clip(RoundedCornerShape(99.dp))
                    .background(if (over) p.danger else if (warn) p.warning else p.success))
            }
        }
    }
    if (adding) {
        LaunchedEffect(Unit) { Vocab.load() }
        val cats = Vocab.current?.expense?.map { it.label }.orEmpty()
        var cat by remember(cats) { mutableStateOf(cats.firstOrNull() ?: "") }
        var limit by remember { mutableStateOf("") }
        var alert by remember { mutableStateOf("80") }
        FormSheet("Add budget", { adding = false }) {
            SelectInput("Category", cat, cats, { cat = it })
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AmountInput("Monthly limit (₹)", limit, { limit = it }, Modifier.weight(1f))
                TextInput("Alert at %", alert, { if (it.length <= 3 && it.all(Char::isDigit)) alert = it }, Modifier.weight(1f),
                    keyboard = androidx.compose.ui.text.input.KeyboardType.Number)
            }
            SheetButtons("Save budget", cat.isNotBlank() && (limit.toDoubleOrNull() ?: 0.0) > 0 && (alert.toIntOrNull() ?: 0) in 1..100, false, onPrimary = {
                act("Budget saved") { Api.post<JsonElement>("/budgets", BudgetBody(cat, limit.toDouble(), alert.toInt()).toJson()) }; adding = false
            }, onCancel = { adding = false })
        }
    }
}

private enum class LabelKind(val title: String) { Expense("Expense"), Income("Income"), Modes("Payment modes") }

/** CategoryManager.jsx + PaymentModeManager.jsx: add, rename (with emoji), delete. */
@Composable
private fun LabelsCard() {
    var kind by remember { mutableStateOf(LabelKind.Expense) }
    var items by remember { mutableStateOf<List<LabelItem>>(emptyList()) }
    var editing by remember { mutableStateOf<LabelItem?>(null) }
    var creating by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<LabelItem?>(null) }
    val act = rememberAction()
    val version = DataVersion.value
    LaunchedEffect(kind, version) {
        items = runCatching {
            if (kind == LabelKind.Modes) Api.get<List<LabelItem>>("/settings/payment-modes")
            else Api.get<List<LabelItem>>("/settings/categories").filter { it.type == kind.name.lowercase() }
        }.getOrDefault(emptyList())
    }
    val base = if (kind == LabelKind.Modes) "/settings/payment-modes" else "/settings/categories"
    fun after(msg: String, block: suspend () -> Unit) = act(msg) { block(); Vocab.load(force = true) }

    SoftCard {
        CardTitle("Categories & modes") { TextButton({ creating = true }) { Text("+ Add", color = p.accentDeep, fontWeight = FontWeight.Bold) } }
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            LabelKind.entries.forEachIndexed { i, k ->
                SegmentedButton(kind == k, { kind = k }, SegmentedButtonDefaults.itemShape(i, LabelKind.entries.size), icon = {}) { Text(k.title, fontSize = 12.sp) }
            }
        }
        Spacer(Modifier.height(6.dp))
        if (items.isEmpty()) EmptyNote("None yet.")
        items.forEach { it ->
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(it.emoji ?: "📦", fontSize = 18.sp)
                Spacer(Modifier.width(10.dp))
                Text(it.label, color = p.text, modifier = Modifier.weight(1f))
                IconButton({ editing = it }) { Icon(Icons.Rounded.Edit, "Rename", tint = p.text2) }
                IconButton({ deleting = it }) { Icon(Icons.Rounded.Close, "Delete", tint = p.text3) }
            }
        }
    }
    if (creating || editing != null) {
        val e = editing
        var label by remember(e) { mutableStateOf(e?.label ?: "") }
        var emoji by remember(e) { mutableStateOf(e?.emoji ?: if (kind == LabelKind.Modes) "💳" else "📦") }
        val close = { creating = false; editing = null }
        FormSheet(if (e == null) "Add ${kind.title.lowercase()}" else "Edit ${e.label}", close) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                TextInput("Emoji", emoji, { emoji = it.take(4) }, Modifier.width(96.dp))
                TextInput("Name", label, { label = it }, Modifier.weight(1f))
            }
            if (e != null) Text("Past transactions keep the old name.", fontSize = 12.sp, color = p.text2)
            SheetButtons(if (e == null) "Add" else "Save", label.isNotBlank(), false, onPrimary = {
                after(if (e == null) "Added" else "Saved") {
                    if (e == null) Api.post<JsonElement>(base, NewLabel(if (kind == LabelKind.Modes) null else kind.name.lowercase(), label.trim(), emoji.ifBlank { "📦" }).toJson())
                    else Api.patch<JsonElement>("$base/${e.id}", EditLabel(label.trim(), emoji.ifBlank { "📦" }).toJson())
                }
                close()
            }, onCancel = close)
        }
    }
    deleting?.let { d ->
        ConfirmDialog("Delete ${d.label}?", "It's removed from your pick lists. Past transactions keep their label.", "Delete",
            onConfirm = { after("Deleted") { Api.delete<JsonElement>("$base/${d.id}") } }, onDismiss = { deleting = null })
    }
}

/** Banks & roles. Primary/secondary drive the ledger's balance columns. Other settings keys are left untouched. */
@Composable
private fun BanksCard() {
    var banks by remember { mutableStateOf<List<JsonObject>?>(null) }
    var dirty by remember { mutableStateOf(false) }
    val act = rememberAction()
    LaunchedEffect(Unit) {
        banks = runCatching { (Api.get<JsonObject>("/settings")["banks"] as? JsonArray)?.mapNotNull { it as? JsonObject } ?: emptyList() }.getOrNull()
    }
    val list = banks ?: return
    fun field(o: JsonObject, k: String) = o[k]?.jsonPrimitive?.contentOrNull ?: ""
    fun set(i: Int, k: String, v: String) { banks = list.toMutableList().also { it[i] = JsonObject(it[i] + (k to JsonPrimitive(v))) }; dirty = true }

    SoftCard {
        CardTitle("Banks")
        Text("Primary and secondary banks get balance columns in the ledger.", fontSize = 12.sp, color = p.text2, modifier = Modifier.padding(bottom = 6.dp))
        list.forEachIndexed { i, b ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 4.dp)) {
                TextInput("Bank", field(b, "name"), { set(i, "name", it) }, Modifier.weight(1.2f))
                SelectInput("Role", field(b, "role").ifBlank { "other" }, listOf("primary", "secondary", "other"), { set(i, "role", it) }, Modifier.weight(1f),
                    display = { it.replaceFirstChar { c -> c.uppercase() } })
                IconButton({ banks = list.filterIndexed { j, _ -> j != i }; dirty = true }) { Icon(Icons.Rounded.Close, "Remove", tint = p.text3) }
            }
        }
        Row {
            TextButton({
                banks = list + JsonObject(mapOf("id" to JsonPrimitive(newRowId()), "name" to JsonPrimitive(""), "role" to JsonPrimitive(if (list.isEmpty()) "primary" else "other")))
                dirty = true
            }) { Text("+ Bank", color = p.accentDeep) }
            Spacer(Modifier.weight(1f))
            TextButton({
                act("Banks saved") { Api.put<JsonElement>("/settings", JsonObject(mapOf("banks" to JsonArray(list.filter { field(it, "name").isNotBlank() })))); Settings.load() }
                dirty = false
            }, enabled = dirty) { Text("Save banks", fontWeight = FontWeight.Bold, color = if (dirty) p.accentDeep else p.text3) }
        }
    }
}

/** Short unique id for a new bank row (the web keys rows by id). */
private fun newRowId(): String = com.paisaa.tracker.Platform.secureRandomBytes(6).joinToString("") { (it.toInt() and 0xFF).toString(16).padStart(2, '0') }
