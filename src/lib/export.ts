const FORMULA_DANGEROUS = /^[=+\-@\t\r]/;

export function toCSV<T extends Record<string, unknown>>(rows: T[], headers: { key: keyof T | string; label: string }[]): string {
  const sanitize = (value: unknown) => {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (FORMULA_DANGEROUS.test(str)) return `'${str}`;
    return str;
  };
  const escape = (value: unknown) => {
    const str = sanitize(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const headerLine = headers.map((h) => escape(h.label)).join(',');
  const dataLines = rows.map((row) => headers.map((h) => escape(row[h.key as keyof T] ?? '')).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function downloadCSV(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}