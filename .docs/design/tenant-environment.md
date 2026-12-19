# Tenant environment

A customer environment is one AWS account that is complete on AWS and waiting for a Flux repository. The module contracts are [tenant platform](../modules/tenant-platform/design.md), [environment capabilities](../modules/tenant-platform/design-environment.md), and [EKS](../modules/tenant-platform/design-eks.md).

![Finished customer environment](../visuals/customer-environment.svg)

## Finished means

For the features the record turned on:

1. Each requested network exists, with the common tiers and only the gateways that network asked for. The configuration store is already in the account.
2. DNS answers for the environment names. ACM has issued the application certificate, and the auth hostname when identity is on.
3. Workload identity is Pod Identity. Application users use Cognito or the broker hooks. Operators stay in Identity Center.
4. Bedrock, when listed, is reachable only through the runtime and control-plane endpoints, and only by the gateway role.
5. The environment store and the design-assets store exist.
6. The private EKS API, node groups, ECR, GitHub OIDC publisher role, and GitOps access entry exist.
7. The account security baseline is on.
8. Recovery matches the record. Mode `az` has the daily vault in the active Region.

## Solutions

The deployment record’s `solutions` list is the only selector.

| Solution | Root | Requires |
| --- | --- | --- |
| `network` | `tenant-root` network | Account store already installed |
| `storage` | `tenant-root` document store | Account store |
| `edge` | `edge-root` | `network` |
| `identity` | identity on `edge-root` | `edge-root` |
| `eks` | `eks-root` | `network` |
| `bedrock` | network endpoints plus `bedrock.yaml` | `network` and `eks` |

`account-root` is not a solution. It installs in every customer environment after the catalog role exists. Feature objects inside a solution (`vpn`, `directConnect`, `firewall`, `privateCa`) create resources only when present.

![Nested stacks](../visuals/nested-stacks.svg)

Skip a root when the record does not name it. Do not stamp VPC, EKS, or Bedrock onto every account with a StackSet.

## Phases

| Phase | What installs | Runbook |
| --- | --- | --- |
| Account store | Secrets Manager, Parameter Store, tenant CMK, read and admin roles | [08](../modules/tenant-platform/runbooks/08-install-tenant-platform.md) |
| A | Networks, both object stores, account baseline | [08](../modules/tenant-platform/runbooks/08-install-tenant-platform.md) |
| B | DNS, certificates, identity, WAF, EKS, Bedrock | [09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md) |
| C | Inventory-driven pipeline | Specified in [automation.md](../modules/tenant-platform/automation.md); not shipped yet |
| After handoff | Private runner installs Flux | [gitops-handoff.md](gitops-handoff.md) |

`network` is required before `edge` or `eks`. Public application ingress also needs `edge`, `waf.enabled`, and a network with `exposure: public-gateway`. An environment that lists `eks` sets that network to `public-gateway` and `EnableNat: true` so Flux can read GitHub. Product Ingress stays a separate decision.

## Inventory inputs

| Field | Example | Use |
| --- | --- | --- |
| `ClientId` | `acme` | Tags, prefixes, role names, cluster name |
| `EnvironmentId` | `primary` | Environment name. Not a stage. |
| `solutions` | `network`, `eks` | Which roots this account receives |
| `networks` | VPC objects | CIDR, size, exposure, hybrid paths |
| `EnvironmentDomain` | `primary.acme.platform.example` | DNS, ACM, Ingress host |
| `ExposureMode` | `private` or `public-gateway` | On each network |
| `ZoneA` / `ZoneB` | `us-east-1a` / `us-east-1b` | Two AZs in the active Region |
| `recovery` | `az` | Failover Region when the mode is regional |

The machine-readable inventory shape is [automation.md](../modules/tenant-platform/automation.md).

## Stable outputs

Account store: `TenantKeyArn`, `SecretsPrefix`, `ParametersPrefix`, secrets and parameters role ARNs.

Phase A: VPC ids, tier subnet ids, security group ids, endpoint ids, bucket names and role ARNs.

Phase B: zone ids, certificate ARNs, Web ACL ARN, cluster name and endpoint, ECR URIs, Pod Identity roles, GitHub OIDC publisher role, Bedrock profile and guardrail ARNs when listed.

The combined Flux handoff is [gitops-handoff.md](gitops-handoff.md).

## Capability pages

- [Network](network.md)
- [Storage and secrets](storage-secrets.md)
- [Edge and identity](edge-identity.md)
- [EKS](eks.md)
- [Bedrock](bedrock.md)
- [Security](security.md)
- [Recovery](recovery.md)
