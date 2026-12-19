import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emptySnapshot, type LogLine, type Mode, type Snapshot } from "../shared/model";

const here = path.dirname(fileURLToPath(import.meta.url));

export const appRoot = path.resolve(here, "../..");
export const repoRoot = path.resolve(appRoot, "../..");
export const modulesRoot = path.join(repoRoot, "modules");
export const dataDir = path.join(appRoot, "data");

export function templatePath(rel: string): string {
  const root = process.env.ADMIN_TEMPLATE_ROOT;
  return path.join(root || modulesRoot, rel);
}

const TENANT_IAC = "tenant-platform/iac";

export function tenantTemplatePath(file: string): string {
  const bundled = process.env.ADMIN_TEMPLATE_ROOT;
  if (bundled) {
    const candidates = [
      path.join(bundled, file),
      path.join(bundled, "tenant-platform/iac", file),
      path.join(bundled, "modules/tenant-platform/iac", file),
      path.join(bundled, TENANT_IAC, file),
    ];
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    if (found) return found;
  }
  return path.join(modulesRoot, TENANT_IAC, file);
}

export class Store {
  constructor(
    readonly file: string,
    public data: Snapshot,
  ) {}

  static open(mode: Mode, region = process.env.AWS_REGION || process.env.ADMIN_HOME_REGION || "us-east-1"): Store {
    fs.mkdirSync(dataDir, { recursive: true });
    const file = path.join(dataDir, `${mode}.json`);
    if (!fs.existsSync(file)) {
      const created = new Store(file, emptySnapshot(mode, region));
      created.save();
      return created;
    }
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Snapshot;
    parsed.mode = mode;
    parsed.networks = parsed.networks || [];
    return new Store(file, parsed);
  }

  save(): void {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  note(step: string, message: string, level: LogLine["level"] = "info"): void {
    this.data.journal.unshift({ at: new Date().toISOString(), step, message, level });
    this.data.journal = this.data.journal.slice(0, 200);
    this.save();
  }
}

export class AdminProblem extends Error {
  constructor(
    readonly status: number,
    readonly slug: string,
    readonly title: string,
    readonly detail: string,
  ) {
    super(detail);
  }
}

export function problemBody(error: AdminProblem, traceId: string) {
  return {
    type: `https://redrover.dev/problems/${error.slug}`,
    title: error.title,
    status: error.status,
    detail: error.detail,
    traceId,
  };
}
