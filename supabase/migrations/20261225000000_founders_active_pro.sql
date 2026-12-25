-- Ledgerly: set founder account to active Pro subscription.
-- Looks up the user by email in auth.users and upserts their
-- public.subscriptions row with entitlement='active', plan='pro',
-- and a cleared trial_end so no trial banner is shown.
do $$
declare
  v_user_id uuid;
begin
  select id into v_user_id
  from auth.users
  where email = 'abdelilahlamrabat18@gmail.com'
  limit 1;

  if v_user_id is not null then
    insert into public.subscriptions (
      user_id, entitlement, plan, plan_price_cents, currency,
      provider, provider_status, trial_start, trial_end,
      current_period_start, current_period_end, paid_through,
      created_at, updated_at
    )
    values (
      v_user_id, 'active', 'pro', 1500, 'USD',
      'paddle', 'active', now(), null,
      now(), now() + interval '1 month', null,
      now(), now()
    )
    on conflict (user_id) do update
    set
      entitlement = 'active',
      plan = 'pro',
      plan_price_cents = 1500,
      currency = 'USD',
      provider = 'paddle',
      provider_status = 'active',
      trial_end = null,
      updated_at = now();
  end if;
end
$$;
