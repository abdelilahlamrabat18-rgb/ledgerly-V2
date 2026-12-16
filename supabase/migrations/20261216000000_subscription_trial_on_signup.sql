-- Ledgerly: seed a 14-day trial subscription for every new signup.
-- Replaces handle_new_user so the on_auth_user_created trigger also creates
-- the authoritative subscriptions row (entitlement = 'trialing',
-- trial_end = now() + 14 days). Runs SECURITY DEFINER so it can insert into
-- subscriptions despite RLS (authenticated users have no INSERT policy there).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), new.email)
  on conflict (user_id) do nothing;

  insert into public.subscriptions (
    user_id, entitlement, trial_start, trial_end, provider, plan, plan_price_cents, currency
  )
  values (
    new.id, 'trialing', now(), now() + interval '14 days', 'paddle', 'starter', 1500, 'USD'
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute procedure public.handle_new_user();
