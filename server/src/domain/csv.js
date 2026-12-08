function csvCell(value) {
  if (value === null || value === undefined) return '""';
  let text = String(value);
  // Reduce CSV formula-injection risk when a spreadsheet opens the export.
  if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function rowsToCsv(rows) {
  const headers = [
    'report_id', 'report_title', 'employee_name', 'employee_email',
    'submitted_at', 'approved_at', 'amount_due', 'status',
  ];
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push([
      row.id, row.title, row.owner_name, row.owner_email,
      row.submitted_at, row.approved_at, row.total_amount, row.status,
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
