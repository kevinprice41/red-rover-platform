# Security baseline

The account security baseline installs with Phase A in every environment. It is not a solution flag. Network, storage, and cluster designs already cover flow logs, bucket public-access blocks, KMS rotation, the private EKS API, and IMDSv2 on nodes. This page is the account-level set those pieces do not cover.

The full contract is [design-environment.md](../modules/tenant-platform/design-environment.md#account-security). The template is [account-baseline.yaml](../../modules/tenant-platform/iac/account-baseline.yaml).

![Account security baseline](../visuals/security-baseline.svg)

## Already provided for a vended account

Control Tower turns these on for every account in the Customers OU. This platform does not create a second copy.

| Control | Where it lives |
| --- | --- |
| Organization CloudTrail for management events | Log archive account |
| AWS Config recorder and landing-zone controls | Security OU and Customers OU |
| Security roles used by the audit account | Audit account |
| Operator sign-in | IAM Identity Center |

A customer-owned account is not in this organization, so the local trail and Config recorder apply only on that path.

## Always on in the environment account

| Control | What the platform sets |
| --- | --- |
| S3 Block Public Access | Account-level block. Each bucket also blocks public access. |
| EBS encryption by default | New volumes use a key. Applied by the install script. |
| IMDSv2 | Account default requires tokens and hop limit 1. |
| CloudTrail data events | Object events on both document stores. Secrets Manager data events under the environment prefix. |
| EKS control-plane logs | API, audit, authenticator, controller manager, and scheduler. |
| Resolver query logs | DNS queries for each VPC, kept 90 days. |
| Access Analyzer | Account analyzer in each Region this environment uses. |
| GuardDuty | S3, EKS, and malware protection. Join the organization admin when it already exists. |
| Security Hub | Foundational Security Best Practices. Join the organization hub when it already exists. |
| Inspector | ECR and EC2 scanning. |
| Security alarms | Root sign-in, console login failures, CloudTrail stopped or deleted, unauthorized API calls. |

Set `OrganizationDelegatedSecurity=true` when the audit account is already the delegated administrator in the Region being installed.

## Network and workload rules

1. No default route from the data or endpoint subnets.
2. Application subnets get a default route only when NAT is on, and that route targets the NAT in the same zone.
3. Secrets endpoint policy limits `GetSecretValue` to principals in this account.
4. Tenant key policies are account-scoped.
5. The EKS API is private. Nodes have no public IPs.
6. Workload AWS calls use Pod Identity temporary credentials.
7. Public HTTPS is fronted by WAFv2 when that path is on.

![Traffic paths](../visuals/traffic-paths.svg)

## Well-Architected defaults

| Pillar | What this environment does |
| --- | --- |
| Operational excellence | Session Manager instead of SSH. DNS query logs. Monthly budget when `AlertEmail` is set. |
| Security | The baseline above, plus Bedrock invoke limited to the gateway role, runtime endpoint, listed profiles, and environment guardrail. |
| Reliability | Two Availability Zones. In-zone NAT when enabled. Versioned object stores. Daily vault, 35 days, tag `red-rover:backup=daily`. |
| Performance efficiency | VPC endpoints keep AWS API calls off the internet. |
| Cost optimization | NAT stays off unless requested. Graviton is the node default. Untagged ECR images expire after 14 days. |
| Sustainability | Graviton. Node groups scale down to their minimum. The admin group can scale to zero. |

Control Tower backup for the organization stays off. This backup plan is the environment’s own recovery copy.

## Related documents

- [Network](network.md)
- [EKS](eks.md)
- [Bedrock](bedrock.md)
- [Recovery](recovery.md)
- [Runbook 08](../modules/tenant-platform/runbooks/08-install-tenant-platform.md)
