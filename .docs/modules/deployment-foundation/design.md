# AWS deployment foundation

This document defines how Red Rover Engineering installs platform infrastructure in AWS so the same release works for many customer environments Red Rover vends, and for a customer who installs into an account they already own.

![Release and change set](../../visuals/release-and-console.svg)

Read this contract after [ownership](../../design/ownership.md). Operator proof is [runbook 07](runbooks/07-foundation-proof.md).

The setup guides under [management-account](../management-account/) and [control-tower](../control-tower/) runbooks are the operator steps. This document is the model those steps implement. Finish [Set up the AWS account](../management-account/runbooks/01-aws-account.md) and [Create the IAM administrator](../management-account/runbooks/02-iam-administrator.md) before any landing-zone work.

## Decision

| Choice | Decision |
| --- | --- |
| Hosted customer environments | AWS Organizations + Control Tower Account Factory under the Red Rover management account. One Customers OU. No production or nonproduction OU. |
| Product environment packaging | One versioned CloudFormation root stack per environment (account + Region). A regional recovery mode installs that same root again in the failover Region. |
| Regional recovery | Mode `az` by default: two Availability Zones, daily vault in the active Region. `backup-restore` or `warm-standby` adds a failover Region in the same account. See [disaster recovery](../disaster-recovery/design.md). |
| Customer-owned install | Same published CloudFormation release; the account the customer already owns and an execution role they control; no trust to a Red Rover principal |
| Infrastructure language for this boundary | CloudFormation (not CDK, not Terraform) for the first implementation |

Control Tower belongs on the **hosted** path only. A customer who installs Red Rover into their own account does not need Red Rover’s landing zone, and Red Rover does not need membership in their organization.

## What “multi-tenant” means here

Red Rover has two different tenancy questions. Keep them separate.

### 1. Installation ownership (this document)

Who owns the AWS account and who is allowed to create or update the platform stack?

| Mode | Account | Who deploys | Who operates the stack |
| --- | --- | --- | --- |
| **Customer environment** | Account inside the Red Rover organization, vended by Control Tower into the Customers OU | Red Rover release pipeline using a deployment role in that account | Red Rover operations |
| **Customer-owned install** | Account the customer already owns (standalone or in their org) | Customer administrator using a role they control | Customer operations |

Both modes install the **same** release artifacts. The difference is account preparation and who holds the execution role.

### 2. Application tenants (later product design)

How product data and agents isolate customers inside a running environment is a separate concern. It does not change the AWS installation model below. Do not conflate “one Kubernetes cluster serving many app tenants” with “one CloudFormation release per environment.”

### Environment isolation rule

**One customer environment → one AWS account.** That account is the billing, blast-radius, and operations boundary. A second environment for the same client is a second account under the same Customers OU. Control Tower does not classify accounts as production or nonproduction.

A failover Region is a second Region in that same account, not a second account. The active Region is the writer. Promotion swaps which Region is active. The mode and the failover Region are on the deployment record ([disaster recovery](../disaster-recovery/design.md)). Mode `az` has no second Region.

The account’s deployment record lists the solutions installed in it (network, edge, EKS, and later products). Every customer environment receives the same baseline: enrollment, operator access, a CloudFormation role that can deploy the catalog, and an account configuration store (Secrets Manager and Parameter Store in that account). Solutions install only when the record lists them.

A customer-owned install is already one account under their governance. Red Rover does not place that account in the Red Rover organization.

```text
Red Rover management account
├── Security OU
│   ├── Log archive
│   └── Audit
└── Customers OU
    └── One account per customer environment

Customer-owned AWS account(s)             ← outside Red Rover org
└── Same solution releases                ← customer-owned install
```

## Why CloudFormation

Landing zone, OU baselines, and Account Factory expose CloudFormation resources. The portable environment release is also CloudFormation. One change-set workflow covers hosted automation and customer console or CLI installs.

| Option | Role in this foundation |
| --- | --- |
| **CloudFormation** | Required for Control Tower resources and for the portable environment root |
| **CDK** | Not used for this boundary. It still synthesizes to CloudFormation and would force a shared bootstrap and toolchain on customer-owned installs |
| **Terraform / AFT** | Deferred. Useful only if the team already runs an account-vending pipeline with its own state backend |

Later application modules inside an environment may use CDK if the team prefers it. They must still ship as artifacts the environment root can install without requiring the customer to run CDK.

## Release model

One publisher builds an immutable release. Two kinds of installers consume it.

```text
Publisher
  └─ uploads root + nested templates + digests to a versioned S3 prefix
        ├─ Hosted installer  → change set in the vended customer environment
        └─ Customer-owned installer → change set in the account the customer already owns
```

Rules:

1. **One root template** is the entry point. Nested stacks compose the environment.
2. **Account and Region** come from the installer’s session and CloudFormation pseudo parameters, not from hard-coded IDs in the templates.
3. **Parameters** carry only environment-specific inputs (environment id, DNS names, optional existing resource ids).
4. **Execution role** lives in the target account, trusts `cloudformation.amazonaws.com`, and holds the permissions for that release. Hosted and customer roles differ only in who may assume or pass them.
5. **No Red Rover principal** is required in a customer-owned account. If the customer blocks cross-account S3 reads, they mirror the verified release into their own bucket and point nested URLs there.

Upgrades create a change set against the existing root with a new release URL. Deleting the root retires the environment. Closing or reassigning an AWS account is a separate account-owner decision.

## Hosted path (vended customer environment)

Use this path for environments Red Rover operates for clients.

1. Management account already exists (`red-rover-management`) with a temporary IAM administrator.
2. Enable Organizations (all features). Create the Security OU and the audit and log-archive accounts.
3. Create the Control Tower service roles, then deploy the landing zone in the home Region.
4. Replace the temporary IAM administrator with an IAM Identity Center administrator.
5. Register the Customers OU under Control Tower. This is the only workload OU.
6. Vend each customer environment with Account Factory into Customers. Tag `clientId`, `environmentId`, and `solutions` on the account.
7. Ensure the catalog CloudFormation execution role exists in that account (StackSet on Customers, or the vend step for the first account). Assign the operator permission set to the account.
8. Hand off **account ID**, **active Region**, **recovery record**, **execution role ARN**, and the **solution list**.
9. Install the solutions that list names. Skip a solution the record does not include.

Each new environment repeats steps 6–9. The landing zone and the Customers OU are created once.

## Customer-owned path (install in an account they already own)

Use this path when the customer owns the AWS account and the running stack.

1. Customer selects an account and Region that meet the release prerequisites (and their own org controls, if any).
2. Customer creates a CloudFormation execution role with the permissions listed in the release manifest.
3. Customer (or Red Rover, only if they grant access) publishes or mirrors the release objects into storage that role can read.
4. Customer reviews a change set for the environment root and executes it.
5. Customer owns upgrades, rollback, and recovery on their schedule. The recovery mode on the record is the same contract as a vended environment.

Red Rover’s Control Tower and Account Factory are not involved. The customer never joins the Red Rover organization for this path.

## Initial scope

Prove packaging and ownership before network, cluster, or data design.

| In scope now | Out of scope until the proof passes |
| --- | --- |
| Management account + temporary admin (setup `01`, `02`) | Private VPC and endpoints |
| Organizations, Control Tower landing zone, Identity Center admin | EKS, storage, DNS, certificates |
| Customers OU + one customer environment | Further environments beyond the first vend |
| Catalog CloudFormation execution role in that account | Full client provisioning pipeline |
| Minimal proof release: root + one nested marker stack | Application runtimes and agent harness |
| Same proof release installed in a **second, independent** customer-owned account | Billing productization and marketplace packaging |

### Proof acceptance

1. Publish proof release `0.1.0` to a versioned S3 prefix.
2. Install it in the first customer environment with the hosted execution role. Record stack ID and release output.
3. Install the **same** template URLs in an independent customer-owned account with a local execution role. Record a different stack ID and the same release output.
4. Publish `0.2.0`, update both stacks through change sets, and confirm in-place update of the marker.
5. Delete both proof stacks. Confirm the customer environment remains enrolled in Customers and org logging remains intact.
6. Only then continue with the private network and later platform stacks as nested children of the same root pattern.

## Setup sequence

Follow the ordered walkthrough in [../README.md](../README.md). Steps 1–7:

| Step | Setup guide | Templates | Outcome |
| --- | --- | --- | --- |
| 1 | [`01-aws-account`](../management-account/runbooks/01-aws-account.md) | — | Management account, root protected, home Region recorded |
| 2 | [`02-iam-administrator`](../management-account/runbooks/02-iam-administrator.md) | — | Temporary `setup-admin` with MFA |
| 3 | [`03-organizations-and-security-accounts`](../control-tower/runbooks/03-organizations-and-security-accounts.md) | — | Org + Security OU + audit + log archive |
| 4 | [`04-landing-zone`](../control-tower/runbooks/04-landing-zone.md) | [`landing-zone.yaml`](../../../modules/control-tower/iac/landing-zone.yaml) | Governed home Region |
| 5 | [`05-identity-center-administrator`](../control-tower/runbooks/05-identity-center-administrator.md) | — | Named admin; remove `setup-admin` |
| 6 | [`06-customer-environment`](../control-tower/runbooks/06-customer-environment.md) | [`workload-ou.yaml`](../../../modules/control-tower/iac/workload-ou.yaml), [`workload-account.yaml`](../../../modules/control-tower/iac/workload-account.yaml) | Customers OU + first customer environment |
| 7 | [`07-foundation-proof`](runbooks/07-foundation-proof.md) | [`execution-role.yaml`](../../../modules/deployment-foundation/iac/execution-role.yaml), [`environment-root.yaml`](../../../modules/deployment-foundation/iac/environment-root.yaml), [`environment-proof.yaml`](../../../modules/deployment-foundation/iac/environment-proof.yaml) | Vended environment + customer-owned install proven |

## Clear rules to keep

1. **Hosted multi-tenant = one customer environment per account under the Customers OU.** A second environment is a second account. There is no production OU and no nonproduction OU.
2. **Customer-owned install = same CloudFormation release, their account, their role**, no Red Rover org membership.
3. **One environment root stack per Region the environment installs.** Promote by change set to a new release URL. A second Region is the same release, installed again, when the recovery mode builds it there.
4. **Handoff is always account ID + active Region + recovery record + execution role ARN + solution list.** Everything before that handoff is account preparation; everything after is the configuration store, then the solutions that list names. Mode `az` still hands off a recovery record; its failover Region is empty.
5. **Install a solution only when the deployment record lists it.** The configuration store is not a solution. Do not start VPC, EKS, or data templates until the proof release has been installed both ways.
