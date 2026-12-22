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
      context.withInbox { resetUnless(user) }
    }

    Function("disablePayments") {
      context.withInbox { resetUnless("") }
    }

    Function("enable") { user: String ->
      context.withInbox { enable(user, System.currentTimeMillis()) }
    }

    Function("settings") {
      val settings = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      if (settings.resolveActivity(context.packageManager) == null) settings.action = Settings.ACTION_SETTINGS
      context.startActivity(settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("read") { user: String ->
      val granted = NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)
      context.withInbox {
        mapOf("enabled" to enabled(user), "granted" to granted, "pending" to pending(user))
      }
    }

    Function("diagnostics") { user: String ->
      context.withInbox {
        mapOf("connection" to PaymentListener.connection, "sources" to sources(user))
      }
    }

    Function("dismiss") { user: String, id: String ->
      context.withInbox { dismiss(user, id) }
    }
  }
}
