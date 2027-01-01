# 002 Namespace identity enforcement

| Field | Value |
| --- | --- |
| sequence | `002` |
| date | 2027-01-01 |
| title | Namespace identity enforcement |
| supersedes | none |
| baseline | [`001`](../001/README.md) accepted design, plus the current CloudFormation, runbooks, and verify script after the `001` implementation |
| repository | `red-rover-platform` |
| status | implemented |

Repository history: [`../README.md`](../README.md).

## Requirements artifacts

- Grill of enhancement `001`, accepted recommendations for platform identity:
  - `SolutionNamespace` may be only `foundations`
  - tenant verify fails when a client application namespace has any Pod Identity association
  - the EKS runbook runs `check-namespace-identity.py` before the stack update
- Grill of enhancement `002`:
  - the EKS runbook verify paragraph names the client-namespace association check
- Kubernetes tab of [`red-rover-foundation/.docs/red-rover-foundation.drawio`](/Users/kevinprice41/Development/RedRover/red-rover-foundation/.docs/red-rover-foundation.drawio)
- Companion `001` designs in `red-rover-gitops` and `red-rover-local`

## Documents

| Document | Contents |
| --- | --- |
| [design.md](design.md) | Current identity guards, target enforcement, template and runbook changes, tests, lint |

Companion enhancements for the same change:

- `red-rover-gitops/.docs/tech-design/002/`
- `red-rover-local/.docs/tech-design/002/`

This repository still does not create Kubernetes namespaces. It tightens the AWS identity half of the `001` contract so a client namespace cannot become a solution identity namespace, and so install and verify prove that rule.
