# Operator guide

This is the page-by-page path from an empty AWS account to the first customer network. Follow it in order. Each page says which session to use, which scripts to run, and what the finished state looks like.

This guide stops at the network. DNS, certificates, load-balancer association, EKS, and Bedrock come after you confirm this path works.

![Install sequence](../visuals/install-sequence.svg)

## How the work is split

| Steps | How you do them |
| --- | --- |
| 1. AWS account | AWS console. No scripts |
| 2–5. Administrator, organization, landing zone, Identity Center | Scripts in [`.docs/setup`](../setup/README.md), plus the Identity Center console |
| 6–8. Vend, foundation proof, network | Administration console. The same steps also have CLI scripts if you need them |

The console does not create the management account, the landing zone, or the Identity Center administrator. Finish those first.

## Pages

| Page | What you finish |
| --- | --- |
| [Before you start](00-before-you-start.md) | Company mailboxes, vault, workstation, and the setup record |
| [1. AWS account](01-aws-account.md) | `red-rover-management`, root protected |
| [2. IAM administrator](02-iam-administrator.md) | Temporary `setup-admin` with MFA |
| [3. Organization](03-organizations.md) | Organizations, Security OU, log archive, audit |
| [4. Landing zone](04-landing-zone.md) | Control Tower `ACTIVE`, Identity Center enabled |
| [5. Identity Center administrator](05-identity-center.md) | Named administrator; `setup-admin` removed |
| [6. Start the admin console](06-start-admin.md) | Console running; live session is the Identity Center administrator |
| [7. Vend the first environment](07-vend-environment.md) | Customers OU, first account, operators, catalog role |
| [8. Foundation proof](08-foundation-proof.md) | Same release in the vended account and a customer-owned account |
| [9. Install the network](09-network.md) | Phase A: VPC, stores, and account baseline |
| [Setup record](record.md) | One place to copy every value the later pages need |

## Sessions

![Sessions and roles](../visuals/sessions.svg)

Use the identity named on each page. Do not put access keys in the admin console. After step 5, sign in through the Identity Center start URL, not the IAM user URL.

## Stop point

When [Install the network](09-network.md) is done, stop and confirm the VPC, endpoints, and stores. The next work is edge and EKS, which this console does not install yet.
