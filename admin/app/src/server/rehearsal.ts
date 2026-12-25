import fs from "node:fs";
import type {
  AccountFactory,
  Caller,
  CustomersOu,
  Landing,
} from "../shared/model";
import type { AwsOps, Note, Target, VendRequest, VendResult } from "./ports";
import { tenantTemplatePath } from "./store";

const MANAGEMENT = "210987654321";
const VENDED = "111122223333";
const OWNED = "444455556666";
const OU = "ou-rehe-arsal01";

function stackId(account: string, token: string): string {
  return `arn:aws:cloudformation:us-east-1:${account}:stack/red-rover-foundation/${token}`;
}

export class RehearsalAws implements AwsOps {
  readonly mode = "rehearsal" as const;
  private markers = new Map<string, string>();
  private pending = new Map<string, string>();

  async identity(): Promise<Caller> {
    return {
      account: MANAGEMENT,
      arn: `arn:aws:iam::${MANAGEMENT}:role/rehearsal-admin`,
    };
  }

  async prepareLanding(region: string, note: Note) {
    note("organizations:ListRoots");
    note("controltower:ListBaselines");
    note("controltower:ListEnabledBaselines");
    note("controltower:ListLandingZones");
    note("controltower:GetLandingZone");
    note("cloudformation:DeployStack red-rover-ou-customers (workload-ou.yaml)");
    note("servicecatalog:SearchProducts");
    note("servicecatalog:ListProvisioningArtifacts");
    note("servicecatalog:ListLaunchPaths");
    const now = new Date().toISOString();
    const landing: Landing = {
      region,
      rootId: "r-rehe",
      baselineArn: `arn:aws:controltower:${region}::baseline/rehearsal`,
      baselineVersion: "4.0",
      identityCenterEnabledBaselineArn: `arn:aws:controltower:${region}:${MANAGEMENT}:enabledbaseline/identity-center`,
      landingZoneArn: `arn:aws:controltower:${region}:${MANAGEMENT}:landingzone/rehearsal`,
      resolvedAt: now,
    };
    const customersOu: CustomersOu = {
      stackName: "red-rover-ou-customers",
      organizationalUnitId: OU,
      accountFactoryTarget: `Customers (${OU})`,
      registeredAt: now,
    };
    const accountFactory: AccountFactory = {
      productId: "prod-rehearsal",
      provisioningArtifactId: "pa-rehearsal",
      pathId: "lp-rehearsal",
      resolvedAt: now,
    };
    return { landing, customersOu, accountFactory };
  }

  async vendAccount(input: VendRequest, note: Note): Promise<VendResult> {
    note(`cloudformation:DeployStack ${stackName(input.accountName)} (workload-account.yaml)`);
    note("servicecatalog:DescribeProvisionedProduct");
    note("organizations:ListAccounts");
    note("organizations:ListParents");
    if (input.expectedOuId !== OU) {
      throw new Error(`Rehearsal expected Customers OU ${OU}`);
    }
    return {
      accountId: VENDED,
      parentOuId: OU,
      provisionedProductStatus: "AVAILABLE",
      stackName: stackName(input.accountName),
    };
  }

  async tagAccount(
    input: { accountId: string; clientId: string; environmentId: string; solutions: string },
    note: Note,
  ): Promise<void> {
    note(
      `organizations:TagResource ${input.accountId} client=${input.clientId} environment=${input.environmentId} solutions=${input.solutions || "(baseline)"}`,
    );
  }

  async deployCatalogRole(accountId: string, region: string, note: Note): Promise<string> {
    note(`sts:AssumeRole AWSControlTowerExecution in ${accountId}`);
    note("cloudformation:DeployStack red-rover-tenant-platform-execution (tenant-platform-execution-role.yaml)");
    return `arn:aws:iam::${accountId}:role/RedRoverTenantPlatformExecution`;
  }

  async publishRelease(
    input: { bucket: string; version: string; region: string },
    note: Note,
  ) {
    const prefix = `releases/${input.version}`;
    note(`s3:PutObject s3://${input.bucket}/${prefix}/environment-root.yaml`);
    note(`s3:PutObject s3://${input.bucket}/${prefix}/environment-proof.yaml marker ${input.version}`);
    const base = `https://s3.${input.region}.amazonaws.com/${input.bucket}/${prefix}`;
    return {
      prefix,
      rootTemplateUrl: `${base}/environment-root.yaml`,
      proofTemplateUrl: `${base}/environment-proof.yaml`,
    };
  }

  async readOwnedAccount(profile: string, _region: string, note: Note): Promise<string> {
    note(`sts:GetCallerIdentity profile ${profile}`);
    return OWNED;
  }

  async deployFoundationRole(target: Target, _region: string, note: Note): Promise<string> {
    const account = accountOf(target);
    if (target.kind === "vended") note(`sts:AssumeRole AWSControlTowerExecution in ${account}`);
    else note(`profile ${target.profile} in account ${account}`);
    note("cloudformation:DeployStack red-rover-foundation-execution-role (execution-role.yaml)");
    return `arn:aws:iam::${account}:role/RedRoverFoundationExecution`;
  }

  async openChangeSet(
    input: {
      target: Target;
      changeSetType: "CREATE" | "UPDATE";
      proofTemplateUrl: string;
    },
    note: Note,
  ) {
    const account = accountOf(input.target);
    const version = versionFromUrl(input.proofTemplateUrl);
    this.pending.set(account, version);
    const name = `${input.changeSetType === "CREATE" ? "install" : "upgrade"}-rehearsal`;
    note(`cloudformation:CreateChangeSet ${name} ${input.changeSetType} on red-rover-foundation`);
    const changes =
      input.changeSetType === "CREATE"
        ? [
            { action: "Add", logicalId: "Foundation", resourceType: "AWS::CloudFormation::Stack" },
            {
              action: "Add",
              logicalId: "ReleaseMarker",
              resourceType: "AWS::SSM::Parameter",
            },
          ]
        : [
            {
              action: "Modify",
              logicalId: "ReleaseMarker",
              resourceType: "AWS::SSM::Parameter",
            },
          ];
    note(`cloudformation:DescribeChangeSet ${changes.length} changes, marker ${version}, account ${account}`);
    return { name, status: "CREATE_COMPLETE", changes };
  }

  async executeChangeSet(
    input: { target: Target; changeSetName: string },
    note: Note,
  ) {
    const account = accountOf(input.target);
    const version = this.pending.get(account) || "0.1.0";
    const creating = !this.markers.has(account);
    note(`cloudformation:ExecuteChangeSet ${input.changeSetName}`);
    this.markers.set(account, version);
    const token = account === VENDED ? "rehearsal-a" : "rehearsal-b";
    return {
      stackId: stackId(account, token),
      release: version,
      status: creating ? "CREATE_COMPLETE" : "UPDATE_COMPLETE",
    };
  }

  async deleteProof(target: Target, _region: string, note: Note): Promise<void> {
    const account = accountOf(target);
    note("cloudformation:DeleteStack red-rover-foundation");
    this.markers.delete(account);
    note(`SSM marker removed in ${account}. Account remains in Customers.`);
  }

  async prepareNetworkInputs(
    input: { accountId: string; region: string; clientId: string; environmentId: string },
    note: Note,
  ) {
    note(`ec2:DescribeManagedPrefixLists com.amazonaws.${input.region}.s3`);
    const bucket = `red-rover-flow-logs-${input.clientId}-${input.environmentId}-${input.accountId}`;
    note(`s3:CreateBucket ${bucket}`);
    note(`s3:PutBucketPolicy ${bucket} for delivery.logs.amazonaws.com`);
    return {
      s3PrefixListId: "pl-rehearsals3",
      flowLogBucketArn: `arn:aws:s3:::${bucket}`,
    };
  }

  async publishTenantTemplates(input: { bucket: string; prefix: string; region: string }, note: Note) {
    const files = ["network.yaml", "crypto.yaml", "document-store.yaml", "account-baseline.yaml", "tenant-root.yaml", "edge-waf.yaml"];
    for (const file of files) {
      const found = tenantTemplatePath(file);
      if (!fs.existsSync(found)) throw new Error(`Template not found: ${found}`);
      note(`s3:PutObject s3://${input.bucket}/${input.prefix}/${file}`);
    }
    const base = `https://s3.${input.region}.amazonaws.com/${input.bucket}/${input.prefix}`;
    return {
      networkTemplateUrl: `${base}/network.yaml`,
      cryptoTemplateUrl: `${base}/crypto.yaml`,
      documentStoreTemplateUrl: `${base}/document-store.yaml`,
      accountBaselineTemplateUrl: `${base}/account-baseline.yaml`,
      tenantRootTemplateUrl: `${base}/tenant-root.yaml`,
      wafTemplateUrl: `${base}/edge-waf.yaml`,
    };
  }

  async openNetworkChangeSet(
    input: { accountId: string; changeSetType: "CREATE" | "UPDATE"; parameters: { key: string; value: string }[] },
    note: Note,
  ) {
    const name = `install-tenant-platform-${Date.now()}`;
    const cidr = input.parameters.find((item) => item.key === "VpcCidr")?.value || "";
    const second = input.parameters.find((item) => item.key === "SecondVpcCidr")?.value || "";
    const waf = input.parameters.find((item) => item.key === "EnableWaf")?.value === "true";
    note(`cloudformation:CreateChangeSet ${name} ${input.changeSetType} red-rover-tenant-platform ${cidr}`);
    note("cloudformation:DescribeChangeSet CREATE_COMPLETE");
    const changes = [
      { action: "Add", logicalId: "Network", resourceType: "AWS::CloudFormation::Stack" },
      { action: "Add", logicalId: "DocumentStore", resourceType: "AWS::CloudFormation::Stack" },
      { action: "Add", logicalId: "AccountBaseline", resourceType: "AWS::CloudFormation::Stack" },
    ];
    if (second) changes.splice(1, 0, { action: "Add", logicalId: "AdditionalNetwork", resourceType: "AWS::CloudFormation::Stack" });
    if (waf) changes.splice(second ? 2 : 1, 0, { action: "Add", logicalId: "EdgeWaf", resourceType: "AWS::CloudFormation::Stack" });
    return {
      name,
      status: "CREATE_COMPLETE",
      changes,
    };
  }

  async executeNetworkChangeSet(input: { accountId: string; changeSetName: string }, note: Note) {
    note(`cloudformation:ExecuteChangeSet ${input.changeSetName}`);
    note("ec2:EnableEbsEncryptionByDefault");
    note("ec2:ModifyInstanceMetadataDefaults HttpTokens=required");
    return {
      stackId: `arn:aws:cloudformation:us-east-1:${input.accountId}:stack/red-rover-tenant-platform/rehearsal-net`,
      vpcId: "vpc-rehearsal01",
      secondVpcId: null as string | null,
      status: "CREATE_COMPLETE",
    };
  }
}

function accountOf(target: Target): string {
  return target.kind === "vended" ? target.accountId : OWNED;
}

function stackName(accountName: string): string {
  const slug = accountName.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return `red-rover-account-${slug}`;
}

function versionFromUrl(url: string): string {
  const match = url.match(/releases\/(\d+\.\d+\.\d+)\//);
  return match?.[1] || "0.1.0";
}
