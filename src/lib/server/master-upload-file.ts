import ExcelJS from 'exceljs';

export async function masterUploadText(file: File, kind: 'dept' | 'spec') {
  if (/\.csv$/i.test(file.name)) return file.text();
  if (!/\.xlsx$/i.test(file.name)) throw new Error('יש להעלות קובץ CSV או Excel מסוג XLSX.');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const named = workbook.worksheets.find(sheet => sheet.name.toLowerCase() === `master_${kind}`);
  const visible = workbook.worksheets.filter(sheet => sheet.state === 'visible');
  const sheet = named ?? (visible.length === 1 ? visible[0] : null);
  if (!sheet) throw new Error(`יש לבחור קובץ עם גיליון יחיד או גיליון בשם MASTER_${kind === 'dept' ? 'Dept' : 'Spec'}.`);
  if (sheet.rowCount > 10000 || sheet.columnCount > 300) throw new Error('הגיליון חורג ממגבלת 10,000 שורות או 300 עמודות.');
  const lines: string[] = [];
  for (let r = 1; r <= sheet.rowCount; r++) {
    const values: string[] = [];
    for (let c = 1; c <= sheet.columnCount; c++) {
      const cell = sheet.getCell(r, c);
      if (cell.type === ExcelJS.ValueType.Formula && cell.result === undefined) throw new Error(`נוסחה ללא ערך שמור בשורה ${r}. יש לשמור את הקובץ מחדש ב-Excel.`);
      values.push(`"${cell.text.replace(/"/g, '""')}"`);
    }
    lines.push(values.join(','));
  }
  const text = lines.join('\n');
  if (Buffer.byteLength(text) > 8 * 1024 * 1024) throw new Error('תוכן הגיליון גדול מדי. המגבלה היא 8MB.');
  return text;
}
