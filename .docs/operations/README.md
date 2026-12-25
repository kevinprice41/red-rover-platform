# Operations

Install the platform with the numbered runbooks, or with the administration console for the steps the console already covers. Both paths use the same templates and the same AWS order.

![Install sequence](../visuals/install-sequence.svg)

![Sessions and roles](../visuals/sessions.svg)

## Before any live change

1. Read [architecture](../architecture.md) and [sessions](../sessions.md).
2. Run commands from the repository root unless a runbook step says otherwise.
3. Keep CloudShell or the local shell on the home Region unless the runbook names another Region.
4. Review every CloudFormation change set before execute.
5. Write down the handoff the runbook asks for: account id, Region, role ARNs, stack outputs.

## Two ways to operate

| Path | Use |
| --- | --- |
| [Operator guide](../guide/README.md) | Page-by-page path from an empty account through the first network |
| [Walkthrough](walkthrough.md) | First organization, first environment, and any step the console does not cover yet |
| [Administration console](../admin/README.md) | Vend a customer environment, prove the foundation release, install Phase A network |

The console starts in rehearsal. Switch to live only when you intend to change AWS.

## Current coverage

| Step | Runbook | Console |
| --- | --- | --- |
| 1–5 | Organization bootstrap | Not in the console |
| 6 | Vend customer environment | Environments page |
| 7 | Foundation proof | Foundation proof page |
| 8 | Account store and Phase A | Network page covers Phase A after the catalog role exists |
| 9 | Edge, EKS, Bedrock | Not in the console yet |

## Implementation locations

Templates: [`modules/`](../../modules/). Operator scripts for steps 2–8: [`.docs/setup`](../setup/README.md). Step 9 scripts: [`modules/tenant-platform/scripts/09-install-tenant-eks`](../../modules/tenant-platform/scripts/09-install-tenant-eks). Console: [`admin/app/`](../../admin/app/).
