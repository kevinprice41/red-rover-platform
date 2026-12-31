# Network

Current VPC shape from `modules/tenant-platform/iac/network.yaml`.

![Standard VPC layout](../visuals/vpc-standard.svg)

## Tiers

The current template carves a `/16` into eight `/20` subnets. Example for `10.64.0.0/16`:

| Tier | Zone A | Zone B | Route |
| --- | --- | --- | --- |
| Application | `10.64.0.0/20` | `10.64.16.0/20` | Private. `system`, `workload`, and `admin` node groups. NAT only when enabled, in-zone |
| Endpoint | `10.64.32.0/20` | `10.64.48.0/20` | Interface endpoints. No default route |
| Data | `10.64.64.0/20` | `10.64.80.0/20` | `data` node group. S3 gateway. No default route |
| Edge | `10.64.96.0/20` | `10.64.112.0/20` | Internet gateway and public route when `public-gateway`. NAT lives here when enabled |

Network Firewall is not created by the template.

## Exposure

| Profile | `exposure` | On |
| --- | --- | --- |
| Internal only | `private` | Application, endpoint, and data tiers. Internal load balancer on the application subnets |
| External facing | `public-gateway` | The same private tiers, plus an internet gateway. Optional NAT. Internet ingress TCP 443 on the external edge group |

`EnableNat` requires `public-gateway`. An environment that lists `eks` uses `public-gateway` and NAT so Flux can read GitHub.

## Traffic

![Traffic paths](../visuals/traffic-paths.svg)

- Edge subnets hold the internet gateway and NAT when those paths are on.
- Application subnets hold the `system`, `workload`, and `admin` node groups.
- Endpoint subnets hold interface endpoints.
- Data subnets hold the `data` node group.
- AWS API calls stay on endpoints even when NAT exists. Bedrock stays on its endpoints.

## Endpoints

| API | Endpoint |
| --- | --- |
| S3 | Gateway on application and data tables |
| KMS, Logs, ECR, EKS, EC2, STS, ELB, Secrets Manager, SSM | Interface on endpoint subnets |
| Bedrock Runtime and control plane | Interface on the primary network when `EnableBedrock` is true |

## Optional paths

| Feature | Creates |
| --- | --- |
| VPN | Virtual private gateway, customer gateway, Site-to-Site VPN |
| Direct Connect | Association to an existing Direct Connect gateway |
| Hybrid DNS | Inbound Route 53 Resolver |
| Second network | Private VPC, optional peering |

Phase A install: [../setup/modules/tenant-platform/runbooks/08-install-tenant-platform.md](../setup/modules/tenant-platform/runbooks/08-install-tenant-platform.md).
