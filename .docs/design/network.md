# Network

One environment has one or more VPCs. Each VPC uses the same tier design. They differ by name, CIDR, size, and which optional paths are on. The full contract is [design-environment.md](../modules/tenant-platform/design-environment.md#networks). The template is [network.yaml](../../modules/tenant-platform/iac/network.yaml).

![Standard VPC layout](../visuals/vpc-standard.svg)

## Tiers

The data tier drives the layout. ClickHouse and the graph runtime run on the data node group. API services run on the application node group.

The current template carves a `/16` as `standard`. Example for `10.64.0.0/16`:

| Tier | Zone A | Zone B | Route |
| --- | --- | --- | --- |
| Application | `10.64.0.0/20` | `10.64.16.0/20` | Private. `system`, `workload`, and `admin` node groups. One route table per zone. Output name remains `WorkloadSubnetIds`. |
| Endpoint | `10.64.32.0/20` | `10.64.48.0/20` | Private. Interface endpoints. No default route. |
| Data | `10.64.64.0/20` | `10.64.80.0/20` | Private. `data` node group. S3 gateway on this table. No default route and no NAT. |
| Edge | `10.64.96.0/20` | `10.64.112.0/20` | Address space reserved. Internet gateway and public route when `exposure` is `public-gateway`. NAT lives here when enabled. |
| Firewall | — | — | Only when `firewall` is true. Specified. The template does not create Network Firewall yet. |

Size presets in the design:

| Size | Tier prefix | VPC CIDR must be at least |
| --- | --- | --- |
| `small` | `/24` | `/20` |
| `standard` | `/20` | `/16` |
| `large` | `/19` | `/16` |

The administration console asks for the `/16` the template can apply.

## Exposure

| Profile | `exposure` | On | Off |
| --- | --- | --- | --- |
| Internal only | `private` | Application, endpoint, and data tiers. Internal load balancer on the application subnets. | Internet gateway, NAT, public route, internet ingress |
| External facing | `public-gateway` | The same private tiers, plus an internet gateway. Optional NAT. Internet ingress TCP 443 on the external edge group. | Default route on data or endpoint tables. NAT on the data tier. |

`EnableNat` defaults to false and requires `public-gateway`. An environment that lists `eks` uses `public-gateway` and `EnableNat: true` so Flux can read GitHub. Product Ingress stays a separate decision. A private network that still needs outbound NAT uses `public-gateway` and does not publish a public Ingress.

The template still accepts the earlier value `public-edge` as `public-gateway`.

## Traffic

![Traffic paths](../visuals/traffic-paths.svg)

- Edge subnets hold the internet gateway and NAT when those paths are on.
- Application subnets hold the `system`, `workload`, and `admin` node groups.
- Endpoint subnets hold interface endpoints.
- Data subnets hold the `data` node group.
- AWS API calls stay on endpoints even when NAT exists. Bedrock stays on its endpoints. NAT is not a Bedrock path.

## Endpoints

Private DNS on each interface endpoint makes the ordinary regional hostname resolve to those ENIs.

| API | Endpoint | When |
| --- | --- | --- |
| S3 | Gateway on application and data tables | Always |
| KMS, Logs, ECR, EKS, EKS Auth, EC2, STS, ELB | Interface on endpoint subnets | Always |
| Secrets Manager, SSM, SSM messages, EC2 messages | Interface | Always, once a VPC exists |
| Bedrock Runtime and Bedrock control plane | Interface on the primary network | `bedrock` is listed |

The peered second network does not get Bedrock endpoints. Private DNS does not cross a peering connection, so the cluster that calls Bedrock sits on the primary network.

Object APIs on the environment store, the design-assets store, and the EKS mount and backup buckets are denied unless the request arrives on the S3 gateway. ECR layer downloads stay allowed on the gateway so image pulls work without NAT.

## Security groups

Load balancers, workloads, data, and a peered network connect by security group reference. The data group takes no rule from an edge group and no rule from `0.0.0.0/0`. On-premises clients are not a security group, so VPN and Direct Connect use `hybridClientCidr` on the internal edge group only.

| Group | Ingress | Egress |
| --- | --- | --- |
| External edge | TCP 443 from the internet, only when `public-gateway` | Workload port to the application group and the EKS node group |
| Internal edge | TCP 443 from the application group, a peered application group, and `hybridClientCidr` | Workload port to the application group and the EKS node group |
| Application | Workload port from both edge groups and a peered application group | TCP 443 to endpoints and the S3 prefix list. ClickHouse ports 8123, 8443, 9000 and Postgres 5432 to the data group when those ports are on |
| Data | 8123, 8443, 9000 and Postgres from the application group. 9000 and 9009 from itself | TCP 443 to endpoints and the S3 prefix list. 9000 and 9009 to itself |
| Endpoint | TCP 443 from the application group, the data group, and the EKS node group | None |

## Optional paths

Omit the object and the path is not created.

| Feature | Creates | Does not create |
| --- | --- | --- |
| VPN | Virtual private gateway, customer gateway, one Site-to-Site VPN. AWS generates the pre-shared keys. | The customer’s on-premises device. The template does not accept a VPN key. |
| Direct Connect | Association of this VPC’s virtual private gateway to an existing Direct Connect gateway | A new physical connection, LAG, or hosted virtual interface |
| Hybrid DNS | Inbound Route 53 Resolver on the endpoint subnets | An outbound resolver rule |
| Internal network | Private VPC with no internet gateway. Optional peering and application-group rules in the chosen directions. VPN attaches here when both are chosen. | Shared internet or NAT. NAT stays on the external network. |

A third network is another install of the network template with `PeerVpcId` set. The first network in `tenant-root` is the one EKS uses.

## Administration console

The network page collects CIDR, zones, exposure, NAT, second network, hybrid paths, and Bedrock. The install is Phase A: VPC, secrets key, both document stores, and the account baseline. See [admin/plan.md](../admin/plan.md).

## Related documents

- [Tenant environment](tenant-environment.md)
- [EKS](eks.md)
- [Bedrock](bedrock.md)
- [Runbook 08](../modules/tenant-platform/runbooks/08-install-tenant-platform.md)
