package app.chanchito.wallet

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PaymentParserTest {
  private fun merchant(message: String) = PaymentParser.decide("com.mosync.app_Banco_Galicia", message, "")?.merchant
  private fun cents(message: String) = PaymentParser.decide("com.mosync.app_Banco_Galicia", message, "")?.cents

  @Test fun packagesAndReasons() {
    val galicia = "com.mosync.app_Banco_Galicia"
    val mp = "com.mercadopago.wallet"
    assertNull(PaymentParser.decide("other", "Pagaste $ 1", ""))
    assertEquals(Decision("Galicia", NoticeOutcome.accepted, 345000L),
      PaymentParser.decide(galicia, "Pagaste: $3.450", "A COMERCIO PRUEBA con tu Visa Débito"))
    assertEquals(Decision("Mercado Pago", NoticeOutcome.accepted, 1234L, "COMERCIO PRUEBA"),
      PaymentParser.decide(mp, "Pago aprobado", "ARS 12,34 en COMERCIO PRUEBA"))
    for (app in listOf(galicia, mp)) {
      assertEquals(NoticeOutcome.group_summary, PaymentParser.decide(app, "Pagaste $ 1", "", true)?.outcome)
      assertEquals(NoticeOutcome.no_text, PaymentParser.decide(app, "", " ")?.outcome)
      assertEquals(NoticeOutcome.not_confirmed, PaymentParser.decide(app, "Aviso", "$ 1")?.outcome)
      assertEquals(NoticeOutcome.excluded, PaymentParser.decide(app, "Pagaste", "USD $ 1")?.outcome)
      assertEquals(NoticeOutcome.no_amount, PaymentParser.decide(app, "Pagaste", "$ 1.99")?.outcome)
      assertEquals(NoticeOutcome.multiple_amounts, PaymentParser.decide(app, "Pagaste $ 1", "$ 2")?.outcome)
    }
  }
  // Synthetic Galicia notification. The original ending was truncated, so "Débito" is assumed.
  @Test fun galiciaTitleAndBody() {
    val title = "Pagaste: $3.450"
    val body = "A COMERCIO PRUEBA con tu Visa Débito"
    val message = "$title $body"
    assertEquals(345000L, cents(message))
    assertNull(merchant(message))
    listOf("en 3 cuotas", "¿No fuiste vos?", "Disponible: $8", "Reintegro", "pendiente")
      .forEach { assertNull(cents("$message $it")) }
  }

  @Test fun mercadoPagoConfirmationAndExclusions() {
    val message = "Pago aprobado ARS\u00a0$ 12,34 en COMERCIO PRUEBA"
    assertEquals(1234L, cents(message))
    assertEquals("COMERCIO PRUEBA", merchant(message))
    listOf("Compraste U\$S 9", "Pagaste $ 12 USD", "Pagaste $ 12 cancelado",
      "Pagaste $ 12 devolución", "Pago aprobado $ 12 token", "Cobraste $ 12",
      "Pago aprobado $ 90071992547409,92").forEach { assertNull(cents(it)) }
  }
  @Test fun extractsOnlyShortMerchantNames() {
    assertEquals("Café Norte", merchant("Pagaste $ 120 en Café Norte."))
    assertNull(merchant("Pagaste $ 120 en tu cuenta"))
    assertNull(merchant("Pagaste $ 120 en Tienda 123456"))
    assertNull(merchant("Pago rechazado $ 120 en Café"))
  }

  @Test fun parsesLocalAmounts() {
    assertEquals(123456L, cents("Pagaste $ 1.234,56 en Café"))
    assertEquals(50000L, cents("Compra aprobada por ARS 500"))
  }

  @Test fun skipsAmbiguousPayments() {
    listOf("Pago aprobado US$ 15", "Pago rechazado $ 123", "Recibiste $ 2",
      "Pagaste $ 40 y te quedan $ 25", "Pagaste $ 0", "Pago aprobado código $ 32",
      "Pagaste $ 15.99", "¿Pagaste $ 15?", "Pagaste $ 10 en 3 cuotas")
      .forEach { assertNull(it, cents(it)) }
  }
}
