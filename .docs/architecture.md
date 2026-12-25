# Platform architecture

Red Rover installs AWS environments that a GitOps repository can take over. This repository creates the organization, vends or prepares the account, and installs the network, security baseline, edge, private EKS cluster, and optional Bedrock path. Flux, charts, and product workloads start after that handoff.

This page is the whole picture. Read the drawings in order. Open a [capability design](design/README.md) for one area, and a [module contract](modules/README.md) for parameters, templates, and runbooks.

## How to read this repository

| If you are… | Start here | Then open |
| --- | --- | --- |
| New to the platform | This page | [Document map](document-map.md), then [walkthrough](operations/walkthrough.md) |
| Designing a customer environment | [Tenant environment](design/tenant-environment.md) | Network, EKS, edge, Bedrock, recovery |
| Installing for the first time | [Walkthrough](operations/walkthrough.md) | The numbered runbook for the current step |
| Operating the console | [Admin architecture](admin/architecture.md) | [Admin README](admin/README.md) |
| Wiring Flux | [GitOps handoff](design/gitops-handoff.md) | Cluster outputs from step 9 |
| Understanding version pins | [Versioning](design/versioning.md) | [Evaluations](design/evaluations.md) |
| Designing cluster evaluations | [Evaluations](design/evaluations.md) | [Versioning](design/versioning.md) |

## Purpose

The platform does four things the same way for every customer environment:

1. Isolate each environment in its own AWS account.
2. Install only the solutions that environment’s deployment record lists.
3. Keep AWS API calls, secrets, and the Kubernetes API on private paths.
4. Hand a complete set of outputs to Flux. CloudFormation does not apply cluster manifests.

The same CloudFormation release installs in a vended account and in an account a customer already owns. The difference is who prepares the account and who holds the execution role.

## Repository boundary

```mermaid
flowchart LR
  subgraph platform [red-rover-platform]
    Docs[".docs"]
    Iac["modules CloudFormation"]
    Admin["admin console"]
  end
  subgraph aws [AWS]
    Org["Organization and Control Tower"]
    Env["Customer environment account"]
  end
  subgraph later [After the handoff]
    GitOps["GitOps repository"]
    Flux["Flux on the private cluster"]
    Apps["Platform charts and product workloads"]
  end
  Docs --> Iac
  Admin --> Iac
  Iac --> Org
  Iac --> Env
  Env -->|"outputs, ECR, access entry, deploy keys"| GitOps
  GitOps --> Flux
  Flux --> Apps
```

| Owner | Creates |
| --- | --- |
| This repository | Accounts, landing zone, VPCs, stores, DNS, certificates, WAF, private EKS, ECR, Pod Identity, Bedrock endpoints and roles |
| [red-rover-gitops](https://github.com/kevinprice41/red-rover-gitops) | Flux, load balancer controller Deployment, Ingress, Keycloak, model gateway process, observability, data operators, product workloads |
| Customer, on the customer-owned path | The AWS account, the execution role, and release mirroring if they block cross-account S3 reads |

The shared drawings live in [visuals/](visuals/README.md).

## Organization

![Organization topology](visuals/organization.svg)

One organization. One landing zone. One Customers OU. One account per customer environment.

Control Tower enrolls and governs accounts. It does not create a VPC, an EKS cluster, or any other solution. Those install inside the account after Account Factory returns an account id.

A second environment for the same client is a second account. `EnvironmentId` is the environment name. It is never `production` or `nonproduction`.

| Account | Role |
| --- | --- |
| Management | Home Region, Control Tower, Identity Center, Account Factory |
| Log archive | Organization CloudTrail bucket, replicated to the failover Region |
| Audit | Delegated admin for GuardDuty, Security Hub, and Inspector |
| Customer environment | One client environment. Own store, and the solutions on its record |
| Customer-owned | Same release, outside the organization, local execution role |

Detail: [organization](design/organization.md), [ownership](design/ownership.md).

## Layers

![Platform layers](visuals/layers.svg)

| Layer | How many | Creates VPCs or EKS? |
| --- | --- | --- |
| Control Tower landing zone | One for the organization | No |
| Account store | One in every customer environment | No |
| Solution stacks | One install per solution the record lists | Yes, when `network` or `eks` is listed |
| Flux | One bootstrap per cluster | No. It consumes the cluster CloudFormation created |

Skip a solution root when the record does not name it. Do not stamp VPC, EKS, or Bedrock onto every account with a StackSet. Each environment keeps its own root stack history so the vended path and the customer-owned path stay identical.

## Nested stacks

![Nested CloudFormation stacks](visuals/nested-stacks.svg)

| Root | Stack name | Nested templates | When |
| --- | --- | --- | --- |
| `account-root.yaml` | `red-rover-tenant-account` | `crypto.yaml`, `parameters.yaml` | Every customer environment |
| `tenant-root.yaml` | `red-rover-tenant-platform` | `network.yaml`, optional second `network.yaml`, `document-store.yaml`, `account-baseline.yaml` | `network` or `storage` |
| `edge-root.yaml` | `red-rover-tenant-edge` | `dns.yaml`, `edge-certificate.yaml`, `edge-waf.yaml`, `identity.yaml` | `edge` or `identity` |
| `eks-root.yaml` | `red-rover-tenant-eks` | registry, storage, cluster, nodes, add-ons, workload identity | `eks` |
| `bedrock.yaml` | `red-rover-tenant-bedrock` | None. Endpoints stay on the network template | `bedrock` |

Nested templates are published to S3. The root receives `https` URLs. The stack runs as `RedRoverTenantPlatformExecution`.

## Install sequence

![Install sequence](visuals/install-sequence.svg)

```mermaid
sequenceDiagram
  participant Op as Operator
  participant Mgmt as Management account
  participant AF as Account Factory
  participant Env as Customer environment
  participant S3 as Release bucket
  participant Flux as Private runner

  Op->>Mgmt: Steps 1-5 organization and Identity Center
  Op->>AF: Step 6 vend account into Customers
  AF-->>Env: Account id
  Op->>Env: Tag record, deploy RedRoverTenantPlatformExecution
  Op->>S3: Step 7 publish proof release
  Op->>Env: Install proof in vended account
  Op->>Env: Install same proof in customer-owned account
  Op->>Env: Step 8 account store, then tenant-root when listed
  Op->>Env: Step 9 edge, EKS, Bedrock when listed
  Env-->>Op: Flux handoff outputs
  Op->>Flux: Install Flux and point it at red-rover-gitops
```

| Step | Runbook | Outcome |
| --- | --- | --- |
| 1 | [AWS account](modules/management-account/runbooks/01-aws-account.md) | `red-rover-management`, root protected, Regions recorded |
| 2 | [IAM administrator](modules/management-account/runbooks/02-iam-administrator.md) | Temporary `setup-admin` with MFA |
| 3 | [Organizations](modules/control-tower/runbooks/03-organizations-and-security-accounts.md) | Security OU, audit, log archive |
| 4 | [Landing zone](modules/control-tower/runbooks/04-landing-zone.md) | One landing zone in the home Region |
| 5 | [Identity Center administrator](modules/control-tower/runbooks/05-identity-center-administrator.md) | Named admin; `setup-admin` removed |
| 6 | [Customer environment](modules/control-tower/runbooks/06-customer-environment.md) | Customers OU, first account, tags, catalog role |
| 7 | [Foundation proof](modules/deployment-foundation/runbooks/07-foundation-proof.md) | Dual-path install, upgrade, delete |
| 8 | [Tenant platform](modules/tenant-platform/runbooks/08-install-tenant-platform.md) | Account store, then Phase A when listed |
| 9 | [EKS and edge](modules/tenant-platform/runbooks/09-install-tenant-eks.md) | DNS, certificates, WAF, private EKS, Bedrock |

The administration console currently covers steps 6, 7, and Phase A of step 8. Steps 1–5 and step 9 stay on the runbooks.

## Customer environment

![Finished customer environment](visuals/customer-environment.svg)

A finished environment is complete on AWS and waiting for Flux.

| Always installed | Installed when listed |
| --- | --- |
| Enrollment, operator access, catalog role | `network` |
| Secrets Manager and Parameter Store | `storage` |
| Account security baseline with Phase A | `edge`, `identity` |
| | `eks` |
| | `bedrock` (requires `network` and `eks`) |

`network` is required before `edge` or `eks`. Public application ingress also needs `edge`, `waf.enabled`, and a network with `exposure: public-gateway`. An environment that lists `eks` sets that network to `public-gateway` and `EnableNat: true` so Flux can read GitHub. Product Ingress stays a separate decision.

Detail: [tenant environment](design/tenant-environment.md).

## Network

![Standard VPC layout](visuals/vpc-standard.svg)

The current template carves a `/16` into eight `/20` subnets. Example for `10.64.0.0/16`:

| Tier | Zone A | Zone B | Route |
| --- | --- | --- | --- |
| Application | `10.64.0.0/20` | `10.64.16.0/20` | Private. Own route table per zone. NAT only when enabled, in-zone |
| Endpoint | `10.64.32.0/20` | `10.64.48.0/20` | No default route |
| Data | `10.64.64.0/20` | `10.64.80.0/20` | S3 gateway. No default route. No NAT |
| Edge | `10.64.96.0/20` | `10.64.112.0/20` | IGW and public route when `public-gateway` |

![Traffic paths](visuals/traffic-paths.svg)

- Edge subnets hold the internet gateway and NAT when those paths are on. Address space is reserved even when the network is private.
- Application subnets hold the `system`, `workload`, and `admin` node groups.
- Endpoint subnets hold interface endpoints.
- Data subnets hold the `data` node group.
- AWS API calls stay on endpoints even when NAT exists. Bedrock stays on its endpoints. NAT is not a Bedrock path.

Detail: [network](design/network.md).

## Identity

![Identity planes](visuals/identity-planes.svg)

| Identity | Where it lives | Used for |
| --- | --- | --- |
| Operators | IAM Identity Center | Human access to accounts |
| Workloads | EKS Pod Identity | Temporary AWS credentials for add-ons and named service accounts |
| Application users, AWS directory | Cognito, when `identity.mode` is `cognito` | Sign-in to the product |
| Application users, existing directory | Broker hooks, when `identity.mode` is `broker` | Auth hostname and upstream provider list for Flux |

Nodes use IMDSv2 with hop limit 1, so a pod cannot use the node role. A solution pod can reach only `workloads/<service-account>/` on the two object stores and the matching secrets and parameters prefixes.

Detail: [edge and identity](design/edge-identity.md), [EKS](design/eks.md).

## Release and change set

![Release and change set](visuals/release-and-console.svg)

One root template is the entry point. Nested stacks compose the environment. Account and Region come from the installer session. Parameters carry only environment-specific inputs. The execution role lives in the target account and trusts `cloudformation.amazonaws.com`.

Upgrades create a change set against the existing root with a new release URL. The administration console publishes the same objects and then waits for the operator to confirm the tenant can read the prefix. It does not change the bucket policy.

Detail: [ownership](design/ownership.md).

## Administration console

![Deployed administration console](visuals/admin-deploy.svg)

The console is another way to run the same runbook steps. It does not replace the runbooks, and it does not shell out to the scripts. The domain reads the YAML from `modules/` and calls AWS.

Rehearsal walks the sequence and writes a local record. Live mode uses the process credential chain. The browser never receives AWS credentials.

A deployed console ships a versioned template bundle, publishes nested templates to S3, and keeps the change-set review gate. The bash scripts remain the CLI and customer-owned path.

Detail: [admin architecture](admin/architecture.md).

## Recovery

![Recovery modes](visuals/recovery-modes.svg)

Mode `az` is what the templates install today: two Availability Zones and a daily vault in the active Region. A Region loss is a separate decision on the deployment record.

| Mode | Failover Region before promotion |
| --- | --- |
| `az` | Nothing |
| `backup-restore` | Vault, keys, secret replicas, ECR replication |
| `warm-standby` | The same, plus standby stacks, bucket replication, and a second private cluster at standby size |

A failover Region is a second Region in the same account. Promotion is operator-initiated. Health checks alarm. They do not move the writer.

Detail: [recovery](design/recovery.md).

## GitOps handoff

![GitOps handoff](visuals/gitops-handoff.svg)

CloudFormation stops when the customer environment is ready for [red-rover-gitops](https://github.com/kevinprice41/red-rover-gitops). A private runner installs Flux. GitHub Actions publishes images and opens pull requests. Flux applies the merge.

Detail: [gitops-handoff](design/gitops-handoff.md).

## Versioning and evaluations

After the handoff, a run pins a factory release, a platform revision, a hub generation, graph nodes at that generation, and harness capability versions. Those pins are [versioning](design/versioning.md). Evaluations of those pins run on the cluster and are created, started, and read through the harness API. That design is [evaluations](design/evaluations.md). CloudFormation still does not apply the evaluation Deployment. It does own the ClickHouse users, Pod Identity, and `agents/eval/` follow-ons that install needs.

## Security baseline

![Account security baseline](visuals/security-baseline.svg)

The environment fails closed on public exposure and on workload credentials.

- Data and endpoint route tables have no default route.
- Security groups connect the tiers. The data group takes no rule from an edge group and no rule from `0.0.0.0/0`.
- The EKS API is private. Public application traffic enters only through an ALB on a `public-gateway` network, behind WAF when that path is on.
- Object stores are versioned, TLS-only, public-access blocked, and SSE-KMS.
- A vended account uses the organization CloudTrail and Config. A customer-owned account creates its own trail and recorder.
- GuardDuty, Security Hub, Inspector, and Access Analyzer are enabled or joined to the organization admin when that admin already exists.

Detail: [security](design/security.md).

## Design sources

| Concern | Capability page | Module contract |
| --- | --- | --- |
| Ownership and release | [design/ownership.md](design/ownership.md) | [deployment-foundation/design.md](modules/deployment-foundation/design.md) |
| Organization | [design/organization.md](design/organization.md) | [control-tower](modules/control-tower/README.md) |
| Environment contract | [design/tenant-environment.md](design/tenant-environment.md) | [tenant-platform/design.md](modules/tenant-platform/design.md) |
| Network, stores, edge, EKS, Bedrock | capability pages | [design-environment.md](modules/tenant-platform/design-environment.md), [design-eks.md](modules/tenant-platform/design-eks.md) |
| Recovery | [design/recovery.md](design/recovery.md) | [disaster-recovery/design.md](modules/disaster-recovery/design.md) |
| Version pins | [design/versioning.md](design/versioning.md) | Hub, graph, and harness contracts named on that page |
| Evaluations | [design/evaluations.md](design/evaluations.md) | GitOps instance, harness `/v1/evals`, AWS follow-ons |
| Automation inventory | [tenant-platform/automation.md](modules/tenant-platform/automation.md) | same |
| Drawings | [visuals/](visuals/README.md) | same |
