# Tenant platform

Configurable AWS environment for a vended customer account: an account configuration store, networks, DNS, certificates, identity hooks, two object stores, account security, Bedrock, and private EKS. Secrets Manager and Parameter Store install in every customer environment. The deployment record decides which of the other pieces are installed. The install stops at a Flux handoff. A private runner installs Flux. GitHub Actions then promotes images and opens pull requests on `red-rover-gitops`. Flux applies that repository.

Control Tower provides the **org** landing zone and the Customers OU. This module fills the account.

![Finished customer environment](../../visuals/customer-environment.svg)

![Nested stacks](../../visuals/nested-stacks.svg)

Capability pages: [tenant environment](../../design/tenant-environment.md), [network](../../design/network.md), [storage and secrets](../../design/storage-secrets.md), [edge and identity](../../design/edge-identity.md), [EKS](../../design/eks.md), [Bedrock](../../design/bedrock.md), [security](../../design/security.md).

## Design

- [design.md](design.md) — contract, CT vs tenant foundation, components
- [design-environment.md](design-environment.md) — account configuration store, network features, DNS, certificates, identity, Bedrock, object stores, account security, recovery, Flux handoff
- [design-eks.md](design-eks.md) — EKS, Pod Identity, ECR, GitHub OIDC publisher role, Mountpoint/Velero, public ALB ingress, regional cluster recovery
- [cluster platform CI](../../design/gitops-handoff.md) — GitHub Actions promotion onto the Flux repository
- [automation.md](automation.md) — inventory JSON and Account Factory → install sequence
- [Disaster recovery](../disaster-recovery/design.md) — modes, promotion, organization control plane

## IaC

### Account store

- [iac/account-root.yaml](../../../modules/tenant-platform/iac/account-root.yaml) — nested entry point for every customer environment
- [iac/crypto.yaml](../../../modules/tenant-platform/iac/crypto.yaml) — secrets KMS + Secrets Manager roles
- [iac/parameters.yaml](../../../modules/tenant-platform/iac/parameters.yaml) — Parameter Store prefix and roles

### Phase A

- [iac/tenant-root.yaml](../../../modules/tenant-platform/iac/tenant-root.yaml) — nested entry point
- [iac/network.yaml](../../../modules/tenant-platform/iac/network.yaml) — VPC, internal or external exposure, security groups, peering, VPN, Direct Connect, endpoints, flow logs
- [iac/document-store.yaml](../../../modules/tenant-platform/iac/document-store.yaml) — per-tenant docs + product document buckets
- [iac/account-baseline.yaml](../../../modules/tenant-platform/iac/account-baseline.yaml) — public-access block, data-event trail, detection, backup, budget
- [iac/tenant-platform-execution-role.yaml](../../../modules/tenant-platform/iac/tenant-platform-execution-role.yaml)

### Phase B (edge + EKS)

- [iac/edge-root.yaml](../../../modules/tenant-platform/iac/edge-root.yaml) — DNS, ACM, identity, and WAF
- [iac/dns.yaml](../../../modules/tenant-platform/iac/dns.yaml) — private and public hosted zones
- [iac/edge-certificate.yaml](../../../modules/tenant-platform/iac/edge-certificate.yaml) — ACM for the app hostname and the auth hostname
- [iac/identity.yaml](../../../modules/tenant-platform/iac/identity.yaml) — Cognito user pool, or broker hooks for an upstream provider
- [iac/edge-waf.yaml](../../../modules/tenant-platform/iac/edge-waf.yaml) — WAFv2 Web ACL, rate limit, logging; Shield Advanced hook
- [iac/eks-root.yaml](../../../modules/tenant-platform/iac/eks-root.yaml) — nested EKS entry point
- [iac/registry.yaml](../../../modules/tenant-platform/iac/registry.yaml) — tenant ECR
- [iac/eks-cluster.yaml](../../../modules/tenant-platform/iac/eks-cluster.yaml) — private cluster
- [iac/eks-nodes.yaml](../../../modules/tenant-platform/iac/eks-nodes.yaml) — system, API (`workload`), data (ClickHouse and graph), and admin node groups
- [iac/eks-addons-aws.yaml](../../../modules/tenant-platform/iac/eks-addons-aws.yaml) — managed add-ons + LBC / CSI / Velero IAM
- [iac/eks-workload-identity.yaml](../../../modules/tenant-platform/iac/eks-workload-identity.yaml) — Pod Identity for named solution service accounts, prefix-scoped S3, secrets, and parameters
- [iac/eks-storage.yaml](../../../modules/tenant-platform/iac/eks-storage.yaml) — mount + backup buckets
- [iac/bedrock.yaml](../../../modules/tenant-platform/iac/bedrock.yaml) — gateway role, application inference profiles, guardrail, invocation-log destination. Endpoints stay on the network template.

## Runbooks

| Step | Runbook |
| --- | --- |
| 8 | [08-install-tenant-platform](runbooks/08-install-tenant-platform.md) |
| 9 | [09-install-tenant-eks](runbooks/09-install-tenant-eks.md) |

Start from the [walkthrough](../../operations/walkthrough.md). Previous: [deployment-foundation](../deployment-foundation/). Capability pages: [tenant environment](../../design/tenant-environment.md).
