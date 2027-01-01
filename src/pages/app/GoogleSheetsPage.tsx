import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useNotifications } from '../../context/NotificationContext';
import { createEntitiesBatch, deleteEntity, entityFields, listEntity, updateEntity } from '../../services/dataService';
import {
  listGoogleTabs,
  previewGoogleTab,
  syncGoogleTabs,
  startGoogleConnection,
  disconnectGoogle,
  loadGoogleConnection,
  parseSpreadsheetId,
  loadLiveSyncConfig,
  saveLiveSyncConfig,
  fetchGoogleSheetRows,
  type GoogleConnection,
  type GoogleTabInfo,
  type GoogleTabMapping,
  type GoogleSyncResult,
} from '../../services/googleSheets';
import { toCSV, downloadCSV } from '../../lib/export';
import type { EntityName, ImportFileFormat } from '../../types';

const ENTITY_OPTIONS: { value: EntityName; label: string; keyFields: string[] }[] = [
  { value: 'clients', label: 'Clients', keyFields: ['name', 'email', 'company'] },
  { value: 'invoices', label: 'Invoices', keyFields: ['invoice_number', 'issue_date', 'due_date', 'amount', 'status'] },
  { value: 'expenses', label: 'Expenses', keyFields: ['description', 'amount', 'category', 'date'] },
  { value: 'orders', label: 'Orders', keyFields: ['product', 'total', 'quantity', 'order_date', 'status'] },
];

// Dependency-safe import order: clients first (referenced by orders/invoices),
// then orders/invoices, then expenses.
const IMPORT_SEQUENCE: EntityName[] = ['clients', 'orders', 'invoices', 'expenses'];

// Sheet names that are helper/reference sheets and should be skipped during import.
const HELPER_SHEETS = new Set([
  'guide', 'dashboard', 'lists', 'summary', 'read me', 'instructions', 'overview',
  'instructions & guide', 'readme', 'template', 'read me first',
]);

const MAX_ROWS = 5000;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = '.csv,.xlsx,.xls,.json';

const TEMPLATE_HEADERS: Record<EntityName, string[]> = {
  clients: ['name', 'email', 'phone', 'company', 'address', 'notes'],
  invoices: ['invoice_number', 'client_id', 'client_name', 'amount', 'status', 'issue_date', 'due_date', 'notes'],
  expenses: ['description', 'category', 'amount', 'date', 'notes'],
  orders: ['product', 'client_id', 'client_name', 'quantity', 'total', 'status', 'order_date', 'notes'],
  payments: ['invoice_id', 'amount', 'payment_date', 'payment_method', 'reference', 'notes'],
};

const TEMPLATE_SAMPLE_ROWS: Record<EntityName, string[][]> = {
  clients: [
    ['Acme Corporation', 'contact@acme.com', '+1-555-0100', 'Acme Corp', '123 Main St, Springfield', 'Primary contact: Jane Doe'],
    ['Globex Inc', 'sales@globex.io', '+1-555-0200', 'Globex', '456 Oak Ave, Shelbyville', 'Net-30 terms'],
  ],
  invoices: [
    ['INV-1001', '', 'Acme Corporation', '2500.00', 'paid', '2024-01-15', '2024-02-14', 'Web design project'],
    ['INV-1002', '', 'Globex Inc', '1200.50', 'pending', '2024-02-01', '2024-03-03', 'Monthly retainer'],
  ],
  expenses: [
    ['Adobe Creative Cloud', 'Software', '599.88', '2024-01-10', 'Annual subscription'],
    ['Office Rent', 'Workspace', '2500.00', '2024-02-01', 'February rent'],
  ],
  orders: [
    ['Website Redesign', '', 'Acme Corporation', '1', '5000.00', 'completed', '2024-01-20', 'Phase 1 delivery'],
    ['SEO Optimization', '', 'Globex Inc', '3', '1500.00', 'processing', '2024-02-15', 'Monthly retainer x3'],
  ],
  payments: [
    ['INV-1001', '2500.00', '2024-02-01', 'bank_transfer', 'TXN-001', 'Payment for web design'],
    ['INV-1002', '500.00', '2024-02-15', 'card', 'TXN-002', 'Partial payment'],
  ],
};

function downloadTemplate(entity: EntityName) {
  const headers = TEMPLATE_HEADERS[entity];
  const sampleRows = TEMPLATE_SAMPLE_ROWS[entity];
  const csvContent = toCSV(
    [headers, ...sampleRows].map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => { obj[h] = row[i] ?? ''; });
      return obj;
    }),
    headers.map((h) => ({ key: h, label: h.replace(/_/g, ' ') }))
  );
  downloadCSV(csvContent, `${entity}-template.csv`);
}

function detectFormat(file: File): ImportFileFormat | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv')) return 'csv';
  if (name.endsWith('.xlsx')) return 'xlsx';
  if (name.endsWith('.xls')) return 'xls';
  if (name.endsWith('.json')) return 'json';
  return null;
}

function toCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).trim();
}

function rowsFromArrays(arrays: unknown[][]): { headers: string[]; rows: string[][] } | null {
  if (!arrays.length) return null;
  const headerRow = arrays[0].map((c) => toCell(c));
  if (!headerRow.some((h) => h)) return null;
  const headers = headerRow;
  const rows = arrays.slice(1).map((r) => headers.map((_, i) => toCell((r as unknown[])[i])));
  return { headers, rows: rows.filter((r) => r.some((c) => c !== '')) };
}

function parseJson(text: string): { headers: string[]; rows: string[][] } {
  const data = JSON.parse(text) as unknown;
  if (Array.isArray(data)) {
    if (!data.length) throw new Error('This JSON file is empty.');
    if (Array.isArray(data[0])) {
      const parsed = rowsFromArrays(data as unknown[][]);
      if (!parsed) throw new Error('This JSON file has no header row. Add column headers and try again.');
      return parsed;
    }
    if (typeof data[0] === 'object' && data[0] !== null) {
      const objects = data as Record<string, unknown>[];
      const headers = Array.from(new Set(objects.flatMap((o) => Object.keys(o || {}))));
      if (!headers.length) throw new Error('This JSON file has no fields to import.');
      const rows = objects.map((o) => headers.map((h) => toCell(o?.[h])));
      return { headers, rows: rows.filter((r) => r.some((c) => c !== '')) };
    }
    throw new Error('JSON must be an array of objects or a 2D array with a header row.');
  }
  if (data && typeof data === 'object') {
    const values = Object.values(data as Record<string, unknown>);
    if (Array.isArray(values[0])) return parseJson(JSON.stringify(values[0]));
  }
  throw new Error('JSON must be an array of records or a 2D array.');
}

function parseSheet(wb: XLSX.WorkBook, sheetName: string, formatLabel: string): { headers: string[]; rows: string[][] } {
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error('Selected sheet could not be read.');
  const arrays = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' }) as unknown[][];
  const parsed = rowsFromArrays(arrays);
  if (!parsed) throw new Error(`This ${formatLabel} sheet is empty or has no header row. Add column headers and try again.`);
  return parsed;
}

function mappingStorageKey(entity: EntityName) {
  return `ledgerly:import-mapping:${entity}`;
}

function headerSignatureMappingKey(headers: string[], entity: EntityName) {
  const sig = headers.map(h => normalizeHeader(h)).join('|');
  return `ledgerly:import-mapping-sig:${entity}:${sig}`;
}

function loadSavedMapping(entity: EntityName): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(mappingStorageKey(entity));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function loadSavedMappingBySignature(headers: string[], entity: EntityName): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(headerSignatureMappingKey(headers, entity));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveMapping(entity: EntityName, mapping: Record<string, string>) {
  try {
    window.localStorage.setItem(mappingStorageKey(entity), JSON.stringify(mapping));
  } catch {
    // Ignore storage failures.
  }
}

function saveMappingBySignature(headers: string[], entity: EntityName, mapping: Record<string, string>) {
  try {
    window.localStorage.setItem(headerSignatureMappingKey(headers, entity), JSON.stringify(mapping));
  } catch {
    // Ignore storage failures.
  }
}

function recordDuplicateKey(target: EntityName, record: Record<string, unknown>) {
  if (target === 'invoices') return `invoice:${String(record.invoice_number || '').trim().toLowerCase()}`;
  if (target === 'clients') return `client:${String(record.name || '').trim().toLowerCase()}|${String(record.email || '').trim().toLowerCase()}`;
  if (target === 'expenses') return `expense:${String(record.description || '').trim().toLowerCase()}|${String(record.date || '')}|${String(record.amount ?? '')}`;
  return `order:${String(record.product || '').trim().toLowerCase()}|${String(record.order_date || '')}|${String(record.total ?? '')}`;
}

type SheetState = {
  headers: string[];
  rows: string[][];
  targetEntity: EntityName;
  mapping: Record<string, string>;
  included: boolean;
  hygieneSummary: HygieneSummary | null;
  mappingCompleteness: { mapped: number; total: number; required: number; requiredTotal: number; isComplete: boolean } | null;
  duplicateCount: number;
  structuralWarning: string | null;
  imported: boolean;
  importedCount: number;
};

type ImportSource = {
  batchId: string;
  fileName: string;
  sheetName: string;
  targetEntity: EntityName;
  rowCount: number;
  importedAt: string;
  status: 'active' | 'declined';
  recordIds: string[];
};

const IMPORT_SOURCES_KEY = 'ledgerly:import-sources';
const DECLINED_RECORDS_KEY = 'ledgerly:declined-import-records';

function loadImportSources(): ImportSource[] {
  try {
    const raw = window.localStorage.getItem(IMPORT_SOURCES_KEY);
    return raw ? (JSON.parse(raw) as ImportSource[]) : [];
  } catch {
    return [];
  }
}
function saveImportSources(sources: ImportSource[]) {
  try { window.localStorage.setItem(IMPORT_SOURCES_KEY, JSON.stringify(sources)); } catch {}
}
function loadDeclinedRecordIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DECLINED_RECORDS_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}
function saveDeclinedRecordIds(ids: Set<string>) {
  try { window.localStorage.setItem(DECLINED_RECORDS_KEY, JSON.stringify([...ids])); } catch {}
}
const WORKBOOK_STORAGE_KEY = 'ledgerly:workbook-session';

function loadWorkbookSession(): { fileName: string; fileFormat: ImportFileFormat; sheetNames: string[]; sheetStates: Record<string, SheetState>; selectedSheet: string | null } | null {
  try {
    const raw = window.sessionStorage.getItem(WORKBOOK_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as any) : null;
  } catch {
    return null;
  }
}
function saveWorkbookSession(data: { fileName: string; fileFormat: ImportFileFormat; sheetNames: string[]; sheetStates: Record<string, SheetState>; selectedSheet: string | null }) {
  try { window.sessionStorage.setItem(WORKBOOK_STORAGE_KEY, JSON.stringify(data)); } catch {}
}
function clearWorkbookSession() {
  try { window.sessionStorage.removeItem(WORKBOOK_STORAGE_KEY); } catch {}
}
function normalizeHeader(value: string) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

// Common header variations that map to Ledgerly entity fields.
// Keys are entity fields; values are accepted header forms (normalized before matching).
const HEADER_ALIASES: Partial<Record<EntityName, Record<string, string[]>>> = {
  clients: {
    name: ['name', 'businessname', 'contactperson', 'clientname', 'fullname', 'client', 'customername', 'customer', 'nom', 'clientnamefr'],
    email: ['email', 'emailaddress', 'customeremail', 'mail', 'courriel', 'tel / email', 'tel/email', 'telephone / email', 'tel et email'],
    phone: ['phone', 'phonenumber', 'mobile', 'customerphone', 'telephone', 'tel', 'gsm', 'portable'],
    company: ['company', 'companyname', 'industry', 'organization', 'location', 'societe', 'entreprise'],
    address: ['address', 'street', 'address1', 'country', 'customeraddress', 'adresse'],
    notes: ['notes', 'note', 'comments', 'statut / notes', 'statut/notes', 'remarques', 'commentaires'],
  },
  invoices: {
    invoice_number: ['invoice_number', 'invoiceid', 'invoicenumber', 'invoice', 'invno', 'invoice #', 'jobid', 'bookingid', 'orderid', 'numero', 'facture'],
    amount: ['amount', 'total', 'subtotal', 'grandtotal', 'invoiceamount', 'jobtotal', 'bookingtotal', 'montant', 'montant total'],
    client_name: ['client_name', 'client', 'clientname', 'customername', 'customer', 'billto', 'projectname'],
    client_id: ['client_id', 'clientid', 'customerid'],
    status: ['status', 'paymentstatus', 'payment_status', 'invoicestatus', 'jobstatus', 'bookingstatus', 'statut', 'paye', 'paiement'],
    issue_date: ['issue_date', 'issuedate', 'dateissued', 'invoicedate', 'jobdate', 'bookingdate', 'date'],
    due_date: ['due_date', 'duedate', 'datedue', 'echeance'],
    tax_rate: ['tax_rate', 'taxrate', 'tva', 'vat'],
    currency: ['currency', 'devise', 'monnaie'],
    notes: ['notes', 'note', 'comments', 'statut / notes', 'statut/notes', 'remarques', 'commentaires'],
  },
  expenses: {
    description: ['description', 'vendor', 'item', 'expensedescription', 'expense', 'jobdescription', 'servicedescription', 'prestation', 'designation', 'libelle'],
    category: ['category', 'expensecategory', 'jobcategory', 'categorie'],
    amount: ['amount', 'expenseamount', 'cost', 'jobcost', 'montant', 'montant total'],
    date: ['date', 'expensedate', 'transactiondate', 'jobdate'],
    notes: ['notes', 'note', 'comments', 'statut / notes', 'statut/notes', 'remarques', 'commentaires'],
    currency: ['currency', 'devise', 'monnaie'],
  },
  orders: {
    product: ['product', 'orderid', 'order_id', 'service', 'description', 'item', 'productname', 'ordername', 'jobname', 'projectname', 'servicename', 'prestation'],
    total: ['total', 'amount', 'price', 'grandtotal', 'ordertotal', 'lineamount', 'jobtotal', 'bookingtotal', 'montant', 'montant total'],
    quantity: ['quantity', 'qty', 'jobcount', 'quantite'],
    status: ['status', 'orderstatus', 'jobstatus', 'bookingstatus', 'statut', 'paye', 'paiement'],
    order_date: ['order_date', 'orderdate', 'date', 'jobdate', 'bookingdate'],
    client_name: ['client_name', 'client', 'clientname', 'customername', 'customer', 'projectname'],
    client_id: ['client_id', 'clientid', 'customerid'],
    notes: ['notes', 'note', 'comments', 'statut / notes', 'statut/notes', 'remarques', 'commentaires'],
    currency: ['currency', 'devise', 'monnaie'],
    tax_rate: ['tax_rate', 'taxrate', 'tva', 'vat'],
  },
};

export function isSummaryReport(headers: string[], rows: string[][]) {
  const firstHeader = normalizeHeader(headers[0] || '');
  if (firstHeader === 'ledgerlydemoworkspace' || firstHeader === 'summary' || firstHeader === 'report') return true;
  if (!rows.length) return false;
  let sparseRows = 0;
  for (const row of rows) {
    const populated = row.filter((cell) => String(cell || '').trim()).length;
    if (populated <= 1) sparseRows += 1;
  }
  return sparseRows / rows.length > 0.3;
}

function autoMapHeaders(headers: string[], target: EntityName) {
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map(h => normalizeHeader(h));
  const usedHeaderIndices = new Set<number>();
  for (const field of entityFields[target]) {
    const aliases = (HEADER_ALIASES[target]?.[field] || [field]).map(normalizeHeader);
    const idx = normalizedHeaders.findIndex((h, i) => Boolean(h) && aliases.includes(h) && !usedHeaderIndices.has(i));
    if (idx >= 0) {
      mapping[field] = headers[idx];
      usedHeaderIndices.add(idx);
    }
  }
  return mapping;
}

function scoreEntity(headers: string[], target: EntityName) {
  const normalizedHeaders = headers.map(h => normalizeHeader(h));
  let score = 0;
  const option = ENTITY_OPTIONS.find(o => o.value === target);
  const keyFields = option?.keyFields || [];
  for (const field of entityFields[target]) {
    const aliases = (HEADER_ALIASES[target]?.[field] || [field]).map(normalizeHeader);
    if (normalizedHeaders.some(h => Boolean(h) && aliases.includes(h))) {
      score += keyFields.includes(field) ? 3 : 1;
    }
  }
  return score;
}

function isExplicitHelperSheet(sheetName: string): boolean {
  return HELPER_SHEETS.has(String(sheetName || '').trim().toLowerCase());
}

function getDataRows(state: Pick<SheetState, 'rows'> | null | undefined): string[][] {
  if (!state?.rows) return [];
  return state.rows.filter((row) => row.some((cell) => String(cell || '').trim()));
}

function countMappedColumns(state: Pick<SheetState, 'headers' | 'mapping'> | null | undefined): number {
  if (!state?.headers?.length || !state.mapping) return 0;
  return Object.values(state.mapping).filter((header) => Boolean(header) && state.headers.includes(header)).length;
}

function detectBestEntity(headers: string[]): EntityName {
  let best: EntityName = 'clients';
  let bestScore = -1;
  for (const option of ENTITY_OPTIONS) {
    const score = scoreEntity(headers, option.value);
    if (score > bestScore) {
      best = option.value;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Detect entity type from a sheet name. A sheet named "Invoices" or "Invoice"
 * maps to the invoices entity, "Clients" → clients, etc. Returns null when the
 * sheet name is a known helper/reference sheet (Guide, Dashboard, Lists, etc.)
 * or doesn't match any entity.
 */
export function detectEntityFromSheetName(sheetName: string): EntityName | null {
  const lower = String(sheetName || '').trim().toLowerCase();
  if (!lower || HELPER_SHEETS.has(lower)) return null;
  for (const option of ENTITY_OPTIONS) {
    if (lower === option.value || lower === option.label.toLowerCase()) return option.value;
    // Also match singular forms (e.g. "Invoice" → "invoices")
    if (lower === option.value.slice(0, -1)) return option.value;
    if (lower === option.label.toLowerCase().slice(0, -1)) return option.value;
  }
  // Also match names starting with an entity token (e.g. "Clients 2026", "Invoices_Q1")
  const firstToken = lower.split(/[^a-z0-9]+/).find(Boolean);
  if (firstToken) {
    for (const option of ENTITY_OPTIONS) {
      if (
        firstToken === option.value ||
        firstToken === option.label.toLowerCase() ||
        firstToken === option.value.slice(0, -1) ||
        firstToken === option.label.toLowerCase().slice(0, -1)
      ) {
        return option.value;
      }
    }
  }
  return null;
}

function getMappingCompleteness(target: EntityName, headers: string[], mapping: Record<string, string>) {
  const fields = entityFields[target];
  const mapped = fields.filter(f => mapping[f] && headers.includes(mapping[f])).length;
  const required = requiredFields(target).filter(f => mapping[f] && headers.includes(mapping[f])).length;
  const requiredTotal = requiredFields(target).length;
  return { mapped, total: fields.length, required, requiredTotal, isComplete: required === requiredTotal };
}

function requiredFields(target: EntityName) {
  if (target === 'clients') return ['name'];
  if (target === 'invoices') return ['invoice_number', 'amount'];
  if (target === 'expenses') return ['description', 'amount'];
  return ['product', 'total'];
}

function validateMapping(target: EntityName, headers: string[], mapping: Record<string, string>) {
  for (const field of requiredFields(target)) {
    const header = mapping[field];
    if (!header || !headers.includes(header)) {
      return `Map a valid column to the required "${field.replace(/_/g, ' ')}" field.`;
    }
  }
  for (const header of Object.values(mapping)) {
    if (header && !headers.includes(header)) return 'A mapped column no longer exists. Load the data again.';
  }
  return null;
}

function rowValue(row: string[], headers: string[], mapping: Record<string, string>, field: string) {
  const header = mapping[field];
  if (!header) return '';
  const index = headers.indexOf(header);
  return index < 0 ? '' : String(row[index] ?? '').trim();
}

function todayIso() { return new Date().toISOString().slice(0, 10); }

function normalizeInvoiceStatus(raw: string): 'draft' | 'pending' | 'paid' | 'overdue' | 'cancelled' {
  const s = normalizeHeader(raw);
  if (!s) return 'paid';
  if (['draft', 'brouillon'].includes(s)) return 'draft';
  if (['pending', 'enattente', 'non', 'no', 'false', '0', 'impaye', 'unpaid', 'partiel', 'partial'].includes(s)) return 'pending';
  if (['paid', 'paye', 'oui', 'yes', 'true', '1', 'ok', 'regle', 'solde'].includes(s)) return 'paid';
  if (['overdue', 'enretard', 'retard'].includes(s)) return 'overdue';
  if (['cancelled', 'canceled', 'annule'].includes(s)) return 'cancelled';
  return 'paid';
}

function normalizeOrderStatus(raw: string): 'pending' | 'processing' | 'completed' | 'cancelled' {
  const s = normalizeHeader(raw);
  if (!s) return 'pending';
  if (['pending', 'enattente', 'non', 'no', 'false', '0', 'impaye'].includes(s)) return 'pending';
  if (['processing', 'encours'].includes(s)) return 'processing';
  if (['completed', 'done', 'termine', 'livre', 'paid', 'paye', 'oui', 'yes', 'true', '1', 'ok'].includes(s)) return 'completed';
  if (['cancelled', 'canceled', 'annule'].includes(s)) return 'cancelled';
  return 'pending';
}

type SplitColumns = {
  clientName: string | null;
  service: string | null;
  amount: string | null;
  tva: string | null;
  status: string | null;
  date: string | null;
  notes: string | null;
};

function findHeaderByAliases(headers: string[], aliases: string[]): string | null {
  const normalizedAliases = aliases.map(normalizeHeader);
  const idx = headers.findIndex((h) => {
    const nh = normalizeHeader(h);
    return Boolean(nh) && normalizedAliases.includes(nh);
  });
  return idx >= 0 ? headers[idx] : null;
}

function detectSplitColumns(headers: string[], mapping: Record<string, string>): SplitColumns {
  return {
    clientName: mapping.name || findHeaderByAliases(headers, ['client', 'clientname', 'customer', 'customername', 'nom', 'businessname']),
    service: findHeaderByAliases(headers, ['prestation', 'service', 'services', 'description', 'designation', 'product', 'libelle', 'item', 'servicedescription']),
    amount: findHeaderByAliases(headers, ['montant', 'montanttotal', 'amount', 'total', 'price', 'prix', 'grandtotal', 'lineamount']),
    tva: findHeaderByAliases(headers, ['tva', 'vat', 'tax', 'taxrate', 'tauxtva']),
    status: findHeaderByAliases(headers, ['paye', 'status', 'statut', 'paymentstatus', 'paiement']),
    date: findHeaderByAliases(headers, ['date', 'issuedate', 'invoicedate', 'orderdate']),
    notes: mapping.notes || findHeaderByAliases(headers, ['statutnotes', 'notes', 'note', 'remarques', 'commentaires', 'comments']),
  };
}

function rawCellValue(row: string[], headers: string[], header: string | null): string {
  if (!header) return '';
  const idx = headers.indexOf(header);
  return idx < 0 ? '' : String(row[idx] ?? '').trim();
}

function mapRecord(target: EntityName, headers: string[], row: string[], mapping: Record<string, string>, userId?: string, getVendorCategory?: (description: string) => string | undefined, rowIndex?: number, defaultCurrency = 'USD') {
  const get = (field: string) => rowValue(row, headers, mapping, field);
  const opt = (field: string) => { const v = get(field); return v || null; };
  const common: Record<string, unknown> = userId ? { user_id: userId } : {};
  const fallbackCurrency = String(defaultCurrency || 'USD').trim().toUpperCase() || 'USD';
  const allEmpty = row.every((c) => !String(c || '').trim());
  if (allEmpty) return null;
  const hasAnyMappedValue = Object.keys(mapping).some((field) => get(field) !== '');
  if (!hasAnyMappedValue) return null;
  if (target === 'clients') {
    const name = get('name') || get('company') || get('email') || get('phone') || 'Imported Client';
    return { ...common, name, email: opt('email'), phone: opt('phone'), company: opt('company') || name, address: opt('address'), notes: opt('notes'), currency: opt('currency') || fallbackCurrency };
  }
  if (target === 'invoices') {
    const invoiceNumber = get('invoice_number') || `INV-${Date.now()}-${rowIndex !== undefined ? rowIndex + 1 : Math.random().toString(36).slice(2, 6)}`;
    const parsedAmount = parseAmount(get('amount'));
    const amount = parsedAmount !== null && parsedAmount >= 0 ? parsedAmount : 0;
    const status = normalizeInvoiceStatus(get('status'));
    const clientId = get('client_id');
    return { ...common, invoice_number: invoiceNumber, amount, status, issue_date: parseDate(get('issue_date') || get('date')) || todayIso(), due_date: get('due_date') ? parseDate(get('due_date')) : null, notes: opt('notes'), currency: opt('currency') || fallbackCurrency, tax_rate: parseAmount(get('tax_rate')) ?? 0, ...(clientId ? { client_id: clientId } : {}) };
  }
  if (target === 'expenses') {
    const description = get('description') || get('name') || get('category') || 'Imported expense';
    const parsedAmount = parseAmount(get('amount'));
    const amount = parsedAmount !== null && parsedAmount >= 0 ? parsedAmount : 0;
    const vendorCategory = getVendorCategory ? getVendorCategory(description) : undefined;
    return { ...common, description, category: get('category') || vendorCategory || 'Other', amount, date: parseDate(get('date')) || todayIso(), notes: opt('notes'), currency: opt('currency') || fallbackCurrency };
  }
  const product = get('product') || get('description') || get('name') || get('client_name') || 'Imported order';
  const parsedTotal = parseAmount(get('total') || get('amount'));
  const total = parsedTotal !== null && parsedTotal >= 0 ? parsedTotal : 0;
  const parsedQuantity = parseAmount(get('quantity'));
  const quantity = Math.max(1, Math.floor(parsedQuantity !== null && parsedQuantity > 0 ? parsedQuantity : 1));
  const status = normalizeOrderStatus(get('status'));
  const clientId = get('client_id');
  return { ...common, product, quantity, total, status, order_date: parseDate(get('order_date') || get('date')) || todayIso(), notes: opt('notes'), currency: opt('currency') || fallbackCurrency, ...(clientId ? { client_id: clientId } : {}) };
}

function parseAmount(value: string) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  // Strip currency labels/symbols (DH, dhs, dhs., MAD, EUR, USD, etc.) and percent signs
  const withoutUnits = raw
    .replace(/\b(?:dhs?|mad|eur|usd|gbp|cad|tnd|dzd|xof|xaf)\b\.?/gi, '')
    .replace(/[$€£%]/g, '')
    .replace(/[\s\u00a0\u202f]+/g, '');
  const cleaned = withoutUnits.replace(/[^0-9.,-]/g, '');
  if (!cleaned) return null;
  let normalized: string;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    normalized = lastComma > lastDot
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (lastComma >= 0) {
    normalized = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, '')
      : cleaned.replace(',', '.');
  } else {
    normalized = cleaned;
  }
  normalized = normalized.replace(/^\.+|\.+$/g, '');
  if (!normalized || normalized === '-') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDate(value: string) {
  const text = String(value || '').trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const usDate = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (usDate) {
    const year = usDate[3].length === 2 ? `20${usDate[3]}` : usDate[3];
    return `${year}-${usDate[1].padStart(2, '0')}-${usDate[2].padStart(2, '0')}`;
  }
  const excelSerial = Number(text);
  if (Number.isFinite(excelSerial) && excelSerial > 1 && excelSerial < 100000) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const d = new Date(excelEpoch.getTime() + Math.floor(excelSerial) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function HygieneStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ padding: '8px', background: '#fff', border: '1px solid #e8ebf1', borderRadius: 6 }}>
      <div style={{ fontSize: 11, color: '#718096', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color, lineHeight: 1.2 }}>{value}</div>
    </div>
  );
}

type RowWarning = {
  rowIndex: number;
  issues: string[];
};

type HygieneSummary = {
  totalRows: number;
  rowsWithWarnings: number;
  warnings: {
    blankRequired: number;
    invalidDates: number;
    invalidAmounts: number;
    duplicates: number;
  };
  details: RowWarning[];
};

function analyzeHygiene(target: EntityName, headers: string[], rows: string[][], mapping: Record<string, string>, existingKeys: Set<string>, getVendorCategory?: (description: string) => string | undefined): HygieneSummary {
  const required = requiredFields(target);
  const amountFields = target === 'invoices' ? ['amount'] : target === 'expenses' ? ['amount'] : ['total'];
  const dateFields = target === 'invoices' ? ['issue_date', 'due_date'] : target === 'expenses' ? ['date'] : ['order_date'];
  const details: RowWarning[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const issues: string[] = [];

    // Check blank required fields
    for (const field of required) {
      const header = mapping[field];
      if (header) {
        const idx = headers.indexOf(header);
        const value = idx >= 0 ? row[idx]?.trim() : '';
        if (!value) issues.push(`Missing required: ${field.replace(/_/g, ' ')}`);
      }
    }

    // Check invalid dates
    for (const field of dateFields) {
      const header = mapping[field];
      if (header) {
        const idx = headers.indexOf(header);
        const value = idx >= 0 ? row[idx]?.trim() : '';
        if (value) {
          const parsed = parseDate(value);
          if (!parsed) {
            issues.push(`Invalid date in ${field.replace(/_/g, ' ')}`);
          }
        }
      }
    }

    // Check invalid amounts
    for (const field of amountFields) {
      const header = mapping[field];
      if (header) {
        const idx = headers.indexOf(header);
        const value = idx >= 0 ? row[idx]?.trim() : '';
        if (value) {
          const amount = parseAmount(value);
          if (amount === null || amount <= 0) {
            issues.push(`Invalid amount in ${field.replace(/_/g, ' ')}`);
          }
        }
      }
    }

    // Check duplicates against existing data
    const testRecord = mapRecord(target, headers, row, mapping, undefined, getVendorCategory);
    if (testRecord) {
      const key = recordDuplicateKey(target, testRecord as Record<string, unknown>);
      if (existingKeys.has(key)) {
        issues.push('Duplicate of existing record');
      }
    }

    if (issues.length > 0) {
      details.push({ rowIndex: i, issues });
    }
  }

  const blankRequired = details.filter(d => d.issues.some(i => i.startsWith('Missing required'))).length;
  const invalidDates = details.filter(d => d.issues.some(i => i.startsWith('Invalid date'))).length;
  const invalidAmounts = details.filter(d => d.issues.some(i => i.startsWith('Invalid amount'))).length;
  const duplicates = details.filter(d => d.issues.some(i => i.startsWith('Duplicate'))).length;

  return {
    totalRows: rows.length,
    rowsWithWarnings: details.length,
    warnings: { blankRequired, invalidDates, invalidAmounts, duplicates },
    details,
  };
}

export function GoogleSheetsPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { currency = 'USD', getVendorCategory, setVendorCategory } = usePreferences();
  const defaultCurrency = String(currency || 'USD').trim().toUpperCase() || 'USD';
  const { recordUsage, getUsage } = useNotifications();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [importStep, setImportStep] = useState<'upload' | 'match' | 'review' | 'done'>('upload');

  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [fileFormat, setFileFormat] = useState<ImportFileFormat | null>(null);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState<string | null>(null);
  const [sheetStates, setSheetStates] = useState<Record<string, SheetState>>({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [splitCreateLinked, setSplitCreateLinked] = useState(false);
  const [splitLinkedEntity, setSplitLinkedEntity] = useState<'invoices' | 'orders'>('invoices');
  const [showUnmappedOnly, setShowUnmappedOnly] = useState(false);
  const [showRawPreview, setShowRawPreview] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: EntityName | null; status: 'idle' | 'importing' | 'done' | 'error'; imported: number; error: string | null } | null>(null);
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number; sheets: Array<{ sheetName: string; targetEntity: EntityName; imported: number; skipped: number; error: string | null }>} | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Google Sheets multi-tab connection state
  const [googleConnection, setGoogleConnection] = useState<GoogleConnection | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [googleTabs, setGoogleTabs] = useState<GoogleTabInfo[]>([]);
  type GoogleTabState = {
    targetEntity: EntityName | 'skip';
    included: boolean;
    mapping: Record<string, string>;
    headers: string[];
    detectedEntity: EntityName;
  };
  const [googleTabStates, setGoogleTabStates] = useState<Record<string, GoogleTabState>>({});
  const [googleSyncing, setGoogleSyncing] = useState(false);
  const [googleSyncResult, setGoogleSyncResult] = useState<GoogleSyncResult | null>(null);

  // Live Google Sheets Sync v1 state
  const [liveSyncUrl, setLiveSyncUrl] = useState(() => loadLiveSyncConfig()?.spreadsheetUrlOrId || '');
  const [liveSyncTab, setLiveSyncTab] = useState(() => loadLiveSyncConfig()?.tabName || 'Clients');
  const [liveSyncEntity, setLiveSyncEntity] = useState<EntityName>(() => loadLiveSyncConfig()?.targetEntity || 'clients');
  const [liveSyncLastSyncedAt, setLiveSyncLastSyncedAt] = useState<string | null>(() => loadLiveSyncConfig()?.lastSyncedAt || null);
  const [liveSyncing, setLiveSyncing] = useState(false);
  const [liveSyncError, setLiveSyncError] = useState<string | null>(null);
  const [liveSyncResult, setLiveSyncResult] = useState<{ added: number; updated: number; skipped: number; totalRows: number; syncedAt: string } | null>(null);

  const [importSources, setImportSources] = useState<ImportSource[]>(() => loadImportSources());

  // Load persisted workbook session on mount
  useEffect(() => {
    const session = loadWorkbookSession();
    if (session) {
      setFileName(session.fileName);
      setFileFormat(session.fileFormat);
      setSheetNames(session.sheetNames);
      setSheetStates(session.sheetStates);
      setActiveSheet(session.selectedSheet);
    }
  }, []);

  // Save workbook session to sessionStorage when relevant state changes
  useEffect(() => {
    if (sheetNames.length > 0 && Object.keys(sheetStates).length > 0) {
      saveWorkbookSession({
        fileName: fileName || '',
        fileFormat: fileFormat!,
        sheetNames,
        sheetStates,
        selectedSheet: activeSheet,
      });
    } else {
      clearWorkbookSession();
    }
  }, [fileName, fileFormat, sheetNames, sheetStates, activeSheet]);

  // Load Google Sheets connection on mount
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const conn = await loadGoogleConnection();
        if (!cancelled) setGoogleConnection(conn);
      } catch {
        if (!cancelled) setGoogleConnection(null);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  function getSheetState(sheetName: string): SheetState | null {
    return sheetStates[sheetName] || null;
  }

  function updateSheetState(sheetName: string, updates: Partial<SheetState>) {
    setSheetStates(prev => ({
      ...prev,
      [sheetName]: { ...prev[sheetName], ...updates } as SheetState
    }));
  }

  function resetToUpload() {
    setImportStep('upload');
    setFileName(null);
    setFileFormat(null);
    setWorkbook(null);
    setSheetNames([]);
    setActiveSheet(null);
    setSheetStates({});
    setFileError(null);
    setImportResult(null);
    setImportError(null);
    setImportProgress(null);
    setImporting(false);
    clearWorkbookSession();
    toast('Import reset. Upload a new file to start.', 'success');
  }

  function applyParsed(parsed: { headers: string[]; rows: string[][] }, sourceLabel: string, sheetName?: string, forcePreview = false) {
    if (!parsed.headers.length) throw new Error('This file has no header row. Add column headers and try again.');
    if (parsed.rows.length > MAX_ROWS) {
      throw new Error(`This file has more than ${MAX_ROWS.toLocaleString()} data rows. Split it into smaller imports.`);
    }

    let targetEntity: EntityName;
    if (sheetName) {
      if (isExplicitHelperSheet(sheetName)) {
        const newSheetState: SheetState = {
          headers: parsed.headers,
          rows: parsed.rows,
          targetEntity: 'clients',
          mapping: {},
          included: false,
          hygieneSummary: null,
          mappingCompleteness: null,
          duplicateCount: 0,
          structuralWarning: 'Helper sheet skipped (no data to import).',
          imported: false,
          importedCount: 0,
        };
        updateSheetState(sheetName, newSheetState);
        if (forcePreview || activeSheet === sheetName) {
          setActiveSheet(sheetName);
        }
        toast(`Skipped helper sheet "${sheetName}".`);
        return;
      }
      const fromName = detectEntityFromSheetName(sheetName);
      targetEntity = fromName ?? detectBestEntity(parsed.headers);
    } else {
      targetEntity = detectBestEntity(parsed.headers);
    }

    const nextMapping = autoMapHeaders(parsed.headers, targetEntity);
    const savedBySig = loadSavedMappingBySignature(parsed.headers, targetEntity);
    const savedByEntity = loadSavedMapping(targetEntity);
    for (const field of entityFields[targetEntity]) {
      if (!nextMapping[field]) {
        if (savedBySig[field] && parsed.headers.includes(savedBySig[field])) {
          nextMapping[field] = savedBySig[field];
        } else if (savedByEntity[field] && parsed.headers.includes(savedByEntity[field])) {
          nextMapping[field] = savedByEntity[field];
        }
      }
    }
    const completeness = getMappingCompleteness(targetEntity, parsed.headers, nextMapping);
    const dataRows = parsed.rows.filter((row) => row.some((cell) => String(cell || '').trim()));
    const hasDataAndMapping = dataRows.length > 0 && countMappedColumns({ headers: parsed.headers, mapping: nextMapping }) >= 1;
    const warning = !hasDataAndMapping && isSummaryReport(parsed.headers, parsed.rows)
      ? 'This looks like a summary report rather than a data table. Please upload a flat table sheet (such as Clients, Invoices, Expenses, or Orders) or upload the full .xlsx workbook.'
      : null;

    if (sheetName) {
      const newSheetState: SheetState = {
        headers: parsed.headers,
        rows: parsed.rows,
        targetEntity,
        mapping: nextMapping,
        included: hasDataAndMapping || !warning,
        hygieneSummary: null,
        mappingCompleteness: completeness,
        duplicateCount: 0,
        structuralWarning: warning,
        imported: false,
        importedCount: 0,
      };
      updateSheetState(sheetName, newSheetState);
      if (forcePreview || activeSheet === sheetName || !activeSheet) {
        setActiveSheet(sheetName);
      }
    }
    toast(`Loaded ${sourceLabel}.`, 'success');
  }

  function loadWorkbookSheet(wb: XLSX.WorkBook, sheet: string, format: ImportFileFormat, name: string) {
    try {
      const parsed = parseSheet(wb, sheet, format.toUpperCase());
      applyParsed(parsed, `${name} (${sheet})`, sheet, true);
    } catch (err) {
      setSheetStates(prev => ({
        ...prev,
        [sheet]: {
          headers: [],
          rows: [],
          targetEntity: 'clients',
          mapping: {},
          included: false,
          hygieneSummary: null,
          mappingCompleteness: null,
          duplicateCount: 0,
          structuralWarning: 'Could not read this sheet.',
          imported: false,
          importedCount: 0,
        },
      }));
    }
  }

  async function handleFile(file: File) {
    setFileError(null);
    setSheetStates({});
    setActiveSheet(null);
    setFileName(file.name);
    setWorkbook(null);
    setSheetNames([]);
    setImportResult(null);
    setImportError(null);
    setImportStep('upload');
    const format = detectFormat(file);
    if (!format) { setFileError('Upload a .csv, .xlsx, .xls, or .json file.'); return; }
    if (file.size > MAX_BYTES) { setFileError('File is too large (max 10 MB).'); return; }
    setFileLoading(true);
    try {
      setFileFormat(format);
      if (format === 'json') {
        const parsed = parseJson(await file.text());
        applyParsed(parsed, file.name);
      } else if (format === 'csv') {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, raw: false });
        const sheet = wb.SheetNames[0];
        if (!sheet) throw new Error('This CSV file could not be read.');
        const parsed = parseSheet(wb, sheet, 'CSV');
        applyParsed(parsed, file.name);
      } else {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
        if (!wb.SheetNames.length) throw new Error('This workbook has no sheets.');
        setWorkbook(wb);
        setSheetNames(wb.SheetNames);
        const parsedResults: Array<{ sheetName: string; parsed: { headers: string[]; rows: string[][] } }> = [];
        for (const sheetName of wb.SheetNames) {
          try {
            const parsed = parseSheet(wb, sheetName, format.toUpperCase());
            parsedResults.push({ sheetName, parsed });
            applyParsed(parsed, `${file.name} (${sheetName})`, sheetName);
          } catch {
            setSheetStates(prev => ({
              ...prev,
              [sheetName]: {
                headers: [],
                rows: [],
                targetEntity: 'clients',
                mapping: {},
                included: false,
                hygieneSummary: null,
                mappingCompleteness: null,
                duplicateCount: 0,
                structuralWarning: 'Could not read this sheet.',
                imported: false,
                importedCount: 0,
              },
            }));
          }
        }
        const auto = parsedResults.find(({ sheetName, parsed }) => {
          if (isExplicitHelperSheet(sheetName)) return false;
          const target = detectEntityFromSheetName(sheetName) ?? detectBestEntity(parsed.headers);
          const autoMapping = autoMapHeaders(parsed.headers, target);
          const hasData = parsed.rows.some((r) => r.some((c) => String(c || '').trim()));
          return hasData && countMappedColumns({ headers: parsed.headers, mapping: autoMapping }) >= 1;
        })?.sheetName || parsedResults.find(({ sheetName, parsed }) => {
          return !isExplicitHelperSheet(sheetName) && !isSummaryReport(parsed.headers, parsed.rows);
        })?.sheetName || wb.SheetNames.find((name) => !isExplicitHelperSheet(name)) || wb.SheetNames[0];
        if (auto) {
          setActiveSheet(auto);
        }
        setImportStep('match');
      }
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Could not read this file.');
    } finally {
      setFileLoading(false);
    }
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  function switchSheet(sheetName: string) {
    const state = getSheetState(sheetName);
    if (!state) return;
    setActiveSheet(sheetName);
  }

  function updateMapping(sheetName: string, header: string, field: string) {
    const prev = sheetStates[sheetName]?.mapping ?? {};
    const next = { ...prev };
    if (field) {
      // Unmap any field that currently claims this header column (column conflict resolution)
      Object.entries(prev).forEach(([f, h]) => { if (h === header) delete next[f]; });
      next[field] = header;
    } else {
      // Unmapping: remove any field that maps to this header
      Object.entries(prev).forEach(([f, h]) => { if (h === header) delete next[f]; });
    }
    const prevState = sheetStates[sheetName];
    const headers = prevState?.headers ?? activeHeaders;
    const targetEntity = prevState?.targetEntity ?? 'clients';
    const completeness = getMappingCompleteness(targetEntity, headers, next);
    const hasDataAndMapping = getDataRows(prevState).length > 0 && countMappedColumns({ headers, mapping: next }) >= 1;
    updateSheetState(sheetName, {
      mapping: next,
      mappingCompleteness: completeness,
      ...(hasDataAndMapping && !isExplicitHelperSheet(sheetName)
        ? { included: true, structuralWarning: null }
        : {}),
    });
    if (headers.length > 0) {
      saveMappingBySignature(headers, targetEntity, next);
    }
  }

  function getMappingForSheet(sheetName: string) {
    return sheetStates[sheetName]?.mapping ?? {};
  }

  const activeSheetState = activeSheet ? sheetStates[activeSheet] : null;
  const activeHeaders = activeSheetState?.headers ?? [];
  const activeRows = activeSheetState?.rows ?? [];

  const entitySheets = useMemo(() => {
    return sheetNames.filter(name => {
      const state = sheetStates[name];
      if (!state || state.headers.length === 0 || isExplicitHelperSheet(name)) return false;
      const hasDataAndMapping = getDataRows(state).length > 0 && countMappedColumns(state) >= 1;
      return hasDataAndMapping || (!!state.targetEntity && !state.structuralWarning);
    });
  }, [sheetNames, sheetStates]);

  const helperSheets = useMemo(() => {
    return sheetNames.filter(name => {
      const state = sheetStates[name];
      if (!state) return false;
      if (isExplicitHelperSheet(name) || state.headers.length === 0) return true;
      const hasDataAndMapping = getDataRows(state).length > 0 && countMappedColumns(state) >= 1;
      if (hasDataAndMapping) return false;
      return !state.targetEntity || !!state.structuralWarning;
    });
  }, [sheetNames, sheetStates]);

  const readySheetNames = useMemo(() => {
    return entitySheets.filter(name => {
      const state = sheetStates[name];
      return state && getDataRows(state).length > 0 && countMappedColumns(state) >= 1 && state.included;
    });
  }, [entitySheets, sheetStates]);
  const canProceedToReview = readySheetNames.length > 0;

  const mappingError = useMemo(() => {
    if (!activeSheetState || !activeHeaders.length) return null;
    return validateMapping(activeSheetState.targetEntity, activeHeaders, getMappingForSheet(activeSheet as string));
  }, [activeSheet, activeSheetState, activeHeaders]);

  // Google Sheets handlers (kept intact)
  async function connectGoogle() {
    setGoogleError(null);
    try {
      const { url } = await startGoogleConnection();
      window.location.href = url;
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Could not start Google connection.');
    }
  }

  async function handleDisconnectGoogle() {
    setGoogleError(null);
    try {
      await disconnectGoogle();
      setGoogleConnection(null);
      setGoogleTabs([]);
      setGoogleTabStates({});
      setGoogleSyncResult(null);
      toast('Google Sheets disconnected.', 'success');
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Could not disconnect Google Sheets.');
    }
  }

  async function loadGoogleTabs() {
    if (!googleConnection?.spreadsheet_id) {
      setGoogleError('No spreadsheet connected.');
      return;
    }
    setGoogleLoading(true);
    setGoogleError(null);
    try {
      const result = await listGoogleTabs(googleConnection.spreadsheet_id);
      setGoogleTabs(result.sheets);
      const savedMappings = googleConnection.tab_mappings || {};
      const states: Record<string, GoogleTabState> = {};
      for (const sheet of result.sheets) {
        const saved = savedMappings[sheet.sheetName];
        const target = (saved?.targetEntity as EntityName | 'skip') || sheet.detectedEntity;
        states[sheet.sheetName] = {
          targetEntity: target,
          included: saved?.included !== false,
          mapping: saved?.mapping || autoMapHeaders(sheet.headers, target as EntityName),
          headers: sheet.headers,
          detectedEntity: sheet.detectedEntity,
        };
      }
      setGoogleTabStates(states);
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Could not load spreadsheet tabs.');
    } finally {
      setGoogleLoading(false);
    }
  }

  function updateGoogleTabTarget(sheetName: string, target: EntityName | 'skip') {
    setGoogleTabStates((prev) => {
      const state = prev[sheetName];
      if (!state) return prev;
      return { ...prev, [sheetName]: { ...state, targetEntity: target, mapping: target === 'skip' ? {} : autoMapHeaders(state.headers, target as EntityName) } };
    });
  }

  function toggleGoogleTabIncluded(sheetName: string) {
    setGoogleTabStates((prev) => {
      const state = prev[sheetName];
      if (!state) return prev;
      return { ...prev, [sheetName]: { ...state, included: !state.included } };
    });
  }

  function updateGoogleTabMapping(sheetName: string, field: string, header: string) {
    setGoogleTabStates((prev) => {
      const state = prev[sheetName];
      if (!state) return prev;
      return { ...prev, [sheetName]: { ...state, mapping: { ...state.mapping, [field]: header } } };
    });
  }

  async function previewGoogleSheetTab(sheetName: string) {
    if (!googleConnection?.spreadsheet_id) return;
    setGoogleError(null);
    try {
      const preview = await previewGoogleTab(googleConnection.spreadsheet_id, sheetName);
      setGoogleTabStates((prev) => {
        const state = prev[sheetName];
        if (!state) return prev;
        return { ...prev, [sheetName]: { ...state, headers: preview.headers, detectedEntity: preview.detectedEntity } };
      });
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Could not preview this tab.');
    }
  }

  async function syncGoogleSheets() {
    if (!googleConnection?.spreadsheet_id) {
      setGoogleError('No spreadsheet connected.');
      return;
    }
    const includedTabs = Object.entries(googleTabStates).filter(([, state]) => state.included && state.targetEntity !== 'skip');
    if (includedTabs.length === 0) {
      setGoogleError('No tabs selected for import. Enable at least one tab and set its entity type.');
      return;
    }
    for (const [sheetName, state] of includedTabs) {
      const err = validateMapping(state.targetEntity as EntityName, state.headers, state.mapping);
      if (err) {
        setGoogleError(`Tab "${sheetName}": ${err}`);
        return;
      }
    }
    setGoogleSyncing(true);
    setGoogleError(null);
    setGoogleSyncResult(null);
    try {
      const result = await syncGoogleTabs(googleConnection.spreadsheet_id, googleConnection.spreadsheet_name, googleTabStates as Record<string, GoogleTabMapping>);
      setGoogleSyncResult(result);
      if (result.totalImported > 0) {
        toast(`Imported ${result.totalImported} row(s) across ${result.results.length} tab(s).`, 'success');
        window.dispatchEvent(new Event('ledgerly:data-updated'));
        navigate('/app');
        setTimeout(() => window.dispatchEvent(new Event('ledgerly:data-updated')), 150);
      } else {
        toast('No valid rows were imported. Check your mapping and data.', 'error');
      }
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Sync failed.');
      toast(err instanceof Error ? err.message : 'Sync failed.', 'error');
    } finally {
      setGoogleSyncing(false);
    }
  }

  function handleSaveLiveSyncConfig() {
    setLiveSyncError(null);
    const spreadsheetId = parseSpreadsheetId(liveSyncUrl);
    if (!spreadsheetId) {
      setLiveSyncError('Enter a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    const tabName = liveSyncTab.trim();
    if (!tabName) {
      setLiveSyncError('Enter the exact tab name to sync (e.g. Clients 2026).');
      return;
    }
    saveLiveSyncConfig(
      {
        spreadsheetUrlOrId: liveSyncUrl.trim(),
        spreadsheetId,
        tabName,
        targetEntity: liveSyncEntity,
        lastSyncedAt: liveSyncLastSyncedAt,
      },
      user?.id,
    );
    toast('Live Google Sheet configuration saved.', 'success');
  }

  async function handleLiveSyncNow() {
    setLiveSyncError(null);
    setLiveSyncResult(null);
    const spreadsheetId = parseSpreadsheetId(liveSyncUrl);
    if (!spreadsheetId) {
      setLiveSyncError('Enter a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }
    const tabName = liveSyncTab.trim();
    if (!tabName) {
      setLiveSyncError('Enter the exact tab name to sync.');
      return;
    }

    setLiveSyncing(true);
    try {
      const { headers, rows } = await fetchGoogleSheetRows(spreadsheetId, tabName);
      const targetEntity = liveSyncEntity || detectEntityFromSheetName(tabName) || detectBestEntity(headers);

      // Reuse saved mapping signature first, then auto-map & entity fallback.
      const savedBySig = loadSavedMappingBySignature(headers, targetEntity);
      const autoMapped = autoMapHeaders(headers, targetEntity);
      const savedByEntity = loadSavedMapping(targetEntity);
      const resolvedMapping: Record<string, string> = {};
      for (const field of entityFields[targetEntity]) {
        if (savedBySig[field] && headers.includes(savedBySig[field])) {
          resolvedMapping[field] = savedBySig[field];
        } else if (autoMapped[field]) {
          resolvedMapping[field] = autoMapped[field];
        } else if (savedByEntity[field] && headers.includes(savedByEntity[field])) {
          resolvedMapping[field] = savedByEntity[field];
        }
      }
      if (countMappedColumns({ headers, mapping: resolvedMapping }) === 0) {
        throw new Error(`No columns in tab "${tabName}" matched ${targetEntity} fields. Upload once to save a column mapping signature first.`);
      }
      saveMappingBySignature(headers, targetEntity, resolvedMapping);

      const mappedRecords = rows
        .map((row, rowIndex) => mapRecord(targetEntity, headers, row, resolvedMapping, user?.id, getVendorCategory, rowIndex, defaultCurrency))
        .filter((r): r is NonNullable<typeof r> => r !== null);

      const existing = await listEntity<Record<string, unknown> & { id?: string }>(targetEntity);
      const existingByKey = new Map<string, Record<string, unknown> & { id?: string }>();
      for (const item of existing) {
        const key = recordDuplicateKey(targetEntity, item);
        if (key && !existingByKey.has(key)) existingByKey.set(key, item);
      }

      const toInsert: Record<string, unknown>[] = [];
      const toUpdate: Array<{ id: string; patch: Record<string, unknown> }> = [];
      let skipped = Math.max(rows.length - mappedRecords.length, 0);

      for (const record of mappedRecords) {
        const rec = record as Record<string, unknown>;
        const key = recordDuplicateKey(targetEntity, rec);
        const match = key ? existingByKey.get(key) : undefined;
        if (!match || !match.id) {
          toInsert.push(rec);
          continue;
        }
        // Check if any mapped writable field changed before issuing an update.
        const patch: Record<string, unknown> = {};
        for (const field of Object.keys(resolvedMapping)) {
          if (Object.prototype.hasOwnProperty.call(rec, field)) {
            const nextVal = rec[field] ?? null;
            const prevVal = match[field] ?? null;
            if (String(nextVal ?? '') !== String(prevVal ?? '')) {
              patch[field] = nextVal;
            }
          }
        }
        if (Object.keys(patch).length > 0) {
          toUpdate.push({ id: String(match.id), patch });
        } else {
          skipped += 1;
        }
      }

      let added = 0;
      if (toInsert.length > 0) {
        const inserted = await createEntitiesBatch(targetEntity, toInsert, user?.id);
        added = Array.isArray(inserted) ? inserted.length : 0;
      }

      let updated = 0;
      for (const item of toUpdate) {
        await updateEntity(targetEntity, item.id, item.patch);
        updated += 1;
      }

      const syncedAt = new Date().toISOString();
      setLiveSyncLastSyncedAt(syncedAt);
      saveLiveSyncConfig(
        {
          spreadsheetUrlOrId: liveSyncUrl.trim(),
          spreadsheetId,
          tabName,
          targetEntity,
          lastSyncedAt: syncedAt,
        },
        user?.id,
      );
      setLiveSyncResult({ added, updated, skipped, totalRows: rows.length, syncedAt });
      window.dispatchEvent(new Event('ledgerly:data-updated'));
      toast(`Sync complete: ${added} added, ${updated} updated, ${skipped} skipped.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live Google Sheets sync failed.';
      setLiveSyncError(msg);
      toast(msg, 'error');
    } finally {
      setLiveSyncing(false);
    }
  }

  function toggleDecline(source: ImportSource) {
    const nextStatus: ImportSource['status'] = source.status === 'active' ? 'declined' : 'active';
    const declined = loadDeclinedRecordIds();
    if (nextStatus === 'declined') source.recordIds.forEach((id) => declined.add(id));
    else source.recordIds.forEach((id) => declined.delete(id));
    saveDeclinedRecordIds(declined);
    const nextSources = importSources.map((item) => item.batchId === source.batchId ? { ...item, status: nextStatus } : item);
    setImportSources(nextSources);
    saveImportSources(nextSources);
    window.dispatchEvent(new Event('ledgerly:data-updated'));
  }
  function cancelImport() { if (!importing) setImportResult(null); }
  async function removeImport(source: ImportSource) {
    for (const id of source.recordIds) {
      try { await deleteEntity(source.targetEntity, id); } catch { /* continue */ }
    }
    const nextSources = importSources.filter((item) => item.batchId !== source.batchId);
    setImportSources(nextSources);
    saveImportSources(nextSources);
    const declined = loadDeclinedRecordIds();
    source.recordIds.forEach((id) => declined.delete(id));
    saveDeclinedRecordIds(declined);
    window.dispatchEvent(new Event('ledgerly:data-updated'));
  }

  async function runBatchImport() {
    let readyNames = readySheetNames;
    if (readyNames.length === 0) {
      readyNames = entitySheets.filter(name => {
        const s = sheetStates[name];
        return s && getDataRows(s).length > 0 && countMappedColumns(s) >= 1;
      });
    }
    if (readyNames.length === 0) {
      setImportError('No sheets are ready to import. Map required fields for at least one sheet.');
      toast('No eligible rows to import.', 'error');
      return;
    }

    // Monthly imported row limit enforcement
    const incomingRows = readyNames.reduce((sum, name) => {
      const s = sheetStates[name];
      return sum + (s?.rows?.length ?? 0);
    }, 0);
    const usage = getUsage();
    const currentMonthRows = usage.monthlyImportedRows ?? 0;
    const planLimit = 1500; // Starter plan limit
    if (currentMonthRows + incomingRows > planLimit) {
      setImportError(`Monthly import limit exceeded: ${currentMonthRows} / ${planLimit} rows used this month. Upgrade to Pro for higher limits.`);
      return;
    }

    setImportStep('review');
    setImportError(null);
    setImportResult(null);
    setImportProgress(null);
    setImporting(true);

    try {
      const readySheets: Array<{ sheetName: string; targetEntity: EntityName; state: SheetState }> = [];
      for (const entityType of IMPORT_SEQUENCE) {
for (const sheetName of readyNames) {
          const state = sheetStates[sheetName];
          if (state && state.targetEntity === entityType) {
            readySheets.push({ sheetName, targetEntity: entityType, state });
          }
        }
      }

      const sheetResults: Array<{ sheetName: string; targetEntity: EntityName; imported: number; skipped: number; error: string | null }> = [];
      let totalImported = 0;
      let totalSkipped = 0;
      const newImportSources: ImportSource[] = [];

      for (let i = 0; i < readySheets.length; i++) {
        const { sheetName, targetEntity, state } = readySheets[i];
        setImportProgress({ current: targetEntity, status: 'importing', imported: 0, error: null });

        const dataRows = getDataRows(state);
        const records = dataRows
          .map((row, rowIndex) => mapRecord(targetEntity, state.headers, row, state.mapping, user?.id, getVendorCategory, rowIndex, defaultCurrency))
          .filter((record): record is NonNullable<typeof record> => record !== null);

        let imported = 0;
        let skipped = Math.max(dataRows.length - records.length, 0);
        let recordsToImport = records;

        if (recordsToImport.length === 0) {
          sheetResults.push({ sheetName, targetEntity, imported: 0, skipped, error: 'No valid rows could be mapped from this sheet.' });
          toast('No valid rows could be mapped from this sheet.', 'error');
          setImportProgress({ current: targetEntity, status: 'done', imported: 0, error: sheetResults[sheetResults.length - 1]!.error });
          continue;
        }

        if (skipDuplicates && state.duplicateCount > 0) {
          try {
            const existing = await listEntity(targetEntity);
            const existingKeys = new Set(existing.map((record) => recordDuplicateKey(targetEntity, record as Record<string, unknown>)));
            recordsToImport = records.filter((record) => !existingKeys.has(recordDuplicateKey(targetEntity, record as Record<string, unknown>)));
            skipped += records.length - recordsToImport.length;
          } catch {
            // If duplicate lookup fails, continue with all mapped records.
          }
        }

        if (recordsToImport.length === 0) {
          sheetResults.push({ sheetName, targetEntity, imported: 0, skipped, error: 'All rows are duplicates of existing records.' });
          setImportProgress({ current: targetEntity, status: 'done', imported: 0, error: sheetResults[sheetResults.length - 1]!.error });
          continue;
        }

        saveMapping(targetEntity, state.mapping);

        if (targetEntity === 'expenses') {
          for (const record of recordsToImport) {
            const expenseRecord = record as Record<string, unknown> & { description?: string; category?: string };
            const description = expenseRecord.description;
            const category = expenseRecord.category;
            if (description && category && category !== 'Other') {
              setVendorCategory(description, category);
            }
          }
        }

        try {
          const inserted = await createEntitiesBatch(targetEntity, recordsToImport as Record<string, unknown>[], user?.id);
          const actuallyInserted = Array.isArray(inserted) ? inserted.length : 0;
          imported = actuallyInserted;
          if (actuallyInserted === 0) {
            sheetResults.push({ sheetName, targetEntity, imported: 0, skipped, error: 'Insert returned no records.' });
            setImportProgress({ current: targetEntity, status: 'done', imported: 0, error: sheetResults[sheetResults.length - 1]!.error });
            continue;
          }
          const batchId = `import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          const source: ImportSource = {
            batchId,
            fileName: fileName || 'File',
            sheetName,
            targetEntity,
            rowCount: recordsToImport.length,
            importedAt: new Date().toISOString(),
            status: 'active',
            recordIds: (inserted as Array<{ id?: string }>).map((record) => String(record.id || '')).filter(Boolean),
          };
          newImportSources.push(source);

          // Smart Split-Entity Import: when importing Clients with service/amount columns, also create linked Invoices or Orders.
          if (splitCreateLinked && targetEntity === 'clients') {
            const splitCols = detectSplitColumns(state.headers, state.mapping);
            if (splitCols.service || splitCols.amount) {
              const clientIdByName = new Map<string, string>();
              for (const rec of inserted as Array<{ id?: string; name?: string }>) {
                const key = String(rec.name || '').trim().toLowerCase();
                if (key && rec.id) clientIdByName.set(key, String(rec.id));
              }
              if (clientIdByName.size < dataRows.length) {
                try {
                  const existingClients = await listEntity<{ id?: string; name?: string }>('clients');
                  for (const ec of existingClients) {
                    const key = String(ec.name || '').trim().toLowerCase();
                    if (key && ec.id && !clientIdByName.has(key)) clientIdByName.set(key, String(ec.id));
                  }
                } catch {
                  // Continue linking with newly inserted client IDs only.
                }
              }

              const linkedRecords: Record<string, unknown>[] = [];
              const batchStamp = Date.now();
              dataRows.forEach((row, rowIndex) => {
                const serviceText = rawCellValue(row, state.headers, splitCols.service);
                const amountText = rawCellValue(row, state.headers, splitCols.amount);
                const parsedAmt = parseAmount(amountText);
                if (!serviceText && (parsedAmt === null || parsedAmt < 0)) return;
                const amount = parsedAmt !== null && parsedAmt >= 0 ? parsedAmt : 0;
                const clientName = rawCellValue(row, state.headers, splitCols.clientName);
                const linkedClientId = clientName ? clientIdByName.get(clientName.toLowerCase()) : undefined;
                const rawTva = rawCellValue(row, state.headers, splitCols.tva);
                const tvaNum = parseAmount(rawTva);
                const tvaRate = tvaNum !== null && tvaNum >= 0 ? `${tvaNum}%` : null;
                const tvaAmount = tvaNum !== null && tvaNum >= 0 ? Math.round(amount * (tvaNum / 100) * 100) / 100 : null;
                const rawStatus = rawCellValue(row, state.headers, splitCols.status);
                const rawDate = rawCellValue(row, state.headers, splitCols.date);
                const parsedDate = parseDate(rawDate) || todayIso();
                const originalNotes = rawCellValue(row, state.headers, splitCols.notes);
                const noteParts = [
                  serviceText || '',
                  tvaRate ? `TVA ${tvaRate}` : '',
                  originalNotes || '',
                ].filter(Boolean);
                const combinedNotes = noteParts.length ? noteParts.join(' · ') : null;

                if (splitLinkedEntity === 'invoices') {
                  const invStatus = normalizeInvoiceStatus(rawStatus);
                  const isPaid = invStatus === 'paid';
                  linkedRecords.push({
                    ...(user?.id ? { user_id: user.id } : {}),
                    ...(linkedClientId ? { client_id: linkedClientId } : {}),
                    invoice_number: `INV-${batchStamp}-${rowIndex + 1}`,
                    amount,
                    amount_paid: isPaid ? amount : 0,
                    balance_due: isPaid ? 0 : amount,
                    status: invStatus,
                    issue_date: parsedDate,
                    due_date: null,
                    notes: combinedNotes,
                    currency: defaultCurrency,
                    ...(tvaRate ? { tva_rate: tvaRate } : {}),
                    ...(tvaAmount !== null ? { tva_amount: tvaAmount } : {}),
                  });
                } else {
                  linkedRecords.push({
                    ...(user?.id ? { user_id: user.id } : {}),
                    ...(linkedClientId ? { client_id: linkedClientId } : {}),
                    product: serviceText || clientName || 'Imported service',
                    quantity: 1,
                    total: amount,
                    status: normalizeOrderStatus(rawStatus),
                    order_date: parsedDate,
                    notes: combinedNotes,
                    currency: defaultCurrency,
                  });
                }
              });

              if (linkedRecords.length > 0) {
                try {
                  const linkedInserted = await createEntitiesBatch(splitLinkedEntity, linkedRecords, user?.id);
                  const linkedCount = Array.isArray(linkedInserted) ? linkedInserted.length : 0;
                  totalImported += linkedCount;
                  sheetResults.push({
                    sheetName: `${sheetName} → ${splitLinkedEntity === 'invoices' ? 'Invoices' : 'Orders'}`,
                    targetEntity: splitLinkedEntity,
                    imported: linkedCount,
                    skipped: Math.max(dataRows.length - linkedRecords.length, 0),
                    error: null,
                  });
                  if (linkedCount > 0) {
                    newImportSources.push({
                      batchId: `import-linked-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                      fileName: fileName || 'File',
                      sheetName: `${sheetName} (linked ${splitLinkedEntity})`,
                      targetEntity: splitLinkedEntity,
                      rowCount: linkedCount,
                      importedAt: new Date().toISOString(),
                      status: 'active',
                      recordIds: (linkedInserted as Array<{ id?: string }>).map((r) => String(r.id || '')).filter(Boolean),
                    });
                  }
                } catch (linkedErr) {
                  const msg = linkedErr instanceof Error ? linkedErr.message : `Failed to create linked ${splitLinkedEntity}.`;
                  console.error('[ledgerly][import] linked entity insert failed', { splitLinkedEntity, sheetName, error: linkedErr });
                  toast(msg, 'error');
                  sheetResults.push({
                    sheetName: `${sheetName} → ${splitLinkedEntity === 'invoices' ? 'Invoices' : 'Orders'}`,
                    targetEntity: splitLinkedEntity,
                    imported: 0,
                    skipped: linkedRecords.length,
                    error: msg,
                  });
                }
              }
            }
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : `Import failed for ${sheetName}.`;
          console.error('[ledgerly][import] batch insert failed', { targetTable: targetEntity, sheetName, authUserId: user?.id, error: err });
          toast(message, 'error');
          sheetResults.push({ sheetName, targetEntity, imported: 0, skipped, error: message });
          setImportProgress({ current: targetEntity, status: 'done', imported: 0, error: message });
          continue;
        }

        totalImported += imported;
        totalSkipped += skipped;
        sheetResults.push({ sheetName, targetEntity, imported, skipped, error: null });
        setImportProgress({ current: targetEntity, status: 'done', imported, error: null });
      }

      if (newImportSources.length) {
        const nextSources = [...newImportSources, ...importSources];
        setImportSources(nextSources);
        saveImportSources(nextSources);
      }

      // Mark all imported sheets as imported
      for (const { sheetName, state } of readySheets) {
        updateSheetState(sheetName, { imported: true, included: false });
      }

      setImportResult({ imported: totalImported, skipped: totalSkipped, sheets: sheetResults });
      setImporting(false);
      setImportProgress({ current: null, status: 'idle', imported: 0, error: null });

      if (totalImported > 0 && sheetResults.every(s => s.error === null)) {
        void recordUsage(totalImported);
        toast(`Imported ${totalImported} record(s) across ${sheetResults.length} sheet(s).`, 'success');
        window.dispatchEvent(new Event('ledgerly:data-updated'));
        navigate('/app');
        setTimeout(() => window.dispatchEvent(new Event('ledgerly:data-updated')), 150);
      } else if (totalImported > 0) {
        // Partial success - show summary but stay on review step so user can see errors
        toast(`Imported ${totalImported} record(s). Some sheets had errors. Check details above.`, 'success');
        window.dispatchEvent(new Event('ledgerly:data-updated'));
      } else if (sheetResults.some(s => s.error)) {
        toast('Import failed for all sheets. Check the error details above.', 'error');
      } else {
        toast('No valid rows were imported. Check your mapping and data.', 'error');
      }
    } catch (err) {
      console.error('[ledgerly][import] runBatchImport fatal error', { authUserId: user?.id, error: err });
      const message = err instanceof Error ? err.message : 'Import failed.';
      setImportError(message);
      toast(message, 'error');
      setImporting(false);
      setImportProgress({ current: null, status: 'idle', imported: 0, error: message });
    }
  }

  // Step 1: Upload UI
  function renderUploadStep() {
    return (
      <section className="card" style={{ padding: 0 }}>
        <div style={{ padding: 40, textAlign: 'center', background: '#fafbfc', borderRadius: 12, border: `2px dashed ${dragging ? '#2db47a' : '#d7deea'}` }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>📥</div>
          <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 700, color: '#2d3748' }}>Upload your data</h2>
          <p style={{ margin: '0 0 20px', fontSize: 14, color: '#718096' }}>Drag and drop a CSV, Excel (.xlsx, .xls), or JSON file. First row must be headers.</p>
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            style={{ border: `2px dashed ${dragging ? '#2db47a' : '#d7deea'}`, borderRadius: 10, padding: 24, textAlign: 'center', cursor: 'pointer', background: dragging ? '#f2fbf7' : '#fff', marginTop: 12 }}
          >
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Drop a file here</p>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#718096' }}>or click to choose</p>
            <p className="muted" style={{ margin: '8px 0 0', fontSize: 11 }}>Supported: CSV, Excel (.xlsx, .xls), JSON · Max 10 MB, 5,000 data rows</p>
          </div>
          <input ref={fileInputRef} type="file" accept={ACCEPT} style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ''; }} />
          {fileName && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, justifyContent: 'center' }}>
              <p className="muted" style={{ margin: 0, fontSize: 12 }}>Selected: <strong style={{ color: '#2d3748' }}>{fileName}</strong></p>
              <button type="button" onClick={resetToUpload} style={{ fontSize: 11, padding: '4px 10px', background: '#e53e3e', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>Change file</button>
            </div>
          )}
          {fileError && <div style={{ marginTop: 12, color: '#e53e3e', fontSize: 12, fontWeight: 600 }}>{fileError}</div>}
        </div>
      </section>
    );
  }

  // Step 2: Match Sheets & Columns
  function renderMatchStep() {
    return (
      <>
        <section className="card" style={{ padding: 24, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            {sheetNames.map(name => {
              const state = sheetStates[name];
              const hasDataAndMapping = state ? getDataRows(state).length > 0 && countMappedColumns(state) >= 1 : false;
              const isHelper = !state || isExplicitHelperSheet(name) || state.headers.length === 0 || (!hasDataAndMapping && (!state.targetEntity || !!state.structuralWarning));
              const isActive = activeSheet === name;
              const isReady = !isHelper && !!state && (hasDataAndMapping || (!!state.mappingCompleteness?.isComplete && state.included));
              return (
                <button
                  key={name}
                  type="button"
                  aria-label={name}
                  onClick={() => !isHelper && switchSheet(name)}
                  disabled={!!isHelper}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    border: isActive ? '2px solid #2db47a' : '1px solid #e8ebf1',
                    borderRadius: 8,
                    background: isActive ? '#f2fbf7' : '#fff',
                    cursor: isHelper ? 'not-allowed' : 'pointer',
                    transition: 'all 0.15s',
                    font: 'inherit',
                    color: 'inherit',
                  }}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, color: isActive ? '#1e4d36' : (isHelper ? '#9aa4b2' : '#3d4852') }}>{name}</span>
                  {state && state.headers.length > 0 && (
                    <span style={{ fontSize: 10, color: '#9aa4b2' }}>{state.rows.length} row{state.rows.length !== 1 ? 's' : ''}</span>
                  )}
                  {!isHelper && state && state.headers.length > 0 && (
                    <span style={{ fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: isReady ? '#eef7f1' : '#fff5f5', color: isReady ? '#1e4d36' : '#c53030' }}>
                      {isReady ? 'Ready' : 'Needs mapping'}
                    </span>
                  )}
                  {isHelper && (
                    <span style={{ fontSize: 9, color: '#9aa4b2' }}>skipped</span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSheetNames((prev) => prev.filter((n) => n !== name));
                      setSheetStates((prev) => {
                        const next = { ...prev };
                        delete next[name];
                        return next;
                      });
                      if (activeSheet === name) setActiveSheet(null);
                    }}
                    style={{
                      marginLeft: 4,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      color: '#9aa4b2',
                      fontSize: 14,
                      lineHeight: 1,
                      padding: 2,
                    }}
                    onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#c53030'; }}
                    onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.color = '#9aa4b2'; }}
                  >
                    ×
                  </button>
                </button>
              );
            })}
          </div>
          {helperSheets.length > 0 && (
            <div style={{ marginTop: 10, padding: 10, background: '#fafbfc', borderRadius: 6, border: '1px solid #e8ebf1', fontSize: 11, color: '#718096' }}>
              {helperSheets.length} helper/unmapped sheet(s) skipped (e.g. {helperSheets.slice(0, 3).join(', ')})
            </div>
          )}
        </section>

        {activeSheet && activeSheetState && (
          <section className="card" style={{ padding: 24, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#2d3748' }}>Match columns — {activeSheet}</h3>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#718096' }}>{activeSheetState.rows.length} data row(s) · Detected as <strong>{ENTITY_OPTIONS.find(o => o.value === activeSheetState.targetEntity)?.label}</strong></p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ fontSize: 11, color: '#718096', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input type="checkbox" checked={showUnmappedOnly} onChange={(e) => setShowUnmappedOnly(e.target.checked)} style={{ accentColor: '#2db47a' }} />
                  Only show unmapped / required fields
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, border: '1px solid #e8ebf1', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
              <div style={{ padding: '10px 12px', borderBottom: '1px solid #e8ebf1', fontWeight: 700, fontSize: 11, color: '#718096', textTransform: 'uppercase', letterSpacing: '0.5px', background: '#fafbfc' }}>Spreadsheet Column</div>
              <div style={{ padding: '10px 12px', borderBottom: '1px solid #e8ebf1', fontWeight: 700, fontSize: 11, color: '#718096', textTransform: 'uppercase', letterSpacing: '0.5px', background: '#fafbfc' }}>Sample Values</div>
              <div style={{ padding: '10px 12px', borderBottom: '1px solid #e8ebf1', fontWeight: 700, fontSize: 11, color: '#718096', textTransform: 'uppercase', letterSpacing: '0.5px', background: '#fafbfc' }}>Ledgerly Field</div>
              {activeHeaders.map((header, ci) => {
                const mapping = getMappingForSheet(activeSheet as string);
                const mappedField = Object.entries(mapping).find(([, h]) => h === header)?.[0] || '';
                const isRequired = requiredFields(activeSheetState.targetEntity).includes(mappedField);
                const isMapped = !!mappedField;
                const sampleValues = activeRows.slice(0, 3).map(r => r[ci] ?? '').filter(v => String(v).trim()).slice(0, 3);
                const shouldShow = !showUnmappedOnly || !isMapped || isRequired;
                if (!shouldShow) return null;
                return (
                  <div key={`col-${ci}`} style={{ display: 'contents', borderBottom: '1px solid #f1f3f6' }}>
                    <div style={{ padding: '10px 12px', fontSize: 11, color: '#3d4852', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{header || `Column ${ci + 1}`}</div>
                    <div style={{ padding: '10px 12px', fontSize: 10, color: '#718096', background: sampleValues.length ? '#fafbfc' : '#fff' }}>
                      {sampleValues.length > 0 ? sampleValues.map((v, si) => <span key={si} style={{ display: 'inline-block', padding: '2px 6px', marginRight: 4, background: '#eef7f1', color: '#1e4d36', borderRadius: 4, fontSize: 9, fontWeight: 600, whiteSpace: 'nowrap' }}>{v}</span>) : <span style={{ fontStyle: 'italic', color: '#c5cfdb' }}>(empty)</span>}
                    </div>
                    <div style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <select
                        value={mappedField || ''}
                        onChange={(e) => updateMapping(activeSheet, header, e.target.value || '')}
                        style={{ padding: '7px 10px', fontSize: 11, border: '1px solid #d7deea', borderRadius: 6, background: '#fff', minWidth: 140, flex: 1 }}
                      >
                        <option value="">-- Skip column --</option>
                        {entityFields[activeSheetState.targetEntity].map(field => {
                          const fieldRequired = requiredFields(activeSheetState.targetEntity).includes(field);
                          return (
                            <option key={field} value={field}>
                              {field.replace(/_/g, ' ')}{fieldRequired ? ' (required)' : ''}
                            </option>
                          );
                        })}
                      </select>
                      {isRequired && <span style={{ fontSize: 9, fontWeight: 700, color: '#e53e3e', background: '#fff5f5', padding: '1px 5px', borderRadius: 4 }}>Required</span>}
                      {isMapped && !isRequired && <span style={{ fontSize: 10, color: '#2db47a', fontWeight: 600 }}>Mapped</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {mappingError && (
              <div style={{ marginTop: 10, padding: 8, background: '#fff5f5', border: '1px solid #e95f67', borderRadius: 6, fontSize: 11, color: '#c53030' }}>{mappingError}</div>
            )}

            {activeSheetState.targetEntity === 'clients' && (() => {
              const splitCols = detectSplitColumns(activeHeaders, getMappingForSheet(activeSheet));
              if (!splitCols.service && !splitCols.amount) return null;
              const detectedSummary = [
                splitCols.service ? `Service: "${splitCols.service}"` : null,
                splitCols.amount ? `Amount: "${splitCols.amount}"` : null,
                splitCols.tva ? `TVA: "${splitCols.tva}"` : null,
                splitCols.status ? `Status: "${splitCols.status}"` : null,
              ].filter(Boolean).join(' · ');
              return (
                <div style={{ marginTop: 12, padding: 12, background: '#f8fafc', border: '1px solid #e8ebf1', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <label style={{ fontSize: 12, color: '#2d3748', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                      <input type="checkbox" checked={splitCreateLinked} onChange={(e) => setSplitCreateLinked(e.target.checked)} style={{ accentColor: '#2db47a' }} />
                      Also create linked Invoice / Order when amount &amp; service columns are mapped
                    </label>
                    {detectedSummary && (
                      <div style={{ fontSize: 10, color: '#718096', marginTop: 4, marginLeft: 22 }}>
                        Detected: {detectedSummary} · Default currency: {defaultCurrency}
                      </div>
                    )}
                  </div>
                  {splitCreateLinked && (
                    <select
                      value={splitLinkedEntity}
                      onChange={(e) => setSplitLinkedEntity(e.target.value as 'invoices' | 'orders')}
                      style={{ padding: '6px 10px', fontSize: 11, border: '1px solid #d7deea', borderRadius: 6, background: '#fff' }}
                    >
                      <option value="invoices">Create linked Invoices</option>
                      <option value="orders">Create linked Orders</option>
                    </select>
                  )}
                </div>
              );
            })()}

            <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ fontSize: 11, color: '#718096', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} style={{ accentColor: '#2db47a' }} />
                Skip potential duplicates
              </label>
              <button
                type="button"
                disabled={entitySheets.length === 0 || importing}
                onClick={runBatchImport}
                className="button"
                style={{ fontWeight: 600 }}
              >
                {importing ? 'Importing…' : 'Auto-Import Now'}
              </button>
              <button
                type="button"
                disabled={!canProceedToReview || importing}
                onClick={runBatchImport}
                className="button button-primary"
                style={{ fontWeight: 600 }}
              >
                {importing ? 'Importing…' : 'Continue to Review & Import'}
              </button>
            </div>
          </section>
        )}

        {showRawPreview && activeSheet && activeSheetState && (
          <section className="card" style={{ padding: 20, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <h4 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: '#2d3748' }}>Preview raw rows</h4>
              <button type="button" onClick={() => setShowRawPreview(false)} style={{ fontSize: 11, padding: '4px 8px' }}>Hide</button>
            </div>
            <div style={{ border: '1px solid #e8ebf1', borderRadius: 6, overflow: 'hidden', fontSize: 11, maxHeight: 300, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#fafbfc' }}>
                    {activeHeaders.map((h, i) => (<th key={i} style={{ padding: '6px 8px', textAlign: 'left', borderBottom: '1px solid #e8ebf1', fontSize: 10, color: '#718096' }}>{h || `Column ${i + 1}`}</th>))}
                  </tr>
                </thead>
                <tbody>
                  {activeRows.slice(0, 10).map((row, ri) => (
                    <tr key={ri} style={{ borderBottom: '1px solid #f1f3f6' }}>
                      {row.map((cell, ci) => (<td key={ci} style={{ padding: '6px 8px', borderBottom: '1px solid #f1f3f6', fontSize: 10, color: '#3d4852' }}>{cell ?? ''}</td>))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </>
    );
  }

  // Step 3: Review & Import
  function renderReviewStep() {
    let readyNames = readySheetNames;
    if (readyNames.length === 0) {
      readyNames = entitySheets.filter(name => {
        const s = sheetStates[name];
        return s && getDataRows(s).length > 0 && countMappedColumns(s) >= 1;
      });
    }
    const readySheets: Array<{ sheetName: string; targetEntity: EntityName; state: SheetState }> = [];
    for (const entityType of IMPORT_SEQUENCE) {
      for (const sheetName of readyNames) {
        const state = sheetStates[sheetName];
        if (state && state.targetEntity === entityType) {
          readySheets.push({ sheetName, targetEntity: entityType, state });
        }
      }
    }
    const hasSheetsWithRows = readySheets.some(({ state }) => getDataRows(state).length > 0);
    const hasImportErrors = Boolean(importResult?.sheets.some(s => s.error));

    return (
      <section className="card" style={{ padding: 24 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 18, fontWeight: 700, color: '#2d3748' }}>Review & Import</h2>
        <p style={{ margin: '0 0 20px', fontSize: 13, color: '#718096' }}>Sheets will be imported in dependency order: Clients → Orders → Invoices → Expenses.</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
          {readySheets.map(({ sheetName, targetEntity, state }) => {
            const dataRows = getDataRows(state);
            const mappedCount = dataRows.reduce((count, row, rowIndex) => (
              mapRecord(targetEntity, state.headers, row, state.mapping, user?.id, getVendorCategory, rowIndex, defaultCurrency) ? count + 1 : count
            ), 0);
            const estimatedSkipped = Math.max(dataRows.length - mappedCount, 0);
            const sheetResult = importResult?.sheets.find(s => s.sheetName === sheetName && s.targetEntity === targetEntity);
            const skippedCount = sheetResult ? sheetResult.skipped : estimatedSkipped;
            const isCurrent = importProgress?.current === targetEntity;
            const isDone = importProgress?.status === 'done' && importProgress?.current === targetEntity;
            return (
              <div key={sheetName} style={{ border: '1px solid #e8ebf1', borderRadius: 8, padding: 14, background: '#fff' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#2d3748' }}>{sheetName}</span>
                    <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: '#eef7f1', color: '#1e4d36', fontWeight: 700 }}>{ENTITY_OPTIONS.find(o => o.value === targetEntity)?.label}</span>
                  </div>
                  {sheetResult?.error && (
                    <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: '#fff5f5', color: '#c53030', fontWeight: 700 }}>Error</span>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontSize: 11, color: '#718096', marginBottom: 8 }}>
                  <div><div style={{ fontWeight: 700, color: '#2d3748' }}>{dataRows.length}</div>rows</div>
                  <div><div style={{ fontWeight: 700, color: '#2d3748' }}>{sheetResult?.imported ?? 0}</div>imported</div>
                  <div><div style={{ fontWeight: 700, color: '#2d3748' }}>{skippedCount}</div>skipped</div>
                  <div><div style={{ fontWeight: 700, color: sheetResult?.error ? '#c53030' : '#2db47a' }}>{sheetResult?.error ? 'Failed' : (sheetResult ? 'Ready' : 'Pending')}</div>status</div>
                </div>
                {sheetResult?.error && (
                  <div style={{ padding: 8, background: '#fff5f5', border: '1px solid #e95f67', borderRadius: 6, fontSize: 11, color: '#c53030', marginBottom: 8 }}>{sheetResult.error}</div>
                )}
                {!sheetResult && (
                  <div style={{ height: 6, background: '#e8ebf1', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: isCurrent ? '#2db47a' : '#c5cfdb', width: isDone ? '100%' : isCurrent ? '50%' : '0%', transition: 'width 0.3s' }} />
                  </div>
                )}
                {sheetResult && !sheetResult.error && (
                  <div style={{ height: 6, background: '#eef7f1', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', background: '#2db47a', width: '100%' }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {importError && (
          <div style={{ marginBottom: 16, padding: 10, background: '#fff5f5', border: '1px solid #e95f67', borderRadius: 6, fontSize: 12, color: '#c53030' }}>{importError}</div>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setImportStep('match')} className="button button-ghost" disabled={importing}>Back to mapping</button>
          {!importing && importResult && (
            <button type="button" className="button button-secondary" onClick={resetToUpload} style={{ fontWeight: 600 }}>Import another file</button>
          )}
          {importing && (
            <button type="button" className="button button-primary" disabled style={{ fontWeight: 600 }}>Importing…</button>
          )}
          {!importing && hasSheetsWithRows && (
            <button type="button" className="button button-primary" onClick={runBatchImport} style={{ fontWeight: 600 }}>
              {hasImportErrors ? 'Retry Import' : 'Confirm & Import'}
            </button>
          )}
        </div>
      </section>
    );
  }

  // Stepper
  const stepLabels: Record<string, string> = { upload: '1. Upload', match: '2. Match Sheets & Columns', review: '3. Review & Import', done: 'Done' };
  const stepOrder: ('upload' | 'match' | 'review' | 'done')[] = ['upload', 'match', 'review', 'done'];
  const currentStepIndex = stepOrder.indexOf(importStep);

  return (
    <main className="page-wrap">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Integrations</p>
          <h1 className="page-title">Data Import</h1>
          <p className="page-subtitle">Upload a CSV, Excel, or JSON file, map columns, and import data into your workspace.</p>
        </div>
      </div>

      {importStep !== 'done' && (
        <div style={{ padding: '0 20px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
            {stepOrder.map((step, i) => {
              const isDone = i < currentStepIndex;
              const isActive = i === currentStepIndex;
              return (
                <div key={step} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {i > 0 && <span style={{ fontSize: 11, color: '#c5cfdb' }}>/</span>}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{
                      width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11, fontWeight: 700,
                      background: isDone ? '#2db47a' : (isActive ? '#2db47a' : '#e8ebf1'),
                      color: isDone || isActive ? '#fff' : '#9aa4b2',
                    }}>
                      {isDone ? '✓' : i + 1}
                    </div>
                    <div style={{ fontSize: 10, fontWeight: 600, color: isActive ? '#1e4d36' : (isDone ? '#2db47a' : '#9aa4b2'), marginTop: 4, whiteSpace: 'nowrap' }}>{stepLabels[step]}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {importStep === 'upload' && renderUploadStep()}

      {importStep === 'match' && renderMatchStep()}

      {importStep === 'review' && renderReviewStep()}

      {importStep === 'done' && (
        <section className="card" style={{ padding: 40, textAlign: 'center' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🎉</div>
          <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700, color: '#2d3748' }}>Import complete</h2>
          {importResult && (
            <p style={{ margin: '0 0 20px', fontSize: 14, color: '#718096' }}>
              Imported <strong>{importResult.imported}</strong> record(s) across {importResult.sheets.filter(s => s.error === null).length} sheet(s).
              {importResult.skipped > 0 && <span style={{ color: '#c5cfdb' }}> ({importResult.skipped} skipped)</span>}
            </p>
          )}
          <button type="button" onClick={() => navigate('/app')} className="button button-primary" style={{ fontWeight: 600, padding: '10px 24px' }}>View Dashboard</button>
          <button type="button" onClick={resetToUpload} style={{ marginLeft: 10, fontSize: 12, color: '#718096', background: 'none', border: 'none', cursor: 'pointer' }}>Import another file</button>
        </section>
      )}

      {/* Google Sheets section (shown on Step 1 only) */}
      {importStep === 'upload' && (
        <>
          <section className="card" style={{ padding: 20, marginTop: 20, marginBottom: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600, color: '#2d3748' }}>Google Sheets</h3>
                <p style={{ margin: '0 0 14px', fontSize: 12, color: '#718096' }}>Connect a Google Sheet or save a sheet URL + tab name to sync live updates in one click.</p>
              </div>
              {liveSyncLastSyncedAt && (
                <span style={{ fontSize: 11, color: '#718096' }}>
                  Last synced: <strong>{new Date(liveSyncLastSyncedAt).toLocaleString()}</strong>
                </span>
              )}
            </div>

            {/* Live Google Sheets Sync v1 */}
            <div style={{ padding: 14, background: '#f8fafc', border: '1px solid #e8ebf1', borderRadius: 10, marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#2d3748', marginBottom: 10 }}>Live Google Sheets Sync</div>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
                <input
                  className="form-input"
                  value={liveSyncUrl}
                  onChange={(e) => setLiveSyncUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/... or Spreadsheet ID"
                  aria-label="Google Sheets URL or ID"
                />
                <input
                  className="form-input"
                  value={liveSyncTab}
                  onChange={(e) => setLiveSyncTab(e.target.value)}
                  placeholder="Tab name (e.g. Clients 2026)"
                  aria-label="Google Sheets tab name"
                />
                <select
                  className="form-select"
                  value={liveSyncEntity}
                  onChange={(e) => setLiveSyncEntity(e.target.value as EntityName)}
                  aria-label="Target entity"
                >
                  {ENTITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="button button-secondary" onClick={handleSaveLiveSyncConfig} disabled={liveSyncing}>
                  Save Sheet
                </button>
                <button type="button" className="button button-primary" onClick={() => void handleLiveSyncNow()} disabled={liveSyncing} style={{ fontWeight: 600 }}>
                  {liveSyncing ? 'Syncing…' : 'Sync Now'}
                </button>
                {liveSyncResult && (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, fontWeight: 600 }}>
                    <span style={{ padding: '3px 8px', borderRadius: 999, background: '#eef7f1', color: '#1e4d36' }}>{liveSyncResult.added} added</span>
                    <span style={{ padding: '3px 8px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8' }}>{liveSyncResult.updated} updated</span>
                    <span style={{ padding: '3px 8px', borderRadius: 999, background: '#f1f5f9', color: '#475569' }}>{liveSyncResult.skipped} skipped</span>
                  </div>
                )}
              </div>
              {liveSyncError && (
                <div style={{ marginTop: 10, padding: 8, background: '#fff5f5', border: '1px solid #f5c2c7', borderRadius: 6, fontSize: 11, color: '#c53030' }}>
                  {liveSyncError}
                </div>
              )}
            </div>

            {!googleConnection && (
              <div style={{ padding: '28px 16px', textAlign: 'center', background: '#fafbfc', borderRadius: 10, border: '1px dashed #e8ebf1' }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>📊</div>
                <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 500, color: '#3d4852' }}>Google Sheets not connected</p>
                <p style={{ margin: '0 0 16px', fontSize: 12, color: '#718096' }}>Connect your Google account to import data directly from a Google Sheet.</p>
                {googleError && <div style={{ marginBottom: 12, color: '#e53e3e', fontSize: 11 }}>{googleError}</div>}
                <button type="button" className="button button-primary" onClick={connectGoogle} disabled={googleLoading} style={{ fontWeight: 600 }}>
                  {googleLoading ? 'Connecting…' : 'Connect Google Sheets'}
                </button>
              </div>
            )}
            {googleConnection && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 11, color: '#718096' }}>Connected: <strong>{googleConnection.spreadsheet_name || googleConnection.spreadsheet_id}</strong></div>
                  <button type="button" className="button button-ghost" onClick={handleDisconnectGoogle} style={{ fontSize: 11, fontWeight: 500, color: '#e53e3e' }}>Disconnect</button>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
                  <button type="button" className="button button-secondary" onClick={loadGoogleTabs} disabled={googleLoading || !googleConnection.spreadsheet_id} style={{ fontWeight: 600 }}>
                    {googleLoading ? 'Loading tabs…' : 'Load Tabs'}
                  </button>
                  {googleError && <span style={{ fontSize: 11, color: '#e53e3e' }}>{googleError}</span>}
                </div>
                {googleTabs.length > 0 && (
                  <>
                    <div style={{ marginBottom: 10, fontSize: 12, fontWeight: 600, color: '#2d3748' }}>Tabs & entity mapping</div>
                    <div style={{ border: '1px solid #e8ebf1', borderRadius: 8, overflow: 'hidden' }}>
                      {googleTabs.map((tab) => {
                        const state = googleTabStates[tab.sheetName];
                        const target = state?.targetEntity || tab.detectedEntity;
                        return (
                          <div key={tab.sheetName} style={{ borderBottom: '1px solid #e8ebf1', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <input type="checkbox" checked={state?.included !== false} onChange={() => toggleGoogleTabIncluded(tab.sheetName)} disabled={!state?.headers?.length} style={{ accentColor: '#2db47a', width: 16, height: 16, flexShrink: 0 }} />
                            <div style={{ minWidth: 150, flex: 1, fontSize: 11, fontWeight: 600, color: '#2d3748' }}>{tab.sheetName}</div>
                            <select value={target} onChange={(e) => updateGoogleTabTarget(tab.sheetName, e.target.value as EntityName | 'skip')} disabled={!state?.headers?.length} style={{ padding: '6px 8px', fontSize: 10, minWidth: 140 }}>
                              <option value="skip">Skip</option>
                              {ENTITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                            {state?.headers?.length && state?.targetEntity !== 'skip' && (
                              <button type="button" onClick={() => void previewGoogleSheetTab(tab.sheetName)} disabled={googleLoading} style={{ padding: '6px 10px', fontSize: 10, fontWeight: 500, background: '#f0edff', color: '#5b3bd6', border: '1px solid #dcd5f7', borderRadius: 6 }}>Preview</button>
                            )}
                            <span style={{ fontSize: 10, color: state?.included && state?.targetEntity !== 'skip' ? '#1e4d36' : '#9aa4b2', fontWeight: 600 }}>
                              {state?.included && state?.targetEntity !== 'skip' ? 'Included' : 'Excluded'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {Object.values(googleTabStates).some((s) => s.included && s.targetEntity !== 'skip') && (
                      <div style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <button type="button" className="button button-primary" onClick={syncGoogleSheets} disabled={googleSyncing} style={{ fontWeight: 600 }}>
                          {googleSyncing ? 'Syncing…' : 'Import All Selected Tabs'}
                        </button>
                        {googleSyncResult && <div style={{ fontSize: 11, color: '#2d3748', fontWeight: 600 }}>{googleSyncResult.totalImported} row(s) imported across {googleSyncResult.results.length} tab(s)</div>}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </section>

          <section className="card" style={{ padding: 20, marginBottom: 18 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 600, color: '#2d3748' }}>Starter templates</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: '#718096' }}>Download a ready-to-use CSV template with headers and sample data for each entity type.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {ENTITY_OPTIONS.map((option) => (
                <button key={option.value} type="button" className="button button-secondary" onClick={() => downloadTemplate(option.value)} style={{ fontSize: 12 }}>Download {option.label} template</button>
              ))}
            </div>
          </section>

          <section className="card" style={{ padding: 20, marginBottom: 18 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 600, color: '#2d3748' }}>Imported batches</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: '#718096' }}>Review, re-activate, or remove past import batches.</p>
            {importSources.length === 0 ? (
              <div style={{ padding: '28px 16px', textAlign: 'center', background: '#fafbfc', borderRadius: 10, border: '1px dashed #e8ebf1' }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>📥</div>
                <p style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 500, color: '#3d4852' }}>No import batches yet</p>
                <p style={{ margin: 0, fontSize: 12, color: '#718096' }}>Upload a file and import your first batch of data to see it here.</p>
              </div>
            ) : (
              <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
                {importSources.map((source) => (
                  <div key={source.batchId} style={{ border: '1px solid #e8ebf1', borderRadius: 10, padding: 14, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', background: source.status === 'declined' ? '#fffaf5' : '#fff' }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 13, color: '#2d3748' }}>{source.fileName} — {source.sheetName}</strong>
                      <p style={{ margin: '4px 0 0', fontSize: 11, color: '#718096' }}>{source.targetEntity} · {source.rowCount} row(s) · {new Date(source.importedAt).toLocaleString()}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 10, fontWeight: 600, padding: '4px 8px', borderRadius: 999, background: source.status === 'active' ? '#f2fbf7' : '#fff5f5', color: source.status === 'active' ? '#1e4d36' : '#c53030' }}>
                        {source.status === 'active' ? 'Active' : 'Declined'}
                      </span>
                      <button className="button button-ghost" onClick={() => toggleDecline(source)} style={{ fontSize: 11, fontWeight: 500 }}>{source.status === 'active' ? 'Decline' : 'Reactivate'}</button>
                      <button className="button button-ghost" onClick={() => void removeImport(source)} style={{ fontSize: 11, fontWeight: 500, color: '#e53e3e' }}>Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

export default GoogleSheetsPage;
