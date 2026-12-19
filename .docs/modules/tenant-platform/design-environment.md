# Customer environment capabilities

![Finished customer environment](../../visuals/customer-environment.svg)

A finished tenant platform install is a customer environment that is complete on AWS and waiting for a Flux repository. CloudFormation creates the account resources below. Flux, from a private runner, installs controllers and reconciles that repository onto the cluster. After that, GitHub Actions publishes images and opens promotion pull requests. Keycloak, the model gateway process, the load balancer controller, and product workloads are repository contents. They are applied by Flux.

Every block in this document is configuration on the deployment record, except the account configuration store and the account security baseline. Those two install in every customer environment. A feature with no parameters stays off. The Customers OU does not select features.

## What “finished” means

The environment is ready for Flux when all of the following are true for the features that record turned on:

1. Each requested network exists, with the common tier design, the chosen size, and only the gateways that network asked for. The account configuration store is already in this account: Secrets Manager and Parameter Store under `/red-rover/<clientId>/<environmentId>/`.
2. DNS answers for the environment names. The private zone is associated with every VPC in the environment. Public names resolve only when a public zone was requested, and that zone’s name servers are delegated from the parent. ACM has issued one certificate covering the application hostname and, when identity is on, the auth hostname.
3. Workload identity is Pod Identity. Application users use either a Cognito user pool or the broker hooks (auth hostname, certificate, secrets prefix, upstream provider list). Operator sign-in stays in Identity Center from Control Tower.
4. Bedrock, when listed, is reachable only through the runtime and control-plane VPC endpoints. The gateway role can invoke only the application inference profiles on the record, and only with the environment guardrail.
5. Two object stores exist in this account: the environment store and the design-assets store.
6. The private EKS API, node groups, ECR, GitHub OIDC publisher role, and the GitOps access entry exist. The EKS network has `exposure: public-gateway` and `EnableNat: true` so Flux can read GitHub. The repository URL is recorded. The deploy keys live in Secrets Manager.
7. The account security baseline is on: public-access and encryption defaults, data-event logging for both object stores, Access Analyzer, GuardDuty, Security Hub, and Inspector. A vended account uses the organization CloudTrail. A customer-owned account has its own trail. Regional controls are on in every Region this environment uses.
8. Recovery matches the record. Mode `az` has the daily vault in the active Region. A regional mode has completed at least one copy into the failover vault, and has replica secrets and ECR replication. Warm standby also has the failover stacks installed, with the public name still aimed at the active Region.

The handoff to the person wiring Flux is the [outputs](#flux-handoff) at the end.

## Networks

![Standard VPC layout](../../visuals/vpc-standard.svg)

![Traffic paths](../../visuals/traffic-paths.svg)

One environment has one or more VPCs. Each VPC uses the same tier design. They differ by name, CIDR, size, and which optional paths are on.

The data tier drives the layout. ClickHouse and the graph runtime run on an EKS node group in the data subnets. API services run on a node group in the application subnets. The edge subnets hold the internet gateway and, when `EnableNat` is true, one NAT gateway per Availability Zone. A virtual private gateway for VPN or Direct Connect attaches to the VPC; its routes propagate onto the application route tables so hybrid clients reach the APIs. Those routes do not land on the data table or the edge table.

| Tier | Always | Route |
| --- | --- | --- |
| Application | Yes | Private. API node group (`workload`), plus `system` and `admin`. Output name remains `WorkloadSubnetIds`. Each Availability Zone has its own route table. |
| Endpoint | Yes | Private. Interface endpoints for the AWS APIs this environment calls. No default route. |
| Data | Yes | Private. Data node group (`data`, taint `workload=data`). ClickHouse and the graph runtime. S3 gateway on this table. No default route and no NAT. |
| Edge | Address space reserved | Internet gateway and the public route when `exposure` is `public-gateway`. NAT gateways live here when `EnableNat` is true. |
| Firewall | Only when `firewall` is true | AWS Network Firewall endpoints. The template does not create them yet. |

`exposure` is `private` or `public-gateway`. The template value `public-edge` is the same mode as `public-gateway`. `EnableNat` defaults to false and requires `public-gateway`, because a NAT gateway needs a subnet with a route to an internet gateway. An internal-only network stays endpoint-only. A private network that still needs outbound NAT uses `public-gateway` and does not publish a public Ingress. An environment that lists `eks` uses that second shape: `public-gateway` and `EnableNat: true`, so Flux on the system node group can read GitHub. Product Ingress stays a separate decision on the deployment record.

| Profile | `exposure` | What is on | What stays off |
| --- | --- | --- | --- |
| **Internal only** | `private` | Application, endpoint, and data tiers. An internal load balancer on the application subnets, using the internal edge security group. | Internet gateway, NAT, public route, internet ingress on the edge group, public Web ACL. Edge addresses stay reserved so a later change does not renumber the VPC. The `kubernetes.io/role/elb` tag is omitted, so the load balancer controller does not place an internet-facing balancer there. |
| **External facing** | `public-gateway` | The same private tiers, plus an internet gateway and a default route on the edge table. Internet ingress is TCP 443 on the external edge security group. WAF is on that path when `waf.enabled` is true. Set `EnableNat=true` for one NAT gateway per edge subnet; each application route table then sends `0.0.0.0/0` to the NAT in the same zone. An internal load balancer can still exist on the application subnets. | A default route on the data or endpoint tables. NAT on the data tier. Internet ingress on the internal edge group. |

Both profiles are the single-VPC layout in the Well-Architected security pillar: edge subnets hold the internet gateway, NAT, and load balancers; application and data subnets hold the node groups; security groups are the connection between them.

The data and endpoint route tables never have a default route. Application route tables have a default route only when `EnableNat` is true, and that route targets the NAT gateway in the same Availability Zone. AWS API calls stay on the endpoints below even when NAT exists. Private DNS on each interface endpoint makes the ordinary regional hostname resolve to those ENIs. The EKS cluster security group allows broad egress, so the data tier’s lack of a default route is what keeps ClickHouse and the graph runtime off the internet.

| API | Endpoint | When | Who may use it |
| --- | --- | --- | --- |
| **S3** | Gateway, prefix-list route on both application tables and the data table | Always | This account. Object APIs on the environment store, the design-assets store, and the EKS mount and backup buckets are denied unless the request arrives on this gateway. ECR layer downloads stay allowed on the gateway so image pulls work from the application and data node groups without NAT. |
| **KMS** | Interface, private DNS, both endpoint subnets | Always | This account. Required for SSE-KMS on the two stores. There is no public KMS path from a workload subnet. |
| **Secrets Manager** | Interface, private DNS | Always, once a VPC exists | `GetSecretValue` and `DescribeSecret` for principals in this account. The store itself is installed before the VPC. |
| **CloudWatch Logs** | Interface, private DNS | Always | This account. Pod and node log shipping. EKS control-plane logs are written by the EKS service, not through this endpoint. |
| **ECR API and ECR Docker** | Interface, private DNS | Always | Image pulls. Layer bytes then use the S3 gateway. |
| **EKS and EKS Auth** | Interface, private DNS | Always | Cluster management API and Pod Identity. The Kubernetes API is a separate private endpoint on the cluster, not this PrivateLink. |
| **EC2, STS, ELB** | Interface, private DNS | Always | VPC CNI, Pod Identity, and the load balancer controller. |
| **SSM, SSM messages, EC2 messages** | Interface, private DNS | Always, once a VPC exists | Session Manager to nodes, and Parameter Store reads for this account. No SSH and no bastion. |
| **Bedrock Runtime** | Interface, private DNS, same endpoint subnets | `bedrock` is listed | Only `RedRoverBedrockGateway-<clientId>-<environmentId>`. `InvokeModel`, `InvokeModelWithResponseStream`, and `ApplyGuardrail`. |
| **Bedrock control plane** | Interface, private DNS, same endpoint subnets | `bedrock` is listed | Same role. `GetInferenceProfile`, `ListInferenceProfiles`, `GetFoundationModel`, and `GetGuardrail`. |

Interface endpoints sit in the endpoint security group. Application node ENIs use the client security group. That group opens TCP 443 to the endpoint group and to the regional S3 prefix list, and opens ClickHouse ports to the data group. The data group opens TCP 443 to the endpoint group and the S3 prefix list. The endpoint route table does not get the S3 prefix-list route. The data route table does, so the data node group can pull images and reach the object stores.

### Security groups

Load balancers, workloads, data, and a peered network connect by security group reference. The data group takes no rule from an edge group and no rule from `0.0.0.0/0`. On-premises clients are not a security group, so VPN and Direct Connect use the `hybridClientCidr` prefix on the internal edge group only.

| Group | Ingress | Egress |
| --- | --- | --- |
| **External edge** | TCP 443 from the internet, only when `exposure` is `public-gateway` | TCP `workloadPort` (default 443) to the workload group and to the EKS node security group |
| **Internal edge** | TCP 443 from the workload group, from a peered workload group, and from `hybridClientCidr` when that prefix is set | TCP `workloadPort` to the workload group and to the EKS node security group |
| **Application** (endpoint client) | TCP `workloadPort` from both edge groups and from a peered workload group | TCP 443 to the endpoint group and the S3 prefix list. TCP 8123, 8443, and 9000 to the data group. TCP `workloadPort` to a peered workload group and to `hybridClientCidr` when that prefix is set |
| **Data** | TCP 8123, 8443, and 9000 from the application group. TCP 9000 and 9009 from the data group itself (ClickHouse native and interserver) | TCP 443 to the endpoint group and the S3 prefix list. TCP 9000 and 9009 to itself |
| **Endpoint** | TCP 443 from the application group, the data group, and the EKS node security group | None |

The application launch template attaches the EKS-managed node security group and the application group. The data launch template attaches the managed node security group and the data group, so an edge load balancer cannot target ClickHouse nodes. The cluster stack adds the matching rules on the node security group, which is the group EKS places on every node.

Two networks in one environment connect with a same-Region VPC peering. `tenant-root` creates that peering when `SecondVpcCidr` is set: the second network peers to the first, routes are the two VPC CIDRs on both application route tables, and each application group references the other. There is no route from a peered VPC to this VPC’s internet gateway, NAT gateways, or virtual private gateway. Peering does not extend those gateways. A network that needs internet, NAT, VPN, or Direct Connect attaches its own. Security group references require that same-Region peering. A third network is another install of the network template with `PeerVpcId` set to an existing VPC. The first network in `tenant-root` is the one EKS uses. The second network receives both application route table IDs so return traffic reaches either Availability Zone.

### Size

The record supplies the VPC CIDR from IPAM. `size` selects how that CIDR is carved. Both zones in `zones` get one subnet of each tier.

| Size | Tier prefix | VPC CIDR must be at least |
| --- | --- | --- |
| `small` | /24 | /20 |
| `standard` | /20 | /16 |
| `large` | /19 | /16 |

`standard` is the carve the current network template uses. An explicit `tiers` object may replace the preset when a CIDR cannot follow it. Tiers inside one VPC must not overlap, and VPC CIDRs in the same environment must not overlap.

### Optional paths

These are per network. Omit the object and the path is not created.

| Feature | What configuration turns on | What the platform creates | What it does not create |
| --- | --- | --- | --- |
| **WAF** | `waf.enabled` on the environment, and the EKS network’s `exposure` is `public-gateway` | Regional WAFv2 Web ACL on the internet-facing load balancer: Amazon IP reputation, common rule set, known bad inputs, a rate-based rule, and logging with `authorization` and `cookie` redacted. Shield Standard applies to that load balancer automatically. | A Web ACL on the internal load balancer. The ALB itself. Bot Control or Fraud Control. |
| **Firewall** | `firewall: true` | Specified here only. The network template does not create Network Firewall yet. | A second security product. WAF stays on the public HTTP path. |
| **VPN** | a `vpn` object (`customerGatewayIp`) | A virtual private gateway on that VPC, a customer gateway, and one Site-to-Site VPN. IKEv2, AES-256, SHA2-256, Diffie-Hellman group 20, tunnel logs in CloudWatch. Routing is `bgp` or `static`. AWS generates the pre-shared keys. Copy the customer gateway configuration into the environment secrets prefix after create. The template does not accept a key parameter. | The customer’s on-premises device. |
| **Direct Connect** | a `directConnect` object (`directConnectGatewayId`) | Association of this VPC’s virtual private gateway to that existing Direct Connect gateway. The advertised prefix is the VPC CIDR. A cross-account gateway sets `acceptProposalRoleArn`. When `vpn` is also set, both use the same virtual private gateway: Direct Connect is the primary path and the VPN is the backup. | A new physical connection, LAG, MACsec session, letter of authorization, or hosted virtual interface. MACsec stays on the connection the link owner provides. Application traffic still uses TLS. |

Hybrid DNS is an inbound Route 53 Resolver in the two endpoint subnets. Its security group allows TCP and UDP 53 from `hybridClientCidr` only. It is created when `dns.hybrid` is true and this network has VPN or Direct Connect. On-premises resolvers forward this environment’s private suffix to those endpoints. The template does not create an outbound resolver rule.

```json
"networks": [
  {
    "name": "external",
    "cidr": "10.64.0.0/16",
    "size": "standard",
    "zones": ["us-east-1a", "us-east-1b"],
    "exposure": "public-gateway",
    "workloadPort": 443,
    "firewall": false,
    "vpn": null,
    "directConnect": null
  },
  {
    "name": "internal",
    "cidr": "10.80.0.0/16",
    "size": "standard",
    "zones": ["us-east-1a", "us-east-1b"],
    "exposure": "private",
    "workloadPort": 443,
    "firewall": false,
    "hybridClientCidr": "192.168.0.0/16",
    "vpn": {
      "customerGatewayIp": "203.0.113.10",
      "customerGatewayBgpAsn": 65000,
      "amazonSideAsn": 64513,
      "routing": "bgp",
      "destinationCidrs": []
    },
    "directConnect": {
      "directConnectGatewayId": "12345678-1234-1234-1234-123456789012",
      "acceptProposalRoleArn": null
    }
  }
]
```

`tenant-root` installs the first object as the EKS network and, when a second CIDR is present, peers the second network to it. Set `vpn` or `directConnect` to null and omit `hybridClientCidr` to leave those paths off. Static VPN routing requires `destinationCidrs`. EKS attaches to the network named by `eks.network`, which is the first network in this root.

## DNS

![Edge request path](../../visuals/edge-request.svg)

| Zone | When |
| --- | --- |
| Private `internal.<environmentDomain>` | `dns` is on. Associated with every VPC in this environment, including a peered second network. |
| Public `<environmentDomain>` | `dns.public` is true, which is required when any network is `public-gateway`. |

The public zone output `PublicNameServers` is what the parent zone owner delegates. Kubernetes Service DNS stays on `cluster.local`. PrivateLink names stay on the AWS service zones. Resolver query logs for every VPC in the environment go to `/red-rover/<clientId>/<environmentId>/dns` and are kept 90 days. Hybrid DNS, when `dns.hybrid` is true, is the inbound resolver on the endpoint subnets.

## Certificates

ACM issues one regional certificate. The primary name is the application hostname. When identity is on, `auth.<environmentDomain>` is a subject alternative name on that same certificate, and both names validate in the public zone. Renewal records stay in place. An internal-only network does not request a public certificate.

`certificates.privateCa: true` is the contract for a subordinate AWS Private CA used for in-cluster TLS. That CA is not a template yet. cert-manager would run from the Flux repository. Leave `privateCa` false when the environment does not need mutual TLS. Public ACM and a private CA are independent.

## Identity

![Identity planes](../../visuals/identity-planes.svg)

Four identities stay separate. This module creates the application-user option the record selects. It does not create an identity pool, because the browser calls the application APIs with a JWT and does not call AWS APIs directly.

| Identity | Owner | This module |
| --- | --- | --- |
| Operators | Control Tower Identity Center | Does not create users. The vend runbook assigns the operator permission set. |
| Workloads | This module | Pod Identity for cluster add-ons, the Bedrock gateway, and each named solution service account. Temporary credentials only. Not IRSA, and not the node role. |
| Application users, AWS directory | This module when `identity.mode` is `cognito` | Cognito user pool, Essentials tier, email sign-in, required TOTP MFA, authorization-code grant with PKCE, a public app client with no secret, refresh-token rotation, and managed login. |
| Application users, existing directory | Flux when `identity.mode` is `broker` | Auth hostname, certificate name, secrets prefix, and the upstream provider list. Supported names are `auth0`, `entra`, `okta`, and `google`. |

`identity.mode` is `none`, `cognito`, or `broker`. `none` is the default and creates no user pool and no broker secret.

Cognito sign-in is `https://<prefix>.auth.<region>.amazoncognito.com`. The prefix is `CognitoDomainPrefix` (the install script uses `rr-<clientId>-<environmentId>` when that variable is empty, and it must be 63 characters or fewer). Sign-up defaults to admin-created users. `IdentitySignUp=open` allows self-service sign-up. Groups are `users` and `admins`. The pool id, public client id, and issuer are stored at `/red-rover/<clientId>/<environmentId>/identity/cognito` under the tenant key. Deletion protection is on.

A custom sign-in name `auth.<environmentDomain>` is created only when the environment Region is `us-east-1`, because Cognito’s custom domain certificate has to live in that Region. The template adds an apex A record so Cognito can accept the name, then aliases `auth.<environmentDomain>` to the Cognito distribution. In every other Region the sign-in host stays the Cognito prefix domain, and the auth name is still on the regional certificate for the load balancer.

Broker mode writes `/red-rover/<clientId>/<environmentId>/identity/broker` with the provider list and the auth hostname. Issuer URLs and client secrets are added when the repository is wired. The broker Deployment and federation stay in that repository. The template does not install Keycloak.

## Bedrock

![Bedrock private path](../../visuals/bedrock-path.svg)

On only when `solutions` includes `bedrock`. Requires `network` and `eks`. The network template creates the endpoints when `EnableBedrock` is true. [iac/bedrock.yaml](../../../modules/tenant-platform/iac/bedrock.yaml) creates the gateway role, the deployment models, the guardrail, and the invocation-log destination. The gateway process stays in the Flux repository.

### Private endpoints

Both endpoints are interface endpoints on the primary network’s endpoint subnets, with private DNS, in both Availability Zones. The peered second network does not get them. Private DNS does not cross a peering connection, so the cluster that calls Bedrock has to sit on the primary network. Bedrock stays on these endpoints when NAT is enabled. NAT is not a path to Bedrock.

| Endpoint | Service | Who may call |
| --- | --- | --- |
| Runtime | `com.amazonaws.<region>.bedrock-runtime` | Gateway role. `InvokeModel`, `InvokeModelWithResponseStream`, `ApplyGuardrail`. |
| Control plane | `com.amazonaws.<region>.bedrock` | Same role. `GetInferenceProfile`, `ListInferenceProfiles`, `GetFoundationModel`, `GetGuardrail`. |

`BedrockFips=true` switches both service names to the FIPS variants (`bedrock-runtime-fips`, `bedrock-fips`). Only a Region that publishes those services accepts the update. The gateway then calls the FIPS hostnames. The default is the standard names, which is what the ordinary SDK hostname resolves to.

Mantle, Agents, and Agent Runtime endpoints are not created. This gateway uses the runtime API. An unused interface endpoint is hourly cost in two Availability Zones. Add one when a workload calls that API.

The endpoint policy names the gateway role and does not list model ids, so a model change does not update the VPC. The role denies every model that is not listed.

### Deployment models

Each listed model id (up to four) gets an application inference profile. The gateway invokes that profile ARN, not the bare foundation-model id. Tags on the profile are `red-rover:clientId`, `red-rover:environmentId`, `red-rover:modelId`, and `red-rover:deploymentMode`. Those tags are the cost-allocation path once the payer account activates them.

| Mode | Record | What the profile copies | Where inference runs |
| --- | --- | --- | --- |
| `on-demand` | Default. `geographicBoundary` is `none`. | The foundation model in this Region. | This Region. |
| `cross-region` | `geographicBoundary` is `us`, `eu`, `apac`, `uk`, or `global`. | The system profile `<boundary>.<modelId>`. | Inside that boundary. `global` can leave it. This is throughput, not the failover path. |

The role allows invoke only for those profiles and their foundation models, only from the runtime endpoint, only in this Region, and only when the request carries this environment's guardrail. Cross-region mode also allows the same model id in the Regions that system profile can select. AWS authorizes the underlying model on the same call, so the model ARN stays on the role. The gateway still sends the application profile ARN as the model id so the tags are recorded.

Provisioned throughput is not created. It is a paid model-unit commitment, and it is the wrong default. Buy it later against a measured baseline.

### Guardrail

One guardrail, encrypted with the Bedrock CMK, and one published version. Content filters use `guardrailStrength` (default `HIGH`) for hate, insults, sexual, violence, and misconduct. Prompt-attack filtering is input only. Standard PII entities are anonymized. The managed profanity list is on. Cross-region mode attaches the guardrail profile `<boundary>.guardrail.v1:0` so evaluation can follow that boundary. The source Region must offer that profile.

The gateway sends `guardrailIdentifier` as the guardrail ARN and `guardrailVersion` as the published version. A call that does not carry that guardrail does not match the role.

Guardrail anonymize does not redact invocation logs. Prompt and completion bodies are therefore not delivered to the log.

### Invocation logging

The stack creates a CMK-encrypted log group, kept 90 days, and a logging role that can write only that group. The install script turns on model invocation logging for this Region. Text, image, and embedding delivery are off. The log keeps the metadata Bedrock records: model id, token counts, caller, and request id. One environment is one account, so this is the account's logging configuration in the Region.

### Gateway identity

Pod Identity role `RedRoverBedrockGateway-<clientId>-<environmentId>` for service account `model-gateway` in namespace `inference`. The role name, the logging role name, and `<clientId>-m1` must each be 64 characters or fewer. The guardrail name `rr-<clientId>` must be 50 or fewer. A product pod has no Bedrock permission.

The gateway Deployment is Flux. It calls the profile ARNs from the stack outputs.

## Object stores

![Configuration store and object stores](../../visuals/storage-secrets.svg)

Both stores are buckets in the customer environment account. They are not additional AWS accounts. Each is versioned, TLS-only, public access blocked, and encrypted with the environment documents key.

| Store | Holds | Does not hold |
| --- | --- | --- |
| **Environment** | Objects this environment owns: platform exports and operational files under prefixes the record defines. | Product design material. |
| **Design assets** | Product documentation now, under `documentation/`. Further asset types are new prefixes on this bucket, not new buckets. | Cluster mount data or Velero backups. |

EKS keeps its own mount bucket and backup bucket. Those are cluster operations disks, with different lifecycles, and they stay on the `eks` solution.

Roles:

- Environment role reads and writes the environment bucket only. It is an operator or pipeline role. A pod does not assume it.
- Design-assets publisher writes `documentation/` and later prefixes it is granted. Same operator path.
- Design-assets reader reads the design-assets bucket and cannot write it.
- Neither operator role can reach the other bucket.
- A solution pod uses `RedRoverSolution-*`. That role can read and write only `workloads/<service-account>/` on each bucket. The contract is in [design-eks.md](design-eks.md#identity).

## Account configuration store

Every customer environment account gets its own Secrets Manager and Parameter Store. That is true for a vended account and for a customer-owned install, and it is true when the deployment record lists no solutions. The store is not a `solutions` entry. The record does not turn it off.

There is no shared organization secrets account. Management, audit, and log-archive accounts do not receive this tenant prefix. Secrets and parameters stay in the account that uses them.

| Store | Holds | Does not hold |
| --- | --- | --- |
| **Secrets Manager** | Credentials, keys, broker client secrets, VPN customer-gateway material, GitOps deploy keys, identity records | Non-secret settings |
| **Parameter Store** | Non-secret environment settings: feature markers, hostnames, bucket names, release ids | Passwords, tokens, private keys, `SecureString` values |

Both stores use the prefix `/red-rover/<clientId>/<environmentId>/`. Known secret names stay `bootstrap/platform`, `identity/cognito`, `identity/broker`, `gitops/deploy-key`, and `workloads/<service-account>/`. Platform parameters live under `config/`, starting with `config/platform`. The foundation proof keeps `/red-rover/foundation/` and is not this store.

Secrets are encrypted with the environment CMK `alias/red-rover-tenant-<clientId>-<environmentId>`. Parameter Store values are `String` only. Identity and GitOps secrets require that CMK. They do not fall back to the AWS managed key.

Operator roles:

- `RedRoverTenantSecretsRead-<clientId>-<environmentId>` reads the secrets prefix.
- `RedRoverTenantSecretsAdmin-<clientId>-<environmentId>` creates and rotates secrets under that prefix.
- `RedRoverTenantParametersRead-<clientId>-<environmentId>` reads the parameter prefix.
- `RedRoverTenantParametersAdmin-<clientId>-<environmentId>` writes `String` parameters under that prefix.

A named solution service account reads only `workloads/<service-account>/` in both stores. Nodes have no Secrets Manager or Parameter Store rights. When a VPC exists, those reads stay on the Secrets Manager and SSM interface endpoints. Operator writes stay on the account API from an Identity Center session.

`account-root` installs this store. It needs `ClientId` and `EnvironmentId` only. It does not wait for a VPC. `tenant-root` consumes `TenantKeyArn` from that stack. A regional recovery mode creates the failover secrets CMK and secret replicas already described in [disaster recovery](../disaster-recovery/design.md). Parameter copies follow the same Region pair.

## Account security

![Account security baseline](../../visuals/security-baseline.svg)

This baseline is installed in every environment. It is not a solution flag. VPC flow logs, bucket public-access blocks, KMS rotation, the private EKS API, and IMDSv2 on nodes are already part of the network, storage, and cluster designs. This section is the account-level set those pieces do not cover.

### Already provided for a vended account

Control Tower turns these on for every account in the Customers OU. This module does not create a second copy.

| Control | Where it lives |
| --- | --- |
| Organization CloudTrail for management events, with log file validation, delivered to the log archive account | Security OU |
| AWS Config recorder, delivery to the audit account, and the landing-zone controls | Security OU and the Customers OU |
| Security roles used by the audit account | Audit account |
| Operator sign-in | IAM Identity Center |

A customer-owned account is not in this organization, so none of those exist there. The local trail and Config recorder below apply only on that path.

### Always on in the environment account

| Control | What the platform sets |
| --- | --- |
| **S3 Block Public Access** | Account-level block on ACLs and policies. Each bucket also blocks public access. |
| **EBS encryption by default** | Account setting in each Region this environment uses. New volumes use a key. |
| **IMDSv2** | Account default requires tokens and hop limit 1. Node launch templates require the same. |
| **CloudTrail data events** | Object-level `GetObject` and `PutObject` (and deletes) on the environment bucket and the design-assets bucket. Secrets Manager data events on secrets under `/red-rover/<clientId>/<environmentId>/`. Parameter reads stay management events. Management events stay on the organization trail when the account is vended. |
| **EKS control-plane logs** | API, audit, authenticator, controller manager, and scheduler to CloudWatch Logs. |
| **Resolver query logs** | DNS queries for each VPC in this environment, to a log group in the account. |
| **IAM Access Analyzer** | An account analyzer in each Region this environment uses. External-access findings stay in the account. |
| **GuardDuty** | S3 protection, EKS protection, and malware protection, in each Region this environment uses. If the audit account is already the delegated administrator in that Region and this account is a member, record that membership and do not create a second detector. |
| **Security Hub** | AWS Foundational Security Best Practices. Join the organization hub when the audit account is the delegated administrator in that Region. Otherwise enable it in this account. |
| **Inspector** | ECR and EC2 scanning in each Region this environment uses. |
| **Security alarms** | A topic for operators. Metric filters for root sign-in, `ConsoleLogin` failures, CloudTrail being stopped or deleted, and unauthorized API calls. The filter reads the organization trail when the account is vended, and the local trail otherwise. |

### Customer-owned accounts only

| Control | What the platform sets |
| --- | --- |
| **CloudTrail** | A trail in the active Region with log file validation, management events in all Regions, and the data events above. The log bucket is in this account, encrypted, and not publicly readable. A regional recovery mode replicates that bucket to the failover Region. |
| **AWS Config** | A recorder and delivery channel in each Region this environment uses, only when the account does not already have one there. |

### Left to the organization, not this account

Delegated administrator for GuardDuty and Security Hub is created once per governed Region, in the audit account. Set `OrganizationDelegatedSecurity=true` on the account baseline when that admin already exists in the Region being installed, so this account does not create a second detector or hub. Macie is not part of this baseline.

## Well-Architected defaults

These are installed with the account baseline and the cluster, on top of the private network and the security baseline above. They follow the usual AWS recommendations for a single-account workload. The rows are the baseline in the active Region. A second Region is only what the recovery mode asks for.

| Pillar | What this environment does |
| --- | --- |
| **Operational excellence** | Session Manager over the SSM endpoints, instead of SSH. DNS query logs kept 90 days. A monthly cost budget notifies `AlertEmail` at 80% and 100% when that address is set. |
| **Security** | Account-level S3 Block Public Access. EBS encryption by default and IMDSv2 as the account default (applied by the install script; node launch templates already require tokens and hop limit 1). Workload AWS calls use EKS Pod Identity temporary credentials scoped to the service account, not long-lived keys. IAM Access Analyzer. GuardDuty with S3, EKS audit, and malware protection. Security Hub with the Foundational Security Best Practices standard. Inspector on EC2 and ECR. A CloudTrail with log-file validation and a customer-managed key records object events on both stores. Management events stay on the organization trail unless `IncludeManagementEvents` is set for a customer-owned account. Bedrock invoke is limited to the gateway role, the runtime endpoint, the listed application profiles, and the environment guardrail. |
| **Reliability** | Two Availability Zones for subnets, endpoints, and the system, API, and data node groups (desired size 2). NAT, when enabled, is one gateway per zone so an application default route stays in-zone. An EBS volume stays in one zone and is restored into the other from a snapshot. Versioning on the object stores. AWS Backup takes a daily recovery point of every resource tagged `red-rover:backup=daily` and keeps it 35 days. That tag is on both object stores, the EKS mount and backup buckets, and volumes from `red-rover-gp3`. Velero remains the in-Region cluster restore path. A Region loss follows the [recovery](#recovery) mode. |
| **Performance efficiency** | VPC endpoints keep AWS API calls off the internet. NAT, when enabled, carries only application egress that is not an AWS API, and each zone uses its own gateway. Node groups scale between a minimum and a maximum. |
| **Cost optimization** | NAT stays off unless `EnableNat` is true. When it is on, the account pays for one NAT gateway and one Elastic IP in each edge subnet. The data tier does not use them. Graviton is the node default (`t4g` for API nodes, `r7g.large` for the data node group); the instance-type parameters can select x86 instead. ECR expires untagged images after 14 days. The budget is the spend alarm for this account. Bedrock defaults to on-demand application inference profiles so spend is tagged. Cross-region routing and provisioned throughput stay off unless the record asks for routing. |
| **Sustainability** | Graviton is the default compute. Node groups scale down to their minimum. The admin group can scale to zero. |

Control Tower backup for the organization stays off. This backup plan is the environment’s own recovery copy. A regional mode copies the same plan into a vault in the failover Region. Neither vault is compliance-locked, so a bad retention can still be corrected.

## Recovery

![Recovery modes](../../visuals/recovery-modes.svg)

The deployment record’s `recovery` object is the Region contract. Modes, promotion, drills, and the home-Region control plane are in [disaster recovery](../disaster-recovery/design.md). This section is what the environment account installs.

| Mode | In the active Region | In the failover Region |
| --- | --- | --- |
| `az` | Daily vault, 35 days, tag `red-rover:backup=daily`. | Nothing. |
| `backup-restore` | The same plan, plus a copy action to the failover vault. Secret replicas, parameter copies, and ECR replication are continuous. | Vault of the same name, vault CMK, secrets CMK. No VPC and no cluster until promotion. |
| `warm-standby` | The same, plus cross-Region replication with Replication Time Control on the environment, design-assets, mount, and backup buckets, and an hourly EBS-only backup rule kept 7 days. | The solutions on the record, at standby size (workload desired 0). Destination buckets, ACM, WAF, and a Bedrock endpoint when those solutions are listed. The public alias stays on the active load balancer. |

S3 names are global. Failover buckets do not reuse active names. Mount and backup bucket names gain the Region when the mode is regional. Document-store names are already generated per stack. Consumers read the names from outputs.

Failover network CIDRs come from `recovery.failoverNetworks` and do not overlap the active CIDRs. Hybrid VPN and Direct Connect are repeated there only when that failover network includes them.

Bedrock model ids must exist in the failover Region, or `bedrock.failoverModelIds` names the substitutes. Cross-region inference profiles are not the failover path. Application inference profiles and the guardrail are created again by the same template in the failover Region. They are not replicated.

The storage class `red-rover-gp3` tags volumes `red-rover:backup=daily` so the vault can copy them. A chart that writes a logical dump to the backup bucket restores from that dump. The copied snapshot is the restore when the chart has no dump.

Templates in this folder implement the `az` row. The other two rows are the contract and are not templates yet.

## EKS

Cluster shape from [design-eks.md](design-eks.md): private API, managed node groups `system`, `workload` (APIs), `data` (ClickHouse and the graph runtime), and `admin`, ECR in the account, Pod Identity for add-ons and named solution service accounts, EBS CSI, Mountpoint, and the load balancer controller’s IAM. The controller Deployment and the Ingress are Flux. A second cluster exists only for recovery mode `warm-standby`.

`eks.network` selects which VPC holds the cluster. In `tenant-root` that is the first network. That network uses `exposure: public-gateway` and `EnableNat: true` so Flux can read GitHub. Public ingress also requires `waf.enabled` to be true. The Ingress uses the external edge security group and the Web ACL. An environment with EKS and no public application hostname still uses the internal load balancer, the internal edge security group, and no public certificate or Web ACL. NAT remains on for the GitHub path.

## Flux handoff

![GitOps handoff](../../visuals/gitops-handoff.svg)

CloudFormation stops when the access entry, the GitHub OIDC publisher role, and the secret placeholders exist. A private runner then installs Flux and points it at `red-rover-gitops`. The repository is read-only from the cluster. The deploy key is `/red-rover/<clientId>/<environmentId>/gitops/deploy-key`. After bootstrap, GitHub Actions promotes through ECR and a pull request on that repository. The workflow is [the GitOps handoff](../../design/gitops-handoff.md).

Outputs the runner needs:

| Output | Use |
| --- | --- |
| `clusterName`, `clusterEndpoint`, `clusterArn` | Private kubeconfig |
| `gitopsAccessEntry` | Bootstrap principal. Short-lived. Used by the private runner |
| `githubOidcProviderArn`, `imagePublisherRoleArn` | GitHub Actions assumes this role to push tenant ECR images |
| `ecrRepositoryUris` | Image mirror for controllers and product images |
| `certificateArns`, `publicHostedZoneId`, `privateHostedZoneId` | Ingress TLS and DNS |
| `webAclArn` | Ingress annotation when WAF is on. Absent for an internal-only edge. |
| `edgeGroupId`, `internalEdgeGroupId` | Ingress `security-groups` annotation. External when the scheme is internet-facing, internal when the scheme is internal. |
| `workloadPort` | Target port the edge groups are allowed to open. |
| `tenantKeyArn`, `secretsPrefix`, `parametersPrefix` | Account configuration store. Present before any solution root. |
| `environmentBucketName`, `designAssetsBucketName` | Solution Pod Identity writes `workloads/<service-account>/` on each |
| `solutionWorkloadRoleArn`, `solutionNamespace` | Present when at least one solution service account is named. Empty role ARN when none are |
| `bedrockGatewayRoleArn`, `bedrockRuntimeEndpointId`, `bedrockControlEndpointId` | Present only when Bedrock is on. The gateway calls through these endpoints. |
| `model1InferenceProfileArn` (and `model2`–`model4` when set) | Model ids the gateway is allowed to send. |
| `guardrailArn`, `guardrailVersion` | Sent on every invoke. |
| `deploymentMode`, `geographicBoundary` | `on-demand` / `none`, or `cross-region` plus `us`, `eu`, `apac`, `uk`, or `global`. |
| `invocationLogGroupName` | Metadata only. Prompt and completion bodies are not delivered. |
| `identitySecretPrefix`, `identityMode`, `issuerUrl`, `hostedUiUrl` | Application identity. `issuerUrl` is set when the mode is `cognito`. |
| `gitopsSecretPrefix`, `repositoryUrl`, `branch` | Flux source |
| `productRepositories` | GitHub repositories allowed to assume the image-publisher role |
| `accessAnalyzerArn`, `securityHubArn` | Account security baseline. GuardDuty is either a local detector id or an organization membership. |
| `cloudTrailArn` | Present only for a customer-owned account. Vended accounts use the organization trail. |
| `recoveryMode`, `failoverRegion` | From the record. `failoverRegion` is empty for mode `az`. |
| `backupVaultName` | Daily vault in the active Region. The failover vault uses the same name in the other Region when the mode copies it. |

After the runner applies Flux, GitHub Actions publishes a digest and opens a pull request on `red-rover-gitops`. Reconciliation of that repository is the product deploy path. This module does not apply manifests from that repository.
