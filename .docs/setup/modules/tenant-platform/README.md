# Tenant platform

Configurable AWS environment for a vended customer account: an account configuration store, networks, DNS, certificates, identity hooks, two object stores, account security, Bedrock, and private EKS. Secrets Manager and Parameter Store install in every customer environment. The deployment record decides which of the other pieces are installed. The install stops at a Flux handoff. A private runner installs Flux. GitHub Actions then promotes images and opens pull requests on `red-rover-gitops`. Flux applies that repository.

Control Tower provides the **org** landing zone and the Customers OU. This module fills the account.

![Finished customer environment](../../../visuals/customer-environment.svg)

![Nested stacks](../../../visuals/nested-stacks.svg)

Capability pages: [architecture](../../../implementation/architecture.md), [network](../../../implementation/network.md), [storage](../../../implementation/storage.md), [edge](../../../implementation/edge.md), [EKS](../../../implementation/eks.md), [Bedrock](../../../implementation/bedrock.md), [security](../../../implementation/security.md), [handoff](../../../implementation/handoff.md).

## Implementation

- [architecture.md](../../../implementation/architecture.md) — contract, Control Tower vs tenant foundation, components
- [network.md](../../../implementation/network.md) — VPC, exposure, endpoints, hybrid paths
- [storage.md](../../../implementation/storage.md) — account configuration store and object stores
- [edge.md](../../../implementation/edge.md) — DNS, certificates, identity, WAF
- [eks.md](../../../implementation/eks.md) — EKS, Pod Identity, ECR, Mountpoint/Velero, public ALB ingress
- [bedrock.md](../../../implementation/bedrock.md) — endpoints, profiles, guardrail, gateway role
- [security.md](../../../implementation/security.md) — account baseline
- [handoff.md](../../../implementation/handoff.md) — outputs left for Flux
- [flows.md](../../../implementation/flows.md) — Account Factory → install sequence
- [Disaster recovery](../disaster-recovery/) — modes, promotion, organization control plane

## IaC

### Account store

- [iac/account-root.yaml](../../../../modules/tenant-platform/iac/account-root.yaml) — nested entry point for every customer environment
- [iac/crypto.yaml](../../../../modules/tenant-platform/iac/crypto.yaml) — secrets KMS + Secrets Manager roles
- [iac/parameters.yaml](../../../../modules/tenant-platform/iac/parameters.yaml) — Parameter Store prefix and roles

### Phase A

- [iac/tenant-root.yaml](../../../../modules/tenant-platform/iac/tenant-root.yaml) — nested entry point
- [iac/network.yaml](../../../../modules/tenant-platform/iac/network.yaml) — VPC, internal or external exposure, security groups, peering, VPN, Direct Connect, endpoints, flow logs
- [iac/document-store.yaml](../../../../modules/tenant-platform/iac/document-store.yaml) — per-tenant docs + product document buckets
- [iac/account-baseline.yaml](../../../../modules/tenant-platform/iac/account-baseline.yaml) — public-access block, data-event trail, detection, backup, budget
- [iac/tenant-platform-execution-role.yaml](../../../../modules/tenant-platform/iac/tenant-platform-execution-role.yaml)

### Phase B (edge + EKS)

- [iac/edge-root.yaml](../../../../modules/tenant-platform/iac/edge-root.yaml) — DNS, ACM, identity, and WAF
- [iac/dns.yaml](../../../../modules/tenant-platform/iac/dns.yaml) — private and public hosted zones
- [iac/edge-certificate.yaml](../../../../modules/tenant-platform/iac/edge-certificate.yaml) — ACM for the app hostname and the auth hostname
- [iac/identity.yaml](../../../../modules/tenant-platform/iac/identity.yaml) — Cognito user pool, or broker hooks for an upstream provider
- [iac/edge-waf.yaml](../../../../modules/tenant-platform/iac/edge-waf.yaml) — WAFv2 Web ACL, rate limit, logging; Shield Advanced hook
- [iac/eks-root.yaml](../../../../modules/tenant-platform/iac/eks-root.yaml) — nested EKS entry point
- [iac/registry.yaml](../../../../modules/tenant-platform/iac/registry.yaml) — tenant ECR
- [iac/eks-cluster.yaml](../../../../modules/tenant-platform/iac/eks-cluster.yaml) — private cluster
- [iac/eks-nodes.yaml](../../../../modules/tenant-platform/iac/eks-nodes.yaml) — system, API (`workload`), data (ClickHouse and graph), and admin node groups
- [iac/eks-addons-aws.yaml](../../../../modules/tenant-platform/iac/eks-addons-aws.yaml) — managed add-ons + LBC / CSI / Velero IAM
- [iac/eks-workload-identity.yaml](../../../../modules/tenant-platform/iac/eks-workload-identity.yaml) — Pod Identity for named solution service accounts, prefix-scoped S3, secrets, and parameters
- [iac/eks-storage.yaml](../../../../modules/tenant-platform/iac/eks-storage.yaml) — mount + backup buckets
- [iac/bedrock.yaml](../../../../modules/tenant-platform/iac/bedrock.yaml) — gateway role, application inference profiles, guardrail, invocation-log destination. Endpoints stay on the network template.

## Runbooks

| Step | Runbook |
| --- | --- |
| 8 | [08-install-tenant-platform](runbooks/08-install-tenant-platform.md) |
| 9 | [09-install-tenant-eks](runbooks/09-install-tenant-eks.md) |

Start from the [walkthrough](../README.md). Previous: [deployment-foundation](../deployment-foundation/).
