-- Spec 015: every movement belongs to an account, in the account's currency.

alter table public.movements add column account_id uuid;

-- Existing movements: one account per user and currency they used, with a zero initial balance.
insert into public.accounts (user_id, name, currency)
select distinct
  m.user_id,
  case m.currency when 'ARS' then 'Cuenta en pesos' else 'Cuenta en dólares' end,
  m.currency
from public.movements m;

update public.movements m
set account_id = a.id
from public.accounts a
where a.user_id = m.user_id
  and a.currency = m.currency;

alter table public.movements alter column account_id set not null;

-- movements.currency stays (Balance, budgets and filters use it); this key keeps it equal to the
-- account's. "no action", like categories: an account with movements can't be deleted, but deleting
-- the user still cascades to both tables.
alter table public.movements
  add constraint movements_account_fkey foreign key (account_id, currency, user_id)
    references public.accounts (id, currency, user_id) on delete no action;

-- Foreign key lookups when deleting an account, and each account's balance.
create index movements_account_id_idx on public.movements (account_id);

grant insert (account_id) on table public.movements to authenticated;
grant update (account_id) on table public.movements to authenticated;
