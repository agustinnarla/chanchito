package app.chanchito.wallet

import android.content.Context
import android.content.SharedPreferences
import java.security.MessageDigest
import java.util.UUID

internal enum class NoticeOutcome {
  accepted, repeated, group_summary, no_text, not_confirmed, excluded, no_amount, multiple_amounts
}

internal data class Decision(
  val source: String,
  val outcome: NoticeOutcome,
  val cents: Long? = null,
  val merchant: String? = null
)

private fun digest(value: String) = MessageDigest.getInstance("SHA-256")
  .digest(value.toByteArray()).joinToString("") { "%02x".format(it) }

private val paymentId = Regex("[0-9a-f]{64}")

// A transaction works on private snapshots. Only strings in these two maps are persisted.
internal class PaymentInbox(
  val inbox: MutableMap<String, String> = mutableMapOf(),
  val diagnostics: MutableMap<String, String> = mutableMapOf(),
  now: Long = System.currentTimeMillis()
) {
  init {
    // Existing installs have pending payments but no reliable activation time.
    if ("owner" in inbox && "activation" !in inbox) activate(now)
    if (diagnostics["activation"] != activation) diagnostics.clear()
  }

  val activation get() = inbox["activation"]
  fun enabled(user: String) = user.isNotBlank() && inbox["owner"] == user

  private fun activate(now: Long) {
    inbox["activation"] = UUID.randomUUID().toString()
    inbox["since"] = now.toString()
  }

  fun resetUnless(user: String) {
    if (!enabled(user)) {
      inbox.clear()
      diagnostics.clear()
    }
  }

  fun enable(user: String, now: Long) {
    if (user.isBlank() || enabled(user)) return
    resetUnless(user)
    inbox["owner"] = user
    activate(now)
  }

  fun eligible(session: String?, posted: Long) =
    session != null && session == activation && posted > (inbox["since"]?.toLongOrNull() ?: Long.MAX_VALUE)

  // Android can update both postTime and Notification.when for the same visible item.
  // Release its identity on removal so a later purchase can reuse the Android ID.
  fun removed(key: String) {
    inbox.remove("active:" + digest(key))
  }

  fun reconcile(session: String, keys: Set<String>) {
    if (activation != session) return
    val active = keys.mapTo(mutableSetOf()) { "active:" + digest(it) }
    inbox.keys.removeAll { it.startsWith("active:") && it !in active }
  }

  fun record(session: String, key: String, posted: Long, decision: Decision) {
    if (!eligible(session, posted)) return
    val source = decision.source
    var outcome = decision.outcome
    val cents = decision.cents
    if (cents != null) {
      val active = "active:" + digest(key)
      val fingerprint = digest("$key:$cents")
      val id = digest("$session:$key:$posted:$cents")
      if (inbox[active] == fingerprint || id in inbox) {
        outcome = NoticeOutcome.repeated
      } else {
        inbox.filterKeys { paymentId.matches(it) }.entries
          .sortedByDescending { it.value.substringBefore('|').toLongOrNull() }
          .drop(99).forEach { inbox.remove(it.key) }
        inbox[id] = "$posted|$source|$cents|${decision.merchant.orEmpty()}"
      }
      inbox[active] = fingerprint
    }
    val last = diagnostics[source]?.substringBefore('|')?.toLongOrNull()
    if (last == null || posted > last) {
      diagnostics["activation"] = session
      diagnostics[source] = "$posted|$outcome"
    }
  }

  fun sources(user: String) = listOf("Galicia", "Mercado Pago").map { source ->
    val last = if (enabled(user)) diagnostics[source] else null
    mapOf("source" to source, "lastNoticeAt" to last?.substringBefore('|')?.toDoubleOrNull(),
      "lastOutcome" to last?.substringAfter('|'))
  }

  fun pending(user: String): List<Map<String, Any>> {
    if (!enabled(user)) return emptyList()
    return inbox.filterKeys { paymentId.matches(it) }.mapNotNull { (id, raw) ->
      val parts = raw.split('|')
      if (parts.size !in 3..4) null else mapOf("id" to id, "timestamp" to parts[0].toDouble(),
        "merchant" to parts.getOrNull(3).orEmpty(), "source" to parts[1], "cents" to parts[2].toDouble())
    }.sortedByDescending { it["timestamp"] as Double }
  }

  fun dismiss(user: String, id: String) {
    if (enabled(user) && paymentId.matches(id)) {
      inbox[id]?.let { inbox[id] = it.substringBefore('|') }
    }
  }
}

private val lock = Any()

private fun SharedPreferences.snapshot() = all.mapValues { it.value.toString() }.toMutableMap()

private fun SharedPreferences.save(next: Map<String, String>) {
  val previous = all
  if (previous == next) return
  val editor = edit()
  (previous.keys - next.keys).forEach { editor.remove(it) }
  next.forEach { (key, value) -> if (previous[key] != value) editor.putString(key, value) }
  editor.apply()
}

internal fun <T> Context.withInbox(block: PaymentInbox.() -> T): T = synchronized(lock) {
  val payments = getSharedPreferences("wallet", Context.MODE_PRIVATE)
  val notices = getSharedPreferences("wallet_diagnostics", Context.MODE_PRIVATE)
  val state = PaymentInbox(payments.snapshot(), notices.snapshot())
  val result = state.block()
  payments.save(state.inbox)
  notices.save(state.diagnostics)
  result
}
