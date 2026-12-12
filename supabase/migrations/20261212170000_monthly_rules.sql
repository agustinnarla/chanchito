create extension if not exists pg_cron;
create schema if not exists private;

create table public.monthly_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid not null,
  account_id uuid not null,
  currency public.currency not null,
  amount bigint not null check (amount between 1 and 9007199254740991),
  description text check (char_length(description) between 1 and 100
    and description = regexp_replace(btrim(description), '\s+', ' ', 'g')),
  starts_on date not null check (starts_on < date '9999-01-01'),
  next_on date not null default current_date,
  constraint monthly_rules_category_fkey foreign key(category_id,user_id) references public.categories(id,user_id),
  constraint monthly_rules_account_fkey foreign key(account_id,currency,user_id) references public.accounts(id,currency,user_id)
);
create index monthly_rules_due on public.monthly_rules(next_on);
create index monthly_rules_owner on public.monthly_rules(user_id);
alter table public.monthly_rules enable row level security;
revoke all on public.monthly_rules from public, anon, authenticated;
grant select, delete on public.monthly_rules to authenticated;
grant insert(category_id, account_id, currency, amount, description, starts_on)
  on public.monthly_rules to authenticated;
create policy own_rules on public.monthly_rules for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and
    starts_on >= (now() at time zone 'America/Argentina/Buenos_Aires')::date);

create function private.initialize_monthly_rule() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.next_on := new.starts_on;
  return new;
end;
$$;
create trigger initialize_rule before insert on public.monthly_rules
  for each row execute function private.initialize_monthly_rule();

-- Only the scheduler runs this function. The row lock and the cursor advance in
-- the same transaction as the insert. A deleted movement stays deleted.
create function private.run_monthly_rules() returns void
language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  rule public.monthly_rules;
  next_month date;
begin
  for rule in select * from public.monthly_rules where next_on <= today for update skip locked
  loop
    while rule.next_on <= today loop
      insert into public.movements(user_id,category_id,account_id,currency,amount,description,occurred_on)
      select rule.user_id,rule.category_id,rule.account_id,rule.currency,rule.amount,rule.description,rule.next_on
      from public.categories c, public.accounts a
      where c.id = rule.category_id and a.id = rule.account_id
        and c.user_id = rule.user_id and a.user_id = rule.user_id
        and c.archived_at is null and a.archived_at is null;

      next_month := (date_trunc('month', rule.next_on::timestamp) + interval '1 month')::date;
      rule.next_on := least(next_month + (extract(day from rule.starts_on)::int - 1),
        (next_month + interval '1 month - 1 day')::date);
    end loop;
    update public.monthly_rules set next_on = rule.next_on where id = rule.id;
  end loop;
end;
$$;
revoke all on function private.run_monthly_rules() from public, anon, authenticated;
select cron.schedule('chanchito-monthly', '* * * * *', 'select private.run_monthly_rules()');
