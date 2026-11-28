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
