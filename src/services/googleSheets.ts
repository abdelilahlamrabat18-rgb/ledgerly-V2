import * as XLSX from 'xlsx';
import { supabase, isSupabaseConfigured, getSupabaseConfigurationIssue } from '../lib/supabase';
import { userFacingError } from '../lib/errors';
import { saveConnection, getConnection } from '../services/dataService';
import type { EntityName, GoogleConnection, GoogleTabMapping } from '../types';

export type { GoogleConnection, GoogleTabMapping };

export type GoogleTabPreview = {
  spreadsheetId: string;
  sheetName: string;
  headers: string[];
  rows: string[][];
  rowCount: number;
  detectedEntity: EntityName;
};

export type GoogleTabInfo = {
  sheetId: number;
  sheetName: string;
  index: number;
  headers: string[];
  rowCount: number;
  detectedEntity: EntityName;
};

export type GoogleTabsResult = {
  spreadsheetId: string;
  spreadsheetName: string | null;
  sheets: GoogleTabInfo[];
};

export type GoogleSyncResult = {
  spreadsheetId: string;
  spreadsheetName: string | null;
  results: Array<{ sheetName: string; targetEntity: string; imported: number; skipped: number }>;
  totalImported: number;
  totalSkipped: number;
};

// Google Sheets backend integration has been removed in favor of client-side
// multi-format file imports (CSV/Excel/JSON) on the ingestion page.
// This module is retained as a compatibility stub for existing error-handling tests.

export function isJsonParseError(error: { message: string; name?: string }): boolean {
  if (error.name === 'SyntaxError') return true;
  return /Unexpected token|is not valid JSON|JSON\.parse|invalid json/i.test(error.message || '');
}

function nonJsonResponseMessage(status: number | undefined): string {
  return `The Google Sheets service returned an unexpected response (HTTP ${status ?? 'unknown'}). Try again, or reconnect Google if it persists.`;
}

export async function extractFunctionError(error: { message: string; name?: string; context?: unknown }) {
  if (isJsonParseError(error)) {
    return 'The Google Sheets service returned an unexpected response. Try again, or reconnect Google if it persists.';
  }
  if (error.name === 'FunctionsRelayError') {
    return 'The Google Sheets service is temporarily unavailable. Please try again later.';
  }
  if (error.name === 'FunctionsHttpError' && error.context instanceof Response) {
    const status = error.context.status;
    const contentType = error.context.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return nonJsonResponseMessage(status);
    }
    try {
      const body = await error.context.clone().json() as { error?: string; message?: string; reason?: string; domain?: string };
      const base = body.error || body.message;
      if (base) return body.reason ? `${base} (reason: ${body.reason})` : base;
    } catch {
      // fall through
    }
    return `The Google Sheets service returned an error (HTTP ${status}). Please try again.`;
  }
  if (error.name === 'FunctionsFetchError') {
    return 'Could not reach the Google Sheets service. Check your internet connection and Supabase function deployment, then try again.';
  }
  if (error.context instanceof Response) {
    const contentType = error.context.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return nonJsonResponseMessage(error.context.status);
    }
    try {
      const body = await error.context.clone().json() as { error?: string; message?: string; reason?: string; domain?: string };
      const base = body.error || body.message || error.message;
      return body.reason ? `${base} (reason: ${body.reason})` : base;
    } catch {
      // fall through
    }
  }
  return error.message || 'Google Sheets integration is not available. Use file upload to import data.';
}

export async function startGoogleConnection(): Promise<{ url: string }> {
  const configIssue = getSupabaseConfigurationIssue();
  if (!isSupabaseConfigured || configIssue) throw new Error(configIssue || 'Supabase is not configured.');
  try {
    const { data, error } = await supabase.functions.invoke('google-oauth-start', { body: {} });
    if (error) throw new Error(await extractFunctionError(error));
    if (data && typeof data === 'object' && 'error' in data && (data as { error?: unknown }).error) {
      throw new Error(String((data as { error?: unknown }).error));
    }
    return { url: String((data as { url?: string }).url) };
  } catch (error) {
    throw new Error(userFacingError(error));
  }
}

export async function disconnectGoogle(): Promise<{ disconnected: boolean }> {
  return { disconnected: true };
}

/**
 * Invoke the google-sheets Edge Function with a given action body.
 */
async function invokeGoogleSheets<T>(body: Record<string, unknown>): Promise<T> {
  const configIssue = getSupabaseConfigurationIssue();
  if (!isSupabaseConfigured || configIssue) throw new Error(configIssue || 'Supabase is not configured.');
  try {
    const { data, error } = await supabase.functions.invoke('google-sheets', { body });
    if (error) throw new Error(await extractFunctionError(error));
    if (data && typeof data === 'object' && 'error' in data && (data as { error?: unknown }).error) {
      throw new Error(String((data as { error?: unknown }).error));
    }
    return data as T;
  } catch (error) {
    throw new Error(userFacingError(error));
  }
}

/** List all tabs in a connected Google Sheet, with header row for each tab. */
export async function listGoogleTabs(spreadsheetId: string): Promise<GoogleTabsResult> {
  return invokeGoogleSheets<GoogleTabsResult>({ action: 'list-tabs', spreadsheetId });
}

/** Preview headers and rows for a single tab of a connected Google Sheet. */
export async function previewGoogleTab(spreadsheetId: string, sheetName: string): Promise<GoogleTabPreview> {
  return invokeGoogleSheets<GoogleTabPreview>({ action: 'preview-tab', spreadsheetId, sheetName });
}

/** Import all mapped tabs from a connected Google Sheet in dependency order. */
export async function syncGoogleTabs(
  spreadsheetId: string,
  spreadsheetName: string | null,
  tabMappings: Record<string, GoogleTabMapping>,
): Promise<GoogleSyncResult> {
  return invokeGoogleSheets<GoogleSyncResult>({
    action: 'sync-multi',
    spreadsheetId,
    spreadsheetName,
    tabMappings,
  });
}

/** Persist the Google connection record (including tab mappings) via dataService. */
export async function saveGoogleConnection(payload: Partial<GoogleConnection>): Promise<GoogleConnection> {
  return saveConnection(payload as Record<string, unknown>) as Promise<GoogleConnection>;
}

export async function loadGoogleConnection(): Promise<GoogleConnection | null> {
  return getConnection();
}

export interface LiveSyncConfig {
  spreadsheetUrlOrId: string;
  spreadsheetId: string;
  tabName: string;
  targetEntity: EntityName;
  lastSyncedAt: string | null;
}

const LIVE_SYNC_STORAGE_PREFIX = 'ledgerly:live-sheet-sync:';

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function loadLiveSyncConfig(userId?: string | null): LiveSyncConfig | null {
  try {
    const key = `${LIVE_SYNC_STORAGE_PREFIX}${userId || 'default'}`;
    const raw = window.localStorage.getItem(key) || window.localStorage.getItem(`${LIVE_SYNC_STORAGE_PREFIX}default`);
    if (!raw) return null;
    return JSON.parse(raw) as LiveSyncConfig;
  } catch {
    return null;
  }
}

export function saveLiveSyncConfig(config: LiveSyncConfig, userId?: string | null): void {
  try {
    const key = `${LIVE_SYNC_STORAGE_PREFIX}${userId || 'default'}`;
    window.localStorage.setItem(key, JSON.stringify(config));
    if (userId) {
      window.localStorage.setItem(`${LIVE_SYNC_STORAGE_PREFIX}default`, JSON.stringify(config));
    }
  } catch {
    // Ignore storage quota errors.
  }
}

function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const wb = XLSX.read(csvText, { type: 'string', raw: false });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return { headers: [], rows: [] };
  const arrays = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[firstSheet], { header: 1, raw: false, defval: '' }) as unknown[][];
  if (!arrays.length) return { headers: [], rows: [] };
  const headers = arrays[0].map((c) => String(c ?? '').trim());
  const rows = arrays
    .slice(1)
    .map((r) => headers.map((_, i) => String((r as unknown[])[i] ?? '').trim()))
    .filter((r) => r.some((c) => c !== ''));
  return { headers, rows };
}

function isAuthOrPermissionError(error: unknown): boolean {
  const e = error as (Error & { auth?: boolean; status?: number; code?: string }) | null;
  if (e?.auth) return true;
  if (e?.status === 401 || e?.status === 403) return true;
  const message = (e?.message || '').toLowerCase();
  return /permission|unauthorized|forbidden|access denied|sign in|reconnect/.test(message);
}

function googleAuthMessage(): string {
  return 'Google Sheets could not read this tab. Connect Google OAuth to access a private sheet, or set sharing to "Anyone with the link can view" for a public/shared sheet.';
}

async function getGoogleProviderToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.provider_token || null;
  } catch {
    return null;
  }
}

async function fetchGoogleSheetApiV4(spreadsheetId: string, tabName: string, token: string): Promise<{ headers: string[]; rows: string[][] }> {
  const range = `'${String(tabName).replace(/'/g, "''")}'!A1:Z5000`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401 || response.status === 403) {
    const error = new Error(googleAuthMessage()) as Error & { auth?: boolean; status?: number };
    error.auth = true;
    error.status = response.status;
    throw error;
  }
  if (!response.ok) {
    throw new Error(`Google Sheets API returned HTTP ${response.status}. Check the spreadsheet ID, tab name, and Google Sheets API permissions.`);
  }
  const data = await response.json() as { values?: unknown[][] };
  const values = (data.values || []) as unknown[][];
  if (!values.length || !values[0].some((value) => String(value ?? '').trim())) {
    throw new Error(`Tab "${tabName}" is empty or has no header row.`);
  }
  const headers = values[0].map((value) => String(value ?? '').trim());
  const rows = values
    .slice(1)
    .map((row) => headers.map((_, index) => String((row as unknown[])[index] ?? '').trim()))
    .filter((row) => row.some((cell) => cell !== ''));
  return { headers, rows };
}

/**
 * Fetch live rows from a Google Sheet tab. Prefers the OAuth provider token
 * (Google Sheets API v4) when available, then falls back to the public/shared
 * CSV/GViz export endpoint so link-shared sheets still work without OAuth.
 */
export async function fetchGoogleSheetRows(
  spreadsheetId: string,
  tabName: string,
): Promise<{ headers: string[]; rows: string[][] }> {
  let lastError: unknown = null;

  const providerToken = await getGoogleProviderToken();
  if (providerToken) {
    try {
      return await fetchGoogleSheetApiV4(spreadsheetId, tabName, providerToken);
    } catch (error) {
      if (!isAuthOrPermissionError(error)) throw error;
      lastError = error;
    }
  }

  const csvUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
  let response: Response;
  try {
    response = await fetch(csvUrl, { method: 'GET' });
  } catch {
    throw new Error(lastError instanceof Error ? lastError.message : 'Could not reach Google Sheets. Check your internet connection, or connect Google OAuth if the sheet is private.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(`Permission denied by Google Sheets (HTTP ${response.status}). ${googleAuthMessage()}`);
  }
  if (response.status === 404) {
    throw new Error(`Spreadsheet or tab "${tabName}" not found (HTTP 404). Check the Google Sheets URL/ID and exact tab name.`);
  }
  if (!response.ok) {
    throw new Error(`Google Sheets returned HTTP ${response.status}. ${googleAuthMessage()}`);
  }

  const text = await response.text();
  if (/^\s*<!doctype html|^\s*<html/i.test(text)) {
    throw new Error(`Google Sheets requires sign-in or permission to read this tab. ${googleAuthMessage()}`);
  }

  const parsed = parseCsvText(text);
  if (!parsed.headers.some(Boolean)) {
    throw new Error(`Tab "${tabName}" is empty or has no header row.`);
  }
  return parsed;
}
