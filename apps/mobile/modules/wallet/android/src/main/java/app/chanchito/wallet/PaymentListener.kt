package app.chanchito.wallet

import android.app.Notification
import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.math.BigDecimal

internal object PaymentParser {
  private val confirmed = Regex("""\b(pagaste|compraste|pago (realizado|aprobado|exitoso)|compra (aprobada|realizada)|realizaste (una compra|un pago)|consumo (aprobado|realizado))\b""")
  private val excluded = Regex("""rechaz|cancel|devuel|devolu|reintegr|pendiente|código|clave|token|verifica|fallid|no (se |pudiste|pagaste)|recibiste|cobraste|usd|u\s*\$\s*s|us\s*\$|dólar|cuotas|\?""")
  private val price = Regex("""(?:ars\s*\$?|\$)\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)(?!\d|[.,]\d)""")

  // Accept only a short store name at the end of a confirmed purchase.
  private val store = Regex("""(?i)\ben\s+([\p{L}][\p{L} &'-]{1,39})[.!]?$""")

  private fun storeName(message: String): String? {
    val name = store.find(message.trim())?.groupValues?.get(1)?.trim() ?: return null
    if (name.split(' ').size > 4 || name.lowercase().startsWith("tu ")) return null
    return name
  }

  fun source(app: String) = when (app) {
    "com.mosync.app_Banco_Galicia" -> "Galicia"
    "com.mercadopago.wallet" -> "Mercado Pago"
    else -> null
  }

  fun decide(app: String, title: String, body: String, summary: Boolean = false): Decision? {
    val source = source(app) ?: return null
    return if (summary) Decision(source, NoticeOutcome.group_summary) else parse(source, title, body)
  }

  private fun parse(source: String, title: String, body: String): Decision {
    val message = "$title $body".take(1024)
    val text = message.lowercase().replace('\u00a0', ' ')
    if (text.isBlank()) return Decision(source, NoticeOutcome.no_text)
    if (!confirmed.containsMatchIn(text)) return Decision(source, NoticeOutcome.not_confirmed)
    if (excluded.containsMatchIn(text)) return Decision(source, NoticeOutcome.excluded)
    val prices = price.findAll(text).take(2).toList()
    if (prices.size > 1) return Decision(source, NoticeOutcome.multiple_amounts)
    val amount = prices.firstOrNull()?.groupValues?.get(1)
      ?.replace(".", "")?.replace(',', '.')?.toBigDecimalOrNull()
    if (amount == null || amount <= BigDecimal.ZERO || amount > BigDecimal("90071992547409.91"))
      return Decision(source, NoticeOutcome.no_amount)
    return Decision(source, NoticeOutcome.accepted, amount.movePointRight(2).longValueExact(), storeName(message))
  }
}

// Android delivers listener callbacks on the main thread (minSdk 24).
// Keep an identity token, never a reference to the service.
internal class ListenerState {
  @Volatile var connection = "unknown"
    private set
  private var current: Any? = null

  fun owns(token: Any) = current === token

  fun connect(token: Any): Boolean {
    if (owns(token)) return false
    current = token
    connection = "connected"
    return true
  }

  fun disconnect(token: Any): Boolean {
    if (!owns(token)) return false
    current = null
    connection = "disconnected"
    return true
  }
}

class PaymentListener : NotificationListenerService() {
  companion object {
    private val listener = ListenerState()
    val connection get() = listener.connection
  }

  private val token = Any()

  override fun onListenerConnected() {
    if (!listener.connect(token)) return
    val session = withInbox { activation } ?: return
    val active = try {
      activeNotifications ?: return
    } catch (_: SecurityException) {
      return
    }
    val supported = active.filter { PaymentParser.source(it.packageName) != null }
    withInbox { reconcile(session, supported.mapTo(mutableSetOf()) { it.key }) }
    supported.sortedBy { it.postTime }.forEach { process(session, it) }
  }

  override fun onListenerDisconnected() {
    if (!listener.disconnect(token)) return
    if (withInbox { activation != null }) {
      try {
        requestRebind(ComponentName(this, PaymentListener::class.java))
      } catch (_: SecurityException) {
        // Permission may have been revoked. Only a callback can confirm connection.
      }
    }
  }

  override fun onDestroy() {
    listener.disconnect(token)
    super.onDestroy()
  }

  override fun onNotificationRemoved(sbn: StatusBarNotification) {
    if (listener.owns(token) && PaymentParser.source(sbn.packageName) != null) {
      withInbox { removed(sbn.key) }
    }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    if (!listener.owns(token) || PaymentParser.source(sbn.packageName) == null) return
    val session = withInbox { activation } ?: return
    process(session, sbn)
  }

  private fun process(session: String, sbn: StatusBarNotification) {
    if (!withInbox { eligible(session, sbn.postTime) }) return
    val summary = (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0
    val extras = if (summary) null else sbn.notification.extras
    val decision = try {
      val title = extras?.getCharSequence(Notification.EXTRA_TITLE)
      val body = extras?.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras?.getCharSequence(Notification.EXTRA_TEXT)
      PaymentParser.decide(sbn.packageName, title?.toString().orEmpty(), body?.toString().orEmpty(), summary)
    } catch (_: android.os.BadParcelableException) {
      PaymentParser.decide(sbn.packageName, "", "")
    } ?: return
    withInbox { record(session, sbn.key, sbn.postTime, decision) }
  }
}
