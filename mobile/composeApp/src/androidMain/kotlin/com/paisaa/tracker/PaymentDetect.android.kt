package com.paisaa.tracker.ui

import android.Manifest
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.PixelFormat
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.provider.Telephony
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import androidx.compose.ui.platform.ComposeView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.savedstate.SavedStateRegistry
import androidx.savedstate.SavedStateRegistryController
import androidx.savedstate.SavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.paisaa.tracker.MainActivity
import com.paisaa.tracker.Platform
import com.paisaa.tracker.data.DetectedTxn
import com.paisaa.tracker.data.parseBankSms
import com.paisaa.tracker.data.ReviewQueue
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.lang.ref.WeakReference

actual object PaymentDetect {
    private lateinit var app: Context
    private var activity = WeakReference<Activity>(null)
    private const val PREF = "detect_sms"
    const val EXTRA = "paisaa.detected_txn"

    fun init(a: Activity) { app = a.applicationContext; activity = WeakReference(a) }

    actual val supported = true
    actual fun enabled() = Platform.getPref(PREF) == "1"
    private fun smsGranted() = ContextCompat.checkSelfPermission(app, Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
    actual fun active() = enabled() && smsGranted() && Settings.canDrawOverlays(app)

    actual fun setEnabled(on: Boolean) {
        Platform.setPref(PREF, if (on) "1" else null)
        if (!on) return
        val a = activity.get() ?: return
        if (!smsGranted()) ActivityCompat.requestPermissions(a, arrayOf(Manifest.permission.RECEIVE_SMS), 41)
        else if (!Settings.canDrawOverlays(a)) openOverlaySettings(a)
    }

    /** Called from MainActivity after the SMS permission dialog, so the overlay step follows straight on. */
    fun afterSmsPermission(a: Activity) { if (enabled() && smsGranted() && !Settings.canDrawOverlays(a)) openOverlaySettings(a) }

    private fun openOverlaySettings(a: Activity) =
        a.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${a.packageName}")))

    // ── Popup over other apps ────────────────────────────────────────────────
    private var shown: View? = null
    private val main = Handler(Looper.getMainLooper())

    fun show(ctx: Context, txn: DetectedTxn, key: String) {
        val c = ctx.applicationContext
        if (!Settings.canDrawOverlays(c)) return
        val wm = c.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        dismiss(wm)
        val owner = OverlayOwner()
        val view = ComposeView(c).apply {
            setViewTreeLifecycleOwner(owner); setViewTreeSavedStateRegistryOwner(owner)
            setContent {
                PaisaaTheme {
                    PaymentPopupCard(txn,
                        onAdd = {
                            ReviewQueue.consume(txn)
                            dismiss(wm)
                            c.startActivity(Intent(c, MainActivity::class.java)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                                .putExtra(EXTRA, Json.encodeToString(txn)))
                        },
                        onIgnore = { ReviewQueue.remove(key); dismiss(wm) })
                }
            }
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        ).apply { gravity = Gravity.TOP; y = 48 }
        owner.start()   // must be resumed before the view attaches, or Compose never starts
        wm.addView(view, params)
        shown = view
        main.postDelayed({ if (shown === view) dismiss(wm) }, 30_000)  // don't linger if ignored
    }

    private fun dismiss(wm: WindowManager) {
        shown?.let { runCatching { wm.removeView(it) } }
        shown = null
    }

    /** Remembers the last refs so the same payment (e.g. split across two SMS) prompts once. */
    fun seen(key: String): Boolean {
        val recent = Platform.getPref("detect_seen")?.split(',').orEmpty()
        if (key in recent) return true
        Platform.setPref("detect_seen", (listOf(key) + recent).take(30).joinToString(","))
        return false
    }
}

/** Bank SMS → popup. Runs only while the user has detection switched on. */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        Platform.init(context)
        if (!PaymentDetect.enabled()) return
        Telephony.Sms.Intents.getMessagesFromIntent(intent).groupBy { it.originatingAddress.orEmpty() }.forEach { (sender, parts) ->
            val txn = parseBankSms(parts.joinToString("") { it.messageBody.orEmpty() }, sender) ?: return@forEach
            val key = txn.ref ?: "${txn.amount}|${txn.account}|${parts.first().timestampMillis / 60_000}"
            if (PaymentDetect.seen(key) || ReviewQueue.consumed(txn)) return@forEach
            ReviewQueue.add(key, txn)   // stays in Ledger → To review until added or dismissed
            PaymentDetect.show(context, txn, key)
        }
    }
}

/** Minimal lifecycle + saved-state owner so a ComposeView can live in a WindowManager overlay. */
private class OverlayOwner : LifecycleOwner, SavedStateRegistryOwner {
    private val registry = LifecycleRegistry(this)
    private val saved = SavedStateRegistryController.create(this).apply { performRestore(null) }
    override val lifecycle: Lifecycle get() = registry
    override val savedStateRegistry: SavedStateRegistry get() = saved.savedStateRegistry
    fun start() { registry.currentState = Lifecycle.State.RESUMED }
}
