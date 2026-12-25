# Platform modules

Each module keeps its own design notes and runbooks. CloudFormation lives in [`modules/`](../../modules/) at the repository root. Operator scripts for steps 2–8 live in [`.docs/setup`](../setup/README.md). Step 9 scripts stay with tenant-platform. Later platform work adds a new folder; it does not dump into an existing module unless it belongs there.

The consumer-facing map is [document-map.md](../document-map.md). The ordered install is [walkthrough](../operations/walkthrough.md). Capability pages that tie these contracts together are in [design](../design/README.md).

![Install sequence](../visuals/install-sequence.svg)

![Nested stacks](../visuals/nested-stacks.svg)

## Walkthrough

| Step | Runbook | Module | What you get |
| --- | --- | --- | --- |
| 1 | [Set up the AWS account](management-account/runbooks/01-aws-account.md) | [management-account](management-account/) | `red-rover-management`, root protected, home Region |
| 2 | [Create the IAM administrator](management-account/runbooks/02-iam-administrator.md) | [management-account](management-account/) | Temporary `setup-admin` with MFA |
| 3 | [Create the organization and security accounts](control-tower/runbooks/03-organizations-and-security-accounts.md) | [control-tower](control-tower/) | Organizations, Security OU, audit + log archive |
| 4 | [Deploy the Control Tower landing zone](control-tower/runbooks/04-landing-zone.md) | [control-tower](control-tower/) | One org landing zone |
| 5 | [Create the Identity Center administrator](control-tower/runbooks/05-identity-center-administrator.md) | [control-tower](control-tower/) | Named admin; remove `setup-admin` |
| 6 | [Register the Customers OU and vend a customer environment](control-tower/runbooks/06-customer-environment.md) | [control-tower](control-tower/) | Customers OU + first customer environment |
| 7 | [Install the foundation proof](deployment-foundation/runbooks/07-foundation-proof.md) | [deployment-foundation](deployment-foundation/) | Dual-path CFN install proof |
| 8 | [Install tenant platform](tenant-platform/runbooks/08-install-tenant-platform.md) | [tenant-platform](tenant-platform/) | Account store, then VPC and document store when listed |
| 9 | [Install tenant EKS + edge](tenant-platform/runbooks/09-install-tenant-eks.md) | [tenant-platform](tenant-platform/) | DNS, ACM, WAF, private EKS, ECR, public ALB ingress path |

Read [deployment-foundation/design.md](deployment-foundation/design.md) for a vended customer environment versus a customer-owned install. Read [disaster-recovery/design.md](disaster-recovery/design.md) for Availability Zone loss versus a failover Region. Read [tenant-platform/design.md](tenant-platform/design.md) before step 8. Read [tenant-platform/design-eks.md](tenant-platform/design-eks.md) before step 9.

## Modules

| Module | Responsibility | Implementation |
| --- | --- | --- |
| [management-account](management-account/) | First AWS account and bootstrap admin | [setup scripts](../setup/02-iam-administrator/) |
| [control-tower](control-tower/) | Org landing zone, Account Factory, Customers OU | [iac](../../modules/control-tower/iac/), [setup scripts](../setup/README.md) |
| [deployment-foundation](deployment-foundation/) | Portable release / dual-path install proof | [iac](../../modules/deployment-foundation/iac/), [setup scripts](../setup/07-foundation-proof/) |
| [tenant-platform](tenant-platform/) | Account store, networks, DNS, certificates, identity, stores, EKS, Bedrock, Flux handoff | [iac](../../modules/tenant-platform/iac/), [Phase A scripts](../setup/08-install-tenant-platform/), [step 9 scripts](../../modules/tenant-platform/scripts/09-install-tenant-eks/) |
| [disaster-recovery](disaster-recovery/) | Failover Region, recovery modes, organization control-plane limits | Contract only |

## Conventions

- Global step numbers stay unique across modules.
- Each module has design notes and runbooks in `.docs/modules/<module>/`.
- Templates live in `modules/<module>/iac`. Operator scripts for steps 2–8 live in `.docs/setup`.
- New work gets a new module folder and a row in this README.
