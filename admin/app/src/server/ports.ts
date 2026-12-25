import type {
  AccountFactory,
  Caller,
  ChangeRow,
  CustomersOu,
  Landing,
  Mode,
} from "../shared/model";

export type Note = (message: string) => void;

export type VendRequest = {
  region: string;
  productId: string;
  provisioningArtifactId: string;
  pathId: string;
  managedOu: string;
  accountName: string;
  accountEmail: string;
  ssoUserEmail: string;
  ssoUserFirstName: string;
  ssoUserLastName: string;
  expectedOuId: string;
};

export type VendResult = {
  accountId: string;
  parentOuId: string;
  provisionedProductStatus: string;
  stackName: string;
};

export type Target =
  | { kind: "vended"; accountId: string }
  | { kind: "owned"; profile: string };

export interface AwsOps {
  readonly mode: Mode;
  identity(): Promise<Caller>;
  prepareLanding(region: string, note: Note): Promise<{
    landing: Landing;
    customersOu: CustomersOu;
    accountFactory: AccountFactory;
  }>;
  vendAccount(input: VendRequest, note: Note): Promise<VendResult>;
  tagAccount(
    input: { accountId: string; clientId: string; environmentId: string; solutions: string },
    note: Note,
  ): Promise<void>;
  deployCatalogRole(accountId: string, region: string, note: Note): Promise<string>;
  publishRelease(
    input: { bucket: string; version: string; region: string },
    note: Note,
  ): Promise<{ rootTemplateUrl: string; proofTemplateUrl: string; prefix: string }>;
  readOwnedAccount(profile: string, region: string, note: Note): Promise<string>;
  deployFoundationRole(target: Target, region: string, note: Note): Promise<string>;
  openChangeSet(
    input: {
      target: Target;
      region: string;
      roleArn: string;
      rootTemplateUrl: string;
      proofTemplateUrl: string;
      changeSetType: "CREATE" | "UPDATE";
    },
    note: Note,
  ): Promise<{ name: string; status: string; changes: ChangeRow[] }>;
  executeChangeSet(
    input: { target: Target; region: string; changeSetName: string },
    note: Note,
  ): Promise<{ stackId: string; release: string; status: string }>;
  deleteProof(target: Target, region: string, note: Note): Promise<void>;
  prepareNetworkInputs(
    input: { accountId: string; region: string; clientId: string; environmentId: string },
    note: Note,
  ): Promise<{ s3PrefixListId: string; flowLogBucketArn: string }>;
  publishTenantTemplates(
    input: { bucket: string; prefix: string; region: string },
    note: Note,
  ): Promise<{
    networkTemplateUrl: string;
    cryptoTemplateUrl: string;
    documentStoreTemplateUrl: string;
    accountBaselineTemplateUrl: string;
    tenantRootTemplateUrl: string;
    wafTemplateUrl: string;
  }>;
  openNetworkChangeSet(
    input: {
      accountId: string;
      region: string;
      roleArn: string;
      changeSetType: "CREATE" | "UPDATE";
      templateUrl: string;
      parameters: { key: string; value: string }[];
    },
    note: Note,
  ): Promise<{ name: string; status: string; changes: ChangeRow[] }>;
  executeNetworkChangeSet(
    input: { accountId: string; region: string; changeSetName: string },
    note: Note,
  ): Promise<{ stackId: string; vpcId: string; secondVpcId: string | null; status: string }>;
}
