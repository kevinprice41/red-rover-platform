# Capability designs

These pages tie the module contracts together. Read them after [architecture](../architecture.md). Open the module document when you need parameter names, template lists, or the full output table. The shared drawings are in [visuals](../visuals/README.md).

![Platform layers](../visuals/layers.svg)

| Page | Question it answers | Drawing |
| --- | --- | --- |
| [ownership.md](ownership.md) | Who owns the account, and how does one release install in both paths? | [release-and-console.svg](../visuals/release-and-console.svg) |
| [organization.md](organization.md) | How is the organization created, and how is a customer environment vended? | [organization.svg](../visuals/organization.svg) |
| [tenant-environment.md](tenant-environment.md) | What does a finished customer environment contain? | [customer-environment.svg](../visuals/customer-environment.svg) |
| [network.md](network.md) | How is the VPC carved, exposed, and connected? | [vpc-standard.svg](../visuals/vpc-standard.svg) |
| [storage-secrets.md](storage-secrets.md) | Where do secrets, parameters, and documents live? | [storage-secrets.svg](../visuals/storage-secrets.svg) |
| [edge-identity.md](edge-identity.md) | How do DNS, certificates, application identity, and WAF attach? | [edge-request.svg](../visuals/edge-request.svg) |
| [eks.md](eks.md) | What does the private cluster include, and what does it leave for Flux? | [eks-cluster.svg](../visuals/eks-cluster.svg) |
| [bedrock.md](bedrock.md) | How do model calls stay private and scoped? | [bedrock-path.svg](../visuals/bedrock-path.svg) |
| [security.md](security.md) | Which controls are always on? | [security-baseline.svg](../visuals/security-baseline.svg) |
| [recovery.md](recovery.md) | What happens when a zone, a Region, or the home Region fails? | [recovery-modes.svg](../visuals/recovery-modes.svg) |
| [gitops-handoff.md](gitops-handoff.md) | Where does this repository stop? | [gitops-handoff.svg](../visuals/gitops-handoff.svg) |
| [versioning.md](versioning.md) | How do factory releases, generations, graph nodes, and registry versions fit together? | — |
| [evaluations.md](evaluations.md) | How does the cluster store and run evaluations, with the harness as the caller API? | — |

## How these pages relate to the contracts

| Capability page | Full contract | Templates | Runbook |
| --- | --- | --- | --- |
| Ownership | [deployment-foundation/design.md](../modules/deployment-foundation/design.md) | [deployment-foundation/iac](../../modules/deployment-foundation/iac/) | [07](../modules/deployment-foundation/runbooks/07-foundation-proof.md) |
| Organization | [control-tower](../modules/control-tower/README.md) | [control-tower/iac](../../modules/control-tower/iac/) | [03–06](../modules/control-tower/runbooks/03-organizations-and-security-accounts.md) |
| Tenant environment | [tenant-platform/design.md](../modules/tenant-platform/design.md) | [tenant-platform/iac](../../modules/tenant-platform/iac/) | [08](../modules/tenant-platform/runbooks/08-install-tenant-platform.md), [09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md) |
| Network, storage, edge, Bedrock, security | [design-environment.md](../modules/tenant-platform/design-environment.md) | same | 08 and 09 |
| EKS | [design-eks.md](../modules/tenant-platform/design-eks.md) | same | [09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md) |
| Recovery | [disaster-recovery/design.md](../modules/disaster-recovery/design.md) | Mode `az` in tenant templates | Not a walkthrough step |
| GitOps handoff | [design-environment.md](../modules/tenant-platform/design-environment.md#flux-handoff) | Outputs from Phase B | After [09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md) |
| Versioning | Hub, graph, and harness contracts named on that page | None in this repository | After the cluster is handed to GitOps |
| Evaluations | [evaluations.md](evaluations.md) | ClickHouse users, Pod Identity, and `agents/eval/` follow-ons | After the harness is on the cluster |
