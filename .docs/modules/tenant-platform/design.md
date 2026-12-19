# Tenant platform

![Platform layers](../../visuals/layers.svg)

![Nested stacks](../../visuals/nested-stacks.svg)

Solutions installed into a Control Tower–vended customer environment when that account’s deployment record lists them. Every customer environment also receives an account configuration store: Secrets Manager and Parameter Store in that account. The finished install is an AWS environment ready for a Flux repository: configurable networks, DNS, certificates, identity hooks, Bedrock when requested, two object stores, and a private EKS cluster. The capability contract is [design-environment.md](design-environment.md). The same releases install for a vended environment and for a customer-owned account. An account that does not list a solution does not get that stack. The configuration store still installs.

## Control Tower landing zone vs tenant foundation

These are easy to confuse. They are different layers.

| | **Control Tower landing zone** | **Tenant platform (this module)** |
| --- | --- | --- |
| How many? | **One** for the Red Rover organization | **One configuration store in every customer environment, plus one install per solution the account lists** |
| Where? | Management account + Security OU (audit, log archive) + Customers OU | Inside each customer environment |
| What it does | Org governance, guardrails, Identity Center, Account Factory, the Customers baseline | The account configuration store, then the features on that account’s record: networks, DNS, certificates, identity hooks, object stores, EKS, Bedrock |
| Creates VPCs? | No | When `network` is listed |
| Creates EKS? | No | When `eks` is listed |

Control Tower **enrolls** each customer environment (baselines, logging, SSO) and writes the deployment record. It does **not** provision that account’s network or cluster. After Account Factory returns an account ID, automation (or runbooks 08–09) installs the configuration store, then only the solutions the record names.

```text
Control Tower landing zone (once)
  └── Customers OU
        └── Account Factory vends environment A, B, C…
              └── account configuration store (Secrets Manager and Parameter Store)
              └── solutions listed on that account
                    networks, stores, DNS, certificates, identity hooks
                    → EKS, and Bedrock only when listed
                    → Flux repository is wired after this, not by CloudFormation
```

## Boundary

| Layer | Owner | Responsibility |
| --- | --- | --- |
| Control Tower / Account Factory | Hosted cloud team | Vend and govern the **account**, and record which solutions it gets |
| Tenant platform release | Platform team | Versioned CloudFormation roots **inside** that account, one per solution group |
| Product workloads | Product / client teams | Consume stack outputs (subnets, roles, buckets, secrets prefix, parameters prefix, cluster, Ingress host) |

Future automation is: **vend account → install the configuration store → read its solution list → install those releases** (see [automation.md](automation.md)).

## Environment contract

One **customer environment** → one account in the Customers OU. A second environment for the same client is a second account. `EnvironmentId` is that environment’s name. It is not a stage, and it is never `production` or `nonproduction`.

### Solutions

The deployment record’s `solutions` list is the only selector. The Customers OU is the same for every account.

| Solution | Stack | Install when |
| --- | --- | --- |
| `network` | `tenant-root` network | `network` is listed. One or more VPCs from `networks[]`. The Secrets Manager and SSM endpoints install with the VPC. The configuration store is already in the account. |
| `storage` | `tenant-root` document store | `storage` is listed. Environment bucket and design-assets bucket. |
| `edge` | `edge-root` | `edge` is listed. DNS, certificates, and WAF from the record. Requires `network`. |
| `identity` | identity on `edge-root` | `identity` is listed. `cognito` creates a user pool. `broker` records the upstream provider list for Flux. |
| `eks` | `eks-root` | `eks` is listed. Requires `network`. |
| `bedrock` | `bedrock.yaml` plus the network endpoints | `bedrock` is listed. Requires `network` and `eks`. Runtime and control-plane endpoints, application inference profiles, guardrail, and gateway role. The gateway Deployment is Flux. |

Skip a root when the record does not name it. Do not stamp VPC, EKS, or Bedrock onto every account with a StackSet. `account-root` is not a solution. It installs in every customer environment after the catalog role exists. Feature flags inside a solution (`firewall`, `vpn`, `directConnect`, `privateCa`) create resources only when their object is present. See [design-environment.md](design-environment.md).

### Inventory inputs (automation parameters)

| Field | Example | Use |
| --- | --- | --- |
| `ClientId` | `acme` | Tags, secrets path, parameters path, role names, cluster name |
| `EnvironmentId` | `primary` | Environment name. Tags, secrets path, parameters path, resource names. Not a stage. |
| `solutions` | `network`, `storage`, `edge`, `identity`, `eks`, `bedrock` | Which roots this account receives |
| `networks` | one or more VPC objects | CIDR, size, exposure, firewall, VPN, Direct Connect. See [design-environment.md](design-environment.md). |
| `EnvironmentDomain` | `primary.acme.platform.example` | DNS + ACM + Ingress host |
| `ExposureMode` | `private` \| `public-gateway` | On each network. `public-gateway` is required for a public ALB. |
| `ZoneA` / `ZoneB` | `us-east-1a` / `us-east-1b` | Two AZs in the active Region |
| `recovery` | `az` | Failover Region in this account when the mode is `backup-restore` or `warm-standby`. See [disaster recovery](../disaster-recovery/design.md). |
| `FlowLogBucketArn` | `arn:aws:s3:::…` | VPC flow log destination |
| `S3PrefixListId` | `pl-…` | Regional S3 managed prefix list |
| `AppHostname` | `app.primary.acme.platform.example` | ACM + Ingress (defaults to `app.<EnvironmentDomain>`) |

See [automation.md](automation.md) for the machine-readable inventory shape and Account Factory → install sequence.

### Stable outputs (consumers and automation)

Account store: `TenantKeyArn`, `SecretsPrefix`, `ParametersPrefix`, secrets and parameters role ARNs.

Phase A: one `VpcId` per network, tier subnet IDs, security group IDs, S3, Secrets, and SSM endpoint IDs, environment and design-assets bucket names and role ARNs. `tenant-root` re-exports `TenantKeyArn` and `SecretsPrefix` from the account store.

Phase B edge: private and public zone IDs, one certificate ARN per hostname, Web ACL ARN when WAF is on.

Phase B EKS: cluster name, ARN, endpoint, node groups, ECR URIs, mount and backup buckets, LBC role, GitOps access entry, GitHub OIDC provider, image-publisher role.

Phase B Bedrock, when listed: runtime and control-plane endpoint ids, gateway role ARN, application inference profile ARNs, guardrail ARN and version.

The Flux handoff is the combined set in [design-environment.md](design-environment.md#flux-handoff).

## Components

| Component | Phase | Behavior |
| --- | --- | --- |
| **Configuration store** | Always | Secrets Manager and Parameter Store in this account. Prefix `/red-rover/${ClientId}/${EnvironmentId}/`. Tenant CMK, read and admin roles. Not a solution flag. |
| **VPC** | A | One or more VPCs, common tiers, size preset, private or public gateway. Optional Network Firewall, Site-to-Site VPN, and Direct Connect association. Secrets Manager and SSM endpoints when the VPC exists. |
| **Object stores** | A | Environment bucket and design-assets bucket |
| **Account security** | A | Always. Public-access and encryption defaults, CloudTrail data events, Access Analyzer, GuardDuty, Security Hub, Inspector, DNS query logs, security alarms. Organization trail and Config stay with Control Tower for a vended account. |
| **Route 53** | B | Private zone always when DNS is on; public zone when requested |
| **ACM** | B | One regional certificate for the application hostname, plus the auth hostname when identity is on. A private CA is specified and is not a template yet. |
| **Identity** | B | `none`, `cognito` (user pool and managed login), or `broker` (upstream provider list for Flux). Operators stay in Identity Center. Workloads stay on Pod Identity. |
| **WAF + Shield** | B | Regional Web ACL when `waf.enabled`; Shield Standard on the ALB |
| **EKS + ECR** | B | Private cluster; system/workload/admin node groups; Pod Identity for add-ons and named solution service accounts; mount and backup buckets; LBC IAM; GitOps access entry; GitHub OIDC publisher role |
| **Bedrock** | B | Runtime and control-plane VPC endpoints, application inference profiles for the model ids on the record, guardrail, invocation-log destination, and the gateway role |
| **ALB (ingress)** | Flux | Created by the load balancer controller from the repository Ingress, associated with the Web ACL |
| **Recovery** | A, extended when the mode is regional | Daily vault in the active Region. A regional mode adds the failover Region in this account. Templates implement `az` only. |

Full configuration store, network, DNS, certificate, identity, storage, and Bedrock contract: [design-environment.md](design-environment.md). Compute: [design-eks.md](design-eks.md).

## Exposure modes

- **`private`** — No internet gateway route. Public-edge subnets exist (reserved address space) but have no IGW path. Not sufficient for a public ALB.
- **`public-gateway`** — Internet gateway and routes on the public-edge route table only. Workload, endpoint, and data tables stay private. Required before a public Ingress works. The templates still accept the earlier value `public-edge` as this mode.

## Phased delivery

1. **Account store, then Phase A** — `account-root` installs Secrets Manager and Parameter Store in every customer environment. Then, when listed, networks, both object stores, and the account baseline (`tenant-root`): data-event trail, GuardDuty, Security Hub, Inspector, Access Analyzer, AWS Backup, and the budget. Runbook 08.
2. **Phase B** — DNS, certificates, identity, and WAF (`edge-root`); EKS (`eks-root`); Bedrock endpoints, profiles, guardrail, and gateway role (`bedrock.yaml`) when listed. Runbook 09.
3. **Phase C** — Pipeline: inventory JSON → Account Factory into Customers → install each root the record lists → emit the Flux handoff.
4. **After the handoff** — a private runner installs Flux and points it at `red-rover-gitops`. GitHub Actions then publishes images and opens promotion pull requests. Flux applies the merge. That repository is not applied by this module.

Regional recovery is specified in [disaster recovery](../disaster-recovery/design.md). Mode `az` is what these phases install today. `backup-restore` and `warm-standby` reuse the same roots in the failover Region and are not separate templates yet.

## Security baseline

1. No default route from the data or endpoint subnets. Application subnets get a default route only when `EnableNat` is true, and that route targets the NAT gateway in the same Availability Zone.
2. Security groups connect the tiers. The external edge group accepts TCP 443 from the internet only when exposure is `public-gateway`. The internal edge group accepts the application group, a peered application group, and the hybrid client prefix. The application group accepts those edge groups on the workload port, opens TCP 443 to the endpoint group and the S3 prefix list, and opens ClickHouse ports 8123, 8443, and 9000 to the data group. The data group accepts those ports from the application group and replication ports 9000 and 9009 from itself. S3, KMS, Secrets, SSM, Logs, ECR, EKS, STS, EC2, and ELB stay on VPC endpoints. Bedrock Runtime and the Bedrock control plane are added on those same endpoint subnets when `bedrock` is listed.
3. Secrets endpoint policy limits `GetSecretValue` to principals in this account. The SSM endpoint allows Session Manager and Parameter Store reads for principals in this account.
4. Tenant secrets key and documents key policies are account-scoped; IAM on the managed roles grants use. Parameter Store holds `String` values only.
5. The environment bucket and the design-assets bucket are versioned, TLS-only, public access blocked, and SSE-KMS.
6. The environment role cannot write the design-assets bucket. The design-assets reader cannot write. The publisher writes only the prefixes it is granted, starting with `documentation/`.
7. EKS API endpoint is private. Public application traffic enters only via an ALB on a network whose exposure is `public-gateway`. A private environment uses an internal load balancer.
8. Nodes use IMDSv2 (hop limit 1) so a pod cannot use the node role. Add-ons and named solution service accounts use Pod Identity temporary credentials. A solution account can reach only `workloads/<service-account>/` on the two object stores, the matching secrets prefix, and the matching parameters prefix.
9. The load balancer security group is the only ingress to the node security group on the workload port. Nodes have no public IPs. A peered network reaches workloads through the workload security group reference, not through the external edge group.
10. Public HTTPS path is fronted by WAFv2 (managed rules + rate limit + logging); Shield Standard on the ALB.
11. S3 Block Public Access and EBS encryption are on at the account. IMDSv2 is the account default.
12. Object-level CloudTrail events are on for both buckets. Secrets Manager data events are on for secrets under the environment prefix. Parameter reads stay management events on the organization trail. A vended account does not record management events again. A customer-owned account sets `IncludeManagementEvents` so the same trail records those too. Config for a vended account stays with Control Tower.
13. GuardDuty, Security Hub (Foundational Security Best Practices), Inspector, and IAM Access Analyzer are enabled or joined to the organization admin when that admin already exists.

## Relation to other modules

- [deployment-foundation](../deployment-foundation/) — portable release / dual-path ownership model this module follows.
- [control-tower](../control-tower/) — **one** org landing zone, the Customers OU, and Account Factory; vends the account and records its solution list. This module fills that account.
- [disaster-recovery](../disaster-recovery/) — failover Region, recovery modes, and the home-Region control-plane limits. The active install in this module is one Region until the record says otherwise.
