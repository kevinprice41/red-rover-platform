import fs from "node:fs";
import {
  CloudFormationClient,
  CreateChangeSetCommand,
  CreateStackCommand,
  DeleteStackCommand,
  DescribeChangeSetCommand,
  DescribeStacksCommand,
  ExecuteChangeSetCommand,
  UpdateStackCommand,
  type Stack,
} from "@aws-sdk/client-cloudformation";
import {
  ControlTowerClient,
  GetLandingZoneCommand,
  ListBaselinesCommand,
  ListEnabledBaselinesCommand,
  ListLandingZonesCommand,
} from "@aws-sdk/client-controltower";
import {
  ListAccountsCommand,
  ListParentsCommand,
  ListRootsCommand,
  OrganizationsClient,
  TagResourceCommand,
} from "@aws-sdk/client-organizations";
import {
  DescribeManagedPrefixListsCommand,
  EC2Client,
  EnableEbsEncryptionByDefaultCommand,
  ModifyInstanceMetadataDefaultsCommand,
} from "@aws-sdk/client-ec2";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  PutPublicAccessBlockCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import {
  DescribeProvisionedProductCommand,
  ListLaunchPathsCommand,
  ListProvisioningArtifactsCommand,
  SearchProductsAsAdminCommand,
  SearchProductsCommand,
  ServiceCatalogClient,
} from "@aws-sdk/client-service-catalog";
import { AssumeRoleCommand, GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { fromIni, fromNodeProviderChain } from "@aws-sdk/credential-providers";
import type { AwsCredentialIdentityProvider } from "@aws-sdk/types";
import type { AccountFactory, Caller, ChangeRow, CustomersOu, Landing } from "../shared/model";
import type { AwsOps, Note, Target, VendRequest, VendResult } from "./ports";
import { templatePath, tenantTemplatePath } from "./store";

const OU_TEMPLATE = "control-tower/iac/workload-ou.yaml";
const ACCOUNT_TEMPLATE = "control-tower/iac/workload-account.yaml";
const ROOT_TEMPLATE = "deployment-foundation/iac/environment-root.yaml";
const PROOF_TEMPLATE = "deployment-foundation/iac/environment-proof.yaml";
const FOUNDATION_ROLE_TEMPLATE = "deployment-foundation/iac/execution-role.yaml";
const CATALOG_ROLE_TEMPLATE = "tenant-platform/iac/tenant-platform-execution-role.yaml";

type Credentials = AwsCredentialIdentityProvider | {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
};

export class LiveAws implements AwsOps {
  readonly mode = "live" as const;

  async identity(): Promise<Caller> {
    const sts = new STSClient({ region: homeRegion(), credentials: managementCredentials() });
    const id = await sts.send(new GetCallerIdentityCommand({}));
    if (!id.Account || !id.Arn) throw new Error("GetCallerIdentity returned no account");
    return { account: id.Account, arn: id.Arn };
  }

  async prepareLanding(region: string, note: Note) {
    const credentials = managementCredentials();
    const org = new OrganizationsClient({ region, credentials });
    const roots = await org.send(new ListRootsCommand({}));
    const rootId = roots.Roots?.[0]?.Id;
    if (!rootId) throw new Error("No organization root. Finish the landing-zone runbook first.");
    note(`organizations:ListRoots ${rootId}`);

    const tower = new ControlTowerClient({ region, credentials });
    const baselines = await tower.send(new ListBaselinesCommand({}));
    const controlTower = baselines.baselines?.find((item) => item.name === "AWSControlTowerBaseline");
    const identityCenter = baselines.baselines?.find((item) => item.name === "IdentityCenterBaseline");
    if (!controlTower?.arn || !identityCenter?.arn) {
      throw new Error("Control Tower did not list AWSControlTowerBaseline and IdentityCenterBaseline.");
    }
    note(`controltower:ListBaselines ${controlTower.arn}`);

    const enabled = await listEnabled(tower);
    note(`controltower:ListEnabledBaselines ${enabled.length} enabled`);
    const towerEnabled = pickEnabled(enabled, controlTower.arn);
    const identityEnabled = pickEnabled(enabled, identityCenter.arn);
    if (!towerEnabled?.baselineVersion) {
      throw new Error("AWSControlTowerBaseline is not enabled on this landing zone.");
    }
    if (!identityEnabled?.arn) {
      throw new Error("Identity Center baseline is not enabled. Finish the Identity Center administrator runbook.");
    }

    const zones = await tower.send(new ListLandingZonesCommand({}));
    const landingZoneArn = zones.landingZones?.[0]?.arn;
    if (!landingZoneArn) throw new Error("No Control Tower landing zone in this Region.");
    await tower.send(new GetLandingZoneCommand({ landingZoneIdentifier: landingZoneArn }));
    note(`controltower:GetLandingZone ${landingZoneArn}`);

    const stack = await deployStack({
      region,
      credentials,
      stackName: "red-rover-ou-customers",
      templateBody: readTemplate(OU_TEMPLATE),
      parameters: [
        { ParameterKey: "RootId", ParameterValue: rootId },
        { ParameterKey: "Name", ParameterValue: "Customers" },
        { ParameterKey: "BaselineArn", ParameterValue: controlTower.arn },
        { ParameterKey: "BaselineVersion", ParameterValue: towerEnabled.baselineVersion },
        { ParameterKey: "IdentityCenterEnabledBaselineArn", ParameterValue: identityEnabled.arn },
      ],
      note,
    });
    const customersOu: CustomersOu = {
      stackName: "red-rover-ou-customers",
      organizationalUnitId: output(stack, "OrganizationalUnitId"),
      accountFactoryTarget: output(stack, "AccountFactoryTarget"),
      registeredAt: new Date().toISOString(),
    };

    const accountFactory = await resolveFactory(region, credentials, note);
    const landing: Landing = {
      region,
      rootId,
      baselineArn: controlTower.arn,
      baselineVersion: towerEnabled.baselineVersion,
      identityCenterEnabledBaselineArn: identityEnabled.arn,
      landingZoneArn,
      resolvedAt: new Date().toISOString(),
    };
    return { landing, customersOu, accountFactory };
  }

  async vendAccount(input: VendRequest, note: Note): Promise<VendResult> {
    const credentials = managementCredentials();
    const name = accountStackName(input.accountName);
    await deployStack({
      region: input.region,
      credentials,
      stackName: name,
      templateBody: readTemplate(ACCOUNT_TEMPLATE),
      parameters: [
        { ParameterKey: "ProductId", ParameterValue: input.productId },
        { ParameterKey: "ProvisioningArtifactId", ParameterValue: input.provisioningArtifactId },
        { ParameterKey: "PathId", ParameterValue: input.pathId },
        { ParameterKey: "ManagedOrganizationalUnit", ParameterValue: input.managedOu },
        { ParameterKey: "AccountName", ParameterValue: input.accountName },
        { ParameterKey: "AccountEmail", ParameterValue: input.accountEmail },
        { ParameterKey: "SSOUserEmail", ParameterValue: input.ssoUserEmail },
        { ParameterKey: "SSOUserFirstName", ParameterValue: input.ssoUserFirstName },
        { ParameterKey: "SSOUserLastName", ParameterValue: input.ssoUserLastName },
      ],
      note,
    });

    const catalog = new ServiceCatalogClient({ region: input.region, credentials });
    let productStatus = "";
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const described = await catalog.send(new DescribeProvisionedProductCommand({ Name: name }));
      productStatus = described.ProvisionedProductDetail?.Status || "";
      note(`servicecatalog:DescribeProvisionedProduct ${productStatus || "pending"}`);
      if (productStatus === "AVAILABLE") break;
      if (productStatus === "ERROR" || productStatus === "TAINTED") {
        throw new Error(`Provisioned product ${name} is ${productStatus}`);
      }
      await sleep(10_000);
    }
    if (productStatus !== "AVAILABLE") {
      throw new Error(`Provisioned product ${name} did not become AVAILABLE`);
    }

    const org = new OrganizationsClient({ region: input.region, credentials });
    const accountId = await findAccount(org, input.accountEmail);
    note(`organizations:ListAccounts ${accountId}`);
    const parents = await org.send(new ListParentsCommand({ ChildId: accountId }));
    const parentOuId = parents.Parents?.[0]?.Id || "";
    note(`organizations:ListParents ${parentOuId}`);
    if (parentOuId !== input.expectedOuId) {
      throw new Error(`Account ${accountId} parent is ${parentOuId}, not Customers (${input.expectedOuId})`);
    }
    return { accountId, parentOuId, provisionedProductStatus: productStatus, stackName: name };
  }

  async tagAccount(
    input: { accountId: string; clientId: string; environmentId: string; solutions: string },
    note: Note,
  ): Promise<void> {
    const org = new OrganizationsClient({ region: homeRegion(), credentials: managementCredentials() });
    await org.send(
      new TagResourceCommand({
        ResourceId: input.accountId,
        Tags: [
          { Key: "red-rover:clientId", Value: input.clientId },
          { Key: "red-rover:environmentId", Value: input.environmentId },
          { Key: "red-rover:solutions", Value: input.solutions },
        ],
      }),
    );
    note(`organizations:TagResource ${input.accountId}`);
  }

  async deployCatalogRole(accountId: string, region: string, note: Note): Promise<string> {
    const credentials = await credentialsFor({ kind: "vended", accountId }, region, note);
    const stack = await deployStack({
      region,
      credentials,
      stackName: "red-rover-tenant-platform-execution",
      templateBody: readTemplate(CATALOG_ROLE_TEMPLATE),
      parameters: [],
      capabilities: ["CAPABILITY_NAMED_IAM"],
      note,
    });
    return output(stack, "ExecutionRoleArn");
  }

  async publishRelease(input: { bucket: string; version: string; region: string }, note: Note) {
    const prefix = `releases/${input.version}`;
    const s3 = new S3Client({ region: input.region, credentials: managementCredentials() });
    const rootBody = readTemplate(ROOT_TEMPLATE);
    const proof = proofBody(input.version);
    await s3.send(
      new PutObjectCommand({
        Bucket: input.bucket,
        Key: `${prefix}/environment-root.yaml`,
        Body: rootBody,
        ContentType: "text/yaml",
      }),
    );
    note(`s3:PutObject s3://${input.bucket}/${prefix}/environment-root.yaml`);
    await s3.send(
      new PutObjectCommand({
        Bucket: input.bucket,
        Key: `${prefix}/environment-proof.yaml`,
        Body: proof,
        ContentType: "text/yaml",
      }),
    );
    note(`s3:PutObject s3://${input.bucket}/${prefix}/environment-proof.yaml marker ${input.version}`);
    const base = `https://s3.${input.region}.amazonaws.com/${input.bucket}/${prefix}`;
    return {
      prefix,
      rootTemplateUrl: `${base}/environment-root.yaml`,
      proofTemplateUrl: `${base}/environment-proof.yaml`,
    };
  }

  async readOwnedAccount(profile: string, region: string, note: Note): Promise<string> {
    note(`sts:GetCallerIdentity profile ${profile}`);
    const sts = new STSClient({ region, credentials: fromIni({ profile }) });
    const id = await sts.send(new GetCallerIdentityCommand({}));
    if (!id.Account) throw new Error(`Profile ${profile} did not return an account`);
    return id.Account;
  }

  async deployFoundationRole(target: Target, region: string, note: Note): Promise<string> {
    const credentials = await credentialsFor(target, region, note);
    const stack = await deployStack({
      region,
      credentials,
      stackName: "red-rover-foundation-execution-role",
      templateBody: readTemplate(FOUNDATION_ROLE_TEMPLATE),
      parameters: [],
      capabilities: ["CAPABILITY_NAMED_IAM"],
      note,
    });
    return output(stack, "ExecutionRoleArn");
  }

  async openChangeSet(
    input: {
      target: Target;
      region: string;
      roleArn: string;
      rootTemplateUrl: string;
      proofTemplateUrl: string;
      changeSetType: "CREATE" | "UPDATE";
    },
    note: Note,
  ) {
    const credentials = await credentialsFor(input.target, input.region, note);
    const client = new CloudFormationClient({ region: input.region, credentials });
    const name = `${input.changeSetType === "CREATE" ? "install" : "upgrade"}-${Date.now()}`;
    note(`cloudformation:CreateChangeSet ${name} ${input.changeSetType}`);
    await client.send(
      new CreateChangeSetCommand({
        StackName: "red-rover-foundation",
        ChangeSetName: name,
        ChangeSetType: input.changeSetType,
        TemplateURL: input.rootTemplateUrl,
        Parameters: [{ ParameterKey: "ReleaseTemplateUrl", ParameterValue: input.proofTemplateUrl }],
        RoleARN: input.roleArn,
        IncludeNestedStacks: true,
      }),
    );
    const ready = await waitForChangeSet(client, name, note);
    const changes = await collectChanges(client, name);
    return { name, status: ready, changes };
  }

  async executeChangeSet(input: { target: Target; region: string; changeSetName: string }, note: Note) {
    const credentials = await credentialsFor(input.target, input.region, note);
    const client = new CloudFormationClient({ region: input.region, credentials });
    note(`cloudformation:ExecuteChangeSet ${input.changeSetName}`);
    await client.send(
      new ExecuteChangeSetCommand({
        StackName: "red-rover-foundation",
        ChangeSetName: input.changeSetName,
      }),
    );
    const stack = await waitForStack(client, "red-rover-foundation", note, false);
    if (!stack?.StackId || !stack.StackStatus) throw new Error("Foundation stack has no id");
    return { stackId: stack.StackId, release: output(stack, "Release"), status: stack.StackStatus };
  }

  async deleteProof(target: Target, region: string, note: Note): Promise<void> {
    const credentials = await credentialsFor(target, region, note);
    const client = new CloudFormationClient({ region, credentials });
    note("cloudformation:DeleteStack red-rover-foundation");
    await client.send(new DeleteStackCommand({ StackName: "red-rover-foundation" }));
    await waitForStack(client, "red-rover-foundation", note, true);
  }

  async prepareNetworkInputs(
    input: { accountId: string; region: string; clientId: string; environmentId: string },
    note: Note,
  ) {
    const credentials = await credentialsFor({ kind: "vended", accountId: input.accountId }, input.region, note);
    const ec2 = new EC2Client({ region: input.region, credentials });
    note(`ec2:DescribeManagedPrefixLists com.amazonaws.${input.region}.s3`);
    const lists = await ec2.send(
      new DescribeManagedPrefixListsCommand({
        Filters: [{ Name: "prefix-list-name", Values: [`com.amazonaws.${input.region}.s3`] }],
      }),
    );
    const s3PrefixListId = lists.PrefixLists?.[0]?.PrefixListId;
    if (!s3PrefixListId) throw new Error(`No S3 prefix list in ${input.region}`);
    const bucket = `red-rover-flow-logs-${input.clientId}-${input.environmentId}-${input.accountId}`;
    const s3 = new S3Client({ region: input.region, credentials });
    let exists = true;
    try {
      await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      exists = false;
    }
    if (!exists) {
      note(`s3:CreateBucket ${bucket}`);
      await s3.send(
        new CreateBucketCommand({
          Bucket: bucket,
          ...(input.region === "us-east-1"
            ? {}
            : { CreateBucketConfiguration: { LocationConstraint: input.region as NonNullable<CreateBucketCommand["input"]["CreateBucketConfiguration"]>["LocationConstraint"] } }),
        }),
      );
      await s3.send(
        new PutPublicAccessBlockCommand({
          Bucket: bucket,
          PublicAccessBlockConfiguration: {
            BlockPublicAcls: true,
            IgnorePublicAcls: true,
            BlockPublicPolicy: true,
            RestrictPublicBuckets: true,
          },
        }),
      );
    }
    const policy = {
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "AWSLogDeliveryWrite",
          Effect: "Allow",
          Principal: { Service: "delivery.logs.amazonaws.com" },
          Action: "s3:PutObject",
          Resource: `arn:aws:s3:::${bucket}/*`,
          Condition: {
            StringEquals: {
              "aws:SourceAccount": input.accountId,
              "s3:x-amz-acl": "bucket-owner-full-control",
            },
          },
        },
        {
          Sid: "AWSLogDeliveryAclCheck",
          Effect: "Allow",
          Principal: { Service: "delivery.logs.amazonaws.com" },
          Action: "s3:GetBucketAcl",
          Resource: `arn:aws:s3:::${bucket}`,
          Condition: { StringEquals: { "aws:SourceAccount": input.accountId } },
        },
      ],
    };
    note(`s3:PutBucketPolicy ${bucket}`);
    await s3.send(new PutBucketPolicyCommand({ Bucket: bucket, Policy: JSON.stringify(policy) }));
    return { s3PrefixListId, flowLogBucketArn: `arn:aws:s3:::${bucket}` };
  }

  async publishTenantTemplates(input: { bucket: string; prefix: string; region: string }, note: Note) {
    const s3 = new S3Client({ region: input.region, credentials: managementCredentials() });
    const files = {
      networkTemplateUrl: "network.yaml",
      cryptoTemplateUrl: "crypto.yaml",
      documentStoreTemplateUrl: "document-store.yaml",
      accountBaselineTemplateUrl: "account-baseline.yaml",
      tenantRootTemplateUrl: "tenant-root.yaml",
      wafTemplateUrl: "edge-waf.yaml",
    } as const;
    const urls = {
      networkTemplateUrl: "",
      cryptoTemplateUrl: "",
      documentStoreTemplateUrl: "",
      accountBaselineTemplateUrl: "",
      tenantRootTemplateUrl: "",
      wafTemplateUrl: "",
    };
    const base = `https://s3.${input.region}.amazonaws.com/${input.bucket}/${input.prefix}`;
    for (const [key, file] of Object.entries(files)) {
      const body = readTenantTemplate(file);
      await s3.send(
        new PutObjectCommand({
          Bucket: input.bucket,
          Key: `${input.prefix}/${file}`,
          Body: body,
          ContentType: "text/yaml",
        }),
      );
      note(`s3:PutObject s3://${input.bucket}/${input.prefix}/${file}`);
      urls[key as keyof typeof urls] = `${base}/${file}`;
    }
    return urls;
  }

  async openNetworkChangeSet(
    input: {
      accountId: string;
      region: string;
      roleArn: string;
      changeSetType: "CREATE" | "UPDATE";
      templateUrl: string;
      parameters: { key: string; value: string }[];
    },
    note: Note,
  ) {
    const credentials = await credentialsFor({ kind: "vended", accountId: input.accountId }, input.region, note);
    const client = new CloudFormationClient({ region: input.region, credentials });
    const name = `install-tenant-platform-${Date.now()}`;
    note(`cloudformation:CreateChangeSet ${name} ${input.changeSetType}`);
    await client.send(
      new CreateChangeSetCommand({
        StackName: "red-rover-tenant-platform",
        ChangeSetName: name,
        ChangeSetType: input.changeSetType,
        TemplateURL: input.templateUrl,
        Parameters: input.parameters.map((item) => ({ ParameterKey: item.key, ParameterValue: item.value })),
        Capabilities: ["CAPABILITY_NAMED_IAM"],
        RoleARN: input.roleArn,
        IncludeNestedStacks: true,
      }),
    );
    const ready = await waitForChangeSet(client, name, note, "red-rover-tenant-platform");
    const changes = await collectChanges(client, name, "red-rover-tenant-platform");
    return { name, status: ready, changes };
  }

  async executeNetworkChangeSet(input: { accountId: string; region: string; changeSetName: string }, note: Note) {
    const credentials = await credentialsFor({ kind: "vended", accountId: input.accountId }, input.region, note);
    const client = new CloudFormationClient({ region: input.region, credentials });
    note(`cloudformation:ExecuteChangeSet ${input.changeSetName}`);
    await client.send(
      new ExecuteChangeSetCommand({
        StackName: "red-rover-tenant-platform",
        ChangeSetName: input.changeSetName,
      }),
    );
    const stack = await waitForStack(client, "red-rover-tenant-platform", note, false);
    if (!stack?.StackId || !stack.StackStatus) throw new Error("Tenant platform stack has no id");
    const ec2 = new EC2Client({ region: input.region, credentials });
    note("ec2:EnableEbsEncryptionByDefault");
    await ec2.send(new EnableEbsEncryptionByDefaultCommand({}));
    note("ec2:ModifyInstanceMetadataDefaults HttpTokens=required");
    await ec2.send(
      new ModifyInstanceMetadataDefaultsCommand({
        HttpTokens: "required",
        HttpPutResponseHopLimit: 1,
        HttpEndpoint: "enabled",
      }),
    );
    const second = stack.Outputs?.find((item) => item.OutputKey === "SecondVpcId")?.OutputValue || null;
    return {
      stackId: stack.StackId,
      vpcId: output(stack, "VpcId"),
      secondVpcId: second && second !== "" ? second : null,
      status: stack.StackStatus,
    };
  }
}

function homeRegion(): string {
  return process.env.AWS_REGION || process.env.ADMIN_HOME_REGION || "us-east-1";
}

function managementCredentials() {
  return fromNodeProviderChain();
}

function readTemplate(rel: string): string {
  const file = templatePath(rel);
  if (!fs.existsSync(file)) throw new Error(`Template not found: ${file}`);
  return fs.readFileSync(file, "utf8");
}

function readTenantTemplate(file: string): string {
  const found = tenantTemplatePath(file);
  if (!fs.existsSync(found)) throw new Error(`Template not found: ${found}`);
  return fs.readFileSync(found, "utf8");
}

function proofBody(version: string): string {
  const raw = readTemplate(PROOF_TEMPLATE);
  if (version === "0.1.0") return raw;
  if (!raw.includes("Value: '0.1.0'")) {
    throw new Error("environment-proof.yaml has no 0.1.0 marker to republish");
  }
  return raw.replace("Value: '0.1.0'", `Value: '${version}'`);
}

function accountStackName(accountName: string): string {
  return `red-rover-account-${accountName.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
}

async function credentialsFor(target: Target, region: string, note: Note): Promise<Credentials> {
  if (target.kind === "owned") {
    note(`using profile ${target.profile}`);
    return fromIni({ profile: target.profile });
  }
  const roleArn = `arn:aws:iam::${target.accountId}:role/AWSControlTowerExecution`;
  note(`sts:AssumeRole ${roleArn}`);
  const sts = new STSClient({ region, credentials: managementCredentials() });
  const assumed = await sts.send(
    new AssumeRoleCommand({
      RoleArn: roleArn,
      RoleSessionName: "red-rover-admin",
      DurationSeconds: 3600,
    }),
  );
  const creds = assumed.Credentials;
  if (!creds?.AccessKeyId || !creds.SecretAccessKey || !creds.SessionToken) {
    throw new Error(`Could not assume ${roleArn}`);
  }
  return {
    accessKeyId: creds.AccessKeyId,
    secretAccessKey: creds.SecretAccessKey,
    sessionToken: creds.SessionToken,
  };
}

async function listEnabled(tower: ControlTowerClient) {
  const enabled = [];
  let nextToken: string | undefined;
  do {
    const page = await tower.send(new ListEnabledBaselinesCommand({ nextToken }));
    enabled.push(...(page.enabledBaselines || []));
    nextToken = page.nextToken;
  } while (nextToken);
  return enabled;
}

function pickEnabled(
  enabled: { arn?: string; baselineIdentifier?: string; baselineVersion?: string; statusSummary?: { status?: string } }[],
  baselineArn: string,
) {
  return (
    enabled.find((item) => item.baselineIdentifier === baselineArn && item.statusSummary?.status === "SUCCEEDED") ||
    enabled.find((item) => item.baselineIdentifier === baselineArn)
  );
}

async function resolveFactory(
  region: string,
  credentials: Credentials,
  note: Note,
): Promise<AccountFactory> {
  const catalog = new ServiceCatalogClient({ region, credentials });
  note("servicecatalog:SearchProducts");
  const searched = await catalog.send(
    new SearchProductsCommand({ Filters: { FullTextSearch: ["Control Tower Account Factory"] } }),
  );
  let productId = searched.ProductViewSummaries?.find((item) => item.Name === "AWS Control Tower Account Factory")
    ?.ProductId;
  if (!productId) {
    note("servicecatalog:SearchProductsAsAdmin");
    const admin = await catalog.send(new SearchProductsAsAdminCommand({}));
    const details = admin.ProductViewDetails || [];
    productId =
      details.find((item) => item.ProductViewSummary?.Name === "AWS Control Tower Account Factory")?.ProductViewSummary
        ?.ProductId || details[0]?.ProductViewSummary?.ProductId;
  }
  if (!productId) throw new Error("Account Factory product was not found in Service Catalog.");

  const artifacts = await catalog.send(new ListProvisioningArtifactsCommand({ ProductId: productId }));
  note("servicecatalog:ListProvisioningArtifacts");
  const artifact =
    artifacts.ProvisioningArtifactDetails?.find((item) => item.Active) || artifacts.ProvisioningArtifactDetails?.[0];
  if (!artifact?.Id) throw new Error("Account Factory has no provisioning artifact.");

  const paths = await catalog.send(new ListLaunchPathsCommand({ ProductId: productId }));
  note("servicecatalog:ListLaunchPaths");
  const pathId = paths.LaunchPathSummaries?.[0]?.Id;
  if (!pathId) throw new Error("Account Factory has no launch path.");

  return {
    productId,
    provisioningArtifactId: artifact.Id,
    pathId,
    resolvedAt: new Date().toISOString(),
  };
}

async function findAccount(org: OrganizationsClient, email: string): Promise<string> {
  let nextToken: string | undefined;
  do {
    const page = await org.send(new ListAccountsCommand({ NextToken: nextToken }));
    const found = page.Accounts?.find((item) => item.Email?.toLowerCase() === email.toLowerCase());
    if (found?.Id) return found.Id;
    nextToken = page.NextToken;
  } while (nextToken);
  throw new Error(`No organization account uses ${email}`);
}

async function deployStack(input: {
  region: string;
  credentials: Credentials;
  stackName: string;
  templateBody: string;
  parameters: { ParameterKey: string; ParameterValue: string }[];
  capabilities?: ("CAPABILITY_NAMED_IAM" | "CAPABILITY_IAM")[];
  note: Note;
}): Promise<Stack> {
  const client = new CloudFormationClient({ region: input.region, credentials: input.credentials });
  let exists = false;
  try {
    await client.send(new DescribeStacksCommand({ StackName: input.stackName }));
    exists = true;
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  if (!exists) {
    input.note(`cloudformation:CreateStack ${input.stackName}`);
    await client.send(
      new CreateStackCommand({
        StackName: input.stackName,
        TemplateBody: input.templateBody,
        Parameters: input.parameters,
        Capabilities: input.capabilities,
      }),
    );
  } else {
    input.note(`cloudformation:UpdateStack ${input.stackName}`);
    try {
      await client.send(
        new UpdateStackCommand({
          StackName: input.stackName,
          TemplateBody: input.templateBody,
          Parameters: input.parameters,
          Capabilities: input.capabilities,
        }),
      );
    } catch (error) {
      if (!isNoUpdate(error)) throw error;
      input.note(`cloudformation: ${input.stackName} already matches the template`);
    }
  }
  const stack = await waitForStack(client, input.stackName, input.note, false);
  if (!stack) throw new Error(`${input.stackName} disappeared`);
  return stack;
}

async function waitForStack(
  client: CloudFormationClient,
  stackName: string,
  note: Note,
  wantDeleted: boolean,
): Promise<Stack | null> {
  const deadline = Date.now() + 45 * 60 * 1000;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const described = await client.send(new DescribeStacksCommand({ StackName: stackName }));
      const stack = described.Stacks?.[0];
      const status = stack?.StackStatus || "";
      if (status && status !== last) {
        note(`cloudformation: ${stackName} ${status}`);
        last = status;
      }
      if (wantDeleted && status === "DELETE_COMPLETE") return null;
      if (!wantDeleted && (status === "CREATE_COMPLETE" || status === "UPDATE_COMPLETE")) return stack || null;
      if (status.includes("FAILED") || status.includes("ROLLBACK")) {
        throw new Error(`${stackName} ${status}`);
      }
    } catch (error) {
      if (isMissing(error)) {
        if (wantDeleted) return null;
      } else {
        throw error;
      }
    }
    await sleep(5000);
  }
  throw new Error(`Timed out waiting for ${stackName}`);
}

async function waitForChangeSet(
  client: CloudFormationClient,
  name: string,
  note: Note,
  stackName = "red-rover-foundation",
): Promise<string> {
  const deadline = Date.now() + 15 * 60 * 1000;
  let last = "";
  while (Date.now() < deadline) {
    const described = await client.send(
      new DescribeChangeSetCommand({ StackName: stackName, ChangeSetName: name }),
    );
    const status = described.Status || "";
    if (status !== last) {
      note(`cloudformation:DescribeChangeSet ${name} ${status}`);
      last = status;
    }
    if (status === "CREATE_COMPLETE") return status;
    if (status === "FAILED") {
      throw new Error(described.StatusReason || `Change set ${name} failed`);
    }
    await sleep(3000);
  }
  throw new Error(`Timed out waiting for change set ${name}`);
}

async function collectChanges(client: CloudFormationClient, name: string, stackName = "red-rover-foundation"): Promise<ChangeRow[]> {
  const changes: ChangeRow[] = [];
  let nextToken: string | undefined;
  do {
    const page = await client.send(
      new DescribeChangeSetCommand({
        StackName: stackName,
        ChangeSetName: name,
        NextToken: nextToken,
      }),
    );
    for (const change of page.Changes || []) {
      const resource = change.ResourceChange;
      if (!resource) continue;
      changes.push({
        action: resource.Action || "Modify",
        logicalId: resource.LogicalResourceId || "",
        resourceType: resource.ResourceType || "",
      });
    }
    nextToken = page.NextToken;
  } while (nextToken);
  return changes;
}

function output(stack: Stack, key: string): string {
  const value = stack.Outputs?.find((item) => item.OutputKey === key)?.OutputValue;
  if (!value) throw new Error(`Stack ${stack.StackName} is missing output ${key}`);
  return value;
}

function isMissing(error: unknown): boolean {
  return awsMessage(error).includes("does not exist");
}

function isNoUpdate(error: unknown): boolean {
  return awsMessage(error).includes("No updates are to be performed");
}

function awsMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
