# 001 Kubernetes namespace structure

| Field | Value |
| --- | --- |
| sequence | `001` |
| date | 2027-01-01 |
| title | Kubernetes namespace structure |
| supersedes | none |
| baseline | [`.docs/implementation/`](../../implementation/README.md) |
| repository | `red-rover-platform` |
| status | implemented |

Repository history: [`../README.md`](../README.md).

## Requirements artifacts

- Kubernetes tab of [`red-rover-foundation/.docs/red-rover-foundation.drawio`](/Users/kevinprice41/Development/RedRover/red-rover-foundation/.docs/red-rover-foundation.drawio)
- Reference Architecture tab of the same file, for the Foundation Applications that occupy the foundations namespace
- [`red-rover-platform/todo.md`](../../../todo.md): review and change namespace design and security, foundation

## Documents

| Document | Contents |
| --- | --- |
| [design.md](design.md) | Requirements, current identity bindings, target namespace contract, CloudFormation and runbook changes, tests, lint |

Companion enhancements for the same change:

- `red-rover-gitops/.docs/tech-design/001/`
- `red-rover-local/.docs/tech-design/001/`

This repository does not create Kubernetes namespaces. It binds Pod Identity to namespace and ServiceAccount names, and it leaves the cluster ready for GitOps.
