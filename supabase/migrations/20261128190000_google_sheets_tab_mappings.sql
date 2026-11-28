-- Add per-tab entity mappings to google_connections so a multi-tab Google
-- Sheet can be connected once and synced across Clients, Invoices, Expenses,
-- and Orders tabs together.
alter table public.google_connections
  add column if not exists tab_mappings jsonb not null default '{}'::jsonb;

comment on column public.google_connections.tab_mappings is
  'Per-tab entity mappings: { "<sheetName>": { targetEntity: "clients"|"invoices"|"expenses"|"orders"|"skip", included: boolean, mapping: Record<string,string> } }';
