package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.fmtDate
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import kotlinx.datetime.Instant
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atStartOfDayIn
import kotlinx.datetime.toLocalDateTime

/** App-wide snackbar, the native stand-in for the web's toast(). */
object Toast {
    val host = SnackbarHostState()
    private val scope = MainScope()
    fun show(message: String) { scope.launch { host.currentSnackbarData?.dismiss(); host.showSnackbar(message) } }
}

/** Bottom sheet with a title, scrollable form body, and keyboard-aware padding. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FormSheet(title: String, onDismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = if (p.isDark) Color(0xFF1A1A1A) else Color(0xFFFCFDFE), shape = RoundedCornerShape(topStart = Dim.radius + 6.dp, topEnd = Dim.radius + 6.dp),
        dragHandle = { Box(Modifier.padding(top = 10.dp, bottom = 6.dp).size(36.dp, 4.dp).clip(RoundedCornerShape(2.dp)).background(p.text3.copy(alpha = 0.5f))) }) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().navigationBarsPadding()
                .padding(horizontal = Dim.gutter).padding(top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            FitText(title, displayStyle(24), Modifier.padding(bottom = 4.dp))
            content()
        }
    }
}

// Fields: static label above a 52dp well. Filled and empty fields look the same; focus shows as an accent border.
private val FieldShape = RoundedCornerShape(Dim.radiusSm)
private val FieldHeight = 52.dp

@Composable
private fun FieldFrame(label: String, modifier: Modifier, focused: Boolean = false, onClick: (() -> Unit)? = null,
                       trailing: (@Composable () -> Unit)? = null, content: @Composable () -> Unit) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FitText(label, TextStyle(fontFamily = fonts.body, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = p.text2))
        Row(
            Modifier.fillMaxWidth().height(FieldHeight).clip(FieldShape)
                .background(if (p.isDark) Color.White.copy(alpha = 0.05f) else Color(0xFF1B2B45).copy(alpha = 0.04f))
                .border(if (focused) 1.5.dp else 1.dp, if (focused) p.accent else p.border.copy(alpha = if (p.isDark) 0.5f else 0.9f), FieldShape)
                .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
                .padding(start = 14.dp, end = if (trailing != null) 10.dp else 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f)) { content() }
            trailing?.invoke()
        }
    }
}

@Composable
private fun FieldValue(text: String, placeholder: String) =
    FitText(text.ifEmpty { placeholder }, bodyStyle().copy(color = if (text.isEmpty()) p.text3 else p.text))

@Composable
fun TextInput(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, placeholder: String? = null,
              keyboard: KeyboardType = KeyboardType.Text, singleLine: Boolean = true) {
    val src = remember { MutableInteractionSource() }
    val focused by src.collectIsFocusedAsState()
    FieldFrame(label, modifier.fillMaxWidth(), focused) {
        if (value.isEmpty() && placeholder != null) FitText(placeholder, bodyStyle().copy(color = p.text3))
        BasicTextField(value, onChange, Modifier.fillMaxWidth(), singleLine = true, textStyle = bodyStyle(), interactionSource = src,
            keyboardOptions = KeyboardOptions(keyboardType = keyboard), cursorBrush = SolidColor(p.accent))
    }
}

/** Rupee amount: digits and one decimal point only. */
@Composable
fun AmountInput(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) =
    TextInput(label, value, { v -> if (v.isEmpty() || Regex("""\d*\.?\d{0,2}""").matches(v)) onChange(v) }, modifier, "0", KeyboardType.Decimal)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SelectInput(label: String, value: String, options: List<String>, onSelect: (String) -> Unit, modifier: Modifier = Modifier,
                display: (String) -> String = { it }) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(open, { open = it }, modifier) {
        FieldFrame(label, Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable), open,
            trailing = { AnimatedIcon(Glyph.ChevronDown, 18.dp, p.text2, replayKey = open) }) {
            FieldValue(if (value.isEmpty()) "" else display(value), "Select")
        }
        ExposedDropdownMenu(open, { open = false }, containerColor = p.surface, shape = RoundedCornerShape(Dim.radiusSm)) {
            options.forEach { o -> DropdownMenuItem(text = { Text(display(o), maxLines = 1, color = p.text, fontFamily = fonts.body) }, onClick = { onSelect(o); open = false }) }
        }
    }
}

/** ISO date (yyyy-MM-dd) field with the Material date picker. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateInput(label: String, iso: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    FieldFrame(label, modifier.fillMaxWidth(), open, onClick = { open = true }, trailing = { AnimatedIcon(Glyph.Calendar, 20.dp, p.text2) }) {
        FieldValue(fmtDate(iso), "Pick a date")
    }
    if (open) {
        val start = runCatching { LocalDate.parse(iso).atStartOfDayIn(TimeZone.UTC).toEpochMilliseconds() }.getOrNull()
        val state = rememberDatePickerState(initialSelectedDateMillis = start)
        DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                TextButton({
                    state.selectedDateMillis?.let { onChange(Instant.fromEpochMilliseconds(it).toLocalDateTime(TimeZone.UTC).date.toString()) }
                    open = false
                }) { Text("OK", color = p.accentDeep, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton({ open = false }) { Text("Cancel", color = p.text2) } },
        ) { DatePicker(state) }
    }
}

/** Plain row, no box: label left, switch right. */
@Composable
fun ToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit, hint: String? = null) {
    Row(Modifier.fillMaxWidth().height(FieldHeight).clip(FieldShape).clickable { onChange(!checked) }, verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            FitText(label, bodyStyle())
            if (hint != null) FitText(hint, metaStyle())
        }
        Switch(checked, onChange, colors = SwitchDefaults.colors(checkedTrackColor = p.accent, checkedThumbColor = p.onAccent,
            uncheckedTrackColor = p.border.copy(alpha = 0.6f), uncheckedBorderColor = Color.Transparent, uncheckedThumbColor = Color.White))
    }
}

@Composable
fun SheetButtons(primary: String, enabled: Boolean, busy: Boolean, onPrimary: () -> Unit, onCancel: () -> Unit, onDelete: (() -> Unit)? = null) {
    Spacer(Modifier.height(8.dp))
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (onDelete != null) GlassButton("Delete", onDelete, Modifier.weight(1f), tone = Tone.Danger)
        GlassButton("Cancel", onCancel, Modifier.weight(1f), tone = Tone.Plain)
        GlassButton(if (busy) "Saving" else primary, onPrimary, Modifier.weight(1.4f), enabled = enabled && !busy)
    }
}

@Composable
fun ConfirmDialog(title: String, text: String, confirm: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss, containerColor = p.surface,
        title = { Text(title, style = displayStyle(20)) }, text = { Text(text, color = p.text2) },
        confirmButton = { TextButton({ onConfirm(); onDismiss() }) { Text(confirm, color = p.danger, fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(onDismiss) { Text("Cancel", color = p.text2) } },
    )
}
