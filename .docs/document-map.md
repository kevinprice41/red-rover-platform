# Document map

Every design decision has one home. Hub pages explain how the pieces fit. The [drawings](visuals/README.md) are the shared pictures. Module pages hold the full contract. Runbooks are the operator procedure. Templates and scripts are the implementation.

![Platform layers](visuals/layers.svg)

```mermaid
flowchart TB
  Hub[".docs/README.md"]
  Arch["architecture.md"]
  Map["document-map.md"]
  Walk["operations/walkthrough.md"]
  Guide["guide/README.md"]

  Hub --> Arch
  Hub --> Map
  Hub --> Walk
  Hub --> Guide

  subgraph capability [Capability designs]
    Own["design/ownership.md"]
    Org["design/organization.md"]
    Ten["design/tenant-environment.md"]
    Net["design/network.md"]
    Store["design/storage-secrets.md"]
    Edge["design/edge-identity.md"]
    Eks["design/eks.md"]
    Bed["design/bedrock.md"]
    Sec["design/security.md"]
    Rec["design/recovery.md"]
    Git["design/gitops-handoff.md"]
    Ver["design/versioning.md"]
    Ev["design/evaluations.md"]
  end

  Arch --> Own
  Arch --> Org
  Arch --> Ten
  Ten --> Net
  Ten --> Store
  Ten --> Edge
  Ten --> Eks
  Ten --> Bed
  Ten --> Sec
  Ten --> Rec
  Eks --> Git
  Git --> Ver
  Ver --> Ev

  subgraph modules [Module contracts]
    MA["modules/management-account"]
    CT["modules/control-tower"]
    DF["modules/deployment-foundation"]
    TP["modules/tenant-platform"]
    DR["modules/disaster-recovery"]
  end

  Org --> MA
  Org --> CT
  Own --> DF
  Ten --> TP
  Rec --> DR

  subgraph impl [Implementation]
    Iac["modules/*/iac"]
    Scripts[".docs/setup and step 9 scripts"]
    Admin["admin/app"]
  end

  MA --> Scripts
  CT --> Iac
  CT --> Scripts
  DF --> Iac
  DF --> Scripts
  TP --> Iac
  TP --> Scripts
  Walk --> Admin
```

## Hub

| Document | Role |
| --- | --- |
| [README.md](README.md) | Entry point and reading order |
| [architecture.md](architecture.md) | Platform-wide design, drawings, and boundaries |
| [visuals/](visuals/README.md) | Shared architecture drawings used by the hub and capability pages |
| [document-map.md](document-map.md) | This map |
| [glossary.md](glossary.md) | Terms used across modules |
| [naming.md](naming.md) | Account, stack, role, tag, and prefix names |
| [sessions.md](sessions.md) | Which identity performs which step |

## Capability designs

These pages are written to be read in order. Each one points at the module contract that owns the detail.

| Document | Ties together |
| --- | --- |
| [design/ownership.md](design/ownership.md) | Deployment foundation, hosted path, customer-owned path, release publish |
| [design/organization.md](design/organization.md) | Management account, Organizations, Control Tower, Identity Center, Customers OU |
| [design/tenant-environment.md](design/tenant-environment.md) | Solutions list, phases, outputs, and the finished-environment contract |
| [design/network.md](design/network.md) | VPC tiers, exposure, endpoints, hybrid paths, peering |
| [design/storage-secrets.md](design/storage-secrets.md) | Configuration store, environment bucket, design-assets bucket |
| [design/edge-identity.md](design/edge-identity.md) | DNS, certificates, Cognito or broker, WAF |
| [design/eks.md](design/eks.md) | Private cluster, node groups, Pod Identity, ECR, ingress IAM |
| [design/bedrock.md](design/bedrock.md) | Private endpoints, inference profiles, guardrail, gateway role |
| [design/security.md](design/security.md) | Account baseline, detective controls, Well-Architected defaults |
| [design/recovery.md](design/recovery.md) | AZ loss, Region modes, promotion, home-Region outage |
| [design/gitops-handoff.md](design/gitops-handoff.md) | What CloudFormation leaves for Flux, GitHub Actions, and the cluster platform |
| [design/versioning.md](design/versioning.md) | Factory release, platform revision, document versions, generations, graph nodes, hub registry, harness capabilities, and the pin set on a run |
| [design/evaluations.md](design/evaluations.md) | Cluster evaluation service, harness `/v1/evals` API, scoped case runs, storage, and platform follow-ons |

## Module contracts

| Module | Documents | Runbooks |
| --- | --- | --- |
| Management account | [README](modules/management-account/README.md) | [01](modules/management-account/runbooks/01-aws-account.md), [02](modules/management-account/runbooks/02-iam-administrator.md) |
| Control Tower | [README](modules/control-tower/README.md) | [03](modules/control-tower/runbooks/03-organizations-and-security-accounts.md), [04](modules/control-tower/runbooks/04-landing-zone.md), [05](modules/control-tower/runbooks/05-identity-center-administrator.md), [06](modules/control-tower/runbooks/06-customer-environment.md) |
| Deployment foundation | [README](modules/deployment-foundation/README.md), [design](modules/deployment-foundation/design.md) | [07](modules/deployment-foundation/runbooks/07-foundation-proof.md) |
| Tenant platform | [README](modules/tenant-platform/README.md), [design](modules/tenant-platform/design.md), [environment](modules/tenant-platform/design-environment.md), [EKS](modules/tenant-platform/design-eks.md), [automation](modules/tenant-platform/automation.md) | [08](modules/tenant-platform/runbooks/08-install-tenant-platform.md), [09](modules/tenant-platform/runbooks/09-install-tenant-eks.md) |
| Disaster recovery | [README](modules/disaster-recovery/README.md), [design](modules/disaster-recovery/design.md) | Not a walkthrough step |

## Operations and console

| Document | Role |
| --- | --- |
| [operations/README.md](operations/README.md) | How to run an install |
| [guide/README.md](guide/README.md) | Page-by-page operator path through the first network |
| [setup/README.md](setup/README.md) | Operator scripts for steps 2–8 |
| [operations/walkthrough.md](operations/walkthrough.md) | Steps 1–9 with prerequisites and outcomes |
| [admin/README.md](admin/README.md) | Console purpose, scripts versus backend, and how to run it |
| [admin/architecture.md](admin/architecture.md) | Console layers, commands, records, and deployed install path |
| [admin/plan.md](admin/plan.md) | Network slice of the console |

## Implementation

| Path | Used by |
| --- | --- |
| [modules/control-tower/iac](../modules/control-tower/iac/) | Runbooks 04 and 06, admin vend flow |
| [modules/deployment-foundation/iac](../modules/deployment-foundation/iac/) | Runbook 07, admin proof flow |
| [modules/tenant-platform/iac](../modules/tenant-platform/iac/) | Runbooks 08 and 09, admin network flow |
| [.docs/setup](setup/README.md) | Operator scripts for steps 2–8 |
| [modules/tenant-platform/scripts/09-install-tenant-eks](../modules/tenant-platform/scripts/09-install-tenant-eks/) | Step 9 runbook |
| [admin/app](../admin/app/) | Administration console |

## How to change the platform

1. Update the capability page if the decision is cross-cutting.
2. Update the module contract that owns the resource.
3. Update the CloudFormation template and the runbook in the same change.
4. Update the console only when it already performs that runbook step.
5. Keep the Flux handoff table current when an output changes.
