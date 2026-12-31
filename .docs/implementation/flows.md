# Platform flows

Current flows as implemented.

## Install sequence

![Install sequence](../visuals/install-sequence.svg)

```mermaid
flowchart TB
  S1[1 AWS account]
  S2[2 IAM administrator]
  S3[3 Organizations and security accounts]
  S4[4 Control Tower landing zone]
  S5[5 Identity Center administrator]
  S6[6 Customers OU and first environment]
  S7[7 Foundation proof]
  S8[8 Tenant platform Phase A]
  S9[9 Edge, EKS, Bedrock]
  H[Flux handoff]
  S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7 --> S8 --> S9 --> H
```

Steps 1–5 and the Customers OU run once. Each later environment repeats steps 6, 8, and 9. Step 7 is the release acceptance gate.

Customer-owned install skips steps 1–6. The customer prepares the account and the execution role, then starts at the foundation proof.

Operator pages: [../setup/guide/](../setup/guide/README.md). Runbooks: [../setup/modules/](../setup/modules/README.md).

## Organization and vend

```mermaid
sequenceDiagram
  participant Op as Operator
  participant Mgmt as Management account
  participant CFN as CloudFormation
  participant SC as Account Factory
  Op->>Mgmt: Identity Center or setup-admin session
  Op->>CFN: Landing zone stack red-rover-hosted-landing-zone
  Op->>CFN: Customers OU stack red-rover-ou-customers
  Op->>SC: Resolve Account Factory product
  Op->>SC: Vend stack red-rover-account-{accountName}
  SC-->>Op: Account id
  Op->>Mgmt: Tag account with client, environment, solutions
  Op->>CFN: Deploy RedRoverTenantPlatformExecution
```

Identity Center administrator assignment is an operator step in Identity Center. Application identity for a tenant is `identity.yaml` through `edge-root.yaml`, with modes `none`, `cognito`, and `broker`.

## Foundation proof

```mermaid
flowchart TD
  Pub[Publish environment-root.yaml and environment-proof.yaml]
  Role[Deploy RedRoverFoundationExecution]
  Stack[Install red-rover-foundation]
  Marker[Write SSM marker]
  Pub --> Role --> Stack --> Marker
```

The same release installs in the vended account and in a customer-owned account. The proof stacks are deleted after the gate. The vended account stays in Customers.

## Tenant install

```mermaid
flowchart TD
  Role[Deploy RedRoverTenantPlatformExecution]
  Pub[Publish templates to S3]
  Acc[Install account-root]
  Ten[Install tenant-root]
  Edge[Install edge-root]
  Eks[Install eks-root]
  Br[Install bedrock.yaml]
  Role --> Pub --> Acc --> Ten
  Ten --> Edge
  Ten --> Eks
  Eks --> Br
```

Phase A scripts live in `.docs/setup/08-install-tenant-platform/`. `04-install-tenant-root.sh` reads `TenantKeyArn` and `SecretsPrefix` from `red-rover-tenant-account`.

Edge, EKS, and Bedrock scripts live in `.docs/setup/09-install-tenant-eks/`.

## Edge

`red-rover-tenant-edge` installs DNS, a public certificate, WAF, and identity. Phase A can also create a Web ACL when `EnableWaf` is true. Both stacks use the name `red-rover-<clientId>-<environmentId>-edge`. Install WAF in one place.

## EKS

```mermaid
flowchart LR
  Registry[registry.yaml]
  Storage[eks-storage.yaml]
  Cluster[eks-cluster.yaml]
  Nodes[eks-nodes.yaml]
  Addons[eks-addons-aws.yaml]
  Workload[eks-workload-identity.yaml]
  Knowledge[eks-knowledge.yaml]
  Registry --> Storage --> Cluster --> Nodes --> Addons --> Workload --> Knowledge
```

## Bedrock

Bedrock interface endpoints are optional on `tenant-root` through `EnableBedrock`. The `red-rover-tenant-bedrock` stack creates inference profiles, a guardrail, the gateway Pod Identity role, and an invocation log group. `08-enable-invocation-logging.sh` then calls the Bedrock logging API.

## GitOps handoff

```mermaid
flowchart LR
  CFN[CloudFormation outputs]
  Runner[Private runner]
  Flux[Flux]
  GitOps[red-rover-gitops]
  CFN --> Runner --> Flux --> GitOps
```
