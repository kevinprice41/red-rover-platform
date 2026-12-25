import { randomUUID } from "node:crypto";
import type {
  ChangeRow,
  CustomerEnvironment,
  DirectConnectPlan,
  Exposure,
  NetworkInstall,
  SecondNetworkPlan,
  Snapshot,
  VpnPlan,
} from "../shared/model";
import type { AwsOps } from "./ports";
import { AdminProblem, type Store } from "./store";

const CIDR16 = /^([0-9]{1,3}\.){2}0\.0\/16$/;
const ZONE = /^[a-z]{2}-[a-z]+-\d[a-z]$/;
const NAME = /^[a-z0-9][a-z0-9-]{0,16}[a-z0-9]$/;
const CLIENT = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const IPV4 = /^([0-9]{1,3}\.){3}[0-9]{1,3}$/;
const PREFIX = /^([0-9]{1,3}\.){3}[0-9]{1,3}\/([0-9]|[1-2][0-9]|3[0-2])$/;
const DX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type NetworkDraft = {
  environmentEntityId: string;
  zoneA: string;
  zoneB: string;
  vpcCidr: string;
  networkName: string;
  exposure: string;
  enableNat: boolean;
  workloadPort: number;
  enableClickHouse: boolean;
  enablePostgres: boolean;
  postgresPort: number;
  second: SecondNetworkPlan | null;
  vpn: VpnPlan | null;
  directConnect: DirectConnectPlan | null;
  hybridClientCidr: string;
  enableHybridDns: boolean;
  enableWaf: boolean;
  wafRateLimit: number;
  enableShieldAdvanced: boolean;
  enableIpReputation: boolean;
  enableCommonRules: boolean;
  enableKnownBadInputs: boolean;
  connectIngress: boolean;
  connectEgress: boolean;
  enableBedrock: boolean;
  bedrockFips: boolean;
  releaseBucket: string;
  releasePrefix: string;
};

export async function saveNetworkPlan(store: Store, port: AwsOps, draft: NetworkDraft): Promise<NetworkInstall> {
  const environment = readyEnvironment(store, draft.environmentEntityId);
  const plan = validate(draft, environment, store.data.region);
  const existing = store.data.networks.find((item) => item.environmentId === environment.entityId);
  if (existing && ["preparing", "publishing", "creating-change-set", "executing"].includes(existing.phase)) {
    throw new AdminProblem(409, "bad-request", "Network install is running", "Wait for the current network step to finish.");
  }
  if (plan.enableBedrock && !environment.solutions.includes("bedrock")) {
    environment.solutions = [...environment.solutions, "bedrock"];
    environment.updatedAt = new Date().toISOString();
    await port.tagAccount(
      {
        accountId: environment.accountId!,
        clientId: environment.clientId,
        environmentId: environment.environmentId,
        solutions: environment.solutions.join(","),
      },
      (message) => store.note(environment.entityId, message),
    );
    store.note(environment.entityId, "Recorded bedrock on the deployment record so the later gateway install can find it.");
  }
  const now = new Date().toISOString();
  const record: NetworkInstall = {
    entityId: `net_${environment.clientId}_${environment.environmentId}`,
    environmentId: environment.entityId,
    accountId: environment.accountId!,
    clientId: environment.clientId,
    environmentName: environment.environmentId,
    region: store.data.region,
    ...plan,
    s3PrefixListId: null,
    flowLogBucketArn: null,
    networkTemplateUrl: null,
    cryptoTemplateUrl: null,
    documentStoreTemplateUrl: null,
    accountBaselineTemplateUrl: null,
    tenantRootTemplateUrl: null,
    wafTemplateUrl: null,
    releaseReadable: false,
    changeSetName: null,
    changeSetType: null,
    changes: [],
    phase: "draft",
    stackId: existing?.stackId || null,
    vpcId: existing?.vpcId || null,
    secondVpcId: existing?.secondVpcId || null,
    error: null,
    updatedAt: now,
  };
  upsert(store, record);
  store.note(record.entityId, `Saved network plan for ${environment.accountName}: ${record.vpcCidr}, ${record.exposure}${record.enableNat ? ", NAT" : ""}.`);
  return record;
}

export async function prepareNetwork(store: Store, port: AwsOps, entityId: string): Promise<NetworkInstall> {
  const install = mustNetwork(store, entityId);
  install.phase = "preparing";
  install.error = null;
  store.save();
  await settle(store, port, async () => {
    const inputs = await port.prepareNetworkInputs(
      {
        accountId: install.accountId,
        region: install.region,
        clientId: install.clientId,
        environmentId: install.environmentName,
      },
      (message) => store.note(install.entityId, message),
    );
    const current = mustNetwork(store, entityId);
    current.s3PrefixListId = inputs.s3PrefixListId;
    current.flowLogBucketArn = inputs.flowLogBucketArn;
    current.phase = "draft";
    current.updatedAt = new Date().toISOString();
    store.note(entityId, `S3 prefix list ${inputs.s3PrefixListId}. Flow logs ${inputs.flowLogBucketArn}.`);
  }, (message) => fail(store, entityId, message));
  return mustNetwork(store, entityId);
}

export async function publishNetworkTemplates(store: Store, port: AwsOps, entityId: string): Promise<NetworkInstall> {
  const install = mustNetwork(store, entityId);
  if (!install.s3PrefixListId || !install.flowLogBucketArn) {
    throw new AdminProblem(409, "bad-request", "Network inputs are not ready", "Resolve the S3 prefix list and the flow-log bucket first.");
  }
  install.phase = "publishing";
  install.releaseReadable = false;
  store.save();
  await settle(store, port, async () => {
    const published = await port.publishTenantTemplates(
      { bucket: install.releaseBucket, prefix: install.releasePrefix, region: install.region },
      (message) => store.note(install.entityId, message),
    );
    const current = mustNetwork(store, entityId);
    Object.assign(current, published);
    current.phase = "draft";
    current.updatedAt = new Date().toISOString();
    store.note(entityId, `Published Phase A templates to ${current.releaseBucket}/${current.releasePrefix}.`);
  }, (message) => fail(store, entityId, message));
  return mustNetwork(store, entityId);
}

export function confirmNetworkRead(store: Store, entityId: string): NetworkInstall {
  const install = mustNetwork(store, entityId);
  if (!install.tenantRootTemplateUrl) {
    throw new AdminProblem(409, "bad-request", "Templates are not published", "Publish the Phase A templates before confirming the read.");
  }
  install.releaseReadable = true;
  install.updatedAt = new Date().toISOString();
  store.note(entityId, "Confirmed the tenant account can read the release prefix. The bucket policy was not changed.");
  return install;
}

export async function openNetworkChangeSet(store: Store, port: AwsOps, entityId: string): Promise<NetworkInstall> {
  const install = mustNetwork(store, entityId);
  const environment = readyEnvironment(store, install.environmentId);
  if (!install.releaseReadable || !install.tenantRootTemplateUrl || !install.s3PrefixListId || !install.flowLogBucketArn) {
    throw new AdminProblem(409, "bad-request", "Release is not ready", "Publish the templates and confirm the tenant can read them.");
  }
  if (!environment.catalogRoleArn) {
    throw new AdminProblem(409, "bad-request", "Catalog role is missing", "Deploy RedRoverTenantPlatformExecution before the network stack.");
  }
  install.phase = "creating-change-set";
  install.error = null;
  store.save();
  const changeSetType = install.stackId ? "UPDATE" : "CREATE";
  await settle(store, port, async () => {
    const opened = await port.openNetworkChangeSet(
      {
        accountId: install.accountId,
        region: install.region,
        roleArn: environment.catalogRoleArn!,
        changeSetType,
        templateUrl: install.tenantRootTemplateUrl!,
        parameters: parametersOf(install),
      },
      (message) => store.note(install.entityId, message),
    );
    const current = mustNetwork(store, entityId);
    current.changeSetName = opened.name;
    current.changeSetType = changeSetType;
    current.changes = opened.changes;
    current.phase = "change-set-ready";
    current.updatedAt = new Date().toISOString();
    store.note(entityId, `${changeSetType} change set ${opened.name} is ready to review.`);
  }, (message) => fail(store, entityId, message));
  return mustNetwork(store, entityId);
}

export async function executeNetworkChangeSet(store: Store, port: AwsOps, entityId: string): Promise<NetworkInstall> {
  const install = mustNetwork(store, entityId);
  if (install.phase !== "change-set-ready" || !install.changeSetName) {
    throw new AdminProblem(409, "bad-request", "Change set is not ready", "Review the change set before executing it.");
  }
  install.phase = "executing";
  store.save();
  await settle(store, port, async () => {
    const result = await port.executeNetworkChangeSet(
      { accountId: install.accountId, region: install.region, changeSetName: install.changeSetName! },
      (message) => store.note(install.entityId, message),
    );
    const current = mustNetwork(store, entityId);
    current.stackId = result.stackId;
    current.vpcId = result.vpcId;
    current.secondVpcId = result.secondVpcId || (current.second && port.mode === "rehearsal" ? "vpc-rehearsal02" : null);
    current.phase = "installed";
    current.changeSetName = null;
    current.updatedAt = new Date().toISOString();
    store.note(entityId, `Network ${result.vpcId} is in ${current.accountId}.`);
  }, (message) => fail(store, entityId, message));
  return mustNetwork(store, entityId);
}

export function networkDocument(
  data: Snapshot,
  selectedId: string | null,
  caller: { account: string; arn: string } | null,
  callerError: string | null,
) {
  const eligible = data.environments.filter((item) => item.catalogRoleArn && item.accountId && item.solutions.includes("network"));
  const selected = eligible.find((item) => item.entityId === selectedId) || null;
  const install = selected ? data.networks.find((item) => item.environmentId === selected.entityId) || null : null;
  return {
    experienceId: "provisioning.network",
    catalogId: "https://catalog.redrover.example/platform/v1",
    catalogVersion: "0.1.0",
    traceId: randomUUID().replace(/-/g, ""),
    mode: data.mode,
    region: data.region,
    caller,
    callerError,
    slots: {
      accounts: {
        component: "NetworkAccounts",
        version: "1.0.0",
        props: {
          accounts: eligible.map((item) => ({
            entityId: item.entityId,
            accountName: item.accountName,
            accountId: item.accountId,
            clientId: item.clientId,
            environmentId: item.environmentId,
            solutions: item.solutions,
            phase: data.networks.find((network) => network.environmentId === item.entityId)?.phase || "none",
            vpcId: data.networks.find((network) => network.environmentId === item.entityId)?.vpcId || null,
          })),
          selectedId: selected?.entityId || null,
        },
      },
      plan: {
        component: "NetworkPlan",
        version: "1.0.0",
        props: selected
          ? {
              environmentEntityId: selected.entityId,
              accountName: selected.accountName,
              accountId: selected.accountId,
              clientId: selected.clientId,
              environmentId: selected.environmentId,
              bedrockAvailable: selected.solutions.includes("bedrock") || selected.solutions.includes("eks"),
              bedrockListed: selected.solutions.includes("bedrock"),
              eksListed: selected.solutions.includes("eks"),
              region: data.region,
              install,
            }
          : { empty: true },
      },
      activity: {
        component: "ActivityLog",
        version: "1.0.0",
        props: { lines: data.journal.slice(0, 12) },
      },
    },
  };
}

function validate(draft: NetworkDraft, environment: CustomerEnvironment, region: string) {
  if (!CLIENT.test(environment.clientId) || !CLIENT.test(environment.environmentId)) {
    throw new AdminProblem(422, "schema-violation", "Name is too short for the network template", "Client id and environment name need at least three characters.");
  }
  const vpcCidr = draft.vpcCidr.trim();
  if (!CIDR16.test(vpcCidr)) throw new AdminProblem(422, "schema-violation", "VPC CIDR is not an aligned /16", "Use a prefix such as 10.64.0.0/16.");
  const zoneA = draft.zoneA.trim();
  const zoneB = draft.zoneB.trim();
  if (!ZONE.test(zoneA) || !ZONE.test(zoneB) || zoneA === zoneB) {
    throw new AdminProblem(422, "schema-violation", "Availability Zones are not usable", "Choose two different zones in the home Region.");
  }
  if (!zoneA.startsWith(region) || !zoneB.startsWith(region)) {
    throw new AdminProblem(422, "schema-violation", "Zone is outside the home Region", `Both zones must be in ${region}.`);
  }
  const networkName = draft.networkName.trim();
  if (networkName && !NAME.test(networkName)) {
    throw new AdminProblem(422, "schema-violation", "Network name is not usable", "Leave the name empty, or use a short lowercase name.");
  }
  const exposure = exposureOf(draft.exposure);
  if (draft.enableNat && exposure !== "public-gateway") {
    throw new AdminProblem(422, "schema-violation", "NAT needs a public gateway", "NAT gateways sit in the edge subnets and need the internet gateway.");
  }
  const workloadPort = Number(draft.workloadPort);
  if (!Number.isInteger(workloadPort) || workloadPort < 1 || workloadPort > 65535) {
    throw new AdminProblem(422, "schema-violation", "Workload port is not usable", "Use a port from 1 to 65535.");
  }
  const postgresPort = Number(draft.postgresPort || 5432);
  if (!Number.isInteger(postgresPort) || postgresPort < 1 || postgresPort > 65535) {
    throw new AdminProblem(422, "schema-violation", "Postgres port is not usable", "Use a port from 1 to 65535.");
  }
  const second = draft.second ? validateSecond(draft.second, vpcCidr) : null;
  const vpn = draft.vpn ? validateVpn(draft.vpn) : null;
  const directConnect = draft.directConnect ? validateDirectConnect(draft.directConnect) : null;
  const hybridClientCidr = draft.hybridClientCidr.trim();
  if (hybridClientCidr && !PREFIX.test(hybridClientCidr)) {
    throw new AdminProblem(422, "schema-violation", "Hybrid client prefix is not usable", "Use a CIDR such as 192.168.0.0/16.");
  }
  if (draft.enableHybridDns && (!hybridClientCidr || (!vpn && !directConnect))) {
    throw new AdminProblem(422, "schema-violation", "Hybrid DNS is missing a path", "Hybrid DNS needs the client prefix and VPN or Direct Connect.");
  }
  const enableWaf = draft.enableWaf && exposure === "public-gateway";
  const wafRateLimit = Number(draft.wafRateLimit || 2000);
  if (enableWaf && (!Number.isInteger(wafRateLimit) || wafRateLimit < 100)) {
    throw new AdminProblem(422, "schema-violation", "WAF rate limit is not usable", "Use at least 100 requests per five minutes per IP.");
  }
  const connectIngress = Boolean(second && draft.connectIngress);
  const connectEgress = Boolean(second && draft.connectEgress);
  if (draft.enableBedrock && !environment.solutions.includes("eks")) {
    throw new AdminProblem(422, "schema-violation", "Bedrock needs EKS", "The gateway runs on the cluster. Add eks to the account before creating the Bedrock endpoints.");
  }
  if (draft.bedrockFips && !draft.enableBedrock) {
    throw new AdminProblem(422, "schema-violation", "FIPS needs Bedrock endpoints", "Turn the Bedrock endpoints on before choosing FIPS.");
  }
  const releaseBucket = draft.releaseBucket.trim();
  const releasePrefix = draft.releasePrefix.trim().replace(/^\/+|\/+$/g, "");
  if (!/^[a-z0-9][a-z0-9.-]{1,62}$/.test(releaseBucket) || !releasePrefix) {
    throw new AdminProblem(422, "schema-violation", "Release location is not usable", "Use the release bucket and a prefix such as tenant-platform/0.1.0.");
  }
  return {
    zoneA,
    zoneB,
    vpcCidr,
    networkName,
    exposure,
    enableNat: draft.enableNat,
    workloadPort,
    enableClickHouse: draft.enableClickHouse !== false,
    enablePostgres: draft.enablePostgres !== false,
    postgresPort,
    second,
    vpn,
    directConnect,
    hybridClientCidr,
    enableHybridDns: draft.enableHybridDns,
    enableWaf,
    wafRateLimit,
    enableShieldAdvanced: enableWaf && draft.enableShieldAdvanced,
    enableIpReputation: draft.enableIpReputation !== false,
    enableCommonRules: draft.enableCommonRules !== false,
    enableKnownBadInputs: draft.enableKnownBadInputs !== false,
    connectIngress,
    connectEgress,
    enableBedrock: draft.enableBedrock,
    bedrockFips: draft.bedrockFips,
    releaseBucket,
    releasePrefix,
  };
}

function validateSecond(second: SecondNetworkPlan, vpcCidr: string): SecondNetworkPlan {
  if (!CIDR16.test(second.cidr) || second.cidr === vpcCidr) {
    throw new AdminProblem(422, "schema-violation", "Second network CIDR is not usable", "The second network needs its own aligned /16.");
  }
  if (!NAME.test(second.name)) {
    throw new AdminProblem(422, "schema-violation", "Second network name is not usable", "Use a short lowercase name, such as internal.");
  }
  return {
    cidr: second.cidr,
    name: second.name,
    exposure: "private",
    enableNat: false,
    workloadPort: second.workloadPort || 443,
  };
}

function validateVpn(vpn: VpnPlan): VpnPlan {
  if (!IPV4.test(vpn.customerGatewayIp)) {
    throw new AdminProblem(422, "schema-violation", "Customer gateway address is not usable", "Use the public IPv4 address of the VPN device.");
  }
  if (vpn.customerGatewayBgpAsn === vpn.vpnGatewayAsn) {
    throw new AdminProblem(422, "schema-violation", "VPN ASNs must differ", "The customer ASN and the virtual private gateway ASN cannot be the same.");
  }
  if (vpn.routing === "static" && !PREFIX.test(vpn.destinationCidr)) {
    throw new AdminProblem(422, "schema-violation", "Static VPN needs a destination", "Static routing requires the on-premises prefix.");
  }
  if (vpn.destinationCidrExtra && !PREFIX.test(vpn.destinationCidrExtra)) {
    throw new AdminProblem(422, "schema-violation", "Second VPN prefix is not usable", "Use a CIDR, or leave the second prefix empty.");
  }
  return vpn;
}

function validateDirectConnect(plan: DirectConnectPlan): DirectConnectPlan {
  if (!DX.test(plan.gatewayId)) {
    throw new AdminProblem(422, "schema-violation", "Direct Connect gateway id is not usable", "Use the existing gateway id. This install does not create the physical connection.");
  }
  return plan;
}

function exposureOf(value: string): Exposure {
  if (value === "private" || value === "public-gateway") return value;
  throw new AdminProblem(422, "schema-violation", "Exposure is not usable", "Use private or public-gateway.");
}

function parametersOf(install: NetworkInstall): { key: string; value: string }[] {
  const second = install.second;
  const vpnOnInternal = Boolean(second && install.vpn);
  const dxOnInternal = Boolean(second && install.directConnect);
  const hybridOnInternal = Boolean(second && (install.vpn || install.directConnect));
  const connected = Boolean(second && (install.connectIngress || install.connectEgress));
  return [
    ["ClientId", install.clientId],
    ["EnvironmentId", install.environmentName],
    ["VpcCidr", install.vpcCidr],
    ["ZoneA", install.zoneA],
    ["ZoneB", install.zoneB],
    ["S3PrefixListId", install.s3PrefixListId || ""],
    ["FlowLogBucketArn", install.flowLogBucketArn || ""],
    ["ExposureMode", install.exposure],
    ["NetworkName", install.networkName],
    ["WorkloadPort", String(install.workloadPort)],
    ["EnableClickHousePorts", install.enableClickHouse ? "true" : "false"],
    ["EnablePostgres", install.enablePostgres ? "true" : "false"],
    ["PostgresPort", String(install.postgresPort || 5432)],
    ["EnableBedrock", install.enableBedrock ? "true" : "false"],
    ["BedrockFips", install.bedrockFips ? "true" : "false"],
    ["CustomerGatewayIp", vpnOnInternal ? "" : install.vpn?.customerGatewayIp || ""],
    ["CustomerGatewayBgpAsn", String(install.vpn?.customerGatewayBgpAsn || 65000)],
    ["VpnGatewayAsn", String(install.vpn?.vpnGatewayAsn || 64512)],
    ["VpnRouting", install.vpn?.routing || "bgp"],
    ["VpnDestinationCidr", vpnOnInternal ? "" : install.vpn?.destinationCidr || ""],
    ["VpnDestinationCidrExtra", vpnOnInternal ? "" : install.vpn?.destinationCidrExtra || ""],
    ["DirectConnectGatewayId", dxOnInternal ? "" : install.directConnect?.gatewayId || ""],
    ["DirectConnectAcceptRoleArn", dxOnInternal ? "" : install.directConnect?.acceptRoleArn || ""],
    ["HybridClientCidr", hybridOnInternal ? "" : install.hybridClientCidr],
    ["EnableHybridDns", !hybridOnInternal && install.enableHybridDns ? "true" : "false"],
    ["EnableNat", install.enableNat ? "true" : "false"],
    ["SecondVpcCidr", second?.cidr || ""],
    ["SecondExposureMode", "private"],
    ["SecondNetworkName", second?.name || "internal"],
    ["SecondWorkloadPort", String(second?.workloadPort || install.workloadPort || 443)],
    ["SecondCustomerGatewayIp", vpnOnInternal ? install.vpn?.customerGatewayIp || "" : ""],
    ["SecondCustomerGatewayBgpAsn", String(install.vpn?.customerGatewayBgpAsn || 65000)],
    ["SecondVpnGatewayAsn", String(install.vpn?.vpnGatewayAsn || 64513)],
    ["SecondVpnRouting", install.vpn?.routing || "bgp"],
    ["SecondVpnDestinationCidr", vpnOnInternal ? install.vpn?.destinationCidr || "" : ""],
    ["SecondVpnDestinationCidrExtra", vpnOnInternal ? install.vpn?.destinationCidrExtra || "" : ""],
    ["SecondDirectConnectGatewayId", dxOnInternal ? install.directConnect?.gatewayId || "" : ""],
    ["SecondDirectConnectAcceptRoleArn", dxOnInternal ? install.directConnect?.acceptRoleArn || "" : ""],
    ["SecondHybridClientCidr", hybridOnInternal ? install.hybridClientCidr : ""],
    ["SecondEnableHybridDns", hybridOnInternal && install.enableHybridDns ? "true" : "false"],
    ["SecondEnableNat", "false"],
    ["ConnectNetworks", connected ? "true" : "false"],
    ["ConnectIngress", install.connectIngress ? "true" : "false"],
    ["ConnectEgress", install.connectEgress ? "true" : "false"],
    ["EnableWaf", install.enableWaf ? "true" : "false"],
    ["WafRateLimit", String(install.wafRateLimit || 2000)],
    ["EnableShieldAdvanced", install.enableShieldAdvanced ? "true" : "false"],
    ["EnableIpReputation", install.enableIpReputation ? "true" : "false"],
    ["EnableCommonRules", install.enableCommonRules ? "true" : "false"],
    ["EnableKnownBadInputs", install.enableKnownBadInputs ? "true" : "false"],
    ["NetworkTemplateUrl", install.networkTemplateUrl || ""],
    ["WafTemplateUrl", install.wafTemplateUrl || ""],
    ["DocumentStoreTemplateUrl", install.documentStoreTemplateUrl || ""],
    ["AccountBaselineTemplateUrl", install.accountBaselineTemplateUrl || ""],
  ].map(([key, value]) => ({ key, value }));
}

function readyEnvironment(store: Store, entityId: string): CustomerEnvironment {
  const environment = store.data.environments.find((item) => item.entityId === entityId);
  if (!environment?.accountId || !environment.catalogRoleArn) {
    throw new AdminProblem(409, "bad-request", "Account is not ready", "Vend the account and deploy the catalog role before the network.");
  }
  if (!environment.solutions.includes("network")) {
    throw new AdminProblem(409, "bad-request", "Network is not on this account", "The deployment record must include network.");
  }
  return environment;
}

function mustNetwork(store: Store, entityId: string): NetworkInstall {
  const found = store.data.networks.find((item) => item.entityId === entityId);
  if (!found) throw new AdminProblem(404, "not-found", "Not found", "Save the network plan before this step.");
  return found;
}

function upsert(store: Store, record: NetworkInstall): void {
  const index = store.data.networks.findIndex((item) => item.entityId === record.entityId);
  if (index >= 0) store.data.networks[index] = record;
  else store.data.networks.unshift(record);
  store.save();
}

function fail(store: Store, entityId: string, message: string): void {
  const current = store.data.networks.find((item) => item.entityId === entityId);
  if (!current) return;
  current.phase = "failed";
  current.error = message;
  current.updatedAt = new Date().toISOString();
  store.note(entityId, message, "error");
}

async function settle(store: Store, port: AwsOps, run: () => Promise<void>, onError: (message: string) => void): Promise<void> {
  if (port.mode === "live") {
    void run().catch((error: unknown) => {
      onError(error instanceof Error ? error.message : String(error));
      store.save();
    });
    return;
  }
  try {
    await run();
  } catch (error) {
    onError(error instanceof Error ? error.message : String(error));
    store.save();
    throw error instanceof AdminProblem
      ? error
      : new AdminProblem(502, "bad-request", "Network step failed", error instanceof Error ? error.message : String(error));
  }
}

export type { ChangeRow };
