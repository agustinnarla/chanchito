import { useState } from 'react'
import { Link } from 'react-router'
import { Panel } from '@/components/Panel'
import { Button } from '@/components/ui/button'
import { AccountDialog } from '@/features/accounts/AccountDialog'
import { useAccounts } from '@/features/accounts/hooks'
import { useCategories, useCreateSuggestedCategories } from '@/features/categories/hooks'

export function Welcome() {
  const accounts = useAccounts()
  const categories = useCategories()
  const create = useCreateSuggestedCategories()
  const [open, setOpen] = useState(false)
  if (!accounts.data || !categories.data) return null
  const needsAccount = !accounts.data.length
  if (!needsAccount && categories.data.length) return null
  const existing = categories.data
  return (
    <Panel className="space-y-3">
      <h2 className="text-xl font-semibold">
        {needsAccount ? 'Bienvenido a Chanchito' : 'Elegí tus categorías'}
      </h2>
      {needsAccount ? (
        <>
          <p>
            Empezá con una cuenta de efectivo, un banco o una billetera. Después vas a poder agregar
            más.
          </p>
          <Button onClick={() => setOpen(true)}>Crear mi primera cuenta</Button>
          <AccountDialog open={open} onOpenChange={setOpen} />
        </>
      ) : (
        <>
          <p>
            Podés empezar con categorías como comida, transporte y sueldo. Después podés editarlas.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Button disabled={create.isPending} onClick={() => create.mutate(existing)}>
              {create.isPending ? 'Creando…' : 'Crear categorías sugeridas'}
            </Button>
            <Link className="text-sm font-semibold text-link" to="/categorias">
              Crear las mías
            </Link>
          </div>
          {create.error && <p role="alert">{create.error.message}</p>}
        </>
      )}
    </Panel>
  )
}
