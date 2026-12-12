import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function applicationRpcContracts() {
  const contracts = new Map<string, Set<string>>();
  for (const directory of [
    join(root, 'app', 'asp', '_actions'),
    join(root, 'app', 'asp', '_lib'),
  ]) {
    for (const path of filesUnder(directory).filter((file) => file.endsWith('.ts'))) {
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(
        /\.rpc\(\s*['"]([a-z0-9_]+)['"]\s*,\s*\{([\s\S]*?)\}\s*\)/g
      )) {
        const [, name = '', args = ''] = match;
        const parameters = contracts.get(name) ?? new Set<string>();
        for (const [, parameter = ''] of args.matchAll(/\b(p_[a-z0-9_]+)\s*:/g)) {
          parameters.add(parameter);
        }
        contracts.set(name, parameters);
      }
    }
  }
  return contracts;
}

describe('Supabase RPC migration contract', () => {
  it('declares every RPC name and parameter used by the application', () => {
    const migrations = filesUnder(join(root, 'supabase', 'migrations'))
      .filter((file) => file.endsWith('.sql'))
      .map((file) => `-- ${relative(root, file)}\n${readFileSync(file, 'utf8')}`)
      .join('\n');
    const missing: string[] = [];
    const contracts = applicationRpcContracts();
    // Guards the scan itself: matching nothing would pass without checking anything.
    expect(contracts.size).toBeGreaterThan(10);

    for (const [name, parameters] of contracts) {
      const pattern = new RegExp(
        `create\\s+(?:or\\s+replace\\s+)?function\\s+(?:"?public"?\\.)?"?${name}"?\\s*\\(([^)]*)\\)`,
        'gi'
      );
      const matches = [...migrations.matchAll(pattern)];
      const declaration = matches.at(-1);
      if (!declaration) {
        missing.push(name);
        continue;
      }
      for (const parameter of parameters) {
        if (!new RegExp(`\\b${parameter}\\b`, 'i').test(declaration[1] ?? '')) {
          missing.push(`${name}.${parameter}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
