-- Run with supabase test db on a local instance, inside a rolled back transaction.
begin;
select plan(3);
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000017');
insert into public.categories(user_id,name,kind) values
 ('00000000-0000-4000-8000-000000000017','Servicios','expense');
insert into public.accounts(user_id,name,currency) values
 ('00000000-0000-4000-8000-000000000017','Banco','ARS');
insert into public.monthly_rules(user_id,category_id,account_id,amount,currency,starts_on)
select a.user_id,c.id,a.id,12345,'ARS',date '2024-01-31'
from public.accounts a join public.categories c using(user_id)
where a.user_id = '00000000-0000-4000-8000-000000000017';
select private.run_monthly_rules();
select private.run_monthly_rules();
select is(count(*),1::bigint,'one entry on leap day after retry') from public.movements
 where user_id='00000000-0000-4000-8000-000000000017' and occurred_on='2024-02-29';
select is(count(*),1::bigint,'original day restored') from public.movements
 where user_id='00000000-0000-4000-8000-000000000017' and occurred_on='2024-03-31';
select is(count(*),1::bigint,'February in a normal year') from public.movements
 where user_id='00000000-0000-4000-8000-000000000017' and occurred_on='2025-02-28';
select * from finish();
rollback;
