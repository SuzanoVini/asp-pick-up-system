/** Looks up names by id. */
export function namesById(records: readonly { id: string; name: string }[]) {
  return Object.fromEntries(records.map((record) => [record.id, record.name]));
}

/** Groups records by the student they belong to. */
export function groupByStudent<T extends { student_id: string }>(records: readonly T[]) {
  const groups: Record<string, T[]> = {};
  for (const record of records) {
    const group = groups[record.student_id] ?? [];
    group.push(record);
    groups[record.student_id] = group;
  }
  return groups;
}
