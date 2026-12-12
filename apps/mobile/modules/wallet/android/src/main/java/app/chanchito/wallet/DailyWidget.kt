package app.chanchito.wallet

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

internal fun Context.widgetPrefs() = getSharedPreferences("daily_widget", Context.MODE_PRIVATE)

class DailyWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    refresh(context)
  }

  companion object {
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val component = ComponentName(context, DailyWidget::class.java)
      if (manager.getAppWidgetIds(component).isEmpty()) return
      val prefs = context.widgetPrefs()
      val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
      val enabled = prefs.contains("owner")
      val amount = if (enabled && prefs.getString("date", null) == today)
        prefs.getString("amount", "") else ""
      val views = RemoteViews(context.packageName, R.layout.chanchito_daily)
      val title = if (amount.isNullOrBlank()) "🐷 Chanchito" else
        "🐷 Estimado · ${today.takeLast(2)}/${today.substring(5, 7)}"
      views.setTextViewText(R.id.chanchito_date, title)
      views.setTextViewText(R.id.chanchito_amount, when {
        !amount.isNullOrBlank() -> "$amount por día"
        enabled -> "Abrí para actualizar"
        else -> "Importe oculto"
      })
      fun open(path: String): PendingIntent {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("chanchito:///$path"))
          .setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(context, 0, intent,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      }
      views.setOnClickPendingIntent(R.id.chanchito_add, open("movimiento"))
      views.setOnClickPendingIntent(R.id.chanchito_amount, open(""))
      views.setOnClickPendingIntent(R.id.chanchito_date, open("plan"))
      manager.updateAppWidget(component, views)
    }
  }
}
