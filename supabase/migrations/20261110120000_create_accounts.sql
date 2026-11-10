-- Spec 015: accounts (cash, bank, wallets), one currency each. The balance is computed, not stored.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  emoji text not null default 'bank',
  -- Can't change: movements and transfers point to (id, currency).
  currency public.currency not null,
  -- Cents. What the account had before its movements; "Ajustar saldo" recalculates it.
  -- Negative is allowed (an overdraft).
  initial_balance bigint not null default 0,
  -- Archived accounts are hidden when choosing one but kept for old movements and transfers.
  archived_at timestamptz,
  created_at timestamptz not null default now(),

  -- Same normalization as packages/core.
  constraint accounts_name_normalized check (name = regexp_replace(btrim(name), '\s+', ' ', 'g')),
  constraint accounts_name_length check (char_length(name) between 1 and 40),
  constraint accounts_emoji_format check (emoji ~ '^[a-z0-9_]{1,40}$'),
  -- Number.MAX_SAFE_INTEGER: amounts must stay exact in JavaScript.
  constraint accounts_initial_balance_safe
    check (initial_balance between -9007199254740991 and 9007199254740991),
  -- Target of the composite foreign keys: the account belongs to the same user and currency.
  constraint accounts_id_currency_user_id_key unique (id, currency, user_id)
);

comment on table public.accounts is 'Where the money is (cash, bank, wallet), one currency each.';

-- "Banco" in pesos and "banco" in pesos clash; "Banco" in dollars doesn't.
create unique index accounts_user_name_currency_key
  on public.accounts (user_id, lower(name), currency);

alter table public.accounts enable row level security;

create policy "Users can read their accounts"
  on public.accounts for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their accounts"
  on public.accounts for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their accounts"
  on public.accounts for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their accounts"
  on public.accounts for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Explicit privileges: anon gets nothing; user_id, id and created_at can't be set or changed,
-- and the currency can only be set on insert.
revoke all on table public.accounts from anon, authenticated;
grant select, delete on table public.accounts to authenticated;
grant insert (name, emoji, currency, initial_balance) on table public.accounts to authenticated;
grant update (name, emoji, initial_balance, archived_at) on table public.accounts to authenticated;
