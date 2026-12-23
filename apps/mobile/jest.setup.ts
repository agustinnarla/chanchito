// Every test runs against in-memory fakes: Supabase auth and the data layer never hit the network.
import { configure } from '@testing-library/react-native'
import { fakeAuth } from '@/test/fake-supabase-auth'
import { resetSavingPayments } from '@/features/planner/saving-payments'
import { fakeData } from '@/test/fake-data'

// findBy* and waitFor wait up to 10 s (1 s by default): the CI renders the app much slower.
configure({ asyncUtilTimeout: 10_000 })

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: jest.requireActual('@/test/fake-supabase-auth').fakeAuth },
}))

jest.mock('@/data/api', () => {
  const { fakeData } = jest.requireActual('@/test/fake-data')
  return {
    monthlyApi: {
      list: jest.fn(async () => []),
      schedule: jest.fn(async () => undefined),
      cancel: jest.fn(async () => undefined),
    },
    accountsApi: fakeData.accountsApi,
    categoriesApi: fakeData.categoriesApi,
    movementsApi: fakeData.movementsApi,
  }
})

// No retries in tests: a failing request shows its error right away.
jest.mock('@/lib/query-client', () => ({
  createQueryClient: () =>
    new (jest.requireActual('@tanstack/react-query').QueryClient)({
      defaultOptions: { queries: { retry: false } },
    }),
}))

beforeEach(() => {
  fakeAuth.reset()
  fakeData.reset()
  resetSavingPayments()
})

jest.mock('@/features/planner/wallet', () => ({
  wallet: {
    resetUnless: jest.fn(),
    widgetEnabled: jest.fn(() => false),
    updateWidget: jest.fn(),
    setWidgetVisible: jest.fn(),
    disablePayments: jest.fn(),
    enable: jest.fn(),
    dismiss: jest.fn(),
    settings: jest.fn(),
    diagnostics: jest.fn(() => ({ connection: 'connected', sources: [] })),
    read: jest.fn(() => ({ enabled: false, granted: false, pending: [] })),
  },
}))
