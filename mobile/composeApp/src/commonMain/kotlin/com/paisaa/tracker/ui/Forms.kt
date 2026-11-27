package com.paisaa.tracker.ui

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
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = p.surface) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().navigationBarsPadding()
                .padding(horizontal = 20.dp).padding(bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(title, style = displayStyle(22))
            content()
        }
    }
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = p.accent, unfocusedBorderColor = p.border, focusedLabelColor = p.accentDeep,
    unfocusedContainerColor = p.surface, focusedContainerColor = p.surface, cursorColor = p.accent,
)

@Composable
fun TextInput(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, placeholder: String? = null,
              keyboard: KeyboardType = KeyboardType.Text, singleLine: Boolean = true) {
    OutlinedTextField(
        value, onChange, modifier.fillMaxWidth(), label = { Text(label) }, singleLine = singleLine,
        placeholder = placeholder?.let { { Text(it, color = p.text3) } },
        keyboardOptions = KeyboardOptions(keyboardType = keyboard), shape = RoundedCornerShape(14.dp), colors = fieldColors(),
    )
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
        OutlinedTextField(
            value = if (value.isEmpty()) "" else display(value), onValueChange = {}, readOnly = true, label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) }, singleLine = true,
            modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable),
            shape = RoundedCornerShape(14.dp), colors = fieldColors(),
        )
        ExposedDropdownMenu(open, { open = false }, containerColor = p.surface) {
            options.forEach { o -> DropdownMenuItem(text = { Text(display(o)) }, onClick = { onSelect(o); open = false }) }
        }
    }
}

/** ISO date (yyyy-MM-dd) field with the Material date picker. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DateInput(label: String, iso: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    OutlinedTextField(
        fmtDate(iso), {}, modifier.fillMaxWidth(), readOnly = true, label = { Text(label) }, singleLine = true,
        trailingIcon = { IconButton({ open = true }) { Icon(Icons.Rounded.CalendarMonth, "Pick date", tint = p.text2) } },
        shape = RoundedCornerShape(14.dp), colors = fieldColors(),
    )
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

@Composable
fun ToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit, hint: String? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label, fontWeight = FontWeight.SemiBold, color = p.text)
            if (hint != null) Text(hint, fontSize = 12.sp, color = p.text2)
        }
        Switch(checked, onChange, colors = SwitchDefaults.colors(checkedTrackColor = p.accent, checkedThumbColor = p.onAccent))
    }
}

@Composable
fun SheetButtons(primary: String, enabled: Boolean, busy: Boolean, onPrimary: () -> Unit, onCancel: () -> Unit, onDelete: (() -> Unit)? = null) {
    Spacer(Modifier.height(4.dp))
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (onDelete != null) OutlinedButton(onDelete, shape = RoundedCornerShape(999.dp)) { Text("Delete", color = p.danger) }
        Spacer(Modifier.weight(1f))
        TextButton(onCancel) { Text("Cancel", color = p.text2) }
        Button(
            onPrimary, enabled = enabled && !busy, shape = RoundedCornerShape(999.dp),
            colors = ButtonDefaults.buttonColors(containerColor = p.accent, contentColor = p.onAccent),
        ) { Text(if (busy) "Saving…" else primary, fontWeight = FontWeight.Bold) }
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
