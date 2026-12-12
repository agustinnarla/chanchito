import { useState } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Icon } from '@/components/Icon'
import type { IconName } from '@/components/icons'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { NewMovementButton } from '@/features/movements/NewMovementButton'
import { AccentSync } from '@/features/appearance/AccentSync'
import { AppearanceButton } from '@/features/appearance/AppearanceButton'
import { AppearanceDialog } from '@/features/appearance/AppearanceDialog'
import { usePrefetchSections } from '@/features/use-prefetch-sections'
import { PHONE_QUERY, useMediaQuery } from '@/lib/use-media-query'
import { useStoredFlag } from '@/lib/use-stored-flag'
import { cn } from '@/lib/utils'

const NAV_ITEMS: readonly { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Inicio', icon: 'home' },
  { to: '/movimientos', label: 'Movimientos', icon: 'receipt_long' },
  { to: '/calendario', label: 'Calendario y fijos', icon: 'schedule' },
  { to: '/balance', label: 'Balance', icon: 'bar_chart' },
  { to: '/presupuestos', label: 'Presupuestos', icon: 'donut_large' },
  { to: '/ahorros', label: 'Ahorros', icon: 'savings' },
  { to: '/cuentas', label: 'Cuentas', icon: 'account_balance_wallet' },
  { to: '/categorias', label: 'Categorías', icon: 'sell' },
]

/** On phones, five tabs fit: these sections go under "Más" (spec 009). */
const MORE_PATHS = ['/calendario', '/presupuestos', '/cuentas', '/categorias']

const LOGO = `${import.meta.env.BASE_URL}brand/chanchito.webp`

/**
 * The current section. Links between sections use view transitions: the old page fades out and
 * the new one fades in (styles in index.css), and the scroll goes back to the top.
 */
function Page() {
  usePrefetchSections()
  return (
    <>
      <div className="page-transition">
        <Outlet />
      </div>
      <ScrollRestoration />
      <AccentSync />
    </>
  )
}

export function Layout() {
  const isPhone = useMediaQuery(PHONE_QUERY)
  return isPhone ? <PhoneLayout /> : <DesktopLayout />
}

function DesktopLayout() {
  const { signOut } = useAuth()
  const [open, setOpen] = useStoredFlag('chanchito:menu-open', true)

  return (
    <div className="flex min-h-svh gap-4 p-4">
      <aside
        className={cn(
          'sticky top-4 flex h-[calc(100svh-2rem)] shrink-0 flex-col gap-4 overflow-y-auto rounded-[28px] bg-surface-low px-3 py-4 transition-[width] duration-300 ease-emphasized',
          // Minimized: a Material 3 navigation rail (spec 011)
          open ? 'w-64' : 'w-24',
        )}
      >
        <div
          className={cn(
            'flex items-center gap-2 px-1',
            open ? 'justify-between' : 'flex-col justify-center',
          )}
        >
          {open ? (
            <Link
              viewTransition
              to="/"
              className="flex items-center gap-2.5 text-xl font-bold duration-300 animate-in fade-in"
            >
              <img src={LOGO} alt="" className="size-8" />
              Chanchito
            </Link>
          ) : (
            <Link
              viewTransition
              to="/"
              aria-label="Chanchito, ir a Inicio"
              title="Chanchito"
              className="flex pt-1 duration-300 animate-in fade-in"
            >
              <img src={LOGO} alt="" className="size-10" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-label={open ? 'Minimizar menú' : 'Abrir menú'}
            aria-expanded={open}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-surface"
          >
            <Icon name={open ? 'left_panel_close' : 'left_panel_open'} />
          </button>
        </div>

        <NewMovementButton compact={!open} />

        <nav aria-label="Principal" className="flex shrink-0 flex-col gap-1">
          {NAV_ITEMS.map((item) => (
            <NavLink
              viewTransition
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              aria-label={open ? undefined : item.label}
              title={open ? undefined : item.label}
              className={({ isActive }) =>
                cn(
                  'group flex items-center rounded-full text-[15px] font-medium whitespace-nowrap transition-colors',
                  // The icon stays at the same x open or closed: nothing jumps when it changes
                  open ? 'h-13 gap-3 pr-4 pl-6' : 'h-12 justify-center',
                  isActive && open
                    ? 'bg-active font-semibold text-active-foreground'
                    : 'text-muted-foreground',
                  !isActive && open && 'hover:bg-surface',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex shrink-0 items-center justify-center rounded-full transition-[width,height,background-color] duration-300 ease-emphasized',
                      // In the rail, the active section is a 56 × 32 pill around its icon
                      open ? 'size-6' : 'h-8 w-14',
                      !open && isActive && 'bg-active text-active-foreground',
                      !open && !isActive && 'group-hover:bg-surface',
                    )}
                  >
                    <Icon name={item.icon} filled={isActive} />
                  </span>
                  {open && <span className="duration-300 animate-in fade-in">{item.label}</span>}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div
          className={cn(
            'mt-auto flex gap-2',
            open ? 'items-center justify-between' : 'flex-col items-center',
          )}
        >
          <AppearanceButton showLabel={open} />
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-surface"
          >
            <Icon name="logout" className="size-5" />
          </button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-5xl min-w-0">
        <Page />
      </main>
    </div>
  )
}

function PhoneLayout() {
  const { signOut } = useAuth()

  return (
    <div className="min-h-svh pb-24">
      <header className="flex items-center justify-between px-4 py-3">
        <Link viewTransition to="/" className="flex items-center gap-2 text-lg font-bold">
          <img src={LOGO} alt="" className="size-7" />
          Chanchito
        </Link>
        <div className="flex items-center gap-1">
          <AppearanceButton />
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Cerrar sesión"
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground"
          >
            <Icon name="logout" className="size-5" />
          </button>
        </div>
      </header>

      <main className="px-3">
        <Page />
      </main>

      <NewMovementButton variant="fab" />

      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 rounded-t-2xl bg-surface-low px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {NAV_ITEMS.filter((item) => !MORE_PATHS.includes(item.to)).map((item) => (
          <NavLink
            viewTransition
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className="flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium"
          >
            {({ isActive }) => <Tab icon={item.icon} label={item.label} active={isActive} />}
          </NavLink>
        ))}
        <MoreTab />
      </nav>
    </div>
  )
}

/** A bottom bar tab: the icon on a pill that grows from the center when active (Material 3). */
function Tab({ icon, label, active }: { icon: IconName; label: string; active: boolean }) {
  return (
    <>
      <span
        className={cn(
          'flex h-8 w-14 items-center justify-center rounded-full transition duration-300 ease-emphasized',
          active ? 'bg-active text-active-foreground' : 'scale-x-50 text-muted-foreground',
        )}
      >
        <Icon name={icon} filled={active} />
      </span>
      <span className={active ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
    </>
  )
}

/** "Más": the sections that don't fit in the bottom bar, in a sheet. */
function MoreTab() {
  const [open, setOpen] = useState(false)
  const [appearance, setAppearance] = useState(false)
  const { pathname } = useLocation()
  const active = MORE_PATHS.some((path) => pathname.startsWith(path))

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium"
      >
        <Tab icon="menu" label="Más" active={active} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Más secciones</DialogTitle>
            <DialogDescription className="sr-only">Presupuestos y categorías.</DialogDescription>
          </DialogHeader>
          <nav aria-label="Más secciones" className="flex flex-col gap-1">
            {NAV_ITEMS.filter((item) => MORE_PATHS.includes(item.to)).map((item) => (
              <NavLink
                viewTransition
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex h-14 items-center gap-3 rounded-full px-4 text-[15px] font-medium',
                    isActive
                      ? 'bg-active font-semibold text-active-foreground'
                      : 'hover:bg-surface',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon name={item.icon} filled={isActive} />
                    {item.label}
                  </>
                )}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setAppearance(true)
              }}
              className="flex h-14 items-center gap-3 rounded-full px-4 text-[15px] font-medium hover:bg-surface"
            >
              <Icon name="palette" />
              Apariencia
            </button>
          </nav>
        </DialogContent>
      </Dialog>
      <AppearanceDialog open={appearance} onOpenChange={setAppearance} />
    </>
  )
}
