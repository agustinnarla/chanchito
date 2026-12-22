package app.chanchito.wallet

import org.junit.Assert.*
import org.junit.Test

class PaymentInboxTest {
  @Test fun onlyOneScanPerConnectionAndLateDisconnectCannotInvalidateNewService() {
    val listener = ListenerState()
    val first = Any()
    val second = Any()
    assertEquals("unknown", listener.connection)
    assertTrue(listener.connect(first))
    assertFalse(listener.connect(first))
    assertTrue(listener.connect(second))
    assertFalse(listener.disconnect(first))
    assertEquals("connected", listener.connection)
    assertTrue(listener.disconnect(second))
    assertFalse(listener.disconnect(second))
    assertEquals("disconnected", listener.connection)
    assertTrue(listener.connect(second))
    assertEquals("connected", listener.connection)
  }
  private val state = PaymentInbox().apply { enable("a", 10) }
  private val session = requireNotNull(state.activation)
  private val payment = Decision("Galicia", NoticeOutcome.accepted, 123L, "COMERCIO PRUEBA")

  @Test fun ignoresOldNotificationsAndDoesNotMoveCutoffOnRedundantEnable() {
    state.enable("a", 30)
    state.record(session, "old", 9, payment)
    state.record(session, "boundary", 10, payment)
    assertTrue(state.pending("a").isEmpty())
    assertTrue(state.diagnostics.isEmpty())
    state.record(session, "new", 11, payment)
    assertEquals(1, state.pending("a").size)
  }

  @Test fun replayAndUpdatedTimesCannotRestoreDismissedOrSavedPayments() {
    state.record(session, "visible", 11, payment)
    val id = state.pending("a").single()["id"] as String
    state.record(session, "visible", 12, payment)
    assertEquals(id, state.pending("a").single()["id"])
    state.dismiss("b", id)
    assertEquals(1, state.pending("a").size)
    state.dismiss("a", id)
    val restored = PaymentInbox(state.inbox.toMutableMap(), state.diagnostics.toMutableMap())
    restored.reconcile(session, setOf("visible"))
    restored.record(session, "visible", 11, payment)
    restored.record(session, "visible", 13, payment)
    assertTrue(restored.pending("a").isEmpty())
    assertEquals("repeated", restored.sources("a").first()["lastOutcome"])
  }

  @Test fun sameKeyAndAmountWhileVisibleTreatsEvenAnotherPurchaseAsRepeated() {
    state.record(session, "shared", 11, payment)
    state.record(session, "shared", 12, payment)
    assertEquals("repeated", state.sources("a").first()["lastOutcome"])
    assertEquals(11.0, state.pending("a").single()["timestamp"])
  }

  @Test fun savedNoticeCanBeProposedAgainAfterRemovalAndRepublicationWithNewTime() {
    state.record(session, "shared", 11, payment)
    val saved = state.pending("a").single()["id"] as String
    state.dismiss("a", saved)
    state.removed("shared")
    state.record(session, "shared", 12, payment)
    assertEquals("accepted", state.sources("a").first()["lastOutcome"])
    assertNotEquals(saved, state.pending("a").single()["id"])
  }

  @Test fun activeIdentitySurvivesInboxLimit() {
    state.record(session, "visible", 11, payment)
    state.dismiss("a", state.pending("a").single()["id"] as String)
    repeat(100) { state.record(session, "other$it", 12L + it, payment) }
    state.record(session, "visible", 200, payment)
    assertEquals(100, state.pending("a").size)
    assertEquals("repeated", state.sources("a").first()["lastOutcome"])
  }

  @Test fun equalPurchasesWithDifferentKeysOrAfterRemovalAreIndependent() {
    state.record(session, "first", 11, payment)
    state.record(session, "second", 11, payment)
    state.removed("first")
    state.record(session, "first", 13, payment)
    state.reconcile(session, setOf("first"))
    state.record(session, "second", 15, payment)
    assertEquals(4, state.pending("a").size)
  }

  @Test fun staleWorkCannotCrossDisableReactivationOrAccountChange() {
    state.record(session, "k", 11, payment)
    assertTrue(state.pending("b").isEmpty())
    assertTrue(state.sources("b").all { it["lastOutcome"] == null })
    state.resetUnless("")
    assertTrue(state.inbox.isEmpty())
    assertTrue(state.diagnostics.isEmpty())
    state.enable("a", 20)
    val newer = requireNotNull(state.activation)
    state.record(session, "old", 21, payment)
    state.record(newer, "old", 11, payment)
    assertTrue(state.diagnostics.isEmpty())
    state.record(newer, "new", 22, payment)
    state.enable("b", 23)
    state.record(newer, "late", 24, payment)
    assertTrue(state.diagnostics.isEmpty())
    assertTrue(state.pending("b").isEmpty())
  }

  @Test fun diagnosticsContainOnlyLatestMetadataPerSource() {
    state.record(session, "k", 13, payment)
    state.record(session, "old", 12, Decision("Galicia", NoticeOutcome.no_text))
    state.record(session, "other", 14, Decision("Mercado Pago", NoticeOutcome.excluded))
    assertEquals(mapOf("activation" to session, "Galicia" to "13|accepted",
      "Mercado Pago" to "14|excluded"), state.diagnostics)
    assertEquals(listOf(13.0, 14.0), state.sources("a").map { it["lastNoticeAt"] })
    assertEquals(1, state.pending("a").size)
  }

  @Test fun upgradePreservesPendingButDoesNotImportHistory() {
    val legacy = mutableMapOf("owner" to "a", "a".repeat(64) to "1|Galicia|123")
    val upgraded = PaymentInbox(legacy, now = 20)
    upgraded.record(requireNotNull(upgraded.activation), "old", 19, payment)
    assertEquals(1, upgraded.pending("a").size)
    assertTrue(upgraded.diagnostics.isEmpty())
  }
}
