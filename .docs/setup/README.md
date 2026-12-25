# Setup scripts

These are the operator scripts for the first organization and the first customer network. Run them from the repository root unless a guide page says to upload a directory to CloudShell.

The comprehensive walkthrough is [.docs/guide](../guide/README.md). CloudFormation templates stay in [`modules/`](../../modules/).

| Directory | When you run it | Session |
| --- | --- | --- |
| [02-iam-administrator](02-iam-administrator/) | After the management account exists | Root CloudShell |
| [03-organizations-and-security-accounts](03-organizations-and-security-accounts/) | After `setup-admin` can sign in | `setup-admin` with MFA |
| [04-landing-zone](04-landing-zone/) | After the Security OU accounts exist | `setup-admin` with MFA |
| [05-identity-center-administrator](05-identity-center-administrator/) | After the named administrator can sign in | Identity Center administrator |
| [06-customer-environment](06-customer-environment/) | CLI path for vend. The admin console also covers this | Identity Center administrator |
| [07-foundation-proof](07-foundation-proof/) | CLI path for the release proof. The admin console also covers this | Vended account and a customer-owned account |
| [08-install-tenant-platform](08-install-tenant-platform/) | CLI path for Phase A. The admin console also covers this | Customer environment |

Steps 1–5 are not in the admin console. After Identity Center is ready, use the console for vend, foundation proof, and network unless you need the CLI path.

Edge, EKS, and Bedrock scripts stay in [`modules/tenant-platform/scripts/09-install-tenant-eks`](../../modules/tenant-platform/scripts/09-install-tenant-eks). This setup set stops at the network.
