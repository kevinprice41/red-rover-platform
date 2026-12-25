# Walkthrough

Follow the [operator guide](../guide/README.md) for the page-by-page path through the first network. Complete each runbook before opening the next. Operator scripts for steps 2–8 live under [`.docs/setup`](../setup/README.md). Step 9 scripts stay in `modules/tenant-platform/scripts/09-install-tenant-eks/`. Run commands from the repository root.

![Install sequence](../visuals/install-sequence.svg)

```mermaid
flowchart TB
  S1["1. AWS account"]
  S2["2. IAM administrator"]
  S3["3. Organizations and security accounts"]
  S4["4. Control Tower landing zone"]
  S5["5. Identity Center administrator"]
  S6["6. Customers OU and first environment"]
  S7["7. Foundation proof"]
  S8["8. Tenant platform Phase A"]
  S9["9. Edge, EKS, Bedrock"]
  H["Flux handoff"]

  S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7 --> S8 --> S9 --> H
```

Read [deployment foundation](../modules/deployment-foundation/design.md) before step 3. Read [tenant platform](../modules/tenant-platform/design.md) before step 8. Read [EKS](../modules/tenant-platform/design-eks.md) before step 9. Read [recovery](../design/recovery.md) for Availability Zone loss versus a failover Region.

| Step | Runbook | Session | What you get |
| --- | --- | --- | --- |
| 1 | [Set up the AWS account](../modules/management-account/runbooks/01-aws-account.md) | Root, then stop using root | `red-rover-management`, root protected, home Region, platform failover Region |
| 2 | [Create the IAM administrator](../modules/management-account/runbooks/02-iam-administrator.md) | Root CloudShell | Temporary `setup-admin` with MFA |
| 3 | [Create the organization and security accounts](../modules/control-tower/runbooks/03-organizations-and-security-accounts.md) | `setup-admin` | Organizations, Security OU, audit, log archive |
| 4 | [Deploy the Control Tower landing zone](../modules/control-tower/runbooks/04-landing-zone.md) | `setup-admin` | One landing zone in the home Region |
| 5 | [Create the Identity Center administrator](../modules/control-tower/runbooks/05-identity-center-administrator.md) | Identity Center | Named administrator; `setup-admin` removed |
| 6 | [Register the Customers OU and vend a customer environment](../modules/control-tower/runbooks/06-customer-environment.md) | Identity Center administrator | Customers OU, first account, tags, catalog role |
| 7 | [Install the foundation proof](../modules/deployment-foundation/runbooks/07-foundation-proof.md) | Vended account and a customer-owned account | Dual-path install, upgrade, and delete |
| 8 | [Install tenant platform](../modules/tenant-platform/runbooks/08-install-tenant-platform.md) | Customer environment | Account store, then VPC and document stores when listed |
| 9 | [Install tenant EKS and edge](../modules/tenant-platform/runbooks/09-install-tenant-eks.md) | Customer environment | DNS, certificates, WAF, private EKS, ECR, Bedrock when listed |

## After step 9

Record the [Flux handoff](../design/gitops-handoff.md). A private runner installs Flux and points it at `red-rover-gitops`. This repository does not apply that GitOps repository.

## Later environments

Steps 1–5 and the Customers OU run once. Each later environment repeats steps 6, 8, and 9. Step 7 is the acceptance gate for the release, not a step every later environment must repeat unless the release contract changed.

## Customer-owned install

Skip steps 1–6. The customer prepares the account and the execution role, mirrors the release if needed, and installs the same roots. Start at the foundation proof, then the account store and the solutions on the record.
