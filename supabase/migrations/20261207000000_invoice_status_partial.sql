-- Fix invoice status constraint to allow 'partial' status
-- The recalculate_invoice_balance() function sets status to 'partial' when
-- a payment is recorded but the invoice is not fully paid. The original
-- constraint omitted 'partial', causing a Postgres check-constraint error.

alter table if exists public.invoices drop constraint if exists invoices_status_check;

alter table public.invoices
  add constraint invoices_status_check
  check (status in ('draft', 'pending', 'paid', 'overdue', 'cancelled', 'partial'));
