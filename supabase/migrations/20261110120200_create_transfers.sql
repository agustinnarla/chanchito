-- Spec 015: moving money between two accounts of the same currency. Not income nor expense.

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_account_id uuid not null,
  to_account_id uuid not null,
  -- Both accounts must have this currency (enforced by the two foreign keys).
  currency public.currency not null,
  -- Cents, always positive.
  amount bigint not null,
  occurred_on date not null,
  description text,
  created_at timestamptz not null default now(),

  -- Both accounts belong to the same user and currency. "no action": an account with transfers
  -- can't be deleted, but deleting the user still cascades.
  constraint transfers_from_account_fkey foreign key (from_account_id, currency, user_id)
    references public.accounts (id, currency, user_id) on delete no action,
  constraint transfers_to_account_fkey foreign key (to_account_id, currency, user_id)
    references public.accounts (id, currency, user_id) on delete no action,
  constraint transfers_different_accounts check (from_account_id <> to_account_id),
  constraint transfers_amount_positive check (amount > 0),
  -- Number.MAX_SAFE_INTEGER: amounts must stay exact in JavaScript.
  constraint transfers_amount_safe check (amount <= 9007199254740991),
  -- Same normalization as movements; empty descriptions are stored as null.
  constraint transfers_description_normalized check (
    description is null
    or (
      description = regexp_replace(btrim(description), '\s+', ' ', 'g')
      and char_length(description) between 1 and 100
    )
  )
);

comment on table public.transfers is 'Money moved between two accounts of the same currency, in cents.';

-- Listing by month for one user.
create index transfers_user_occurred_on_idx on public.transfers (user_id, occurred_on desc);
-- Foreign key lookups when deleting an account, and each account's balance.
create index transfers_from_account_id_idx on public.transfers (from_account_id);
create index transfers_to_account_id_idx on public.transfers (to_account_id);

alter table public.transfers enable row level security;

create policy "Users can read their transfers"
  on public.transfers for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their transfers"
  on public.transfers for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their transfers"
  on public.transfers for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their transfers"
  on public.transfers for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Explicit privileges: anon gets nothing; user_id, id and created_at can't be set or changed.
revoke all on table public.transfers from anon, authenticated;
grant select, delete on table public.transfers to authenticated;
grant insert (from_account_id, to_account_id, currency, amount, occurred_on, description)
  on table public.transfers to authenticated;
grant update (from_account_id, to_account_id, currency, amount, occurred_on, description)
  on table public.transfers to authenticated;
