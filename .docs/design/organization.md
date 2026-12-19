# Organization

The organization is created once. Customer environments are accounts inside it. This page ties [management account](../modules/management-account/README.md) and [Control Tower](../modules/control-tower/README.md) together.

![Organization topology](../visuals/organization.svg)

## What is created once

![Install sequence](../visuals/install-sequence.svg)

| Step | Outcome |
| --- | --- |
| [01 AWS account](../modules/management-account/runbooks/01-aws-account.md) | `red-rover-management`, root protected, home Region and platform failover Region recorded |
| [02 IAM administrator](../modules/management-account/runbooks/02-iam-administrator.md) | Temporary `setup-admin` with MFA |
| [03 Organizations](../modules/control-tower/runbooks/03-organizations-and-security-accounts.md) | Organizations, Security OU, audit and log archive |
| [04 Landing zone](../modules/control-tower/runbooks/04-landing-zone.md) | One landing zone, Identity Center, central logging, Config, security roles |
| [05 Identity Center administrator](../modules/control-tower/runbooks/05-identity-center-administrator.md) | Named administrator; `setup-admin` removed |
| [06 Customer environment](../modules/control-tower/runbooks/06-customer-environment.md) | Customers OU and the first vended account |

## Landing zone versus tenant platform

![Platform layers](../visuals/layers.svg)

| | Control Tower landing zone | Tenant platform |
| --- | --- | --- |
| How many | One for the organization | One configuration store in every customer environment, plus one install per listed solution |
| Where | Management account, Security OU, Customers OU | Inside each customer environment |
| What it does | Governance, guardrails, Identity Center, Account Factory, Customers baseline | Account store, then networks, DNS, certificates, identity, stores, EKS, Bedrock |
| Creates VPCs or EKS | No | When the record lists those solutions |

Control Tower enrolls each customer environment and writes the deployment record. It does not provision that account’s network or cluster.

## Accounts

| Account | Created by | Holds |
| --- | --- | --- |
| Management | [Runbook 01](../modules/management-account/runbooks/01-aws-account.md) | Home Region, Control Tower, Identity Center, Account Factory |
| Log archive | [Runbook 03](../modules/control-tower/runbooks/03-organizations-and-security-accounts.md) | Organization CloudTrail bucket, replicated to the failover Region |
| Audit | Same | Delegated admin for GuardDuty, Security Hub, and Inspector |
| Customer environment | Account Factory in [runbook 06](../modules/control-tower/runbooks/06-customer-environment.md) | One client environment |
| Customer-owned | The customer | Same release, outside the organization |

There is no production OU and no nonproduction OU. `EnvironmentId` is the environment name.

## Vending one environment

```mermaid
sequenceDiagram
  participant Admin as Identity Center administrator
  participant CT as Control Tower
  participant Acct as New account

  Admin->>CT: Resolve baselines and Account Factory
  Admin->>CT: Register Customers OU once
  Admin->>CT: Vend account with Account Factory
  CT-->>Acct: Account id
  Admin->>Acct: Verify parent OU
  Admin->>Acct: Tag clientId, environmentId, solutions
  Admin->>Acct: Assign RedRoverAdministrator
  Admin->>Acct: Deploy RedRoverTenantPlatformExecution
```

The Customers OU is created once. A second environment is a second account in that same OU. The account email must be unique. The break-glass SSO user is a Red Rover operator.

Tags written on the account:

- `red-rover:clientId`
- `red-rover:environmentId`
- `red-rover:solutions`

Recovery on the first vend is `az`. This step does not install a failover Region.

## Home Region and the second Region

The landing zone is created in the home Region. After the platform failover Region is on the setup record, a landing-zone update adds that Region to `governedRegions` before any environment uses a regional recovery mode. Organization-wide Backup stays off. Each environment carries its own vault.

Identity Center stays in the home Region. When that Region is down, operators use the regional recovery user. See [recovery](recovery.md).

## Sessions

![Sessions and roles](../visuals/sessions.svg)

Detail: [sessions.md](../sessions.md).

## Templates

- [landing-zone.yaml](../../modules/control-tower/iac/landing-zone.yaml)
- [workload-ou.yaml](../../modules/control-tower/iac/workload-ou.yaml)
- [workload-account.yaml](../../modules/control-tower/iac/workload-account.yaml)

## Related documents

- [Ownership](ownership.md)
- [Tenant environment](tenant-environment.md)
- [Walkthrough](../operations/walkthrough.md)
- [Admin console](../admin/README.md) — covers step 6
