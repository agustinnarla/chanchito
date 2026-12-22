package app.chanchito.wallet

import androidx.core.app.NotificationManagerCompat
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.WindowManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WalletModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext)

  private fun clearInbox(user: String) {
    val prefs = context.inbox()
    synchronized(prefs) {
      if (prefs.getString("owner", null) != user) prefs.edit().clear().apply()
    }
  }

  // Expo can deliver the initial foreground event on the JS thread.
  private fun secureWindow() {
    appContext.currentActivity?.let { activity ->
      activity.runOnUiThread { activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("ChanchitoWallet")

    OnCreate { secureWindow() }
    OnActivityEntersForeground { secureWindow() }

    Function("widgetEnabled") { user: String ->
      user.isNotBlank() && context.widgetPrefs().getString("owner", null) == user
    }

    Function("setWidgetVisible") { user: String, visible: Boolean ->
      val editor = context.widgetPrefs().edit().clear()
      if (visible && user.isNotBlank()) editor.putString("owner", user)
      editor.apply()
      DailyWidget.refresh(context)
    }

    Function("updateWidget") { user: String, amount: String, date: String ->
      val prefs = context.widgetPrefs()
      if (prefs.getString("owner", null) == user) {
        prefs.edit().putString("amount", amount).putString("date", date).apply()
        DailyWidget.refresh(context)
      }
    }

    Function("resetUnless") { user: String ->
      val widget = context.widgetPrefs()
      if (widget.contains("owner") && widget.getString("owner", null) != user) {
        widget.edit().clear().apply()
        DailyWidget.refresh(context)
      }
      clearInbox(user)
    }

    Function("disablePayments") {
      clearInbox("")
    }

    Function("enable") { user: String ->
      val prefs = context.inbox()
      synchronized(prefs) {
        if (user.isNotBlank() && prefs.getString("owner", null) != user) {
          prefs.edit().clear().putString("owner", user).apply()
        }
        Unit
      }
    }

    Function("settings") {
      val settings = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      if (settings.resolveActivity(context.packageManager) == null) settings.action = Settings.ACTION_SETTINGS
      context.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("read") { user: String ->
      val prefs = context.inbox()
      val enabled = prefs.getString("owner", null) == user
      val granted = NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
      val pending = if (!enabled) emptyList() else prefs.all.filterKeys { it != "owner" }.mapNotNull { (id, raw) ->
        val parts = raw.toString().split('|')
        if (parts.size !in 3..4) null else mapOf("id" to id, "timestamp" to parts[0].toDouble(),
          "merchant" to parts.getOrNull(3).orEmpty(), "source" to parts[1], "cents" to parts[2].toDouble())
      }
      mapOf("enabled" to enabled, "granted" to granted,
        "pending" to pending.sortedByDescending { it["timestamp"] as Double })
    }

    Function("dismiss") { user: String, id: String ->
      val prefs = context.inbox()
      if (prefs.getString("owner", null) == user && id != "owner") {
        prefs.getString(id, null)?.let { prefs.edit().putString(id, it.substringBefore('|')).apply() }
      }
    }
  }
}
