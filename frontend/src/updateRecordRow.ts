export function updateRecordRow<T extends { id: number | string }>(rows: T[], value: T): T[] {
  if (!rows.some((row) => row.id === value.id)) return [value, ...rows];
  return rows.map((row) => (row.id === value.id ? value : row));
}
