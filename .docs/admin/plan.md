# Network configuration

The next admin slice sets up the client network. It collects the decisions the tenant platform needs, shows the network as an architecture diagram while those decisions are made, and installs the services in the customer account.

![Standard VPC layout](../visuals/vpc-standard.svg)

![Deployed administration console](../visuals/admin-deploy.svg)

The runbooks, scripts, and templates stay where they are. This console calls the same AWS APIs, in the same order.

## What gets installed

Phase A is one CloudFormation root, `red-rover-tenant-platform`, from [tenant-root.yaml](../../modules/tenant-platform/iac/tenant-root.yaml). That root creates:

- the VPC from [network.yaml](../../modules/tenant-platform/iac/network.yaml)
- the secrets key and roles from `crypto.yaml`
- the environment store and the design-assets store from `document-store.yaml`
- the account security baseline from `account-baseline.yaml`

The stepper is about the network. The install produces the rest of Phase A with it, because the runbook ships those stacks together. The document store is bound to the VPC’s S3 gateway, and the baseline is bound to the VPC id. A network-only stack would leave those unbound.

DNS, certificates, WAF, and EKS stay on the next slice. The data tier, the application tier, and the edge subnets are decided here, because the node groups land on those subnets later.

## Decisions the stepper collects

The account must already have a catalog role, and `red-rover:solutions` must include `network`. The operator does not retype the client id or the environment name.

| Step | Decision | Rule from the template |
| --- | --- | --- |
| Account | Which vended environment | Catalog role present. Solutions include `network`. Client id and environment name are at least three characters, because the Phase A templates require that. |
| Address | VPC CIDR, two Availability Zones, optional network name | CIDR is an aligned `/16`. Zones differ. Name is empty or a short slug. |
| Exposure | `private` or `public-gateway` | `public-gateway` attaches the internet gateway to the edge subnets. `private` reserves those addresses and creates no internet gateway. |
| NAT | On or off | One NAT gateway per edge subnet. Requires `public-gateway`. Only the application route tables get the default route. The data tier does not. |
| Second network | Off, or its own `/16`, exposure, and NAT | Peered to the first. CIDRs must differ. Bedrock endpoints stay on the first network. |
| Hybrid | VPN, Direct Connect, client prefix, hybrid DNS | Each path stays off when its object is omitted. Static VPN needs a destination prefix. Hybrid DNS needs the client prefix and VPN or Direct Connect. The template does not accept a VPN key. |
| Bedrock | Off, standard endpoints, or FIPS endpoints | The VPC can create the runtime and control-plane endpoints when EKS is on the account. Saving that choice records `bedrock` on the deployment record. Calls stay on the endpoints. NAT is not a Bedrock path. |
| Release | Bucket and prefix | The console resolves the regional S3 prefix list and creates the flow-log bucket when none is supplied. It publishes the five Phase A templates, then waits for the operator to confirm the tenant can read that prefix. |
| Review | Change set, then execute | Nested stacks are included. The stack role is `RedRoverTenantPlatformExecution`. |

Size presets in the design (`small`, `standard`, `large`) are not parameters on the current template. The template carves a `/16`. The stepper asks for that CIDR and does not invent a size switch the stack cannot apply.

## Diagram

The live diagram in the console sits under the stepper and is an AWS-style layout, not a list of steps. The shared drawing is [vpc-standard.svg](../visuals/vpc-standard.svg). The console diagram grows as decisions are made:

- the account and Region
- the VPC, labeled with its CIDR
- two Availability Zones
- four tiers in each zone: edge, application, endpoint, data
- the internet gateway and NAT gateways only when those decisions are on
- interface endpoints on the endpoint tier as named chips
- Bedrock Runtime and the Bedrock control plane as their own endpoint nodes when that decision is on, with the FIPS service names when FIPS is chosen
- VPN, Direct Connect, and the hybrid prefix when those paths are on
- a second VPC and the peering link when a second network is requested

A piece is absent until the decision that creates it is made. During the change set and the stack create, the pieces appear in construction order: VPC, subnets, gateway, NAT, endpoints, hybrid path, peering.

## How templates travel with the admin app

The console does not copy templates into its own source, and it does not shell out to the runbook scripts. The scripts remain the written procedure. The domain reads the YAML and calls AWS.

Locally, templates are read from `modules/`. `ADMIN_TEMPLATE_ROOT` overrides that directory for the rest of the console.

When the console is deployed, the five Phase A files ship beside the server. `ADMIN_TEMPLATE_ROOT` may point at that flat directory, at `modules/tenant-platform/iac`, or at a copy of the modules tree. The console looks in those places, in that order, then falls back to `modules/tenant-platform/iac`. CloudFormation nested stacks cannot read a file on the server. Before the change set, the console publishes:

- `network.yaml`
- `crypto.yaml`
- `document-store.yaml`
- `account-baseline.yaml`
- `tenant-root.yaml`

to `s3://<bucket>/<prefix>/`, and passes the `https` URLs into the root stack. That publish is the bundle the tenant account installs. The execution-role template does not grant `s3:GetObject`, so the operator confirms the read. The console does not change the bucket policy.

The session assumes `AWSControlTowerExecution` in the vended account, the same path the catalog role already uses. The stack itself runs as `RedRoverTenantPlatformExecution`.

## Record

One network install per customer environment, id `net_<client>_<environment>`. It remembers the decisions, the resolved prefix list and flow-log bucket, the published URLs, the change set, and the stack outputs: stack id, VPC id, and the second VPC id when there is one.

Rehearsal records the same decisions and lists the AWS calls. It does not send them.

## Out of this slice

- EKS, node groups, DNS, certificates, and WAF
- A third VPC
- Editing the CloudFormation templates
- Changing the release bucket policy
