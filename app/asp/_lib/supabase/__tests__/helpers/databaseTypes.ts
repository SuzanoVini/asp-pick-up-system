import type { PGlite } from '@electric-sql/pglite';

interface ColumnInfo {
  relation: string;
  kind: 'Tables' | 'Views';
  name: string;
  type: string;
  nullable: boolean;
  optional: boolean;
  check: string | null;
}

interface RelationshipInfo {
  relation: string;
  name: string;
  column: string;
  target: string;
  target_column: string;
  one_to_one: boolean;
}

interface FunctionInfo {
  name: string;
  arg_names: string[] | null;
  arg_types: string[];
  default_count: number;
  returns: string;
  returns_set: boolean;
}

const COLUMNS = `
  SELECT c.relname AS relation,
    CASE c.relkind WHEN 'v' THEN 'Views' ELSE 'Tables' END AS kind,
    a.attname AS name, format_type(a.atttypid, NULL) AS type,
    NOT a.attnotnull AS nullable,
    (NOT a.attnotnull OR a.atthasdef) AS optional,
    (SELECT string_agg(pg_get_constraintdef(k.oid), ' ') FROM pg_constraint k
      WHERE k.conrelid = c.oid AND k.contype = 'c' AND k.conkey = ARRAY[a.attnum]) AS check
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v')
    AND a.attnum > 0 AND NOT a.attisdropped
  ORDER BY c.relname, a.attname`;

const RELATIONSHIPS = `
  SELECT c.relname AS relation, k.conname AS name, a.attname AS column,
    t.relname AS target, ta.attname AS target_column,
    EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisunique
      AND i.indnatts = 1 AND i.indkey[0] = a.attnum) AS one_to_one
  FROM pg_constraint k
  JOIN pg_class c ON c.oid = k.conrelid
  JOIN pg_class t ON t.oid = k.confrelid
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.conkey[1]
  JOIN pg_attribute ta ON ta.attrelid = t.oid AND ta.attnum = k.confkey[1]
  WHERE k.contype = 'f' AND c.relnamespace = 'public'::regnamespace
    AND t.relnamespace = 'public'::regnamespace
  ORDER BY c.relname, k.conname`;

// Functions the app can call: not triggers, and not from an extension.
const FUNCTIONS = `
  SELECT p.proname AS name, p.proargnames AS arg_names,
    ARRAY(SELECT format_type(t, NULL) FROM unnest(p.proargtypes) t) AS arg_types,
    p.pronargdefaults AS default_count, format_type(p.prorettype, NULL) AS returns,
    p.proretset AS returns_set
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype <> 'trigger'::regtype
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  ORDER BY p.proname`;

const NUMBERS = new Set(['integer', 'bigint', 'smallint', 'numeric', 'real', 'double precision']);

function tsType(pgType: string, relations: Set<string>): string {
  if (pgType.endsWith('[]')) {
    return `${tsType(pgType.slice(0, -2), relations)}[]`;
  }
  if (NUMBERS.has(pgType)) {
    return 'number';
  }
  const known: Record<string, string> = { boolean: 'boolean', jsonb: 'Json', void: 'undefined' };
  if (relations.has(pgType)) {
    return `Database['public']['Tables']['${pgType}']['Row']`;
  }
  return known[pgType] ?? 'string';
}

/** A check such as status IN ('a', 'b') narrows the column to those values. */
function columnType(column: ColumnInfo, relations: Set<string>): string {
  const values = /= ANY \(\(?ARRAY\[([^\]]*)\]/.exec(column.check ?? '')?.[1];
  const literals = values?.match(/'[^']*'/g);
  const isList = column.type.endsWith('[]');
  return literals && !isList ? literals.join(' | ') : tsType(column.type, relations);
}

function renderRelation(columns: ColumnInfo[], links: RelationshipInfo[], relations: Set<string>) {
  const field = (column: ColumnInfo, mark: string) =>
    `          ${column.name}${mark}: ${columnType(column, relations)}${column.nullable ? ' | null' : ''}${mark ? ' | undefined' : ''};`;
  const block = (title: string, mark: (column: ColumnInfo) => string) => [
    `        ${title}: {`,
    ...columns.map((column) => field(column, mark(column))),
    '        };',
  ];
  return [
    `      ${columns[0]?.relation}: {`,
    ...block('Row', () => ''),
    ...block('Insert', (column) => (column.optional ? '?' : '')),
    ...block('Update', () => '?'),
    '        Relationships: [',
    ...links.map(
      (link) =>
        `          { foreignKeyName: '${link.name}'; columns: ['${link.column}']; isOneToOne: ${link.one_to_one}; referencedRelation: '${link.target}'; referencedColumns: ['${link.target_column}'] },`
    ),
    '        ];',
    '      };',
  ];
}

function renderFunction(fn: FunctionInfo, relations: Set<string>): string {
  const firstDefault = fn.arg_types.length - fn.default_count;
  const args = fn.arg_types.map((type, index) => {
    const mark = index >= firstDefault ? '?' : '';
    return `${fn.arg_names?.[index]}${mark}: ${tsType(type, relations)} | null`;
  });
  const argsType = args.length > 0 ? `{ ${args.join('; ')} }` : 'Record<PropertyKey, never>';
  const returns = `${tsType(fn.returns, relations)}${fn.returns_set ? '[]' : ''}`;
  return `      ${fn.name}: { Args: ${argsType}; Returns: ${returns} };`;
}

/** Describes the migrated database in the shape the Supabase client expects. */
export async function renderDatabaseTypes(db: PGlite): Promise<string> {
  const columns = (await db.query<ColumnInfo>(COLUMNS)).rows;
  const links = (await db.query<RelationshipInfo>(RELATIONSHIPS)).rows;
  const functions = (await db.query<FunctionInfo>(FUNCTIONS)).rows;
  const relations = new Set(columns.map((column) => column.relation));

  const renderKind = (kind: ColumnInfo['kind']) =>
    [...relations].flatMap((relation) => {
      const own = columns.filter((column) => column.relation === relation && column.kind === kind);
      const ownLinks = links.filter((link) => link.relation === relation);
      return own.length > 0 ? renderRelation(own, ownLinks, relations) : [];
    });

  return [
    '// Generated from supabase/migrations by `npm run types:gen`. Do not edit.',
    '',
    'export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];',
    '',
    'export type Database = {',
    '  public: {',
    '    Tables: {',
    ...renderKind('Tables'),
    '    };',
    '    Views: {',
    ...renderKind('Views'),
    '    };',
    '    Functions: {',
    ...functions.map((fn) => renderFunction(fn, relations)),
    '    };',
    '    Enums: Record<never, never>;',
    '    CompositeTypes: Record<never, never>;',
    '  };',
    '};',
    '',
    "type Tables = Database['public']['Tables'];",
    "export type Row<T extends keyof Tables> = Tables[T]['Row'];",
    "export type Insert<T extends keyof Tables> = Tables[T]['Insert'];",
    "export type Update<T extends keyof Tables> = Tables[T]['Update'];",
    '',
  ].join('\n');
}
