import { requireOptionalNativeModule } from 'expo'

export type Payment = {
  id: string
  source: string
  cents: number
  timestamp: number
  merchant?: string
}
type Wallet = {
  widgetEnabled(user: string): boolean
  setWidgetVisible(user: string, visible: boolean): void
  updateWidget(user: string, amount: string, date: string): void
  disablePayments(): void
  enable(user: string): void
  settings(): void
  resetUnless(user: string): void
  read(user: string): { enabled: boolean; granted: boolean; pending: Payment[] }
  dismiss(user: string, id: string): void
}
export const wallet = requireOptionalNativeModule<Wallet>('ChanchitoWallet')
