import { randomUUID } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import type { InstallPath, Mode } from "../shared/model";
import {
  acknowledgeOperators,
  confirmReleaseRead,
  customerEnvironmentDocument,
  deleteProof,
  deployCatalogRole,
  deployFoundationRole,
  executeChangeSet,
  foundationDocument,
  openChangeSet,
  prepareLanding,
  publishRelease,
  readOwnedAccount,
  selectVendedAccount,
  vendEnvironment,
} from "./domain";
import { LiveAws } from "./live";
import type { AwsOps } from "./ports";
import { RehearsalAws } from "./rehearsal";
import {
  confirmNetworkRead,
  executeNetworkChangeSet,
  networkDocument,
  openNetworkChangeSet,
  prepareNetwork,
  publishNetworkTemplates,
  saveNetworkPlan,
  type NetworkDraft,
} from "./network";
import { AdminProblem, Store, problemBody } from "./store";

let mode: Mode = process.env.ADMIN_AWS_MODE === "live" ? "live" : "rehearsal";
let store = Store.open(mode);
let aws: AwsOps = mode === "live" ? new LiveAws() : new RehearsalAws();
let callerCache: { at: number; caller: { account: string; arn: string } | null; error: string | null } | null = null;

const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true, mode }));

app.get("/api/session", async (c) => {
  const caller = await currentCaller();
  return c.json({ mode: store.data.mode, region: store.data.region, ...caller });
});

app.post("/api/session", async (c) => {
  const body = await c.req.json<{ mode?: Mode; region?: string }>();
  if (body.mode && body.mode !== mode) {
    if (body.mode !== "rehearsal" && body.mode !== "live") {
      return problem(400, "bad-request", "Unknown mode", "Use rehearsal or live.");
    }
    if (isBusy(store)) {
      return problem(409, "bad-request", "Work is still running", "Wait for the current AWS call to finish before switching mode.");
    }
    mode = body.mode;
    store = Store.open(mode);
    aws = mode === "live" ? new LiveAws() : new RehearsalAws();
    callerCache = null;
  }
  if (typeof body.region === "string" && body.region !== store.data.region) {
    if (!/^[a-z]{2}-[a-z]+-\d$/.test(body.region)) {
      return problem(422, "schema-violation", "Region is not usable", "Use a Region such as us-east-1.");
    }
    store.data.region = body.region;
    store.save();
  }
  const caller = await currentCaller();
  return c.json({ mode, region: store.data.region, ...caller });
});

app.get("/api/experiences/provisioning/customer-environment", async (c) => {
  const caller = await currentCaller();
  return c.json(customerEnvironmentDocument(store.data, c.req.query("environment") || null, caller.caller, caller.error));
});

app.get("/api/experiences/provisioning/foundation-proof", async (c) => {
  const caller = await currentCaller();
  return c.json(foundationDocument(store.data, caller.caller, caller.error));
});

app.get("/api/experiences/provisioning/network", async (c) => {
  const caller = await currentCaller();
  return c.json(networkDocument(store.data, c.req.query("environment") || null, caller.caller, caller.error));
});

app.post("/api/experiences/provisioning/actions", async (c) => {
  const traceId = randomUUID().replace(/-/g, "");
  const body = await c.req.json<{ action?: string; payload?: Record<string, unknown> }>();
  const payload = body.payload || {};
  try {
    switch (body.action) {
      case "prepareLanding":
        await prepareLanding(store, aws);
        break;
      case "vendEnvironment":
        await vendEnvironment(store, aws, {
          clientId: stringField(payload, "clientId"),
          environmentId: stringField(payload, "environmentId"),
          accountEmail: stringField(payload, "accountEmail"),
          ssoUserEmail: stringField(payload, "ssoUserEmail"),
          ssoUserFirstName: stringField(payload, "ssoUserFirstName"),
          ssoUserLastName: stringField(payload, "ssoUserLastName"),
          solutions: Array.isArray(payload.solutions) ? payload.solutions.filter((item): item is string => typeof item === "string") : [],
        });
        break;
      case "acknowledgeOperators":
        acknowledgeOperators(store, stringField(payload, "entityId"));
        break;
      case "deployCatalogRole":
        await deployCatalogRole(store, aws, stringField(payload, "entityId"));
        break;
      case "publishRelease":
        await publishRelease(store, aws, { bucket: stringField(payload, "bucket"), version: stringField(payload, "version") });
        break;
      case "readOwnedAccount":
        await readOwnedAccount(store, aws, stringField(payload, "profile"));
        break;
      case "selectVendedAccount":
        selectVendedAccount(store, stringField(payload, "entityId"));
        break;
      case "deployFoundationRole":
        await deployFoundationRole(store, aws, pathField(payload));
        break;
      case "confirmReleaseRead":
        confirmReleaseRead(store, pathField(payload));
        break;
      case "openChangeSet":
        await openChangeSet(store, aws, { path: pathField(payload), version: stringField(payload, "version") });
        break;
      case "executeChangeSet":
        await executeChangeSet(store, aws, pathField(payload));
        break;
      case "deleteProof":
        await deleteProof(store, aws, pathField(payload));
        break;
      case "saveNetworkPlan":
        await saveNetworkPlan(store, aws, networkDraft(payload));
        break;
      case "prepareNetwork":
        await prepareNetwork(store, aws, stringField(payload, "entityId"));
        break;
      case "publishNetworkTemplates":
        await publishNetworkTemplates(store, aws, stringField(payload, "entityId"));
        break;
      case "confirmNetworkRead":
        confirmNetworkRead(store, stringField(payload, "entityId"));
        break;
      case "openNetworkChangeSet":
        await openNetworkChangeSet(store, aws, stringField(payload, "entityId"));
        break;
      case "executeNetworkChangeSet":
        await executeNetworkChangeSet(store, aws, stringField(payload, "entityId"));
        break;
      default:
        throw new AdminProblem(400, "bad-request", "Unknown action", "That command is not part of this console.");
    }
    return c.json({ ok: true, traceId });
  } catch (error) {
    const problemError =
      error instanceof AdminProblem
        ? error
        : new AdminProblem(500, "bad-request", "Command failed", error instanceof Error ? error.message : String(error));
    return c.json(problemBody(problemError, traceId), problemError.status as 400);
  }
});

const portNumber = Number(process.env.ADMIN_PORT || 8787);
serve({ fetch: app.fetch, port: portNumber }, (info) => {
  console.log(`admin api listening on ${info.port} (${mode})`);
});

async function currentCaller() {
  if (callerCache && Date.now() - callerCache.at < 30_000) return callerCache;
  try {
    const caller = await aws.identity();
    callerCache = { at: Date.now(), caller, error: null };
  } catch (error) {
    callerCache = {
      at: Date.now(),
      caller: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  return callerCache;
}

function isBusy(current: Store): boolean {
  if (current.data.landingPhase === "running") return true;
  if (current.data.environments.some((item) => item.status === "vending")) return true;
  const running = new Set(["reading-account", "deploying-role", "creating-change-set", "executing", "deleting"]);
  if (current.data.installs.some((item) => running.has(item.phase))) return true;
  const networkRunning = new Set(["preparing", "publishing", "creating-change-set", "executing"]);
  return current.data.networks.some((item) => networkRunning.has(item.phase));
}

function networkDraft(payload: Record<string, unknown>): NetworkDraft {
  const second = payload.second;
  const vpn = payload.vpn;
  const directConnect = payload.directConnect;
  return {
    environmentEntityId: stringField(payload, "environmentEntityId"),
    zoneA: stringField(payload, "zoneA"),
    zoneB: stringField(payload, "zoneB"),
    vpcCidr: stringField(payload, "vpcCidr"),
    networkName: typeof payload.networkName === "string" ? payload.networkName : "",
    exposure: stringField(payload, "exposure"),
    enableNat: payload.enableNat === true,
    workloadPort: typeof payload.workloadPort === "number" ? payload.workloadPort : Number(payload.workloadPort || 443),
    enableClickHouse: payload.enableClickHouse !== false,
    enablePostgres: payload.enablePostgres !== false,
    postgresPort: typeof payload.postgresPort === "number" ? payload.postgresPort : Number(payload.postgresPort || 5432),
    second: second && typeof second === "object" ? (second as NetworkDraft["second"]) : null,
    vpn: vpn && typeof vpn === "object" ? (vpn as NetworkDraft["vpn"]) : null,
    directConnect: directConnect && typeof directConnect === "object" ? (directConnect as NetworkDraft["directConnect"]) : null,
    hybridClientCidr: typeof payload.hybridClientCidr === "string" ? payload.hybridClientCidr : "",
    enableHybridDns: payload.enableHybridDns === true,
    enableWaf: payload.enableWaf === true,
    wafRateLimit: typeof payload.wafRateLimit === "number" ? payload.wafRateLimit : Number(payload.wafRateLimit || 2000),
    enableShieldAdvanced: payload.enableShieldAdvanced === true,
    enableIpReputation: payload.enableIpReputation !== false,
    enableCommonRules: payload.enableCommonRules !== false,
    enableKnownBadInputs: payload.enableKnownBadInputs !== false,
    connectIngress: payload.connectIngress === true,
    connectEgress: payload.connectEgress === true,
    enableBedrock: payload.enableBedrock === true,
    bedrockFips: payload.bedrockFips === true,
    releaseBucket: stringField(payload, "releaseBucket"),
    releasePrefix: stringField(payload, "releasePrefix"),
  };
}

function stringField(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== "string") {
    throw new AdminProblem(400, "bad-request", "Missing field", `${key} is required.`);
  }
  return value;
}

function pathField(payload: Record<string, unknown>): InstallPath {
  const value = payload.path;
  if (value !== "customer-environment" && value !== "customer-owned") {
    throw new AdminProblem(400, "bad-request", "Unknown install path", "Use the vended account or the customer-owned account.");
  }
  return value;
}

function problem(status: 400 | 409 | 422, slug: string, title: string, detail: string) {
  const traceId = randomUUID().replace(/-/g, "");
  return new Response(JSON.stringify(problemBody(new AdminProblem(status, slug, title, detail), traceId)), {
    status,
    headers: { "content-type": "application/json" },
  });
}
