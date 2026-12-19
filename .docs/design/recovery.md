# Recovery

A customer environment runs in one AWS account and one active Region. Two Availability Zones inside that Region are the default. A Region failure is a separate decision on the deployment record: a failover Region in the same account, with one writer and an operator promotion.

The full contract is [disaster recovery](../modules/disaster-recovery/design.md). Current templates implement mode `az` only.

![Recovery modes](../visuals/recovery-modes.svg)

## Failure domains

| Domain | What stays up | Recovery |
| --- | --- | --- |
| One Availability Zone | The other zone’s subnets, endpoints, and nodes. S3 is regional. | Reschedule an EBS volume from a snapshot into the surviving zone. |
| Active Region | Nothing in that Region | A mode other than `az`. Git remains the cluster desired state. |
| Home Region | Environments whose active Region is still healthy. IAM is global. | Identity Center, Account Factory, and the landing-zone API are unavailable. |
| Delete or corruption | The Region itself | Object versioning, the vault, Git, and dumps in the backup bucket. |

Data that must remain in one Region stays on mode `az`.

## Modes

| | `az` | `backup-restore` | `warm-standby` |
| --- | --- | --- | --- |
| Region loss | Not a target | RPO 24 hours. RTO 24 hours to serve, plus any dump restore that runs longer. | Object RPO 15 minutes. Dump RPO is the dump interval. EBS RPO 1 hour. RTO 1 hour to serve traffic that does not wait on a long dump restore. |
| AZ loss | The other zone | Same | Same |
| Pre-built in the failover Region | Nothing | Vault, keys, secret replicas, ECR replication, release replica | The same, plus solutions at standby size, bucket replication, and hourly EBS copies |
| Public DNS in normal operation | Alias to the active load balancer | Same | Alias stays on the active load balancer |

Active-active writers are outside this design.

## What the environment installs

| Mode | Active Region | Failover Region |
| --- | --- | --- |
| `az` | Daily vault, 35 days, tag `red-rover:backup=daily` | Nothing |
| `backup-restore` | The same plan, plus a copy action. Secret replicas, parameter copies, and ECR replication. | Vault, vault CMK, secrets CMK. No VPC and no cluster until promotion. |
| `warm-standby` | The same, plus cross-Region replication and an hourly EBS-only rule | Solutions at standby size. Public alias stays on the active load balancer. |

S3 names are global. Failover buckets do not reuse active names. EKS does not stretch across Regions. A second cluster exists only for `warm-standby`.

## Promotion

Operator-initiated. There is no automatic failback.

1. Confirm the active Region should stop taking writes.
2. `backup-restore`: install the release in the failover Region and restore the latest vault points. `warm-standby`: scale the workload nodes and confirm replication lag.
3. Restore logical dumps where the chart defines one.
4. Point the public alias at the failover load balancer.
5. Swap `region` and `recovery.failoverRegion` on the record.

## Organization control plane

The landing zone is created in the home Region. After the platform failover Region is recorded, `governedRegions` lists both before any environment uses a regional mode.

Identity Center stays in the home Region. The path that remains during a home-Region outage is IAM user `red-rover-regional-recovery` in the management account:

- MFA required. Password and MFA device in the company vault. No access key in this repository.
- Permission is `sts:AssumeRole` on `AWSControlTowerExecution` in member accounts, and nothing else.
- The assume-role call uses the STS endpoint in a Region that is still up.

While the home Region is down, new environments cannot be vended. Environments already running in a healthy Region keep running.

Customer-owned accounts are outside this organization. Their own administrators are the recovery path.

## Related documents

- [Organization](organization.md)
- [Tenant environment](tenant-environment.md)
- [Disaster recovery design](../modules/disaster-recovery/design.md)
- [GitOps handoff](gitops-handoff.md)
