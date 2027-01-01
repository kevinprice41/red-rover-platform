# Namespace identity enforcement

## Requirements overview

Enhancement `001` moved knowledge and Bedrock Pod Identity to `foundations` and changed the `SolutionNamespace` default from `solutions` to `foundations`. The grill of that implementation accepted three remaining platform rules:

1. `SolutionNamespace` is valid only when it is `foundations`. A client application namespace is not a solution identity namespace.
2. Tenant verify fails when any Pod Identity association exists in the client application namespace.
3. The EKS install runbook runs the namespace identity check before the stack update.

Client applications still reach AWS only through the foundations interface. This enhancement does not add a new AWS caller.

## Current state

`eks-root.yaml` and `eks-workload-identity.yaml` default `SolutionNamespace` to `foundations`. The parameter still accepts any DNS-label namespace, including `acme`.

```yaml
SolutionNamespace:
  Type: String
  Default: foundations
```

[`04-install-eks-root.sh`](../../../.docs/setup/09-install-tenant-eks/04-install-eks-root.sh) defaults `SOLUTION_NAMESPACE` to `foundations` and passes the value through. It does not reject another namespace.

[`05-verify-tenant-eks.sh`](../../../.docs/setup/09-install-tenant-eks/05-verify-tenant-eks.sh) checks knowledge associations in `foundations` and the gateway association in `foundations`. It does not list associations in the client application namespace.

[`check-namespace-identity.py`](../../../modules/tenant-platform/scripts/check-namespace-identity.py) asserts the `001` template strings. The EKS runbook does not tell the operator to run it.

Tenant install still leaves `SOLUTION_SERVICE_ACCOUNT_1` through `_4` empty.

## Target identity contract

| Rule | Target |
| --- | --- |
| Knowledge projector, runtime, gateway | `foundations`, unchanged from `001` |
| Bedrock `model-gateway` | `foundations`, unchanged from `001` |
| `SolutionNamespace` | only `foundations` |
| Solution service accounts | remain empty on tenant install |
| Client namespace `<clientId>` | no Pod Identity association |

```mermaid
flowchart TB
  Install[EKS install]
  Check[check-namespace-identity.py]
  Stack[eks-root]
  Verify[verify tenant EKS]
  ClientNS["client namespace"]

  Check --> Install
  Install --> Stack
  Stack --> Verify
  Verify -->|"no associations"| ClientNS
  Stack -->|"SolutionNamespace=foundations"| Foundations[foundations]
```

```mermaid
sequenceDiagram
  participant Op as Operator
  participant Check as check-namespace-identity.py
  participant CFN as eks-root
  participant Verify as 05-verify-tenant-eks.sh
  participant EKS as Pod Identity

  Op->>Check: run before stack update
  Check-->>Op: templates bind foundations only
  Op->>CFN: SOLUTION_NAMESPACE=foundations
  CFN-->>Op: reject any other namespace
  Op->>Verify: after GitOps creates namespaces
  Verify->>EKS: list associations in CLIENT_ID
  EKS-->>Verify: empty
```

## New and enhanced

### New

- CloudFormation `AllowedValues` that accept only `foundations` for `SolutionNamespace`
- Install-script guard that fails when `SOLUTION_NAMESPACE` is not `foundations`
- Verify step that fails when the client application namespace has any Pod Identity association
- Runbook step that runs `check-namespace-identity.py` before `eks-root`

### Enhanced

- `eks-root.yaml` and `eks-workload-identity.yaml` `SolutionNamespace` parameter
- `04-install-eks-root.sh`
- `05-verify-tenant-eks.sh`
- `09-install-tenant-eks.md`
- `check-namespace-identity.py`, so it also asserts `AllowedValues: foundations`

### Unchanged

- Knowledge and Bedrock trust policies and associations from `001`
- Empty solution service-account parameters
- Add-on identities in `kube-system` and `velero`
- Storefront secrets path and GitOps namespace objects

## Required changes

### `modules/tenant-platform/iac/eks-root.yaml` and `eks-workload-identity.yaml`

```yaml
SolutionNamespace:
  Type: String
  Default: foundations
  AllowedValues:
    - foundations
```

Keep the nested-stack wiring. Do not add a client namespace to `AllowedValues`.

### `04-install-eks-root.sh`

After the default is applied:

```sh
if [[ "$SOLUTION_NAMESPACE" != "foundations" ]]; then
  printf 'FAIL: SOLUTION_NAMESPACE must be foundations\n' >&2
  exit 1
fi
```

Leave the four service-account variables empty unless a later design names a foundations AWS caller.

### `05-verify-tenant-eks.sh`

After the knowledge association checks, list associations in the client application namespace. The review environment uses `CLIENT_ID=acme`, so the namespace name is `$CLIENT_ID`.

```sh
client_assoc="$(aws eks list-pod-identity-associations --cluster-name "$cluster" --region "$AWS_REGION" \
  --namespace "$CLIENT_ID" \
  --query 'associations[].associationId' --output text)"
if [[ -n "$client_assoc" && "$client_assoc" != "None" ]]; then
  printf 'FAIL: client namespace %s has a Pod Identity association\n' "$CLIENT_ID" >&2
  exit 1
fi
```

Keep the existing `foundations` checks for `projector`, `semantic-runtime`, `semantic-gateway`, and `model-gateway`.

### Runbook

In [`09-install-tenant-eks.md`](../../../.docs/setup/modules/tenant-platform/runbooks/09-install-tenant-eks.md), before `04-install-eks-root.sh`:

```bash
python3 modules/tenant-platform/scripts/check-namespace-identity.py
```

The runbook should say `SOLUTION_NAMESPACE` must stay `foundations`. Client namespaces receive no Pod Identity from this stack.

In the verify section of the same runbook, say that verify fails when `$CLIENT_ID` has any Pod Identity association.

### `check-namespace-identity.py`

Add assertions that both templates contain:

```yaml
AllowedValues:
  - foundations
```

under `SolutionNamespace`. Keep the existing `001` string checks.

## Data model

No stack output shape changes. `SolutionNamespace` remains a string. The allowed value set shrinks to `foundations`.

## References needed for implementation

| Artifact | Why |
| --- | --- |
| [`001` platform design](../001/design.md) | Identity bindings this enhancement tightens |
| [`eks-root.yaml`](../../../modules/tenant-platform/iac/eks-root.yaml) | Parent `SolutionNamespace` parameter |
| [`eks-workload-identity.yaml`](../../../modules/tenant-platform/iac/eks-workload-identity.yaml) | Nested `SolutionNamespace` parameter |
| [`04-install-eks-root.sh`](../../../.docs/setup/09-install-tenant-eks/04-install-eks-root.sh) | Install-time namespace value |
| [`05-verify-tenant-eks.sh`](../../../.docs/setup/09-install-tenant-eks/05-verify-tenant-eks.sh) | Association checks |
| [`check-namespace-identity.py`](../../../modules/tenant-platform/scripts/check-namespace-identity.py) | Template check the runbook will require |
| GitOps companion `002` | Client namespace name that verify inspects |

## Tests

Recommended checks:

1. `python3 modules/tenant-platform/scripts/check-namespace-identity.py` fails if `AllowedValues` is missing or still allows another namespace.
2. `SOLUTION_NAMESPACE=acme bash .docs/setup/09-install-tenant-eks/04-install-eks-root.sh` fails before CloudFormation runs.
3. After a review-account update, verify shows knowledge and gateway associations in `foundations`.
4. Verify fails if any association exists in namespace `$CLIENT_ID`.
5. Empty solution service-account parameters still install no solution role.

## Lint and related checks

- Parse every changed template as YAML
- `sh -n` on the changed install and verify scripts
- Confirm knowledge and Bedrock policy documents still name the same bucket, queue, and key resources
- Confirm no template grants a client namespace Pod Identity

Do not add a new lint stack. The useful check is that `SolutionNamespace` cannot be a client namespace, and that verify looks at `$CLIENT_ID`.
