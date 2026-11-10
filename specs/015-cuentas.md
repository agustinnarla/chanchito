# 015 — Cuentas

**Estado:** hecha

## Objetivo

Saber cuánta plata hay en cada lugar (efectivo, banco, Mercado Pago) y que el saldo de cada cuenta coincida con la realidad. Cada movimiento sale de una cuenta o entra a una, y mover plata entre cuentas no es ni gasto ni ingreso. Es la base de la spec 016, que va a cargar los pagos de Mercado Pago en su cuenta.

## Alcance

- Tabla `accounts`: nombre, emoji, moneda (ARS o USD, una por cuenta) y saldo inicial
- Pantalla `/cuentas` en la web: listado con el saldo de cada cuenta, crear, editar, ajustar el saldo, archivar y eliminar
- Todo movimiento lleva cuenta, y la moneda del movimiento es la de su cuenta
- Migración: a los movimientos existentes se les crea y asigna una cuenta por moneda
- Transferencias entre dos cuentas de la **misma moneda**: tabla `transfers`, se cargan, editan y eliminan desde la web y aparecen en Movimientos
- Movimientos (web): filtro por cuenta, y la cuenta en cada fila
- Formulario de movimiento (web y mobile): se elige la cuenta en lugar de la moneda
- En `packages/core`: esquemas de cuenta y transferencia, normalización del nombre y cálculo del saldo
- En `packages/data`: capa de datos de cuentas y transferencias, con sus fakes en memoria

### Fuera de alcance

- Transferencias entre monedas (comprar o vender dólares): spec aparte, que cierra lo pendiente del ADR 0002
- Tarjetas de crédito, cuotas y resúmenes
- Que los aportes a metas y las compras de bitcoin salgan de una cuenta (siguen como en las specs 009, 010 y 012, sin cuenta)
- Saldo total consolidado entre cuentas de distinta moneda
- Crear o editar cuentas y transferencias desde mobile (se hace en la web, como las categorías); ver transferencias en la lista de mobile
- Cambiar la moneda de una cuenta existente
- Mostrar cuentas en Inicio o en Balance; Balance y Presupuestos no cambian
- Cuentas sugeridas

## Modelo de datos

```sql
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  emoji text not null default 'bank',
  currency public.currency not null,          -- inmutable
  initial_balance bigint not null default 0,  -- centavos, puede ser negativo
  archived_at timestamptz,
  created_at timestamptz not null default now(),

  constraint accounts_name_normalized check (name = regexp_replace(btrim(name), '\s+', ' ', 'g')),
  constraint accounts_name_length check (char_length(name) between 1 and 40),
  constraint accounts_emoji_format check (emoji ~ '^[a-z0-9_]{1,40}$'),
  constraint accounts_initial_balance_safe
    check (initial_balance between -9007199254740991 and 9007199254740991),
  -- Para las FK compuestas: la cuenta es del mismo usuario y de la misma moneda
  constraint accounts_id_currency_user_id_key unique (id, currency, user_id)
);

-- No hay dos cuentas con el mismo nombre en la misma moneda ("Banco" en ARS y en USD sí)
create unique index accounts_user_name_currency_key on public.accounts (user_id, lower(name), currency);

alter table public.movements add column account_id uuid;
-- (migración: crear las cuentas por moneda y completar account_id; después not null)
alter table public.movements alter column account_id set not null;
alter table public.movements add foreign key (account_id, currency, user_id)
  references public.accounts (id, currency, user_id) on delete no action;

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  currency public.currency not null,
  amount bigint not null,  -- centavos, siempre positivo
  occurred_on date not null,
  description text,
  created_at timestamptz not null default now(),

  foreign key (from_account_id, currency, user_id)
    references public.accounts (id, currency, user_id) on delete no action,
  foreign key (to_account_id, currency, user_id)
    references public.accounts (id, currency, user_id) on delete no action,
  constraint transfers_different_accounts check (from_account_id <> to_account_id),
  constraint transfers_amount_positive check (amount > 0),
  constraint transfers_amount_safe check (amount <= 9007199254740991),
  constraint transfers_description_normalized check (
    description is null
    or (description = regexp_replace(btrim(description), '\s+', ' ', 'g')
        and char_length(description) between 1 and 100)
  )
);
-- RLS con user_id = auth.uid() en las dos tablas, y permisos por columna:
-- accounts: insert de (name, emoji, currency, initial_balance); update de (name, emoji, initial_balance, archived_at)
-- movements: insert/update de account_id
-- transfers: insert/update de (from_account_id, to_account_id, currency, amount, occurred_on, description)
```

- `movements.currency` se mantiene y la FK compuesta garantiza que coincida con la de la cuenta. Así Balance, Presupuestos y los filtros por moneda siguen igual.
- **Migración de lo existente:** por cada usuario y cada moneda que use en sus movimientos se crea una cuenta, "Cuenta en pesos" o "Cuenta en dólares" (emoji `bank`, saldo inicial 0), y se le asignan esos movimientos.
- **El saldo se calcula, no se guarda** (ADR 0002).

En `packages/core`:

```ts
type Account = {
  id: string
  name: string
  emoji: string
  currency: Currency
  initialBalance: Money // puede ser negativo
  archived: boolean
}

type Transfer = {
  id: string
  from: { id: string; name: string }
  to: { id: string; name: string }
  amount: Money // > 0
  occurredOn: IsoDate
  description: string | null
}

// Saldo inicial + ingresos − gastos + transferencias que entran − las que salen, con fecha <= hoy
function accountBalance(account, movements, transfers, today): Money
// El saldo inicial que hace que el saldo de hoy sea `current` (para "Ajustar saldo")
function initialBalanceFor(current, account, movements, transfers, today): Money
```

## Comportamiento

### Nombre

- Mismas reglas que las categorías (spec 002): se recortan los espacios y se reducen los repetidos, y queda entre 1 y 40 caracteres.
- No puede haber dos cuentas con el mismo nombre en la misma moneda, sin distinguir mayúsculas: "Ya tenés una cuenta en pesos con ese nombre."

### Listado (`/cuentas`)

- Nueva sección **Cuentas** en la navegación, entre Ahorros y Categorías (en el celular, dentro de "Más").
- Dos grupos, **Pesos** y **Dólares**, cada uno en orden alfabético. Cada cuenta muestra su emoji, su nombre y su saldo de hoy (en rojo si es negativo).
- Cada grupo muestra el total de sus cuentas. Nunca se suman pesos con dólares.
- Las cuentas archivadas van en una sección plegada **Archivadas**, con su saldo y la opción de restaurarlas.
- Sin cuentas: "Todavía no tenés cuentas", con el botón **Nueva cuenta**.

### Crear

- Campos: nombre, emoji (el mismo selector que el de las categorías), moneda (Pesos por defecto) y **¿Cuánto tenés hoy?** (puede quedar en 0).
- Lo que se pone en "¿Cuánto tenés hoy?" se guarda como saldo inicial, porque la cuenta todavía no tiene movimientos.

### Editar y ajustar el saldo

- Se puede cambiar el nombre y el emoji. La moneda no.
- **Ajustar saldo:** se pone cuánto hay hoy en la cuenta y la app recalcula el saldo inicial para que el saldo de hoy dé eso. No crea movimientos y no cambia el balance de ningún mes.
- Se acepta un saldo negativo (por ejemplo, un descubierto).

### Eliminar y archivar

- Pide confirmación.
- Sin movimientos ni transferencias, eliminar la borra.
- Con movimientos o transferencias, eliminar la **archiva** (como las categorías, spec 003). Una cuenta archivada no aparece en los selectores; los movimientos y transferencias viejos la conservan y se puede restaurar.

### Saldo

- Saldo de hoy = saldo inicial + ingresos − gastos + transferencias que entran − transferencias que salen.
- Solo cuenta lo que tiene fecha de hoy o anterior. Un movimiento con fecha futura entra al saldo el día que corresponde.

### Movimientos con cuenta

- **Formulario (web y mobile):** el selector de moneda se reemplaza por uno de **Cuenta**, con las cuentas activas agrupadas por moneda. La moneda del monto es la de la cuenta elegida.
- Por defecto se elige la cuenta del último movimiento cargado; si no hay ninguno, la primera en orden alfabético.
- Al editar un movimiento se puede cambiar la cuenta, incluso a una de otra moneda (el movimiento cambia de moneda).
- Sin cuentas activas, el formulario no se puede usar: "Primero creá una cuenta", con un enlace a `/cuentas` en la web. En mobile: "Creá una cuenta desde la web".
- **Lista de Movimientos (web):** si tenés más de una cuenta, cada fila muestra la cuenta en la línea secundaria ("13/10/2026 · Efectivo · Cami"). Con una sola cuenta no se muestra.
- **Filtro por cuenta (web):** se suma a los de tipo, moneda y categoría. Por defecto, "Todas las cuentas".

### Transferencias

- Botón **Transferir** en `/cuentas` y en Movimientos. Campos: desde, hacia, monto, fecha (hoy por defecto) y descripción opcional.
- Solo cuentas activas y de la misma moneda: al elegir "desde", el selector "hacia" muestra solo las cuentas de esa moneda, sin la elegida. Si no hay otra cuenta en esa moneda: "Necesitás otra cuenta en pesos para transferir."
- Una transferencia **no es ingreso ni gasto**: no cambia Ingresos, Gastos, Te queda, el desglose por categoría ni los presupuestos.
- En Movimientos aparece en su día como "Transferencia · Banco → Efectivo", con el monto sin signo y en el color de texto secundario, y con menú ⋮ para editar o eliminar (con confirmación).
- Filtro de tipo: se suma **Transferencias**. Al filtrar por categoría, por Gasto o por Ingreso, no aparecen.
- Al filtrar por una cuenta, sus transferencias aparecen con signo: "−" si salen de esa cuenta y "+" si entran.
- Inicio ("Últimos movimientos") no muestra transferencias.

## Criterios de aceptación

### Base

- [x] Dado otro usuario, cuando intenta leer, crear, editar o borrar mis cuentas o transferencias, entonces no puede; y sin sesión tampoco
- [x] Dado una cuenta en pesos, cuando intento guardar un movimiento en dólares con esa cuenta, entonces la base lo rechaza
- [x] Dado una cuenta de otro usuario, cuando intento usarla en un movimiento o en una transferencia mía, entonces la base lo rechaza
- [x] Dado dos cuentas de distinta moneda, cuando intento transferir entre ellas, entonces la base lo rechaza
- [x] Cuando intento transferir de una cuenta a sí misma, entonces la base lo rechaza
- [x] Dado "Banco" en pesos, cuando creo "banco" en pesos, entonces se rechaza; y "Banco" en dólares se acepta
- [x] Cuando intento cambiar la moneda de una cuenta, entonces la base lo rechaza
- [x] Dado una cuenta con movimientos o transferencias, cuando intento borrarla, entonces la base lo rechaza
- [x] Dado un usuario con movimientos en ARS y en USD antes de la migración, cuando se aplica, entonces tiene "Cuenta en pesos" y "Cuenta en dólares" con saldo inicial 0, y cada movimiento quedó en la de su moneda

### Saldo (`core`)

- [x] Dado saldo inicial $ 1.000, un ingreso de $ 500 y un gasto de $ 200, entonces el saldo es $ 1.300
- [x] Dado una transferencia de $ 300 de A a B, entonces el saldo de A baja $ 300, el de B sube $ 300 y la suma de ambos no cambia
- [x] Dado un movimiento con fecha de mañana, entonces no cuenta en el saldo de hoy
- [x] Dado una cuenta con saldo $ 1.300, cuando la ajusto a $ 1.000, entonces su saldo inicial baja $ 300 y el saldo de hoy es $ 1.000
- [x] Los movimientos y transferencias de otras cuentas no cambian el saldo

### Pantalla de cuentas (web)

- [x] Dado cuentas en pesos y en dólares, cuando abro `/cuentas`, entonces las veo en dos grupos, en orden alfabético, con su saldo y el total de cada grupo
- [x] Cuando creo "Mercado Pago" en pesos con $ 25.000 hoy, entonces aparece con saldo $ 25.000
- [x] Cuando dejo el nombre vacío o repetido, entonces veo el error en español
- [x] Dado una cuenta sin movimientos, cuando la elimino y confirmo, entonces desaparece
- [x] Dado una cuenta con movimientos, cuando la elimino y confirmo, entonces pasa a Archivadas, no aparece en el formulario de movimiento y la puedo restaurar
- [x] Dado una cuenta con saldo negativo, entonces el saldo se ve en rojo

### Movimientos (web)

- [x] Cuando abro Nuevo movimiento, entonces elijo la cuenta en lugar de la moneda, y viene elegida la del último movimiento
- [x] Cuando elijo una cuenta en dólares, entonces el monto se carga en dólares
- [x] Dado que no tengo cuentas activas, cuando abro Nuevo movimiento, entonces veo "Primero creá una cuenta" con un enlace a Cuentas
- [x] Dado dos cuentas, cuando filtro por "Efectivo", entonces veo solo sus movimientos y sus transferencias con signo
- [x] Dado una sola cuenta, entonces las filas no muestran la cuenta

### Transferencias (web)

- [x] Cuando transfiero $ 10.000 de Banco a Efectivo, entonces aparece en Movimientos como "Transferencia · Banco → Efectivo", y Ingresos, Gastos y Te queda del mes no cambian
- [x] Cuando elijo "desde" una cuenta en pesos, entonces "hacia" solo ofrece otras cuentas en pesos
- [x] Dado una sola cuenta en pesos, cuando quiero transferir desde ella, entonces veo "Necesitás otra cuenta en pesos para transferir."
- [x] Puedo editar y eliminar una transferencia desde su menú ⋮
- [x] Cuando filtro por tipo "Transferencias", entonces solo veo transferencias; y al filtrar por categoría no aparecen

### Mobile

- [x] Cuando cargo un movimiento, entonces elijo la cuenta en lugar de la moneda, con la del último movimiento por defecto
- [x] Dado que no tengo cuentas activas, cuando abro el formulario, entonces veo "Creá una cuenta desde la web"

## Casos borde

- Una cuenta con saldo inicial negativo, o que queda negativa por los gastos: se permite y se muestra en rojo.
- Editar un movimiento y pasarlo a una cuenta de otra moneda: cambia la moneda del movimiento, y los presupuestos de esa moneda lo cuentan.
- Archivar una cuenta que es la del último movimiento: el formulario usa por defecto la primera cuenta activa.
- Una transferencia con una cuenta archivada: se sigue viendo, y al editarla se puede dejar esa cuenta pero no elegir otra archivada.
- Un usuario sin movimientos al aplicar la migración: no se le crea ninguna cuenta.

## Tareas

- [x] Spec 015 y referencias: Mercado Pago pasa a ser la spec 016 (spec 014, ADR 0005 y README de specs)
- [x] Migración `accounts`, con tests de RLS y restricciones
- [x] Migración `movements.account_id`, con la cuenta por moneda para lo existente, y sus tests
- [x] Migración `transfers`, con tests de RLS y restricciones
- [x] `pnpm db:types`
- [x] `core`: esquemas de cuenta y transferencia, nombre y saldo (tests primero)
- [x] `data`: API de cuentas, con tests contra Supabase local y fake en memoria
- [x] `data`: `account_id` en la API de movimientos y API de transferencias, con tests y fakes
- [x] web: pantalla `/cuentas` (listado, crear, editar, ajustar saldo, archivar, eliminar y restaurar)
- [x] web: cuenta en el formulario y en la lista de movimientos, y filtro por cuenta
- [x] web: transferencias (diálogo, filas en Movimientos, filtro de tipo)
- [x] mobile: cuenta en el formulario de movimiento
- [x] ADR 0002: moneda por cuenta y transferencias de la misma moneda
- [x] PR a `develop`
- [x] Spec 015 hecha

## Decisiones y notas

- **Una moneda por cuenta:** simplifica el saldo y el formulario (la moneda sale de la cuenta) y sigue el ADR 0002. "Banco" en pesos y "Banco" en dólares son dos cuentas.
- **Cuenta obligatoria:** sin eso, los saldos quedarían incompletos y habría un caso "sin cuenta" en todas las pantallas. Lo existente se migra a una cuenta por moneda, que después se puede renombrar.
- **Saldo inicial guardado y "Ajustar saldo":** el saldo de hoy se calcula; ajustar recalcula el saldo inicial en vez de crear un movimiento de ajuste que ensuciaría el balance del mes.
- **Se mantiene `movements.currency`:** con la FK compuesta no puede quedar distinta de la de la cuenta, y Balance, Presupuestos y los filtros no cambian.
- **Pendiente para revisar:** los aportes a metas y las compras de bitcoin no salen de ninguna cuenta, así que si la plata del ahorro salió del banco, el saldo del banco no lo refleja. Se puede sumar en una spec posterior.

### Durante la implementación

- **"Ajustar saldo" es el campo "Saldo de hoy" del diálogo de editar cuenta:** viene con el saldo actual y, si se cambia, se recalcula el saldo inicial. Al crear, el campo es "¿Cuánto tenés hoy?".
- **El filtro por cuenta solo aparece con más de una cuenta**, igual que la cuenta en las filas: con una sola no filtra nada.
- **Selector de cuenta:** en la web es un desplegable agrupado por moneda (Pesos, Dólares); en mobile, chips con el emoji, el nombre y el símbolo de la moneda.
- **Guardar un movimiento o una transferencia vuelve a pedir solo los saldos y la última cuenta usada**, no la lista de cuentas: sin conexión, ese pedido fallaba y el error reemplazaba el formulario, perdiendo lo escrito.
- **Saldos con muchos movimientos:** `listAccountFlows` pide los movimientos y transferencias de a páginas de 1000 (el `max_rows` de PostgREST), para no cortar ninguno.
- **Migración de lo existente:** no tiene test automático, porque los tests corren con todas las migraciones ya aplicadas. Se verifica a mano con una base que tenga movimientos en pesos y en dólares antes de la migración.
- **Verificado con Docker:** `pnpm test:db` pasa y `database.types.ts`, escrito a mano, coincide con el que genera `pnpm db:types`. La migración de lo existente se probó a mano con usuarios con movimientos en pesos y en dólares, solo en pesos y sin movimientos.
- **Migraciones en la nube antes del merge:** se aplicaron con `supabase db push` el 10/11/2026 porque la web local apunta a la base de la nube. La app de Android anterior a esta spec no puede cargar movimientos (no manda la cuenta): hay que instalar el APK nuevo.
