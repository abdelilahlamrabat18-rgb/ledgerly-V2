export type InvoiceStatus = 'draft' | 'sent' | 'pending' | 'paid' | 'overdue' | 'cancelled';
export type OrderStatus = 'pending' | 'processing' | 'completed' | 'cancelled';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'card' | 'check' | 'other';

export type TVARate = '0%' | '5%' | '7%' | '10%' | '14%' | '15%' | '19%' | '20%' | '21%';

export const TVA_RATES: TVARate[] = ['0%', '5%', '7%', '10%', '14%', '15%', '19%', '20%', '21%'];

export interface Profile {
  id: string;
  user_id: string;
  name: string | null;
  email: string | null;
  business_name: string | null;
  ice?: string | null;
  if?: string | null;
  tax_id?: string | null;
  rc?: string | null;
  country?: string | null;
  currency?: string | null;
  default_tva_rate?: TVARate | null;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  user_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  address: string | null;
  ice?: string | null;
  if?: string | null;
  rc?: string | null;
  tva_rate?: TVARate | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Invoice {
  id: string;
  user_id: string;
  client_id: string | null;
  invoice_number: string;
  amount: number;
  amount_paid: number;
  balance_due: number;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string | null;
  notes: string | null;
  tva_rate?: TVARate | null;
  tva_amount?: number | null;
  line_items?: InvoiceLineItem[] | null;
  created_at: string;
  updated_at: string;
  client?: Pick<Client, 'name' | 'company' | 'ice' | 'if' | 'rc' | 'tva_rate'> | null;
}

export interface Payment {
  id: string;
  user_id: string;
  invoice_id: string;
  amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Expense {
  id: string;
  user_id: string;
  description: string;
  category: string;
  amount: number;
  date: string;
  tva_rate?: TVARate | null;
  tva_amount?: number | null;
  notes: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  user_id: string;
  client_id: string | null;
  product: string;
  quantity: number;
  total: number;
  status: OrderStatus;
  order_date: string;
  notes: string | null;
  created_at: string;
  client?: Pick<Client, 'name' | 'company'> | null;
}

export interface GoogleConnection {
  id: string;
  user_id: string;
  provider: 'google';
  connected_email: string | null;
  spreadsheet_id: string | null;
  spreadsheet_name: string | null;
  selected_sheet: string | null;
  scopes: string[];
  tab_mappings: Record<string, GoogleTabMapping>;
  created_at: string;
  updated_at: string;
}

export interface GoogleTabMapping {
  targetEntity: EntityName | 'skip';
  included: boolean;
  mapping: Record<string, string>;
}

export type EntityName = 'clients' | 'invoices' | 'expenses' | 'orders' | 'payments';

export type ImportFileFormat = 'csv' | 'xlsx' | 'xls' | 'json';

export type SubscriptionEntitlement =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'expired'
  | 'unpaid'
  | 'no_provider';

export interface Subscription {
  id: string;
  user_id: string;
  entitlement: SubscriptionEntitlement;
  provider: string;
  provider_subscription_id: string | null;
  provider_customer_id: string | null;
  provider_order_id: string | null;
  plan: string;
  plan_price_cents: number;
  currency: string;
  trial_start: string | null;
  trial_end: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancelled_at: string | null;
  paid_through: string | null;
  provider_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface MappingField {
  key: string;
  label: string;
  required?: boolean;
}

export interface ImportPreview {
  headers: string[];
  rows: string[][];
  totalRows: number;
}

export interface DashboardStats {
  clients: number;
  revenue: number;
  outstanding: number;
  expenses: number;
}

export interface TVASummary {
  period: string;
  ht: number;
  tva_collected: number;
  tva_deductible: number;
  net_payable: number;
  invoice_count: number;
  expense_count: number;
}
