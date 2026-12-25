# Admin console architecture

Bounded context: `provisioning`. It records customer environments, foundation-proof installs, and Phase A network installs. It does not install EKS, DNS, certificates, or WAF, and it does not decide product facts.

The console sits on the platform described in [architecture](../architecture.md). Operator steps are [admin/README.md](README.md).

The platform runbooks remain the procedure. This console calls the same AWS APIs, in the same order, against the same CloudFormation templates.

![Deployed administration console](../visuals/admin-deploy.svg)

## Placement

```mermaid
flowchart LR
  Operator[Administrator]
  Shell[React page host]
  BFF[Hono BFF]
  Domain[provisioning domain]
  AWS[AWS APIs]
  Templates[Runbook templates]

  Operator --> Shell
  Shell --> BFF
  BFF --> Domain
  Domain --> AWS
  Domain --> Templates
```

| Layer | This slice | Later, on the cluster |
| --- | --- | --- |
| Page host | React components registered by name and version | `@red-rover/renderer` and the shared catalog |
| BFF | `GET /api/experiences/provisioning/...` returns an experience document. `POST /api/experiences/provisioning/actions` maps a component action to one domain command | Token exchange for audience `provisioning` |
| Domain | TypeScript module. One JSON record file per mode. Commands validate, update the record, then call AWS | Axum service, DuckDB writer, Cedar, transactional outbox |
| Identity | The server process credential chain. Rehearsal uses no credentials | Keycloak, administrator group, Cedar action per command |
| Templates | Read from `modules/`. `ADMIN_TEMPLATE_ROOT` can point at a deployed bundle. The console does not copy or edit the YAML | Published release objects in S3, as the foundation and tenant-platform runbooks already specify |

The browser holds no AWS keys. Live calls run in the domain process.

## Scripts versus backend code

A deployed console keeps calling AWS from backend code. The bash scripts remain the written CLI procedure for operators and for a customer-owned install.

```mermaid
flowchart TB
  Runbook["Runbook procedure"]
  Scripts["CLI scripts"]
  Domain["Console domain"]
  AWS["AWS APIs"]

  Runbook --> Scripts
  Runbook --> Domain
  Scripts --> AWS
  Domain --> AWS
```

The domain does not invoke `bash`. It reads the same YAML the scripts publish, then creates the same change sets.

## Experiences

| experienceId | Route | Runbook |
| --- | --- | --- |
| `provisioning.customer-environment` | `/` | Customer environment |
| `provisioning.foundation-proof` | `/proof` | Foundation proof |
| `provisioning.network` | `/network` | Tenant platform Phase A |

Catalog id: `https://catalog.redrover.example/platform/v1`. Component versions in this slice are `1.0.0`. Props are values. The document does not contain binding expressions.

## Customer environment

Org-level work runs once. Account work repeats for every later environment.

![Organization topology](../visuals/organization.svg)

| Command | Runbook step | AWS |
| --- | --- | --- |
| `prepareLanding` | Resolve baselines, register Customers, resolve Account Factory | Organizations `ListRoots`; Control Tower baseline and landing-zone reads; CloudFormation deploy of `workload-ou.yaml`; Service Catalog product, artifact, and launch path |
| `vendEnvironment` | Vend, verify, tag | CloudFormation deploy of `workload-account.yaml`; Service Catalog `DescribeProvisionedProduct`; Organizations `ListAccounts`, `ListParents`, `TagResource` |
| `acknowledgeOperators` | Assign operators | No API. The administrator assigns `RedRoverAdministrator` in Identity Center, then records that the assignment exists. The assignment does not carry to the next account |
| `deployCatalogRole` | Catalog execution role | Assume `AWSControlTowerExecution` in the new account. CloudFormation deploy of `tenant-platform-execution-role.yaml` |

`deployCatalogRole` deploys `RedRoverTenantPlatformExecution`. That role is the handoff execution role. It is not `RedRoverFoundationExecution`.

Tags written on the account:

| Tag | Meaning |
| --- | --- |
| `red-rover:clientId` | Client, for example `acme` |
| `red-rover:environmentId` | Environment name, for example `primary`. Not a stage |
| `red-rover:solutions` | Comma-separated `network`, `edge`, `eks`, or empty |

Recovery on the handoff is `az`. This console does not install a failover Region.

## Foundation proof

Same published template URLs. Two accounts. The customer-owned account has no trust to a Red Rover principal.

![Release and change set](../visuals/release-and-console.svg)

| Command | Runbook step | AWS |
| --- | --- | --- |
| `publishRelease` | Publish | `s3:PutObject` of `environment-root.yaml` and `environment-proof.yaml` |
| `deployFoundationRole` | Execution role in that account | CloudFormation deploy of `execution-role.yaml` with `CAPABILITY_NAMED_IAM` |
| `openChangeSet` | Install or upgrade, before execute | `CreateChangeSet` and `DescribeChangeSet` on `red-rover-foundation` |
| `executeChangeSet` | After the administrator reviews the change set | `ExecuteChangeSet`, then read stack id and `Release` |
| `deleteProof` | Tear down | `DeleteStack` on `red-rover-foundation` only |

Publishing `0.2.0` rewrites the marker on the uploaded proof object. The template file in the runbook stays `0.1.0`.

The execution-role template does not grant `s3:GetObject`. The runbook tells the operator to grant read on the release prefix before install. The console requires that confirmation and does not change the bucket policy itself.

Deletion removes the proof stack and the SSM marker. It does not remove the account from Customers, and it does not touch the landing zone.

## Network

Phase A is one root stack, `red-rover-tenant-platform`. The stepper is about the network. Crypto, the document stores, and the account baseline install with it, because the document store is bound to the VPC S3 gateway and the baseline is bound to the VPC id.

![Standard VPC layout](../visuals/vpc-standard.svg)

| Command | Runbook step | AWS |
| --- | --- | --- |
| `saveNetworkPlan` | Collect external gateway, ports, NAT, VPN, WAF, internal network, connectivity, Bedrock, release location | No API |
| `prepareNetwork` | Resolve the S3 prefix list and the flow-log bucket | Assume `AWSControlTowerExecution`. `DescribeManagedPrefixLists`. Create the flow-log bucket when none exists |
| `publishNetworkTemplates` | Publish nested templates | `s3:PutObject` of the Phase A files, including `edge-waf.yaml` |
| `confirmNetworkRead` | Grant read on the release prefix | No API. The operator confirms. The console does not change the bucket policy |
| `openNetworkChangeSet` | Install, before execute | `CreateChangeSet` on `red-rover-tenant-platform` with nested stacks and `RoleARN` `RedRoverTenantPlatformExecution` |
| `executeNetworkChangeSet` | After the administrator reviews the change set | `ExecuteChangeSet`, then EBS encryption by default and IMDSv2, then read `VpcId` and `SecondVpcId` |

NAT requires `public-gateway`. Only the application route tables get the default route. Bedrock endpoints can be created when the account has EKS. Saving that choice records `bedrock` on the deployment record. Client id and environment name must match the template pattern, which needs at least three characters.

## Record

| Entity | Id | What it remembers |
| --- | --- | --- |
| Landing | one per mode | Root, baseline ARN and version, Identity Center baseline, landing zone |
| Customers OU | one | OU id and `AccountFactoryTarget` |
| Account Factory | one | Product, provisioning artifact, path |
| Customer environment | `env_<client>_<environment>` | Account id, tags, operator acknowledgement, catalog role ARN |
| Release | `release_<version>` | Bucket, prefix, template URLs |
| Foundation install | one per path | Role ARN, change set, stack history for `0.1.0` and `0.2.0` |
| Network install | `net_<client>_<environment>` | Decisions, prefix list, flow-log bucket, published URLs, change set, VPC id, second VPC id |

A second customer environment does not create another OU.

## Modes

| Mode | AWS | Use |
| --- | --- | --- |
| `rehearsal` | Not called | Review the sequence, the record, and both proof paths |
| `live` | Called with the process credentials | Perform the runbook |

The two modes keep separate record files. A rehearsal account id is never sent to AWS.
