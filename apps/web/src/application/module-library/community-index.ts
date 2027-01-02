// prenosny kontrakt pro skolu a prezentacni web, bez zavislosti na serveru
export interface CommunityRelease {
  id: string;
  title: string;
  publisher: string;
  version: string;
  core: string;
  status: "listed" | "withdrawn";
  license: string;
  web: boolean;
  requires: string[];
  permissions: Record<string, string>;
}

export interface CommunityIndex {
  format: 1;
  revision: number;
  releases: CommunityRelease[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && !/\p{C}/u.test(value);
}

function identifier(value: unknown): value is string {
  return (
    text(value) &&
    /^[a-z][a-z0-9_]*$/.test(value) &&
    !["core", "bod", "content", "komunita"].includes(value)
  );
}

function version(value: unknown) {
  return (
    text(value) && value.length <= 40 && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
  );
}

function release(row: unknown): row is CommunityRelease {
  return (
    record(row) &&
    Object.keys(row).length === 10 &&
    identifier(row.id) &&
    text(row.title) &&
    text(row.license) &&
    text(row.publisher) &&
    /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(row.publisher) &&
    version(row.version) &&
    version(row.core) &&
    typeof row.web === "boolean" &&
    (row.status === "listed" || row.status === "withdrawn") &&
    Array.isArray(row.requires) &&
    row.requires.every(identifier) &&
    !row.requires.includes(row.id) &&
    new Set(row.requires).size === row.requires.length &&
    record(row.permissions) &&
    Object.entries(row.permissions).every(([key, label]) => text(key) && text(label))
  );
}

export function communityIndex(data: unknown, reserved: Iterable<string> = []): CommunityIndex {
  if (
    !record(data) ||
    Object.keys(data).length !== 3 ||
    data.format !== 1 ||
    typeof data.revision !== "number" ||
    !Number.isSafeInteger(data.revision) ||
    !Array.isArray(data.releases)
  ) {
    throw new Error("Neznámý formát veřejného přehledu modulů.");
  }
  const modules = new Set(reserved);
  const owners = new Map<string, string>();
  const versions = new Set<string>();
  const releases: CommunityRelease[] = [];
  let revision = 0;
  for (const row of data.releases) {
    if (!release(row) || modules.has(row.id))
      throw new Error("Neplatná metadata veřejného vydání.");
    const key = `${row.id}@${row.version}`;
    if (versions.has(key) || (owners.has(row.id) && owners.get(row.id) !== row.publisher))
      throw new Error("Opakované vydání nebo změna vydavatele.");
    owners.set(row.id, row.publisher);
    versions.add(key);
    revision += row.status === "withdrawn" ? 2 : 1;
    releases.push(row);
  }
  if (data.revision !== revision) throw new Error("Revize neodpovídá historii vydání.");
  return { format: 1, releases, revision };
}

// porovnani po cislech zachova poradi 1.10.0 pred 1.9.0
const order = new Intl.Collator("en", { numeric: true });

export function moduleReleases(index: CommunityIndex) {
  const groups = new Map<string, CommunityRelease[]>();
  for (const item of index.releases) {
    const group = groups.get(item.id) ?? [];
    group.push(item);
    groups.set(item.id, group);
  }
  for (const group of groups.values()) group.sort((a, b) => order.compare(b.version, a.version));
  return groups;
}
