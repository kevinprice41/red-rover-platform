# Kubernetes namespaces: platform identity and AWS boundary

## Requirements overview

The Kubernetes tab requires this cluster shape:

1. Foundational deployments run in a **foundations** namespace that is highly protected.
2. Client applications reach foundations, including AWS services, only through the foundations interface.
3. Client workloads split into a client application namespace and a client application data namespace, so data storage and access controls stay separate from the running products.
4. Client applications have no direct AWS access. AWS calls leave the cluster from foundations.

This repository owns the AWS half of that contract: Pod Identity associations, Bedrock gateway identity, knowledge identity, and solution workload identity. Namespace objects themselves are created later by `red-rover-gitops`.

## Current state

CloudFormation does not create namespaces. It assumes these names already exist when pods start.

| Identity | Namespace today | ServiceAccount | Template |
| --- | --- | --- | --- |
| Knowledge projector, runtime, gateway | `knowledge` | `projector`, `semantic-runtime`, `semantic-gateway` | [`eks-knowledge.yaml`](../../../modules/tenant-platform/iac/eks-knowledge.yaml) |
| Bedrock model gateway | `inference` | `model-gateway` | [`bedrock.yaml`](../../../modules/tenant-platform/iac/bedrock.yaml) |
| Named solution workloads | `solutions` by default | up to four named accounts | [`eks-workload-identity.yaml`](../../../modules/tenant-platform/iac/eks-workload-identity.yaml) |
| Load balancer controller | `kube-system` | `aws-load-balancer-controller` | [`eks-addons-aws.yaml`](../../../modules/tenant-platform/iac/eks-addons-aws.yaml) |
| Velero | `velero` | `velero` | same |
| CSI drivers | `kube-system` | EBS and Mountpoint accounts | same |

Current knowledge trust condition:

```yaml
Condition:
  StringEquals:
    aws:RequestTag/kubernetes-namespace: knowledge
    aws:RequestTag/kubernetes-service-account: projector
    aws:RequestTag/eks-cluster-name: !Ref ClusterName
```

Current Bedrock trust condition:

```yaml
Condition:
  StringEquals:
    aws:RequestTag/kubernetes-namespace: inference
    aws:RequestTag/kubernetes-service-account: model-gateway
    aws:RequestTag/eks-cluster-name: !Ref ClusterName
```

`eks-root.yaml` defaults `SolutionNamespace` to `solutions`. The GitOps storefront example places the product ServiceAccount in `apps`. Those two names already disagree.

Current implementation docs that name the old namespaces:

- [`.docs/implementation/eks.md`](../../implementation/eks.md)
- [`.docs/implementation/bedrock.md`](../../implementation/bedrock.md)
- [`.docs/setup/modules/tenant-platform/runbooks/09-install-tenant-eks.md`](../../setup/modules/tenant-platform/runbooks/09-install-tenant-eks.md)

## Target namespace contract

One customer environment remains one AWS account and one cluster `red-rover-<clientId>-<environmentId>`.

| Namespace | Role | AWS identity from this repository |
| --- | --- | --- |
| `foundations` | Hub, graph, harness, LiteLLM, foundations interface | Knowledge roles and Bedrock gateway role |
| `data` | Foundation ClickHouse and NATS | None in the current templates. ClickHouse backup identity stays a later GitOps/platform gap |
| `<clientId>` | That client's running products | None. Client pods call the foundations interface |
| `<clientId>-data` | That client's data stores | None from this design. Client data access stays inside the cluster through foundations or the client application path defined by GitOps |
| `identity`, `observability`, operator namespaces, `kube-system`, `flux-system`, `velero` | Cluster platform | Unchanged add-on identities |

Example for client `acme`, environment `primary`:

- `foundations`
- `acme`
- `acme-data`
- `data`

Retire these workload namespace names: `apps`, `agents`, `knowledge`, `inference`, `solutions`.

```mermaid
flowchart TB
  subgraph cluster [Tenant cluster]
    Foundations[foundations]
    ClientApps["clientId application namespace"]
    ClientData["clientId-data"]
    FoundationData[data]
  end

  ClientApp[Client products] --> ClientApps
  ClientStores[Client data stores] --> ClientData
  HubGraphHarness[Hub Graph Harness LiteLLM interface] --> Foundations
  ClickHouseNats[ClickHouse and NATS] --> FoundationData

  ClientApps -->|"interface only"| Foundations
  ClientApps --> ClientData
  Foundations --> FoundationData
  Foundations --> S3[S3 document lake and queue]
  Foundations --> Bedrock[Bedrock endpoints]
```

## AWS access flow

```mermaid
sequenceDiagram
  participant Client as Client pod in clientId
  participant Iface as interface.foundations.svc
  participant Found as Foundation workload
  participant AWS as S3 SQS Bedrock

  Client->>Iface: cluster HTTP
  Iface->>Found: internal foundations call
  Found->>AWS: Pod Identity
  Note over Client,AWS: Client namespace has no Pod Identity association for S3, SQS, or Bedrock
```

Knowledge projector, runtime, and gateway keep their current S3, KMS, and SQS permissions. Only the namespace tag and association namespace change from `knowledge` to `foundations`.

The Bedrock gateway keeps ServiceAccount `model-gateway`. Only the namespace tag and association namespace change from `inference` to `foundations`.

Solution workload identity currently grants named ServiceAccounts S3, secrets, and parameters. That grant is direct AWS access from a product namespace. This design removes that path for client applications. `eks-workload-identity.yaml` stays in the tree only if a later design names a foundations ServiceAccount that must reach AWS. Client product ServiceAccounts are not solution accounts.

## New and enhanced

### New

- Pod Identity associations for knowledge and the Bedrock gateway in namespace `foundations`
- Documentation of the client AWS rule: client namespaces receive no S3, SQS, Bedrock, Secrets Manager, or SSM identity from these templates
- Handoff text that GitOps must create `foundations`, `<clientId>`, and `<clientId>-data` before the matching pods start

### Enhanced

- Knowledge trust policies and associations: `knowledge` becomes `foundations`
- Bedrock gateway trust policy and association: `inference` becomes `foundations`
- `SolutionNamespace` default: stop using `solutions` for client products
- Runbooks and implementation pages that name `knowledge`, `inference`, and `solutions`

### Unchanged

- Cluster name, node groups, private API, ECR, document buckets, knowledge queue
- Knowledge role permission sets
- Bedrock endpoint, profile, guardrail, and invocation-log resources
- Add-on identities in `kube-system` and `velero`

## Required changes

### `modules/tenant-platform/iac/eks-knowledge.yaml`

Change every knowledge namespace binding to `foundations`.

Trust policy example for the projector:

```yaml
Condition:
  StringEquals:
    aws:RequestTag/kubernetes-namespace: foundations
    aws:RequestTag/kubernetes-service-account: projector
    aws:RequestTag/eks-cluster-name: !Ref ClusterName
```

Association example:

```yaml
ProjectorAssociation:
  Type: AWS::EKS::PodIdentityAssociation
  Properties:
    ClusterName: !Ref ClusterName
    Namespace: foundations
    ServiceAccount: projector
    RoleArn: !GetAtt ProjectorRole.Arn
```

Apply the same namespace change to the runtime and gateway roles and associations. Update the template description from `Namespace knowledge` to `Namespace foundations`.

### `modules/tenant-platform/iac/bedrock.yaml`

```yaml
Condition:
  StringEquals:
    aws:RequestTag/kubernetes-namespace: foundations
    aws:RequestTag/kubernetes-service-account: model-gateway
    aws:RequestTag/eks-cluster-name: !Ref ClusterName
```

```yaml
GatewayAssociation:
  Type: AWS::EKS::PodIdentityAssociation
  Properties:
    ClusterName: !Ref ClusterName
    Namespace: foundations
    ServiceAccount: model-gateway
    RoleArn: !GetAtt GatewayRole.Arn
```

Update the role description, association namespace, and output that currently records `inference`.

### `modules/tenant-platform/iac/eks-workload-identity.yaml` and `eks-root.yaml`

Stop treating client product ServiceAccounts as AWS principals.

Required behavior:

- Default `SolutionNamespace` is no longer `solutions`
- Client application namespaces are not valid `SolutionNamespace` values
- If the nested stack remains, it may associate only a foundations ServiceAccount named by a later design
- Empty `SolutionServiceAccount1` through `_4` continues to install no solution role

Until a later design names a foundations AWS caller, leave the four service-account parameters empty on tenant install.

### Runbooks and setup scripts

Update every operator step that tells the installer to create or wait for namespace `knowledge` or `inference`, including:

- [`.docs/setup/modules/tenant-platform/runbooks/09-install-tenant-eks.md`](../../setup/modules/tenant-platform/runbooks/09-install-tenant-eks.md)
- matching scripts under [`.docs/setup/09-install-tenant-eks/`](../../setup/09-install-tenant-eks/)
- [`.docs/setup/modules/tenant-platform/runbooks/08-install-tenant-platform.md`](../../setup/modules/tenant-platform/runbooks/08-install-tenant-platform.md) where it names solution namespace defaults

The EKS install runbook should say: GitOps creates `foundations` before knowledge or LiteLLM pods start. Knowledge Pod Identity is `projector`, `semantic-runtime`, and `semantic-gateway` in `foundations`. Bedrock gateway identity is `model-gateway` in `foundations`.

### Implementation documentation

After implementation, update current-state pages so they describe `foundations` rather than `knowledge` and `inference`. That update is implementation close-out, not part of this design publication.

## Data model

No CloudFormation resource types or stack outputs change shape. Namespace strings inside trust policies, associations, and one Bedrock output change value.

## References needed for implementation

| Artifact | Why |
| --- | --- |
| Kubernetes tab, `red-rover-foundation/.docs/red-rover-foundation.drawio` | Requirements |
| [`eks-knowledge.yaml`](../../../modules/tenant-platform/iac/eks-knowledge.yaml) | Knowledge namespace bindings |
| [`bedrock.yaml`](../../../modules/tenant-platform/iac/bedrock.yaml) | Gateway namespace bindings |
| [`eks-workload-identity.yaml`](../../../modules/tenant-platform/iac/eks-workload-identity.yaml) | Solution namespace default |
| [`eks-root.yaml`](../../../modules/tenant-platform/iac/eks-root.yaml) | Parameter default and nested stack wiring |
| GitOps companion design | Namespace objects and ServiceAccount names that must match these associations |
| [`.docs/implementation/eks.md`](../../implementation/eks.md) | Current identity table |
| [`.docs/implementation/handoff.md`](../../implementation/handoff.md) | What Flux consumes after this stack |

## Tests

This repository has no CloudFormation test suite today. Implementation should add checks that fail when a template still binds knowledge or Bedrock identity to the retired namespaces.

Recommended checks:

1. Render or grep `eks-knowledge.yaml` and assert `kubernetes-namespace: foundations` on all three roles, and `Namespace: foundations` on all three associations.
2. The same assertion on `bedrock.yaml` for `model-gateway`.
3. Assert `eks-root.yaml` no longer defaults `SolutionNamespace` to `solutions`.
4. After a review-account update, `aws eks list-pod-identity-associations` shows knowledge and gateway associations in `foundations`.
5. A client ServiceAccount in `<clientId>` has no Pod Identity association.

## Lint and related checks

Review the CloudFormation against the repository's current template style: nested stacks, `!Sub` names, Pod Identity trust conditions, and no long-lived access keys.

Recommended checks, without adding a new required language:

- Parse every changed template as YAML
- Run the account-aware CloudFormation validation already used for this repository, if the operator environment has it
- Confirm IAM policy documents still name the same bucket, queue, and key resources
- Confirm no template grants a client namespace `sts:AssumeRole` through Pod Identity

Do not add a large new lint stack for this namespace string change. The useful check is that every namespace literal that identifies a foundation AWS caller is `foundations`.
