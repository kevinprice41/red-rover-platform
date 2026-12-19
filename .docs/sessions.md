# Sessions and roles

Every install step names the account and the identity that may run it. The administration console uses the same sessions.

![Sessions and roles](visuals/sessions.svg)

```mermaid
flowchart LR
  Root["Root user"]
  Setup["setup-admin + MFA"]
  IDC["Identity Center administrator"]
  CTExec["AWSControlTowerExecution"]
  TenantRole["RedRoverTenantPlatformExecution"]
  Owned["Customer-owned administrator"]

  Root -->|"steps 1-2 bootstrap"| Setup
  Setup -->|"landing zone"| IDC
  IDC -->|"vend and tag"| CTExec
  CTExec -->|"deploy catalog role"| TenantRole
  Owned -->|"customer-owned proof and later stacks"| TenantRole
```

## Who signs in

| Work | Session |
| --- | --- |
| Create the management account and protect root | Root user, then stop using root |
| Create `setup-admin` | Root CloudShell |
| Organizations, security accounts, landing zone | `setup-admin` with MFA |
| Identity Center administrator, vend accounts, tag records | Named Identity Center administrator in the management account |
| Catalog role, foundation role, proof stack, tenant stacks in a vended account | `AWSControlTowerExecution` in that account, assumed from the management session |
| CloudFormation that creates tenant resources | `RedRoverTenantPlatformExecution` in the customer environment |
| Customer-owned proof and later customer-owned stacks | Administrator in the account the customer owns |
| Home Region outage, enter a member account | `red-rover-regional-recovery` assumes `AWSControlTowerExecution` through a healthy Region STS endpoint |

## Rules

- Do not put access keys in the administration console. Live mode uses the process credential chain.
- `setup-admin` is removed after Identity Center has a named administrator.
- `RedRoverFoundationExecution` is only for the proof. Network, edge, and EKS use `RedRoverTenantPlatformExecution`.
- A customer-owned account has no trust to a Red Rover principal.
- Operator day-to-day access is the Identity Center assignment of `RedRoverAdministrator` on that account. The assignment does not carry to the next account.

The console session table is in [admin/README.md](admin/README.md). Recovery access is in [design/recovery.md](design/recovery.md).
