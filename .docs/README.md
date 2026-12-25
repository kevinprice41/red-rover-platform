# Red Rover platform documentation

This is the official design and operations record for the AWS platform. Start with the architecture drawings. Open a module document when you need the full contract, a template, or a runbook.

![Platform layers](visuals/layers.svg)

## Start here

| If you need to… | Open |
| --- | --- |
| Understand the whole platform | [Architecture](architecture.md) |
| See the drawings | [Visuals](visuals/README.md) |
| See how every document relates | [Document map](document-map.md) |
| See how versions fit together | [Versioning](design/versioning.md) |
| See the evaluation design | [Evaluations](design/evaluations.md) |
| Follow the operator path from an empty account to the first network | [Guide](guide/README.md) |
| Install an organization and the first environment | [Walkthrough](operations/walkthrough.md) |
| Look up a term, tag, or role | [Glossary](glossary.md) and [Naming](naming.md) |
| Know which AWS session to use | [Sessions and roles](sessions.md) |
| Run the operator console | [Administration](admin/README.md) |

## Reading order

1. [Architecture](architecture.md) — accounts, layers, nested stacks, network, identity, release, recovery.
2. [Ownership and release model](design/ownership.md) — hosted environments versus customer-owned installs.
3. [Organization](design/organization.md) — management account, Control Tower, Customers OU.
4. [Tenant environment](design/tenant-environment.md) — what a finished customer account contains.
5. Capability pages: [network](design/network.md), [storage and secrets](design/storage-secrets.md), [edge and identity](design/edge-identity.md), [EKS](design/eks.md), [Bedrock](design/bedrock.md), [security](design/security.md), [recovery](design/recovery.md).
6. [GitOps handoff](design/gitops-handoff.md) — where this repository stops.
7. [Versioning](design/versioning.md) — factory release, generation, graph node, and registry pins.
8. [Evaluations](design/evaluations.md) — cluster evaluation store and the harness API that exposes it.
9. [Guide](guide/README.md) — the operator path through the first network, with scripts and the admin console.
10. [Walkthrough](operations/walkthrough.md) — the nine install steps, including edge and EKS.

## Documentation layout

```text
.docs/
  README.md                 this hub
  architecture.md           platform-wide design and drawings
  document-map.md           every document and how it connects
  visuals/                  shared architecture drawings
  glossary.md
  naming.md
  sessions.md
  design/                   capability designs that tie the modules together
  modules/                  module contracts, design notes, and runbooks
  operations/               ordered install and operator notes
  guide/                    page-by-page operator guide through the first network
  setup/                    operator scripts for steps 2–8
  admin/                    administration console
```

Implementation sits beside the docs:

```text
modules/<module>/iac/       CloudFormation
.docs/setup/                operator scripts for steps 2–8
modules/tenant-platform/scripts/09-install-tenant-eks/   edge, EKS, and Bedrock scripts
admin/app/                  console source
```

## Modules

| Module | Responsibility | Design | Implementation |
| --- | --- | --- | --- |
| [management-account](modules/management-account/) | First AWS account and bootstrap administrator | [README](modules/management-account/README.md) | [setup scripts](setup/02-iam-administrator/) |
| [control-tower](modules/control-tower/) | Organization landing zone, Account Factory, Customers OU | [README](modules/control-tower/README.md) | [iac](../modules/control-tower/iac/), [setup scripts](setup/README.md) |
| [deployment-foundation](modules/deployment-foundation/) | Portable CloudFormation release and dual-path proof | [design](modules/deployment-foundation/design.md) | [iac](../modules/deployment-foundation/iac/), [setup scripts](setup/07-foundation-proof/) |
| [tenant-platform](modules/tenant-platform/) | Account store, network, edge, EKS, Bedrock | [design](modules/tenant-platform/design.md) | [iac](../modules/tenant-platform/iac/), [Phase A scripts](setup/08-install-tenant-platform/), [step 9 scripts](../modules/tenant-platform/scripts/09-install-tenant-eks/) |
| [disaster-recovery](modules/disaster-recovery/) | Failover Region, recovery modes, home-Region control plane | [design](modules/disaster-recovery/design.md) | Contract only; templates implement mode `az` |

## What this repository does not own

- Flux controllers, Helm charts, Keycloak, the model gateway process, and product workloads. Those live in [red-rover-gitops](https://github.com/kevinprice41/red-rover-gitops)
- Application tenancy inside a running cluster
- Customer-owned organization membership

Those start after the [GitOps handoff](design/gitops-handoff.md).
