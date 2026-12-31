# Platform architecture

Current AWS shape created by this repository.

![Platform layers](../visuals/layers.svg)

## Purpose

1. Isolate each environment in its own AWS account.
2. Install only the solutions that environment’s deployment record lists.
3. Keep AWS API calls, secrets, and the Kubernetes API on private paths.
4. Leave stack outputs for Flux. CloudFormation does not apply cluster manifests.

The same CloudFormation release installs in a vended account and in an account a customer already owns.

## Repository boundary

```mermaid
flowchart LR
  Iac[CloudFormation]
  Org[Organization and Control Tower]
  Env[Customer environment account]
  GitOps[red-rover-gitops]
  Flux[Flux on the private cluster]
  Iac --> Org
  Iac --> Env
  Env --> GitOps
  GitOps --> Flux
```

| Owner | Creates |
| --- | --- |
| This repository | Accounts, landing zone, VPCs, stores, DNS, certificates, WAF, private EKS, ECR, Pod Identity, Bedrock endpoints and roles |
| `red-rover-gitops` | Flux, load balancer controller Deployment, Ingress, Keycloak, model gateway process, observability, data operators, product workloads |
| Customer, on the customer-owned path | The AWS account, the execution role, and release mirroring if they block cross-account S3 reads |

## Organization

![Organization topology](../visuals/organization.svg)

One organization. One landing zone. One Customers OU. One account per customer environment.

Control Tower enrolls and governs accounts. It does not create a VPC or an EKS cluster.

| Account | Role |
| --- | --- |
| Management | Home Region, Control Tower, Identity Center, Account Factory |
| Log archive | Organization CloudTrail bucket |
| Audit | Delegated admin for GuardDuty, Security Hub, and Inspector |
| Customer environment | One client environment |
| Customer-owned | Same release, outside the organization |

There is no production OU and no nonproduction OU. `EnvironmentId` is the environment name.

## Layers

| Layer | How many | Creates VPCs or EKS? |
| --- | --- | --- |
| Control Tower landing zone | One for the organization | No |
| Account store | One in every customer environment | No |
| Solution stacks | One install per listed solution | Yes, when `network` or `eks` is listed |
| Flux | One bootstrap per cluster | Consumes the cluster CloudFormation created |

## Nested stacks

![Nested CloudFormation stacks](../visuals/nested-stacks.svg)

| Root | Stack name | Nested templates |
| --- | --- | --- |
| `account-root.yaml` | `red-rover-tenant-account` | `crypto.yaml`, `parameters.yaml` |
| `tenant-root.yaml` | `red-rover-tenant-platform` | `network.yaml`, optional second network, `document-store.yaml`, `account-baseline.yaml`, optional `edge-waf.yaml` |
| `edge-root.yaml` | `red-rover-tenant-edge` | `dns.yaml`, `edge-certificate.yaml`, `edge-waf.yaml`, `identity.yaml` |
| `eks-root.yaml` | `red-rover-tenant-eks` | registry, storage, cluster, nodes, add-ons, workload identity, knowledge identity |
| `bedrock.yaml` | `red-rover-tenant-bedrock` | None. Endpoints stay on the network template |

## Identity

![Identity planes](../visuals/identity-planes.svg)

| Identity | Where it lives | Used for |
| --- | --- | --- |
| Operators | IAM Identity Center | Human access to accounts |
| Workloads | EKS Pod Identity | Temporary AWS credentials |
| Application users | Cognito or broker hooks | Product sign-in |

Nodes use IMDSv2 with hop limit 1.

## Recovery

Templates install mode `az`: two Availability Zones and a daily vault in the active Region.

## GitOps handoff

CloudFormation stops when the customer environment is ready for `red-rover-gitops`. See [handoff.md](handoff.md).
