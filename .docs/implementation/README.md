# Platform implementation

Current state of `red-rover-platform`. This documentation is taken from templates, scripts, and runbooks.

The repository creates AWS accounts, the landing zone, tenant networks, edge, private EKS, and optional Bedrock resources. Cluster charts and workloads belong in `red-rover-gitops`.

## Pages

| Page | Contents |
| --- | --- |
| [architecture.md](architecture.md) | Organization, layers, stacks, identity, handoff |
| [flows.md](flows.md) | Install sequence, vend, proof, tenant install, GitOps handoff |
| [network.md](network.md) | VPC tiers, exposure, endpoints, hybrid paths |
| [storage.md](storage.md) | Secrets, parameters, document stores |
| [edge.md](edge.md) | DNS, certificates, identity, WAF |
| [eks.md](eks.md) | Private cluster, node groups, Pod Identity |
| [bedrock.md](bedrock.md) | Endpoints, profiles, guardrail, gateway role |
| [security.md](security.md) | Account baseline |
| [handoff.md](handoff.md) | Outputs left for Flux |
| [data.md](data.md) | Stack names, tags, roles, prefixes |
| [sessions.md](sessions.md) | Which identity runs which step |
| [glossary.md](glossary.md) | Terms used in this repository |

Operator procedure lives in [../setup/](../setup/README.md). Cost estimates live in [../infrastructure-cost.md](../infrastructure-cost.md).

## Logical breakdown

| Path | What it is |
| --- | --- |
| `modules/control-tower/iac/` | Landing zone, Customers OU, Account Factory vend |
| `modules/deployment-foundation/iac/` | Portable foundation proof release and execution role |
| `modules/tenant-platform/iac/` | Account store, network, document stores, edge, EKS, Bedrock |
| `.docs/setup/` | Operator guide, module runbooks, and install scripts |
| `modules/*/iac/` | CloudFormation templates |

There is no `.github/` CI in this repository.

## How it works

An operator installs the organization first, then one customer environment at a time. Each customer environment is one AWS account. The deployment record `solutions` list selects `network`, `edge`, `eks`, and `bedrock`.

CloudFormation templates are published to S3. Nested stacks receive `https` template URLs. The tenant execution role is `RedRoverTenantPlatformExecution`. The foundation proof role is `RedRoverFoundationExecution`. Operator calls into a vended account assume `AWSControlTowerExecution`.

```mermaid
flowchart TB
  subgraph org [Organization]
    Mgmt[Management account]
    CT[Control Tower landing zone]
    OU[Customers OU]
    Vend[Account Factory vend]
  end
  subgraph tenant [Customer environment]
    Account[red-rover-tenant-account]
    Platform[red-rover-tenant-platform]
    Edge[red-rover-tenant-edge]
    EKS[red-rover-tenant-eks]
    Bedrock[red-rover-tenant-bedrock]
  end
  Mgmt --> CT --> OU --> Vend --> Account
  Account -->|TenantKeyArn SecretsPrefix| Platform
  Platform --> Edge
  Platform --> EKS
  EKS --> Bedrock
```

### Roots

| Stack | Template | Creates |
| --- | --- | --- |
| `red-rover-hosted-landing-zone` | `modules/control-tower/iac/landing-zone.yaml` | Control Tower landing zone |
| `red-rover-ou-customers` | `modules/control-tower/iac/workload-ou.yaml` | Customers OU |
| `red-rover-account-{accountName}` | `modules/control-tower/iac/workload-account.yaml` | Account Factory product |
| `red-rover-foundation` | `modules/deployment-foundation/iac/environment-root.yaml` | Foundation proof |
| `red-rover-tenant-account` | `modules/tenant-platform/iac/account-root.yaml` | Tenant CMK, secrets, parameters |
| `red-rover-tenant-platform` | `modules/tenant-platform/iac/tenant-root.yaml` | Network, document stores, baseline, optional WAF |
| `red-rover-tenant-edge` | `modules/tenant-platform/iac/edge-root.yaml` | DNS, certificate, WAF, identity |
| `red-rover-tenant-eks` | `modules/tenant-platform/iac/eks-root.yaml` | Registry, storage, cluster, nodes, add-ons, workload identity, knowledge identity |
| `red-rover-tenant-bedrock` | `modules/tenant-platform/iac/bedrock.yaml` | Inference profiles, guardrail, gateway role |

`account-root` is separate from `tenant-root`. Crypto and parameters are nested under the account stack. `tenant-root` requires `TenantKeyArn` and `SecretsPrefix` from that stack.

## Current limits

- GitHub OIDC, image-publisher role, GitOps access entry, and deploy-key secret are absent from the templates.
- Network Firewall is absent from `network.yaml`.
- Private CA is absent from the edge templates.
- Recovery modes `backup-restore` and `warm-standby` have no templates. Templates install `az`.
- Evaluations and version pins are cluster concerns after the handoff. This repository does not install them.
- Several IAM `RoleName` values contain a space, for example `Red RoverEksCluster-...`.
- No CloudFormation lint or template tests run in CI.

## Code

- Templates: `modules/*/iac/`
- Operator scripts: `.docs/setup/`
- Guide and runbooks: `.docs/setup/guide/`, `.docs/setup/modules/`
