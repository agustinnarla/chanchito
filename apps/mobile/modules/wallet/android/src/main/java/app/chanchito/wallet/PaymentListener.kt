package app.chanchito.wallet

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest
import java.math.BigDecimal

internal fun Context.inbox() = getSharedPreferences("wallet", Context.MODE_PRIVATE)

internal object PaymentParser {
  private val confirmed = Regex("""\b(pagaste|compraste|pago (realizado|aprobado|exitoso)|compra (aprobada|realizada)|realizaste (una compra|un pago)|consumo (aprobado|realizado))\b""")
  private val excluded = Regex("""rechaz|cancel|devuel|devolu|reintegr|pendiente|código|clave|token|verifica|fallid|no (se |pudiste|pagaste)|recibiste|cobraste|usd|u\s*\$\s*s|us\s*\$|dólar|cuotas|\?""")
  private val price = Regex("""(?:ars\s*\$?|\$)\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)(?!\d|[.,]\d)""")

  // Accept only a short store name at the end of a confirmed purchase.
  private val store = Regex("""(?i)\ben\s+([\p{L}][\p{L} &'-]{1,39})[.!]?$""")
  fun merchant(message: String): String? {
    if (cents(message) == null) return null
    val name = store.find(message.trim())?.groupValues?.get(1)?.trim() ?: return null
    if (name.split(' ').size > 4 || name.lowercase().startsWith("tu ")) return null
    return name
  }

  fun cents(message: String): Long? {
    val text = message.lowercase().replace('\u00a0', ' ')
    if (!confirmed.containsMatchIn(text) || excluded.containsMatchIn(text)) return null
    val value = price.findAll(text).singleOrNull()?.groupValues?.get(1) ?: return null
    val amount = value.replace(".", "").replace(',', '.').toBigDecimalOrNull() ?: return null
    if (amount <= BigDecimal.ZERO || amount > BigDecimal("90071992547409.91")) return null
    return amount.movePointRight(2).longValueExact()
  }
}

class PaymentListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val source = when (sbn.packageName) {
      "com.mosync.app_Banco_Galicia" -> "Galicia"
      "com.mercadopago.wallet" -> "Mercado Pago"
      else -> return
    }
    val prefs = inbox()
    val owner = prefs.getString("owner", null) ?: return
    if ((sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
    val extras = sbn.notification.extras ?: return
    val title = extras.getCharSequence(Notification.EXTRA_TITLE) ?: ""
    val body = extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT) ?: ""
    val message = "$title $body".take(1024)
    val cents = PaymentParser.cents(message) ?: return
    val merchant = PaymentParser.merchant(message).orEmpty()
    // Only store the minimum for review. Never persist a notification's text.
    val key = MessageDigest.getInstance("SHA-256")
      .digest("${sbn.key}:${sbn.notification.`when`}:$cents".toByteArray())
      .joinToString("") { "%02x".format(it) }
    synchronized(prefs) {
      if (prefs.getString("owner", null) != owner || prefs.contains(key)) return
      val editor = prefs.edit()
      prefs.all.filterKeys { it != "owner" }.entries.sortedByDescending { it.value.toString() }
        .drop(99).forEach { editor.remove(it.key) }
      editor.putString(key, "${sbn.postTime}|$source|$cents|$merchant").apply()
    }
  }
}
