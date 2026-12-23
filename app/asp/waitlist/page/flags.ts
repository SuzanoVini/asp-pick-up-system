import { sameName } from '@/asp/_lib/import/parse';

interface Entry {
  id: string;
  child_name: string;
  status: string;
  parent_email: string | null;
  parent_phone: string | null;
}

interface Contact {
  email: string | null;
  phone: string | null;
}

export interface Neighbours {
  students: { name: string; status: string }[];
  parents: Contact[];
  members: (Contact & {
    name: string | null;
    status: string | null;
    membership_type: string | null;
  })[];
}

const OPEN = ['waiting', 'offered'];

const email = (value: string | null) => value?.trim().toLowerCase() || null;
// Too few digits can't tell two families apart. A North American number may be stored with or
// without its leading 1.
const phone = (value: string | null) => {
  const digits = value?.replace(/\D/g, '') ?? '';
  const local = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return local.length >= 7 ? local : null;
};

function sharesContact(entry: Contact, parents: Contact[]) {
  const mail = email(entry.email);
  const tel = phone(entry.phone);
  return parents.some(
    (parent) => (mail && email(parent.email) === mail) || (tel && phone(parent.phone) === tel)
  );
}

/** A current gym member (not on an after-school plan) with the same name and the same email or phone. */
function isGymMember(name: string, contact: Contact, members: Neighbours['members']) {
  return members.some(
    (member) =>
      member.name !== null &&
      sameName(member.name) === name &&
      (member.status === 'Active' || member.status === 'On Hold') &&
      !(member.membership_type ?? '').toLowerCase().includes('after school') &&
      sharesContact(contact, [member])
  );
}

/**
 * What to know about each waiting or offered entry before offering a place. Names are matched
 * ignoring case and spaces, so a tag says "same name", not "same child".
 */
export function waitlistTags(entries: Entry[], neighbours: Neighbours): Map<string, string[]> {
  const open = entries.filter((entry) => OPEN.includes(entry.status));
  const tags = new Map<string, string[]>();
  for (const entry of open) {
    const name = sameName(entry.child_name);
    const same = neighbours.students.filter((s) => sameName(s.name) === name);
    // An active child with the name says more than a former one.
    const student = same.find((s) => s.status === 'active') ?? same[0];
    const list: string[] = [];
    if (student) {
      list.push(
        student.status === 'active'
          ? 'Same name as a student'
          : `Same name as a ${student.status} student`
      );
    }
    if (open.some((other) => other.id !== entry.id && sameName(other.child_name) === name)) {
      list.push('Listed twice');
    }
    const contact = { email: entry.parent_email, phone: entry.parent_phone };
    if (sharesContact(contact, neighbours.parents)) {
      list.push('Sibling enrolled');
    }
    if (isGymMember(name, contact, neighbours.members)) {
      list.push('Gym member');
    }
    tags.set(entry.id, list);
  }
  return tags;
}

// Words families leave out or mix up when they type a school's name.
const GENERIC = new Set(['the', 'school', 'elementary', 'secondary', 'high', 'academy', 'ecole']);

const nameWords = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word && !GENERIC.has(word));

/**
 * The one listed school a typed name can mean: the same name, else the only school whose name
 * starts with the same words ("Hillside" for "Hillside Park School"). None when several could be.
 */
function listedSchool<S extends { name: string }>(typed: string, schools: S[]): S | undefined {
  const same = schools.find((school) => sameName(school.name) === sameName(typed));
  const words = nameWords(typed);
  if (same || words.length === 0) {
    return same;
  }
  const alike = schools.filter((school) => {
    const listed = nameWords(school.name);
    return words.every((word, index) => listed[index] === word);
  });
  return alike.length === 1 ? alike[0] : undefined;
}

/**
 * An entry whose typed school matches a school in the list (entries from before schools were
 * picked from it) is shown and edited as that school, not as a new one.
 */
export function withListedSchool<
  T extends { school_id: string | null; school_name: string | null },
>(entry: T, schools: { id: string; name: string }[]): T {
  if (entry.school_id || !entry.school_name) {
    return entry;
  }
  const listed = listedSchool(entry.school_name, schools);
  return listed ? { ...entry, school_id: listed.id, school_name: null } : entry;
}
