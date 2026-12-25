export type Mode = "rehearsal" | "live";

export type StepState = "waiting" | "running" | "done" | "failed";

export type LogLine = {
  at: string;
  step: string;
  message: string;
  level: "info" | "warn" | "error";
};

export type Caller = {
  account: string;
  arn: string;
};

export type Landing = {
  region: string;
  rootId: string;
  baselineArn: string;
  baselineVersion: string;
  identityCenterEnabledBaselineArn: string;
  landingZoneArn: string;
  resolvedAt: string;
};

export type CustomersOu = {
  stackName: "red-rover-ou-customers";
  organizationalUnitId: string;
  accountFactoryTarget: string;
  registeredAt: string;
};

export type AccountFactory = {
  productId: string;
  provisioningArtifactId: string;
  pathId: string;
  resolvedAt: string;
};

export type EnvironmentStatus = "vending" | "failed" | "tagged" | "ready";

export type CustomerEnvironment = {
  entityId: string;
  revision: number;
  clientId: string;
  environmentId: string;
  accountName: string;
  accountEmail: string;
  ssoUserEmail: string;
  ssoUserFirstName: string;
  ssoUserLastName: string;
  solutions: string[];
  accountId: string | null;
  parentOuId: string | null;
  provisionedProductStatus: string | null;
  stackName: string;
  operatorsAssigned: boolean;
  catalogRoleArn: string | null;
  catalogDeploying?: boolean;
  status: EnvironmentStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Release = {
  entityId: string;
  version: string;
  bucket: string;
  prefix: string;
  region: string;
  rootTemplateUrl: string;
  proofTemplateUrl: string;
  publishedAt: string;
};

export type InstallPath = "customer-environment" | "customer-owned";

export type ChangeRow = {
  action: string;
  logicalId: string;
  resourceType: string;
};

export type StackHistory = {
  version: string;
  stackId: string;
  at: string;
};

export type InstallPhase =
  | "idle"
  | "reading-account"
  | "deploying-role"
  | "role-ready"
  | "creating-change-set"
  | "change-set-ready"
  | "executing"
  | "installed"
  | "deleting"
  | "deleted"
  | "failed";

export type FoundationInstall = {
  entityId: string;
  path: InstallPath;
  accountId: string | null;
  ownedProfile: string;
  region: string;
  releaseReadable: boolean;
  executionRoleArn: string | null;
  releaseVersion: string | null;
  stackId: string | null;
  stackName: "red-rover-foundation";
  marker: string | null;
  changeSetName: string | null;
  changeSetType: "CREATE" | "UPDATE" | null;
  changeSetStatus: string | null;
  changes: ChangeRow[];
  phase: InstallPhase;
  history: StackHistory[];
  error: string | null;
  updatedAt: string;
};

export type Exposure = "private" | "public-gateway";

export type VpnPlan = {
  customerGatewayIp: string;
  customerGatewayBgpAsn: number;
  vpnGatewayAsn: number;
  routing: "bgp" | "static";
  destinationCidr: string;
  destinationCidrExtra: string;
};

export type DirectConnectPlan = {
  gatewayId: string;
  acceptRoleArn: string;
};

export type SecondNetworkPlan = {
  cidr: string;
  name: string;
  exposure: Exposure;
  enableNat: boolean;
  workloadPort: number;
};

export type NetworkPhase =
  | "draft"
  | "preparing"
  | "publishing"
  | "creating-change-set"
  | "change-set-ready"
  | "executing"
  | "installed"
  | "failed";

export type NetworkInstall = {
  entityId: string;
  environmentId: string;
  accountId: string;
  clientId: string;
  environmentName: string;
  region: string;
  zoneA: string;
  zoneB: string;
  vpcCidr: string;
  networkName: string;
  exposure: Exposure;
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
  s3PrefixListId: string | null;
  flowLogBucketArn: string | null;
  networkTemplateUrl: string | null;
  cryptoTemplateUrl: string | null;
  documentStoreTemplateUrl: string | null;
  accountBaselineTemplateUrl: string | null;
  tenantRootTemplateUrl: string | null;
  wafTemplateUrl: string | null;
  releaseReadable: boolean;
  changeSetName: string | null;
  changeSetType: "CREATE" | "UPDATE" | null;
  changes: ChangeRow[];
  phase: NetworkPhase;
  stackId: string | null;
  vpcId: string | null;
  secondVpcId: string | null;
  error: string | null;
  updatedAt: string;
};

export type Snapshot = {
  mode: Mode;
  region: string;
  landingPhase: "idle" | "running" | "ready" | "failed";
  landingError: string | null;
  landing: Landing | null;
  customersOu: CustomersOu | null;
  accountFactory: AccountFactory | null;
  environments: CustomerEnvironment[];
  releases: Release[];
  installs: FoundationInstall[];
  networks: NetworkInstall[];
  journal: LogLine[];
};

export type Slot = {
  component: string;
  version: string;
  props: Record<string, unknown>;
};

export type ExperienceDocument = {
  experienceId: string;
  catalogId: string;
  catalogVersion: string;
  traceId: string;
  mode: Mode;
  region: string;
  caller: Caller | null;
  callerError: string | null;
  slots: Record<string, Slot>;
};

export const CATALOG = "https://catalog.redrover.example/platform/v1";
export const COMPONENT_VERSION = "1.0.0";
export const SOLUTIONS = ["network", "edge", "eks", "bedrock"] as const;
export const FOUNDATION_ROLE = "RedRoverFoundationExecution";
export const CATALOG_ROLE = "RedRoverTenantPlatformExecution";

export function emptySnapshot(mode: Mode, region = "us-east-1"): Snapshot {
  return {
    mode,
    region,
    landingPhase: "idle",
    landingError: null,
    landing: null,
    customersOu: null,
    accountFactory: null,
    environments: [],
    releases: [],
    installs: [],
    networks: [],
    journal: [],
  };
}
