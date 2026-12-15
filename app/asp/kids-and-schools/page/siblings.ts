interface Parent {
  student_id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

/** Ways to recognize the same parent: a phone's digits, an email, or a full name. */
function keysOf(parent: Parent): string[] {
  const digits = parent.phone?.replace(/\D/g, '') ?? '';
  return [
    digits.length >= 7 ? `phone:${digits}` : '',
    parent.email ? `email:${parent.email.trim().toLowerCase()}` : '',
    `name:${parent.name.trim().toLowerCase()}`,
  ].filter(Boolean);
}

/** Each child's siblings by id and name, for marking them absent together. */
export function siblingNames(
  parents: readonly Parent[],
  students: readonly { id: string; name: string }[]
): Record<string, { id: string; name: string }[]> {
  const names = new Map(students.map((student) => [student.id, student.name]));
  return Object.fromEntries(
    [...findSiblings(parents)].map(([child, others]) => [
      child,
      others.flatMap((id) => (names.has(id) ? [{ id, name: names.get(id) ?? '' }] : [])),
    ])
  );
}

/** For each child, the other children who share a parent. */
export function findSiblings(parents: readonly Parent[]): Map<string, string[]> {
  const byKey = new Map<string, Set<string>>();
  for (const parent of parents) {
    for (const key of keysOf(parent)) {
      byKey.set(key, (byKey.get(key) ?? new Set()).add(parent.student_id));
    }
  }
  const siblings = new Map<string, Set<string>>();
  for (const children of byKey.values()) {
    for (const child of children) {
      const others = siblings.get(child) ?? new Set();
      for (const other of children) {
        if (other !== child) {
          others.add(other);
        }
      }
      siblings.set(child, others);
    }
  }
  return new Map([...siblings].map(([child, others]) => [child, [...others]]));
}
