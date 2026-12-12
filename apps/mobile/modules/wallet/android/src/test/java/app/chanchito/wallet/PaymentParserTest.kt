package app.chanchito.wallet

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PaymentParserTest {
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
