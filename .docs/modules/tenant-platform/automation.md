# Tenant provisioning automation seam

![Install sequence](../../visuals/install-sequence.svg)

This document is the contract a future pipeline (or Control Tower customization) must satisfy. Phase A/B do **not** ship the pipeline—only the parameters, outputs, and sequence so automation can be added without redesigning the stacks.

## Goal

Create a customer environment with one automated (or semi-automated) flow:

1. Vend an account with Account Factory into the Customers OU.
2. Tag the deployment record (`clientId`, `environmentId`, `solutions`) and ensure the catalog CloudFormation execution role exists.
3. Install `account-root` in every customer environment. That root creates the Secrets Manager prefix, the Parameter Store prefix, the tenant CMK, and the read and admin roles. It does not wait for a solution flag.
4. Install `tenant-root` when `solutions` includes `network` or `storage` (networks with `network`; environment and design-assets buckets with `storage`). Pass `TenantKeyArn` from the account store.
5. Install `edge-root` when `solutions` includes `edge` or `identity` (DNS, certificates, WAF, and identity mode `none`, `cognito`, or `broker`).
6. Install `eks-root` when `solutions` includes `eks`. That root also creates the GitHub OIDC provider and the image-publisher role. The EKS network uses `public-gateway` and NAT so Flux can read GitHub.
7. Install the Bedrock endpoint and gateway role when `solutions` includes `bedrock`.
8. Write the Flux handoff outputs into the inventory. The installer does not apply the Git repository.

When `recovery.mode` is not `az`, the failover Region work in the sequence below runs after the active Region roots. Mode `az` skips it. Templates today install the active Region only.

Skip a solution root the record does not name. Always install `account-root`. Inside a root, create VPN, Direct Connect, Network Firewall, and a private CA only when that feature object is present. Customer-owned installs skip steps 1–2 and start at step 3 with an account and role the customer supplies, plus the same record.

## Inventory record (machine-readable)

Store one JSON document per tenant environment (example):

```json
{
  "clientId": "acme",
  "environmentId": "primary",
  "accountId": "123456789012",
  "region": "us-east-1",
  "organizationalUnit": "Customers",
  "solutions": ["network", "storage", "edge", "identity", "eks", "bedrock"],
  "networks": [
    {
      "name": "primary",
      "cidr": "10.64.0.0/16",
      "size": "standard",
      "zones": ["us-east-1a", "us-east-1b"],
      "exposure": "public-gateway",
      "firewall": false,
      "vpn": null,
      "directConnect": null
    }
  ],
  "dns": { "public": true, "hybrid": false },
  "certificates": {
    "hostnames": [
      "app.primary.acme.platform.example",
      "auth.primary.acme.platform.example"
    ],
    "privateCa": false
  },
  "identity": {
    "mode": "cognito",
    "signUp": "admin",
    "domainPrefix": "rr-acme-primary",
    "brokerHostname": "auth.primary.acme.platform.example",
    "upstreamProviders": ["entra"]
  },
  "waf": { "enabled": true, "rateLimit": 2000, "shieldAdvanced": false },
  "bedrock": {
    "network": "primary",
    "deploymentMode": "on-demand",
    "geographicBoundary": null,
    "modelIds": ["anthropic.claude-3-5-sonnet-20241022-v2:0"],
    "guardrailStrength": "HIGH",
    "fips": false
  },
  "security": {
    "baseline": true,
    "dataEventBuckets": ["environment", "design-assets"]
  },
  "recovery": {
    "mode": "az",
    "failoverRegion": null,
    "failoverNetworks": []
  },
  "gitops": {
    "repositoryUrl": "git@github.com:kevinprice41/red-rover-gitops.git",
    "branch": "main",
    "clusterPath": "clusters/acme-primary",
    "environmentPath": "environments/acme-primary"
  },
  "ci": {
    "provider": "github-actions",
    "runner": "github-hosted",
    "githubOwner": "acme",
    "productRepositories": ["acme/storefront"],
    "platformRepository": "kevinprice41/red-rover-gitops",
    "githubEnvironment": "acme-primary"
  },
  "environmentDomain": "primary.acme.platform.example",
  "appHostname": "app.primary.acme.platform.example",
  "zoneA": "us-east-1a",
  "zoneB": "us-east-1b",
  "flowLogBucketArn": "arn:aws:s3:::red-rover-flow-logs-example",
  "s3PrefixListId": "pl-xxxxxxxx",
  "kubernetesVersion": "1.31",
  "solutionNamespace": "solutions",
  "solutionServiceAccounts": ["billing"],
  "executionRoleArn": "arn:aws:iam::123456789012:role/RedRoverTenantPlatformExecution",
  "releasePrefix": "s3://red-rover-releases/tenant-platform/0.2.0/",
  "accountStackName": "red-rover-tenant-account",
  "stackName": "red-rover-tenant-platform",
  "edgeStackName": "red-rover-tenant-edge",
  "eksStackName": "red-rover-tenant-eks",
  "status": "pending"
}
```

`networks[]` is the shape the platform installs. The network template creates the primary VPC, and a second peered VPC when `SecondVpcCidr` is set. Exposure `private` and `public-gateway`, the security groups that connect those networks, Site-to-Site VPN, Direct Connect association, and hybrid Resolver DNS are parameters on that template. WAF for the external path is [iac/edge-waf.yaml](../../../modules/tenant-platform/iac/edge-waf.yaml). `EnableBedrock` on the primary VPC creates the runtime and control-plane endpoints. [iac/bedrock.yaml](../../../modules/tenant-platform/iac/bedrock.yaml) creates the gateway role, application inference profiles, guardrail, and invocation-log destination. Network Firewall and the private CA are specified in [design-environment.md](design-environment.md) and are not templates yet.

`security.baseline` is always true. There is no flag to skip CloudTrail data events, Access Analyzer, GuardDuty, Security Hub, or Inspector. A vended account does not create a second management-event trail. See the account security section of that document.

The configuration store is also always on. There is no `secrets` or `parameters` solution. After `account-root`, append `tenantKeyArn`, `secretsPrefix`, `parametersPrefix`, and the four operator role ARNs.

`recovery.mode` defaults to `az`. `backup-restore` and `warm-standby` require `failoverRegion` and `failoverNetworks`. The shape and the promotion rules are in [disaster recovery](../disaster-recovery/design.md). Current templates install the `az` vault only.

After `network`, append one VPC record per network (`vpcId`, tier subnet IDs, security groups, endpoint IDs).

After `storage`, append `environmentBucketName`, `designAssetsBucketName`, and the role ARNs.

After `edge` and `identity`: `privateHostedZoneId`, `publicHostedZoneId`, `publicNameServers`, `certificateArns`, `webAclArn` when WAF is on, `identityMode`, `identitySecretPrefix`, and for Cognito the user pool id, client id, issuer, and hosted UI URL.

After `eks`: `clusterName`, `clusterArn`, `clusterEndpoint`, `ecrRepositoryUris`, mount and backup buckets, `loadBalancerControllerRoleArn`, `solutionWorkloadRoleArn` when `solutionServiceAccounts` is non-empty, `gitopsAccessEntry`, `gitopsSecretPrefix`, `githubOidcProviderArn`, `imagePublisherRoleArn`. Each name in `solutionServiceAccounts` is a Kubernetes service account in `solutionNamespace`. The pod receives temporary credentials for `workloads/<service-account>/` only. An empty list installs no solution role. `ci.productRepositories` is the trust list on the publisher role.

After `bedrock`: `bedrockRuntimeEndpointId`, `bedrockControlEndpointId`, `bedrockGatewayRoleArn`, one application inference profile ARN per model id, `guardrailArn`, `guardrailVersion`, `deploymentMode`, `invocationLogGroupName`.

Omit the outputs for a solution the record does not list. Together these are the Flux handoff.

## Account Factory → install sequence

```text
1. Resolve Account Factory product / artifact / path IDs (management account, home Region)
2. Create change set from control-tower/iac/workload-account.yaml
   - ManagedOrganizationalUnit = Customers (ou-id), AccountName, AccountEmail, SSO user fields
3. Wait until provisioned product AVAILABLE; resolve member account ID
4. Tag red-rover:clientId, red-rover:environmentId, red-rover:solutions
5. Ensure RedRoverTenantPlatformExecution exists (StackSet on Customers, or the vend step)
6. Publish tenant-platform templates to the regional release bucket under a version prefix
7. Install account-root (Secrets Manager and Parameter Store). This step does not read `solutions`.
8. If solutions includes network or storage: install tenant-root with TenantKeyArn from account-root
9. If solutions includes edge or identity: install edge-root (public DNS and WAF only as the record requests)
10. If solutions includes eks: set the EKS network to public-gateway and EnableNat, then install eks-root on eks.network (default primary)
11. If solutions includes bedrock: set `EnableBedrock` on `tenant-root`, then install `bedrock.yaml` (profiles, guardrail, gateway role) and turn on metadata-only invocation logging
12. If recovery.mode is backup-restore: in the failover Region, create the vault, vault CMK, and secrets CMK; add the backup copy action; turn on secret replicas, parameter copies, and ECR replication
13. If recovery.mode is warm-standby: install the same roots in the failover Region from recovery.failoverNetworks, at standby node size; then turn on bucket replication, secret replicas, parameter copies, and ECR replication. Leave the public alias on the active Region
14. Write the Flux handoff, including recoveryMode and failoverRegion; mark status ready-for-flux
15. Private runner, outside this pipeline, installs Flux and reconciles gitops.repositoryUrl
16. GitHub Actions publishes images to the tenant ECR and opens promotion pull requests. Flux applies the merge
```

`organizationalUnit` is always `Customers`. It does not choose solutions.

Do **not** deploy solution roots through an OU-wide StackSet. A StackSet on Customers is only for the shared execution role. Each environment keeps its own root stack history and change sets so vended and customer-owned paths stay identical.

## Installer IAM

| Principal | Needs |
| --- | --- |
| Management automation (Account Factory) | Service Catalog provision product; Organizations read and tag |
| Release publisher | `s3:PutObject` on the versioned release prefix, and replication of that prefix to the platform failover Region |
| Tenant install identity | `cloudformation:*` on account/tenant/edge/eks root stacks; `iam:PassRole` for `RedRoverTenantPlatformExecution` |
| `RedRoverTenantPlatformExecution` | Permissions for the account store and the features on the record, in each Region the mode installs: Secrets Manager, Parameter Store, network (including VPN, Direct Connect, and Network Firewall when enabled), crypto, both object stores, DNS, ACM, Private CA when enabled, EKS, ECR, GitHub OIDC provider, image-publisher role, Bedrock, backup copy, and the related IAM |
| GitHub Actions image publisher | Assumes `RedRoverGitHubImage-<client>-<environment>` through OIDC. ECR push on the tenant repositories only |

## Idempotency and upgrades

- Re-running vend with the same account email must detect the existing account (Account Factory / Organizations) and not create a duplicate.
- Upgrades publish a **new** release prefix and UPDATE the existing stacks.
- `ClientId` and `EnvironmentId` are immutable for the life of the stacks. `EnvironmentId` is the environment name, not a stage. Changing either requires a new environment (a new account).
- Adding a solution later is an install of that root against the existing account. Removing a solution is deleting that root, not moving the account to another OU.
- Public ALB ingress requires `edge`, `waf.enabled`, and a network with `exposure: public-gateway`. Turning that exposure on is an in-place network update before Ingress smoke tests.
- VPN, Direct Connect, and Network Firewall are absent until their objects are set. Adding one is an update of the network stack, not a new account.
- The Git repository is not cloned or applied by the installer. `status: ready-for-flux` means the AWS handoff is complete.
- After Flux is installed, a product or platform release is a GitHub Actions publish plus a pull request on `red-rover-gitops`. The installer does not apply that release.
- `recovery.mode` may change on the existing account. Moving `az` to a regional mode adds the failover Region; it does not vend another account. Promotion swaps `region` and `recovery.failoverRegion` after the new Region is serving. `ClientId` and `EnvironmentId` still do not change.

## Phase C deliverable (later)

A thin CLI or workflow that reads the inventory JSON, performs the sequence above, skips roots the solution list does not name, and exits non-zero on any failed wait. Until then, operators follow [runbooks/08-install-tenant-platform.md](runbooks/08-install-tenant-platform.md) and [runbooks/09-install-tenant-eks.md](runbooks/09-install-tenant-eks.md) manually using the same parameters and templates.
