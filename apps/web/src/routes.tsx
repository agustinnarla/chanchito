import type { RouteObject } from 'react-router'
import { RequireAuth } from './auth/RequireAuth'
import { Layout } from './components/Layout'
import { AccountsPage } from './features/accounts/AccountsPage'
import { BalancePage } from './features/balance/BalancePage'
import { BudgetsPage } from './features/budgets/BudgetsPage'
import { CategoriesPage } from './features/categories/CategoriesPage'
import { MovementsPage } from './features/movements/MovementsPage'
import { SavingsPage } from './features/savings/SavingsPage'
import { HomePage } from './pages/HomePage'
import { PasswordPage } from './pages/PasswordPage'
import { ErrorPage } from './pages/ErrorPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'

const screens: RouteObject[] = [
  { path: '/recuperar', element: <PasswordPage key="request" /> },
  { path: '/clave', element: <PasswordPage key="password" change /> },
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'movimientos', element: <MovementsPage /> },
          {
            path: 'calendario',
            lazy: async () => ({
              Component: (await import('./features/planner/PlannerPage')).PlannerPage,
            }),
          },
          { path: 'balance', element: <BalancePage /> },
          { path: 'presupuestos', element: <BudgetsPage /> },
          { path: 'ahorros', element: <SavingsPage /> },
          { path: 'cuentas', element: <AccountsPage /> },
          { path: 'categorias', element: <CategoriesPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

/** The screens under one error boundary, so a failure in any of them isn't a blank page (spec 022). */
export const routes: RouteObject[] = [{ errorElement: <ErrorPage />, children: screens }]
