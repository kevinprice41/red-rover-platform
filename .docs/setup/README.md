# Setup

Operator path for the organization and the first customer environment.

| Path | What it is |
| --- | --- |
| [guide/](guide/README.md) | Page-by-page path from an empty account through the first network |
| [modules/](modules/README.md) | Numbered runbooks for steps 1–9 |
| `02-iam-administrator/` through `09-install-tenant-eks/` | Scripts those pages run |

CloudFormation templates stay in [`modules/`](../../modules/). Current-state architecture is in [implementation](../implementation/README.md).

| Directory | When you run it | Session |
| --- | --- | --- |
| [02-iam-administrator](02-iam-administrator/) | After the management account exists | Root CloudShell |
| [03-organizations-and-security-accounts](03-organizations-and-security-accounts/) | After `setup-admin` can sign in | `setup-admin` with MFA |
| [04-landing-zone](04-landing-zone/) | After the Security OU accounts exist | `setup-admin` with MFA |
| [05-identity-center-administrator](05-identity-center-administrator/) | After the named administrator can sign in | Identity Center administrator |
| [06-customer-environment](06-customer-environment/) | Vend the first environment | Identity Center administrator |
| [07-foundation-proof](07-foundation-proof/) | Prove the release on both paths | Vended account and a customer-owned account |
| [08-install-tenant-platform](08-install-tenant-platform/) | Account store and Phase A | Customer environment |
| [09-install-tenant-eks](09-install-tenant-eks/) | Edge, EKS, and Bedrock | Customer environment |
