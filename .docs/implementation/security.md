# Security baseline

Current account baseline from `account-baseline.yaml`, plus the network and cluster controls already installed with Phase A and EKS.

![Account security baseline](../visuals/security-baseline.svg)

## Already provided for a vended account

Control Tower turns on organization CloudTrail, Config, and security roles. A customer-owned account creates its own trail and recorder.

## Always on in the environment account

| Control | What the platform sets |
| --- | --- |
| S3 Block Public Access | Account-level block |
| EBS encryption by default | Applied by the install script |
| IMDSv2 | Account default requires tokens |
| CloudTrail data events | Document stores and secrets under the environment prefix |
| EKS control-plane logs | API, audit, authenticator, controller manager, scheduler |
| Access Analyzer, GuardDuty, Security Hub, Inspector | Enabled or joined to the organization admin |
| Security alarms | Root sign-in, console failures, CloudTrail changes, unauthorized API calls |

Set `OrganizationDelegatedSecurity=true` when the audit account is already the delegated administrator.

## Network and workload rules

1. Data and endpoint route tables have no default route.
2. Application subnets get a default route only when NAT is on.
3. The EKS API is private. Nodes have no public IPs.
4. Workload AWS calls use Pod Identity.
5. Public HTTPS is fronted by WAF when that path is on.

Macie is not part of this baseline.
