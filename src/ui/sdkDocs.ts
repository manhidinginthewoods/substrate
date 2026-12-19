/**
 * Parser for the authoritative SDK declaration (`sdk.d.ts?raw`).
 *
 * Extracts the `ctx.*` namespaces and their members without a TypeScript
 * compiler, so the docs drawer stays dependency-free and testable.
 */

export interface SdkMember {
  name: string;
  signature: string;
  kind: 'method' | 'property';
}

export interface SdkNamespace {
  name: string;
  members: SdkMember[];
}

function parseMember(line: string): SdkMember | null {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.startsWith('*') || trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  const method = /^([A-Za-z_]\w*)\??\s*\(/.exec(trimmed);
  if (method?.[1]) return { name: method[1], signature: trimmed, kind: 'method' };
  const property = /^([A-Za-z_]\w*)\??\s*:/.exec(trimmed);
  if (property?.[1]) return { name: property[1], signature: trimmed, kind: 'property' };
  return null;
}

export function parseSdkNamespaces(source: string): SdkNamespace[] {
  const lines = source.split('\n');

  const services = new Map<string, SdkMember[]>();
  let service: string | null = null;
  for (const line of lines) {
    const open = /^interface (Substrate\w+Service)\s*\{/.exec(line.trim());
    if (open?.[1]) {
      service = open[1];
      services.set(service, []);
      continue;
    }
    if (service !== null && line.trim() === '}') {
      service = null;
      continue;
    }
    if (service === null) continue;
    const member = parseMember(line);
    if (member) services.get(service)?.push(member);
  }

  const namespaces: SdkNamespace[] = [];
  let inContext = false;
  for (const line of lines) {
    if (/^interface SubstrateContext\s*\{/.test(line.trim())) {
      inContext = true;
      continue;
    }
    if (inContext && line.trim() === '}') break;
    if (!inContext) continue;

    const serviceProperty = /^\s{2}([A-Za-z_]\w*)\??:\s*(Substrate\w+Service);/.exec(line);
    if (serviceProperty?.[1] && serviceProperty[2]) {
      const members = services.get(serviceProperty[2]) ?? [];
      if (members.length > 0) namespaces.push({ name: `ctx.${serviceProperty[1]}`, members });
      continue;
    }

    const method = /^\s{2}([A-Za-z_]\w*)\??\(/.exec(line);
    if (method?.[1]) {
      namespaces.push({
        name: `ctx.${method[1]}`,
        members: [{ name: method[1], signature: line.trim(), kind: 'method' }],
      });
    }
  }
  return namespaces;
}

/** Case-insensitive search over namespace names, member names and signatures. */
export function filterNamespaces(namespaces: SdkNamespace[], query: string): SdkNamespace[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return namespaces;
  const out: SdkNamespace[] = [];
  for (const namespace of namespaces) {
    if (namespace.name.toLowerCase().includes(needle)) {
      out.push(namespace);
      continue;
    }
    const members = namespace.members.filter(
      (member) =>
        member.name.toLowerCase().includes(needle) ||
        member.signature.toLowerCase().includes(needle),
    );
    if (members.length > 0) out.push({ name: namespace.name, members });
  }
  return out;
}

/** Ready-to-edit call snippet inserted into the active script. */
export function snippetFor(namespace: string, member: SdkMember): string {
  const service = namespace.replace(/^ctx\./, '');
  if (member.kind === 'method') return `await ctx.${service}.${member.name}();`;
  return `ctx.${service}.${member.name}`;
}
