-- Add tax and workspace profile columns to profiles, clients, invoices, expenses.
-- Additive only: no existing columns are modified or dropped.
-- Required for ICE/IF/RC/country/currency profile fields, client tax IDs,
-- and per-line TVA computation on invoices and expenses.

-- Profiles: business tax identifiers and workspace defaults.
alter table if exists public.profiles
  add column if not exists ice text,
  add column if not exists "if" text,
  add column if not exists tax_id text,
  add column if not exists rc text,
  add column if not exists country text,
  add column if not exists currency text;

-- Clients: tax identifiers and default TVA rate.
alter table if exists public.clients
  add column if not exists ice text,
  add column if not exists "if" text,
  add column if not exists rc text,
  add column if not exists tva_rate text;

-- Invoices: TVA rate and computed TVA amount per line.
alter table if exists public.invoices
  add column if not exists tva_rate text,
  add column if not exists tva_amount numeric(12,2);

-- Expenses: TVA rate and computed TVA amount per line.
alter table if exists public.expenses
  add column if not exists tva_rate text,
  add column if not exists tva_amount numeric(12,2);

-- Keep timestamps server controlled.
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute procedure public.set_updated_at();

drop trigger if exists clients_set_updated_at on public.clients;
create trigger clients_set_updated_at before update on public.clients
  for each row execute procedure public.set_updated_at();

drop trigger if exists invoices_set_updated_at on public.invoices;
create trigger invoices_set_updated_at before update on public.invoices
  for each row execute procedure public.set_updated_at();

drop trigger if exists expenses_set_updated_at on public.expenses;
create trigger expenses_set_updated_at before update on public.expenses
  for each row execute procedure public.set_updated_at();
