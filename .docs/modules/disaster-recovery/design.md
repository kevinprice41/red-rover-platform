# Disaster recovery and failover regions

![Recovery modes](../../visuals/recovery-modes.svg)

A customer environment runs in one AWS account and one active Region. Two Availability Zones inside that Region are the default. A Region failure is a separate decision on the deployment record: a failover Region in the **same account**, with one writer and an operator promotion.

Organization-wide Control Tower backup stays off. The recovery copy is the environment’s own AWS Backup vault. A vended account and a customer-owned account use the same modes. Customer-owned accounts do not join the Red Rover landing zone; they still name a failover Region on the record and install the same release there.

Current templates implement mode `az` only. The regional modes below are the contract. They are not in the templates yet.

## Decision

| Choice | Decision |
| --- | --- |
| Home Region | Recorded when the management account is created. Control Tower, Identity Center, and the organization log bucket live here. Default `us-east-1`. |
| Platform failover Region | The second Region the landing zone governs. Default `us-west-2` when the home Region is `us-east-1`. |
| Active Region | `region` on the deployment record. The stacks that are serving. For a vended account it is a governed Region. |
| Failover Region | `recovery.failoverRegion` on that same record. Same account. Omitted when the mode is `az`. |
| Account boundary | Unchanged. A second environment is a second account. A failover Region is not a second account and not a second environment. |
| Writer | One Region accepts writes. Route 53 follows the operator. Health checks raise alarms. They do not move the record. |
| Default mode | `az`. |
| Keys | Single-Region CMKs. A copy re-encrypts with a CMK in the destination Region. Replica secrets use a CMK in the failover Region. |

```text
Red Rover management account          home Region: landing zone, Identity Center
├── Security OU
│   ├── Log archive                   log bucket replicated to the failover Region
│   └── Audit                         detective-control admin in each governed Region
└── Customers OU
    └── One account per environment
          ├── Active Region           the release that is serving
          └── Failover Region         vault, and stacks only when the mode builds them

Customer-owned account                same two Regions, no Red Rover landing zone
```

## Failure domains

| Domain | What stays up | Recovery |
| --- | --- | --- |
| One Availability Zone | The other zone’s subnets, endpoints, and nodes. S3 is regional. | An EBS volume is still in one zone. Reschedule it from a snapshot into the surviving zone. Two node groups do not make a volume multi-AZ. |
| Active Region | Nothing in that Region: EKS, buckets, keys, interface endpoints, regional certificates. | A mode other than `az`. Git remains the cluster desired state. |
| Home Region (control plane) | Environments whose active Region is still healthy. IAM is global. | Identity Center, Account Factory, and the landing-zone API are unavailable. Operators enter member accounts with the regional recovery user below. New log files into the home-Region log bucket pause until that Region returns. |
| Delete or corruption | The Region itself. | Object versioning, the 35-day vault, Git, and the logical dumps in the backup bucket. A regional mode keeps a second copy of those recovery points. |

Data that must remain in one Region stays on mode `az`. The record then has no failover Region, and nothing in that environment is copied out of the active Region.

## Recovery modes

Objectives are the targets the mode is built for. A database whose own dump is daily cannot beat that interval, even when object replication is faster. ClickHouse rows are restored from the daily `BACKUP` under `clickhouse/` on the backup bucket. Cluster storage after the Flux handoff is described in [the GitOps handoff](../../design/gitops-handoff.md). Volumes that chart excludes from Velero are not recovered from the Velero prefix.

| | **`az`** | **`backup-restore`** | **`warm-standby`** |
| --- | --- | --- | --- |
| Region loss | Not a target. | RPO 24 hours. RTO 24 hours to serve, plus any dump restore that runs longer than the platform install. | Object RPO 15 minutes. Dump RPO is the dump interval (ClickHouse: 24 hours). EBS RPO 1 hour. RTO 1 hour to serve traffic that does not wait on a long dump restore. |
| AZ loss | The other zone. | Same. | Same. |
| Corruption | Versioning and the in-Region vault, 35 days. | Same, plus the copied vault. | Same, plus the copied vault. Replication will copy a bad overwrite; the vault point from before that overwrite is the restore. |
| Pre-built in the failover Region | Nothing. | Vault, vault CMK, secret replicas, ECR replication, release replica. | The same, plus the solutions on the record at standby size, bucket replication, and hourly EBS copies. |
| Public DNS during normal operation | Alias to the active load balancer. | Alias to the active load balancer. | Alias to the active load balancer. The standby load balancer is not on the public name. |

`backup-restore` promotion installs the same release into the failover Region, restores the vault into new buckets and volumes, restores logical dumps, then moves DNS.

`warm-standby` promotion scales the standby node groups, confirms replication, restores any volume the replicated buckets do not already hold, then moves DNS. The standby cluster may reconcile the same Git repository. It does not attach the public hostname until promotion.

Active-active writers are outside this design. EKS, the documents key, and the object stores are regional, and the environment has one writer.

### Record

```json
"recovery": {
  "mode": "warm-standby",
  "failoverRegion": "us-west-2",
  "failoverNetworks": [
    {
      "name": "primary",
      "cidr": "10.80.0.0/16",
      "zones": ["us-west-2a", "us-west-2b"]
    }
  ]
}
```

`mode` `az` omits `failoverRegion` and `failoverNetworks`. A regional mode requires both. Each failover network uses the size, exposure, and optional paths of the active network with the same name, and supplies its own CIDR and zones. CIDRs do not overlap the active networks, so a later hybrid link can see both. VPN and Direct Connect attachments are regional. They are created in the failover Region only when that failover network includes the same objects.

`region` on the record is the writer. `ClientId` and `EnvironmentId` stay immutable. Promotion swaps `region` and `recovery.failoverRegion` after the new Region is serving. That swap is inventory. It does not create an account.

For a vended account both Regions are in the landing zone’s governed set. A Region is added to that set before any record names it. The default governed set is the home Region and the platform failover Region. Another pair, such as two European Regions, is a landing-zone update first. Each governed Region runs Config and the detective controls in every enrolled account.

A customer-owned account picks any two Regions the release supports and applies the account baseline in each. Red Rover does not govern those Regions.

### What moves

| Data | `az` | `backup-restore` | `warm-standby` |
| --- | --- | --- | --- |
| Environment store, design-assets store, mount bucket | Versioning. Daily vault. Tag `red-rover:backup=daily`. Keep 35 days. | The same plan, plus a copy action into a vault of the same name in the failover Region. Keep 35 days there too. | Cross-Region replication with Replication Time Control, onto buckets the standby stacks create. The daily vault copy stays. |
| Backup bucket (`velero/`, `clickhouse/`, other logical dumps) | Same tag, so the daily vault includes it. The live `clickhouse/` prefix expires at 14 days. The vault keeps the recovery point for 35. | Copy the vault. Restoring this bucket is how those dumps leave the Region. Copying the bucket does not copy EBS snapshots. | Replicate the bucket. The dump interval is still the RPO for those rows. |
| EBS volumes | Velero snapshots where the chart includes the volume. Restore into the other zone. | Daily AWS Backup of volumes tagged `red-rover:backup=daily`, copied with the vault. | An additional hourly rule, EBS only, same tag, kept 7 days, copied hourly. |
| Secrets under `/red-rover/<clientId>/<environmentId>/` | Regional Secrets Manager. | A replica of each secret in the failover Region, encrypted with that Region’s secrets key. | Same. |
| Parameters under `/red-rover/<clientId>/<environmentId>/` | Regional Parameter Store `String` values. | A copy of each parameter in the failover Region. | Same. |
| ECR | Regional repositories. | Replication into the failover Region for this environment’s repositories. | Same. |
| EKS | One private cluster, two zones. | No cluster until promotion. Git plus the restored backup bucket rebuild it. | A second private cluster. System nodes stay up. Workload desired size is 0. |
| Route 53 public zone | One zone in the account. Alias to the active ALB. | The alias is updated at promotion. | The alias is updated at promotion. Drills use `drill.<environmentDomain>`. |
| ACM, WAF | Regional, in the active Region. | Issued with the promotion install. | Issued in both Regions when the standby is installed. |
| Bedrock | The model ids on the record, via the runtime endpoint in the active Region. | The failover Region must offer those ids, or the record lists `bedrock.failoverModelIds`. | The standby gets its own runtime endpoint. Cross-Region inference profiles stay a separate, opt-in latency feature. |

S3 bucket names are global. The failover Region cannot reuse the active bucket names. Document-store buckets already take a generated name per stack. The EKS mount and backup buckets are named explicitly and omit the Region; a regional mode adds the Region to those names. Workloads read names from stack outputs.

Restore order for a logical dump is the dump in the backup bucket. The copied EBS snapshot is the restore when the chart has no dump. A crash copy of the ClickHouse volume is not the restore while a `clickhouse/` dump exists.

Delete-marker replication is on for warm standby, so the standby matches the writer. An accidental delete is repaired from the vault point taken before the delete, not from the replica.

The backup vault is not compliance-locked, in either Region.

### Promotion

Operator-initiated. The same steps run in reverse for a planned failback, after the impaired Region is healthy and replication has been turned around. There is no automatic failback.

1. Confirm the active Region should stop taking writes. If it is still reachable, stop writers before the failover Region accepts them.
2. `backup-restore`: install the release in the failover Region, then restore the latest vault recovery points into the new buckets and volumes. `warm-standby`: scale the workload nodes and confirm replication lag is inside the mode’s RPO.
3. Restore logical dumps where the chart defines one (ClickHouse `RESTORE` from `clickhouse/`). Keycloak uses its rehearsed `pg_dump` when one has been taken; otherwise restore the copied EBS snapshot. Compare counts before the public name moves.
4. Point the public alias at the failover load balancer. Alias records already use a 60-second TTL.
5. Swap `region` and `recovery.failoverRegion` on the record. Flux in the new Region is the writer. The old Region becomes the copy target only after it can accept replication again.

A private environment has no public alias. Promotion still swaps the writer and the internal name follows the failover network.

### Drills

An environment on `backup-restore` or `warm-standby` drills once a quarter. Red Rover operations run it for a vended account. The customer runs it for a customer-owned account.

The drill restores the latest vault recovery point into the failover Region, or, for warm standby, serves a synthetic request on `drill.<environmentDomain>` without moving the public name. It records the start time, the recovery point chosen, and the time the check passed. Listing recovery points is not a drill.

The monthly ClickHouse rehearsal in the active cluster stays as it is. It does not prove the failover Region.

Failed backup-copy jobs notify the operator topic. For warm standby, replication pending longer than 15 minutes notifies the same topic.

## Organization control plane

The landing zone is created in the home Region with that Region governed. After the platform failover Region is on the setup record, a landing-zone update sets `governedRegions` to both. That update baselines every enrolled account in the new Region. Do it before the first environment uses a regional mode.

Organization backup in the landing-zone manifest stays disabled. A central vault would be a second mechanism, and a customer-owned account cannot use it.

The organization trail already covers member accounts in every Region. Its bucket is in the log archive account, in the home Region. That bucket replicates to a bucket in the failover Region in the same log archive account. Versioning stays on. This keeps the retained log when the home Region is lost. It does not keep new deliveries flowing while that Region is down.

GuardDuty, Security Hub, and Inspector delegated administration are registered in each governed Region. The account baseline’s regional controls (EBS encryption by default, IMDSv2, Access Analyzer, the detectors, Inspector) are applied in every Region the environment uses, not only the home Region.

### Identity Center is the home Region

Signing in through Identity Center, vending an account, and calling the landing-zone API all require the home Region. A healthy workload Region does not provide a second Identity Center.

The Account Factory SSO user remains the break-glass person for a normal outage. That user is still Identity Center, so a home-Region outage removes it too.

The path that remains is an IAM user `red-rover-regional-recovery` in the management account:

- MFA required. The password and the MFA device are in the company vault. No access key in this repository.
- Permission is `sts:AssumeRole` on `AWSControlTowerExecution` in member accounts, and nothing else.
- The assume-role call uses the STS endpoint in a Region that is still up (`sts.<failover-region>.amazonaws.com`). Each vended account leaves the regional STS endpoint enabled in every governed Region.
- Use of this user notifies the security contact. It is not the daily operator path.

`AWSControlTowerExecution` already exists in each vended account and trusts the management account. Customer-owned accounts are outside this organization. Their own administrators are the recovery path. This user is not created in their account.

While the home Region is down, new environments cannot be vended. Environments already running in the failover Region, or in any Region that is still up, keep running.

## Release artifacts

The publisher replicates the versioned release prefix into the failover Region. A promotion install reads that replica. It does not depend on a bucket in the impaired Region. A customer-owned install that already mirrors the release mirrors it in both Regions.

## Where the contract is applied

| Module | What it owns |
| --- | --- |
| [Management account](../management-account/runbooks/01-aws-account.md) | Record the home Region and the platform failover Region. |
| [Control Tower](../control-tower/) | Govern both Regions. Keep organization backup off. Replicate the log archive. Register detective-control admins per Region. Hold the regional recovery user. |
| [Deployment foundation](../deployment-foundation/design.md) | One account, one or two Regions, same release. Handoff includes the recovery record. |
| [Tenant platform](../tenant-platform/design-environment.md) | The `recovery` object, vault copy, replication, secrets, DNS, and the baseline in each Region the environment uses. |
| [Tenant EKS](../tenant-platform/design-eks.md) | No stretched cluster. Second cluster only for warm standby. ECR replication. EBS tags. Velero stays the in-Region cluster path. |
