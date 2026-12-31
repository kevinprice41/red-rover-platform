# Client infrastructure cost

This page estimates monthly AWS cost for **one client**. A client is one customer environment in one AWS account.

Pick Extra Small, Small, Medium, Large, or Extra Large. Read what that size is, then read the pieces. The last table is the full breakdown.

Figures are on-demand list prices in `us-east-1` as of 31 December 2026, using a 730-hour month. Kubernetes is `1.37`.

Shared admin for the whole organization is **`$66` per month**. That is Control Tower plus the management, log archive, and audit accounts. It is not part of the client estimate.

## What Extra Small, Small, Medium, Large, and Extra Large mean

Every size is a finished client with `network`, `storage`, `edge`, `identity`, `eks`, and `bedrock`. CloudFormation builds the account, network, buckets, and private cluster. GitOps then runs ClickHouse, the other cluster volumes, Loki, Tempo, Velero, Keycloak, and the rest of the platform.

The EKS network is external facing with an internet gateway and NAT, because Flux needs that path to read GitHub. The Kubernetes API stays private. Application HTTPS uses a public load balancer.

Extra Small and Small both use the template minimum of 3 nodes. Extra Small keeps that floor and scales data, traffic, and Bedrock to a first live client.

| | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| Networks | 1 external-facing network with NAT | 1 external-facing network with NAT | 1 external-facing network with NAT | 2 networks: EKS network external facing with NAT, plus 1 internal private network | 2 networks: EKS network external facing with NAT, plus 1 internal private network |
| Nodes | 3, the template minimum | 3, the template minimum | 7, the template default | 12, between default and maximum | 20, the template maximum |
| Node groups | 1 system, 1 workload, 0 admin, 1 data | 1 system, 1 workload, 0 admin, 1 data | 2 system, 2 workload, 1 admin, 2 data | 3 system, 4 workload, 1 admin, 4 data | 4 system, 8 workload, 2 admin, 6 data |
| vCPU | 6 | 6 | 14 | 24 | 40 |
| Memory | 28 GiB | 28 GiB | 60 GiB | 112 GiB | 184 GiB |
| ClickHouse volume | 100 GiB gp3, GitOps default | 100 GiB gp3, GitOps default | 100 GiB gp3, GitOps default | 250 GiB gp3, expanded | 500 GiB gp3, expanded |
| ClickHouse data used | 5 GB | 20 GB | 60 GB | 150 GB | 350 GB |
| Other cluster volumes | 122 GiB gp3 | 122 GiB gp3 | 122 GiB gp3 | 182 GiB gp3 | 272 GiB gp3 |
| Live S3, excluding ClickHouse backups | 19 GB | 65 GB | 240 GB | 465 GB | 870 GB |
| ClickHouse backups in S3 | 1,825 GB | 7,300 GB | 21,900 GB | 54,750 GB | 127,750 GB |
| Bedrock tokens | 1M in / 0.2M out | 5M in / 1M out | 50M in / 10M out | 100M in / 20M out | 200M in / 40M out |
| Nova 2 Lite tokens | 0.7M in / 0.14M out | 3.5M in / 0.7M out | 35M in / 7M out | 70M in / 14M out | 140M in / 28M out |
| Nova 2 Pro tokens | 0.3M in / 0.06M out | 1.5M in / 0.3M out | 15M in / 3M out | 30M in / 6M out | 60M in / 12M out |
| Bedrock mix | 70% Nova 2 Lite, 30% Nova 2 Pro | same | same | same | same |
| Endpoint traffic | 20 GB | 50 GB | 200 GB | 400 GB on the EKS network, 100 GB on the internal network | 800 GB on the EKS network, 200 GB on the internal network |
| NAT traffic | 8 GB | 20 GB | 80 GB | 160 GB | 300 GB |
| Internet traffic out | 4 GB | 10 GB | 40 GB | 80 GB | 200 GB |
| Public HTTPS requests | 0.5 million | 1 million | 5 million | 10 million | 20 million |

Other cluster volumes are the GitOps claims. Extra Small, Small, and Medium use the GitOps defaults: Prometheus 50 GiB, Grafana 2 GiB, Loki 20 GiB, Tempo 10 GiB, NATS 20 GiB, Keycloak database 20 GiB. Large uses Prometheus 75 GiB, Grafana 2 GiB, Loki 30 GiB, Tempo 15 GiB, NATS 30 GiB, Keycloak database 30 GiB. Extra Large uses Prometheus 100 GiB, Grafana 2 GiB, Loki 50 GiB, Tempo 30 GiB, NATS 40 GiB, Keycloak database 50 GiB.

ClickHouse backup is a daily full `BACKUP` to the backup bucket. The bucket keeps objects 365 days, so stored backup size is used ClickHouse data times 365 after that window fills.

Current templates install the first network and optionally one second peered network. A client with more networks adds another network of the same shape.

## Network

Each network is its own VPC. A private network has no internet gateway. An external-facing network has an internet gateway. NAT is a separate switch on that same network and requires the internet gateway.

Every network gets 13 interface endpoints across two Availability Zones, plus a free S3 gateway. Bedrock adds two more endpoints on the primary network only.

| | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| EKS network endpoints | `$190` | `$190` | `$190` | `$190` | `$190` |
| EKS network NAT and addresses | `$73` | `$73` | `$73` | `$73` | `$73` |
| Bedrock endpoints | `$29` | `$29` | `$29` | `$29` | `$29` |
| EKS network data transfer | `$2` | `$4` | `$17` | `$34` | `$72` |
| Internal network | `$0` | `$0` | `$0` | `$195` | `$200` |
| **Network total** | **`$294`** | **`$296`** | **`$309`** | **`$521`** | **`$564`** |

The internal network is the template second network, named `internal`, with `private` exposure and no NAT. Large is `$190` of endpoints plus `$5` of transfer. Extra Large is `$190` of endpoints plus `$10` of transfer.

## EKS / compute

One private EKS cluster on Kubernetes `1.37`. Standard support is `$0.10` per cluster hour. Node launch templates turn on detailed monitoring. Each node has a 20 GiB gp3 root disk. ClickHouse and the other workload volumes are in Storage.

Every size uses the template instance types. Size changes the node count. Extra Small and Small share the 3-node minimum.

| Group | Instance | vCPU | Memory | Hourly | Monthly each | What runs there |
| --- | --- | --- | --- | --- | --- | --- |
| `system` | `t4g.medium` | 2 | 4 GiB | `$0.0336` | `$24.53` | Flux, load balancer controller, CSI, CoreDNS, operators |
| `workload` | `t4g.large` | 2 | 8 GiB | `$0.0672` | `$49.06` | Product pods, harness, LiteLLM, observability, Keycloak |
| `admin` | `t4g.medium` | 2 | 4 GiB | `$0.0336` | `$24.53` | Break-glass and ops jobs |
| `data` | `r7g.large` | 2 | 16 GiB | `$0.1071` | `$78.18` | ClickHouse and the graph runtime |

Large is 12 nodes: 3 system, 4 workload, 1 admin, 4 data. That is 24 vCPU and 112 GiB.

| Nodes | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| System count | 1 | 1 | 2 | 3 | 4 |
| Workload count | 1 | 1 | 2 | 4 | 8 |
| Admin count | 0 | 0 | 1 | 1 | 2 |
| Data count | 1 | 1 | 2 | 4 | 6 |
| System cost | `$24.53` | `$24.53` | `$49.06` | `$73.58` | `$98.11` |
| Workload cost | `$49.06` | `$49.06` | `$98.11` | `$196.22` | `$392.45` |
| Admin cost | `$0.00` | `$0.00` | `$24.53` | `$24.53` | `$49.06` |
| Data cost | `$78.18` | `$78.18` | `$156.37` | `$312.73` | `$469.10` |
| **Nodes** | **`$151.77`** | **`$151.77`** | **`$328.07`** | **`$607.06`** | **`$1,008.72`** |

| | Extra Small, 3 nodes | Small, 3 nodes | Medium, 7 nodes | Large, 12 nodes | Extra Large, 20 nodes |
| --- | --- | --- | --- | --- | --- |
| Control plane | `$73` | `$73` | `$73` | `$73` | `$73` |
| Nodes | `$152` | `$152` | `$328` | `$607` | `$1,009` |
| Node root disks | `$5` | `$5` | `$11` | `$19` | `$32` |
| Node monitoring | `$3` | `$3` | `$12` | `$22` | `$39` |
| **EKS / compute total** | **`$233`** | **`$233`** | **`$424`** | **`$721`** | **`$1,153`** |

Node monitoring uses 7 detailed-monitoring metrics per node. The first 10 metrics in the account are free. Each remaining metric is `$0.30` per month.

## Storage

Storage is the ClickHouse volume, the other cluster volumes, S3, backups, images, and secrets.

S3 buckets from the architecture:

| Bucket | Holds |
| --- | --- |
| Environment / foundation docs | Platform files, knowledge documents, ClickHouse Parquet export |
| Product documents | Product documentation |
| Access logs | Document-store access logs |
| EKS mount | Mountpoint S3 |
| EKS backup | Velero prefix `velero/`, ClickHouse prefix `clickhouse/` |
| Flow logs | VPC flow logs |
| Trail logs | Account data-event trail |
| Telemetry | Loki and Tempo. GitOps names this bucket. Current CloudFormation does not emit it |

gp3 is billed on provisioned size. S3 is billed on stored size. AWS Backup runs daily for 35 days on resources tagged `red-rover:backup=daily`, including the ClickHouse volume, the other cluster volumes, and the tagged buckets.

| | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| ClickHouse volume | `$8` | `$8` | `$8` | `$20` | `$40` |
| Other cluster volumes | `$10` | `$10` | `$10` | `$15` | `$22` |
| Live S3 and requests | `$2` | `$9` | `$39` | `$77` | `$152` |
| ClickHouse backups in S3 | `$42` | `$168` | `$504` | `$1,255` | `$2,861` |
| AWS Backup of EBS volumes | `$6` | `$7` | `$9` | `$17` | `$31` |
| AWS Backup of tagged S3 buckets | `$92` | `$367` | `$1,101` | `$2,748` | `$6,406` |
| ECR images and Secrets Manager | `$5` | `$5` | `$6` | `$7` | `$8` |
| **Storage total** | **`$165`** | **`$574`** | **`$1,677`** | **`$4,139`** | **`$9,520`** |

The backup bucket is tagged for daily AWS Backup, so the vault keeps a second copy of the ClickHouse backups for 35 days. That vault copy is the largest storage line.

## Security

Security is per client account: GuardDuty, CloudWatch logs, Security Hub, Config, Inspector, KMS, and the data-event trail.

| | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| GuardDuty | `$13` | `$28` | `$112` | `$223` | `$524` |
| CloudWatch logs | `$2` | `$5` | `$20` | `$40` | `$75` |
| Security Hub | `$8` | `$15` | `$40` | `$60` | `$80` |
| Config | `$3` | `$6` | `$18` | `$27` | `$36` |
| Inspector | `$4` | `$4` | `$11` | `$18` | `$29` |
| KMS keys | `$5` | `$5` | `$5` | `$5` | `$5` |
| Trail data events and storage | `$0` | `$1` | `$2` | `$5` | `$10` |
| **Security total** | **`$35`** | **`$64`** | **`$208`** | **`$378`** | **`$759`** |

GuardDuty grows with flow logs, DNS logs, S3 data events, EKS audit logs, and malware scans. Shield Standard is included at `$0`.

## Bedrock

Bedrock is on-demand in this Region. The gateway invokes application inference profiles and sends the environment guardrail on every call. The mix is 70% Nova 2 Lite and 30% Nova 2 Pro.

| Model | Input per 1,000 tokens | Output per 1,000 tokens |
| --- | --- | --- |
| Nova 2 Lite | `$0.00033` | `$0.00275` |
| Nova 2 Pro | `$0.001375` | `$0.011` |

Large uses 100 million input tokens and 20 million output tokens. Lite takes 70 million in and 14 million out. Pro takes 30 million in and 6 million out.

| Tokens | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| Lite input | 0.7M | 3.5M | 35M | 70M | 140M |
| Lite output | 0.14M | 0.7M | 7M | 14M | 28M |
| Pro input | 0.3M | 1.5M | 15M | 30M | 60M |
| Pro output | 0.06M | 0.3M | 3M | 6M | 12M |

| Inference | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| Lite input | `$0.23` | `$1.16` | `$11.55` | `$23.10` | `$46.20` |
| Lite output | `$0.39` | `$1.93` | `$19.25` | `$38.50` | `$77.00` |
| Pro input | `$0.41` | `$2.06` | `$20.63` | `$41.25` | `$82.50` |
| Pro output | `$0.66` | `$3.30` | `$33.00` | `$66.00` | `$132.00` |
| **Inference** | **`$1.69`** | **`$8.45`** | **`$84.43`** | **`$168.85`** | **`$337.70`** |

Guardrails charge content filters at `$0.15` per 1,000 text units and sensitive-information filters at `$0.10` per 1,000 text units. One text unit is up to 1,000 characters. This estimate uses 4 characters per token, so Large processes 480,000 text units.

| Guardrails | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| Text units | 4,800 | 24,000 | 240,000 | 480,000 | 960,000 |
| Content filters | `$0.72` | `$3.60` | `$36.00` | `$72.00` | `$144.00` |
| Sensitive-information filters | `$0.48` | `$2.40` | `$24.00` | `$48.00` | `$96.00` |
| **Guardrails** | **`$1.20`** | **`$6.00`** | **`$60.00`** | **`$120.00`** | **`$240.00`** |

| | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| Inference | `$2` | `$8` | `$84` | `$169` | `$338` |
| Guardrails | `$1` | `$6` | `$60` | `$120` | `$240` |
| **Bedrock total** | **`$3`** | **`$14`** | **`$144`** | **`$289`** | **`$578`** |

The two Bedrock endpoints are in Network, at `$29` per month. Invocation logging keeps metadata. Prompt and completion bodies stay off.

## Extras

Extras are the public load balancer, the internal load balancer on sizes that have the internal network, DNS, and WAF.

| | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| Public load balancer and addresses | `$30` | `$30` | `$35` | `$47` | `$70` |
| Internal load balancer | `$0` | `$0` | `$0` | `$28` | `$40` |
| DNS | `$1` | `$1` | `$1` | `$1` | `$1` |
| WAF | `$9` | `$10` | `$12` | `$15` | `$21` |
| **Extras total** | **`$40`** | **`$41`** | **`$48`** | **`$91`** | **`$132`** |

WAF pricing on this page is the current list through 31 January 2027: one Web ACL, three managed rule groups, one rate rule, and the request counts in the size table. Shield Advanced is optional at `$3,000` plus usage.

## Summary

This is the full monthly breakdown for one client.

| Piece | Extra Small | Small | Medium | Large | Extra Large |
| --- | --- | --- | --- | --- | --- |
| EKS network endpoints | `$190` | `$190` | `$190` | `$190` | `$190` |
| EKS network NAT and addresses | `$73` | `$73` | `$73` | `$73` | `$73` |
| Bedrock endpoints | `$29` | `$29` | `$29` | `$29` | `$29` |
| EKS network data transfer | `$2` | `$4` | `$17` | `$34` | `$72` |
| Internal network | `$0` | `$0` | `$0` | `$195` | `$200` |
| **Network** | **`$294`** | **`$296`** | **`$309`** | **`$521`** | **`$564`** |
| EKS control plane | `$73` | `$73` | `$73` | `$73` | `$73` |
| Nodes | `$152` | `$152` | `$328` | `$607` | `$1,009` |
| Node root disks | `$5` | `$5` | `$11` | `$19` | `$32` |
| Node monitoring | `$3` | `$3` | `$12` | `$22` | `$39` |
| **EKS / compute** | **`$233`** | **`$233`** | **`$424`** | **`$721`** | **`$1,153`** |
| ClickHouse volume | `$8` | `$8` | `$8` | `$20` | `$40` |
| Other cluster volumes | `$10` | `$10` | `$10` | `$15` | `$22` |
| Live S3 and requests | `$2` | `$9` | `$39` | `$77` | `$152` |
| ClickHouse backups in S3 | `$42` | `$168` | `$504` | `$1,255` | `$2,861` |
| AWS Backup of EBS volumes | `$6` | `$7` | `$9` | `$17` | `$31` |
| AWS Backup of tagged S3 buckets | `$92` | `$367` | `$1,101` | `$2,748` | `$6,406` |
| ECR images and Secrets Manager | `$5` | `$5` | `$6` | `$7` | `$8` |
| **Storage** | **`$165`** | **`$574`** | **`$1,677`** | **`$4,139`** | **`$9,520`** |
| GuardDuty | `$13` | `$28` | `$112` | `$223` | `$524` |
| CloudWatch logs | `$2` | `$5` | `$20` | `$40` | `$75` |
| Security Hub | `$8` | `$15` | `$40` | `$60` | `$80` |
| Config | `$3` | `$6` | `$18` | `$27` | `$36` |
| Inspector | `$4` | `$4` | `$11` | `$18` | `$29` |
| KMS keys | `$5` | `$5` | `$5` | `$5` | `$5` |
| Trail data events and storage | `$0` | `$1` | `$2` | `$5` | `$10` |
| **Security** | **`$35`** | **`$64`** | **`$208`** | **`$378`** | **`$759`** |
| Bedrock inference | `$2` | `$8` | `$84` | `$169` | `$338` |
| Bedrock guardrails | `$1` | `$6` | `$60` | `$120` | `$240` |
| **Bedrock** | **`$3`** | **`$14`** | **`$144`** | **`$289`** | **`$578`** |
| Public load balancer and addresses | `$30` | `$30` | `$35` | `$47` | `$70` |
| Internal load balancer | `$0` | `$0` | `$0` | `$28` | `$40` |
| DNS | `$1` | `$1` | `$1` | `$1` | `$1` |
| WAF | `$9` | `$10` | `$12` | `$15` | `$21` |
| **Extras** | **`$40`** | **`$41`** | **`$48`** | **`$91`** | **`$132`** |
| **Client total** | **`$770`** | **`$1,222`** | **`$2,810`** | **`$6,139`** | **`$12,706`** |
