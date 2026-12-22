package app.chanchito.wallet

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PaymentParserTest {
  // Synthetic Galicia notification. The original ending was truncated, so "Débito" is assumed.
  @Test fun galiciaTitleAndBody() {
    val title = "Pagaste: $3.450"
    val body = "A COMERCIO PRUEBA con tu Visa Débito"
    val message = "$title $body"
    assertEquals(345000L, PaymentParser.cents(message))
    assertNull(PaymentParser.merchant(message))
    listOf("en 3 cuotas", "¿No fuiste vos?", "Disponible: $8", "Reintegro", "pendiente")
      .forEach { assertNull(PaymentParser.cents("$message $it")) }
  }

  @Test fun mercadoPagoConfirmationAndExclusions() {
    val message = "Pago aprobado ARS\u00a0$ 12,34 en COMERCIO PRUEBA"
    assertEquals(1234L, PaymentParser.cents(message))
    assertEquals("COMERCIO PRUEBA", PaymentParser.merchant(message))
    listOf("Compraste U\$S 9", "Pagaste $ 12 USD", "Pagaste $ 12 cancelado",
      "Pagaste $ 12 devolución", "Pago aprobado $ 12 token", "Cobraste $ 12",
      "Pago aprobado $ 90071992547409,92").forEach { assertNull(PaymentParser.cents(it)) }
  }
  @Test fun extractsOnlyShortMerchantNames() {
    assertEquals("Café Norte", PaymentParser.merchant("Pagaste $ 120 en Café Norte."))
    assertNull(PaymentParser.merchant("Pagaste $ 120 en tu cuenta"))
    assertNull(PaymentParser.merchant("Pagaste $ 120 en Tienda 123456"))
    assertNull(PaymentParser.merchant("Pago rechazado $ 120 en Café"))
  }

  @Test fun parsesLocalAmounts() {
    assertEquals(123456L, PaymentParser.cents("Pagaste $ 1.234,56 en Café"))
    assertEquals(50000L, PaymentParser.cents("Compra aprobada por ARS 500"))
  }

  @Test fun skipsAmbiguousPayments() {
    listOf("Pago aprobado US$ 15", "Pago rechazado $ 123", "Recibiste $ 2",
      "Pagaste $ 40 y te quedan $ 25", "Pagaste $ 0", "Pago aprobado código $ 32",
      "Pagaste $ 15.99", "¿Pagaste $ 15?", "Pagaste $ 10 en 3 cuotas")
      .forEach { assertNull(it, PaymentParser.cents(it)) }
  }
}
