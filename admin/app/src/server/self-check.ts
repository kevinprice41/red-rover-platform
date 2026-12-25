import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptySnapshot } from "../shared/model";
import {
  acknowledgeOperators,
  confirmReleaseRead,
  deleteProof,
  deployCatalogRole,
  deployFoundationRole,
  executeChangeSet,
  openChangeSet,
  prepareLanding,
  publishRelease,
  readOwnedAccount,
  selectVendedAccount,
  vendEnvironment,
} from "./domain";
import { RehearsalAws } from "./rehearsal";
import {
  confirmNetworkRead,
  executeNetworkChangeSet,
  openNetworkChangeSet,
  prepareNetwork,
  publishNetworkTemplates,
  saveNetworkPlan,
} from "./network";
import { Store } from "./store";

const dir = mkdtempSync(path.join(tmpdir(), "red-rover-admin-"));
const store = new Store(path.join(dir, "rehearsal.json"), emptySnapshot("rehearsal"));
const aws = new RehearsalAws();

await prepareLanding(store, aws);
const ou = store.data.customersOu?.organizationalUnitId;
assert(store.data.landingPhase === "ready", "landing ready");
assert(ou === "ou-rehe-arsal01", "customers ou");
await prepareLanding(store, aws);
assert(store.data.customersOu?.organizationalUnitId === ou, "ou is registered once");

const environment = await vendEnvironment(store, aws, {
  clientId: "acme",
  environmentId: "primary",
  accountEmail: "aws-acme-primary@example.com",
  ssoUserEmail: "cloud-owner@example.com",
  ssoUserFirstName: "Cloud",
  ssoUserLastName: "Owner",
  solutions: ["network", "eks"],
});
assert(environment.status === "tagged", "tagged after vend");
assert(environment.accountId === "111122223333", "vended account");
assert(environment.parentOuId === ou, "parent is customers");
assert(environment.solutions.join(",") === "network,eks", "solutions");

await acknowledgeOperators(store, environment.entityId);
const withRole = await deployCatalogRole(store, aws, environment.entityId);
assert(withRole.catalogRoleArn?.endsWith(":role/RedRoverTenantPlatformExecution") === true, "catalog role");
assert(withRole.catalogRoleArn?.includes("RedRoverFoundationExecution") === false, "catalog role is not the proof role");

await publishRelease(store, aws, { bucket: "red-rover-releases", version: "0.1.0" });
selectVendedAccount(store, environment.entityId);
await readOwnedAccount(store, aws, "customer-owned");
await deployFoundationRole(store, aws, "customer-environment");
await deployFoundationRole(store, aws, "customer-owned");
confirmReleaseRead(store, "customer-environment");
confirmReleaseRead(store, "customer-owned");
await openChangeSet(store, aws, { path: "customer-environment", version: "0.1.0" });
await openChangeSet(store, aws, { path: "customer-owned", version: "0.1.0" });
await executeChangeSet(store, aws, "customer-environment");
await executeChangeSet(store, aws, "customer-owned");

const vended = store.data.installs.find((item) => item.path === "customer-environment");
const owned = store.data.installs.find((item) => item.path === "customer-owned");
assert(vended?.marker === "0.1.0" && owned?.marker === "0.1.0", "same release");
assert(Boolean(vended?.stackId && owned?.stackId && vended.stackId !== owned.stackId), "different stack ids");
assert(vended?.executionRoleArn?.endsWith(":role/RedRoverFoundationExecution") === true, "proof role");

await publishRelease(store, aws, { bucket: "red-rover-releases", version: "0.2.0" });
await openChangeSet(store, aws, { path: "customer-environment", version: "0.2.0" });
await openChangeSet(store, aws, { path: "customer-owned", version: "0.2.0" });
await executeChangeSet(store, aws, "customer-environment");
await executeChangeSet(store, aws, "customer-owned");
const upgradedVended = store.data.installs.find((item) => item.path === "customer-environment");
const upgradedOwned = store.data.installs.find((item) => item.path === "customer-owned");
assert(upgradedVended?.marker === "0.2.0" && upgradedOwned?.marker === "0.2.0", "upgraded");
assert(upgradedVended?.history.some((item) => item.version === "0.1.0") === true, "kept 0.1.0 stack id");
assert(upgradedVended?.stackId === vended?.stackId, "in-place stack id");

await deleteProof(store, aws, "customer-environment");
await deleteProof(store, aws, "customer-owned");
assert(store.data.installs.every((item) => item.phase === "deleted" && item.marker === null), "markers gone");
assert(store.data.environments.some((item) => item.accountId === "111122223333"), "account still enrolled");
assert(store.data.customersOu?.organizationalUnitId === ou, "ou remains");

const network = await saveNetworkPlan(store, aws, {
  environmentEntityId: environment.entityId,
  zoneA: "us-east-1a",
  zoneB: "us-east-1b",
  vpcCidr: "10.64.0.0/16",
  networkName: "",
  exposure: "public-gateway",
  enableNat: true,
  workloadPort: 443,
  enableClickHouse: true,
  enablePostgres: true,
  postgresPort: 5432,
  second: { cidr: "10.80.0.0/16", name: "internal", exposure: "private", enableNat: false, workloadPort: 443 },
  vpn: null,
  directConnect: null,
  hybridClientCidr: "",
  enableHybridDns: false,
  enableWaf: true,
  wafRateLimit: 2000,
  enableShieldAdvanced: false,
  enableIpReputation: true,
  enableCommonRules: true,
  enableKnownBadInputs: true,
  connectIngress: true,
  connectEgress: true,
  enableBedrock: false,
  bedrockFips: false,
  releaseBucket: "red-rover-releases",
  releasePrefix: "tenant-platform/0.1.0",
});
await prepareNetwork(store, aws, network.entityId);
await publishNetworkTemplates(store, aws, network.entityId);
confirmNetworkRead(store, network.entityId);
await openNetworkChangeSet(store, aws, network.entityId);
await executeNetworkChangeSet(store, aws, network.entityId);
const installed = store.data.networks.find((item) => item.entityId === network.entityId);
assert(installed?.phase === "installed", "network installed");
assert(installed?.vpcId === "vpc-rehearsal01", "vpc id");
assert(installed?.secondVpcId === "vpc-rehearsal02", "second vpc peered");
assert(installed?.enableNat === true && installed.exposure === "public-gateway", "nat stays with the public gateway");
assert(installed?.enableWaf === true && installed.enablePostgres === true, "waf and postgres stay on the public path");
assert(installed?.second?.exposure === "private", "internal network stays private");

const bedrockPlan = await saveNetworkPlan(store, aws, {
  environmentEntityId: environment.entityId,
  zoneA: "us-east-1a",
  zoneB: "us-east-1b",
  vpcCidr: "10.64.0.0/16",
  networkName: "",
  exposure: "public-gateway",
  enableNat: true,
  workloadPort: 443,
  enableClickHouse: true,
  enablePostgres: true,
  postgresPort: 5432,
  second: { cidr: "10.80.0.0/16", name: "internal", exposure: "private", enableNat: false, workloadPort: 443 },
  vpn: null,
  directConnect: null,
  hybridClientCidr: "",
  enableHybridDns: false,
  enableWaf: true,
  wafRateLimit: 2000,
  enableShieldAdvanced: false,
  enableIpReputation: true,
  enableCommonRules: true,
  enableKnownBadInputs: true,
  connectIngress: false,
  connectEgress: false,
  enableBedrock: true,
  bedrockFips: false,
  releaseBucket: "red-rover-releases",
  releasePrefix: "tenant-platform/0.1.0",
});
assert(bedrockPlan.enableBedrock === true, "bedrock endpoints can be planned");
assert(store.data.environments.find((item) => item.entityId === environment.entityId)?.solutions.includes("bedrock") === true, "bedrock recorded on the account");

console.log("rehearsal proof accepted");
console.log(`vended stack ${vended?.stackId}`);
console.log(`owned stack ${owned?.stackId}`);

function assert(condition: boolean, label: string): void {
  if (!condition) {
    console.error(`failed: ${label}`);
    process.exit(1);
  }
}
