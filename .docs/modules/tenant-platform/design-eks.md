# Tenant EKS platform (compute + public ingress)

![Private EKS cluster](../../visuals/eks-cluster.svg)

Per-tenant private EKS cluster, ECR, Pod Identity, Mountpoint S3, Velero backup bucket, and **public HTTPS ingress** via an internet-facing ALB on the VPC public-edge subnets. Flux/Helm GitOps is designed for but not installed in this phase. GitHub Actions promotion onto that cluster is [the GitOps handoff](../../design/gitops-handoff.md).

Prerequisite: [design.md](design.md) Phase A (`tenant-root`) installed. For public ingress, the cluster’s network must use `exposure: public-gateway` (template value `public-edge` is the same mode). Capability detail: [design-environment.md](design-environment.md).

## Control plane vs application edge

| Surface | Exposure |
| --- | --- |
| EKS Kubernetes API | **Private only** — no public cluster endpoint |
| Application HTTPS | **Public** — internet-facing ALB in public-edge subnets → private workload pods |

```text
Internet --HTTPS--> ALB (edge subnet) --> API pods on the application node group
Private runner ------private VPC path--> EKS API (private endpoint)
GitHub Actions ------OIDC------------> ECR publish, then a Git pull request
API pods --8123/8443/9000--> ClickHouse and the graph runtime on the data node group
```

## Architecture

```text
Tenant account
├── VPC (edge + application + endpoint + data)
│   ├── IGW and NAT on the edge subnets when `eks` is listed; application default route when EnableNat is true
│   ├── Private gateway (VPN or Direct Connect) routes on the application tables
│   ├── PrivateLink: Secrets, KMS, Logs, ECR, EKS, eks-auth, EC2, STS, ELBv2; S3 gateway on the application and data tables; Bedrock Runtime and control plane when enabled
│   └── Subnet tags: role/elb on the edge when public; role/internal-elb on the application subnets; cluster shared tag on the data subnets
├── Edge
│   ├── Route 53 private zone internal.<EnvironmentDomain>
│   ├── Route 53 public zone <EnvironmentDomain> (when public-edge)
│   ├── ACM cert for app.<EnvironmentDomain> (DNS validation)
│   ├── WAFv2 regional Web ACL (managed rules + rate limit + logging)
│   └── Shield Standard (automatic on ALB); Advanced protection hook after ALB exists
├── ECR (platform + app repository pattern)
├── GitHub OIDC provider and image-publisher role
├── EKS cluster (private API)
│   ├── Node groups: system | workload (APIs) | data (ClickHouse, graph) | admin
│   ├── Add-ons: VPC CNI, kube-proxy, CoreDNS, Pod Identity agent, EBS CSI, Mountpoint S3 CSI
│   └── AWS Load Balancer Controller IAM + Pod Identity (controller install via Flux later)
└── Storage
    ├── Mount bucket/prefix (Mountpoint CSI)
    └── Backup bucket (Velero) + Velero IAM / Pod Identity association target
```

## Defaults (locked)

| Concern | Choice |
| --- | --- |
| Workload AWS identity | **EKS Pod Identity** (not IRSA) |
| Filesystem-style S3 | Mountpoint for Amazon S3 CSI on a dedicated mount bucket |
| Backups | Velero → dedicated backup bucket (CMK); EBS CSI snapshots where volumes exist. Both stay in the active Region. A Region loss uses the vault copy and, for warm standby, bucket replication. See [Regional recovery](#regional-recovery). |
| Registry | Private ECR in the tenant account; pulls via VPC endpoints |
| Node groups | `system`, `workload`, and `admin` on the application subnets. `data` on the data subnets, label and taint `workload=data:NoSchedule`, default `r7g.large`, desired size 2. API defaults are Graviton `t4g` on Amazon Linux 2023 ARM. System and API desired size is 2. ClickHouse and the graph runtime tolerate `workload=data`. API pods do not. |
| Node access | Session Manager (`AmazonSSMManagedInstanceCore`) over the SSM interface endpoints. No SSH. |
| Public ingress | ALB **created by AWS Load Balancer Controller** from Kubernetes Ingress; CFN owns DNS, ACM, WAF, subnet tags, LBC IAM |
| Edge protection | WAFv2 regional Web ACL + logging; Shield Standard on ALB; optional Shield Advanced after ALB exists |
| GitOps | AWS side ends at the Flux handoff: access entry, ECR, GitHub OIDC publisher role, and the deploy-key secret prefix. Controllers and the repository are applied by a private runner after that. Later promotions are GitHub Actions pull requests. Flux applies them. |
| GitHub path | An environment that lists `eks` sets the EKS network to `public-gateway` and `EnableNat: true` so Flux can read GitHub. Product pods stay on the tenant network policy. |

## Public ingress contract

1. Network is `ExposureMode=public-edge` (IGW on public-edge route table).
2. Edge subnets tagged `kubernetes.io/role/elb=1` when exposure is public; application subnets tagged `kubernetes.io/role/internal-elb=1`. Data subnets carry the cluster shared tag and are not load-balancer subnets.
3. ACM issues a regional certificate for `app.<EnvironmentDomain>`. When identity is on, `auth.<EnvironmentDomain>` is a subject alternative name on that certificate.
4. Route 53 public zone holds the app hostname; alias to the ALB is applied when Ingress exists (Flux or operator smoke Ingress).
5. LBC runs on the `system` node group with a Pod Identity role scoped to ELBv2/EC2/ACM/WAF in this account.
6. ALB security group allows 443 from the internet (optionally tighten to known CIDRs later); node security groups allow target ports **only** from the ALB SG. Nodes have no public IPs.
7. **WAFv2** regional Web ACL is created with edge-root; Ingress associates it via `alb.ingress.kubernetes.io/wafv2-acl-arn`.
8. **Shield Standard** covers the ALB automatically. **Shield Advanced** (account subscription) can protect the ALB + public hosted zone after the ALB exists — runbook documents the association step.

CloudFormation does **not** create the ALB resource itself. Dual ownership with LBC causes drift.

## Edge protection baseline

| Control | Implementation |
| --- | --- |
| TLS | ACM cert; Ingress forces HTTPS and TLS 1.2+ via ALB attributes/annotations |
| WAF managed rules | AWSManagedRulesAmazonIpReputationList, AWSManagedRulesCommonRuleSet, AWSManagedRulesKnownBadInputsRuleSet |
| WAF rate limit | Regional rate-based rule (default 2000 req / 5 min / IP — parameterizable) |
| WAF logging | CloudWatch Logs group retained; WAF logging configuration enabled |
| Shield Standard | Automatic for ALB / Route 53 / ACM (no subscription) |
| Shield Advanced | Optional parameter `EnableShieldAdvanced`; after ALB exists, protect ALB ARN + public hosted zone |
| DNS | Public child zone only for `public-edge`; private zone for in-VPC names |
| Least surprise | Default WAF action Allow; managed rules Block; no geo-block by default (add via stack param later) |

Ingress must set:

```yaml
alb.ingress.kubernetes.io/scheme: internet-facing
alb.ingress.kubernetes.io/security-groups: <EdgeGroupId>
alb.ingress.kubernetes.io/wafv2-acl-arn: <WebACLArn from edge-root>
alb.ingress.kubernetes.io/certificate-arn: <CertificateArn>
alb.ingress.kubernetes.io/ssl-policy: ELBSecurityPolicy-TLS13-1-2-2021-06
```

An internal-only network uses the workload subnets, `scheme: internal`, and `InternalEdgeGroupId`. It does not set the Web ACL annotation and does not use a public certificate.

```yaml
alb.ingress.kubernetes.io/scheme: internal
alb.ingress.kubernetes.io/security-groups: <InternalEdgeGroupId>
```

## Identity

![Identity planes](../../visuals/identity-planes.svg)

Solution pods and platform add-ons call AWS with **temporary credentials from EKS Pod Identity**. They do not use access keys, passwords, IRSA annotations, or the node role. This is the Well-Architected machine-identity practice (SEC02-BP02, use temporary credentials) and the least-privilege practice (SEC03-BP02): one permission set per service account, actions and resource ARNs named, and a trust policy that names the namespace, service account, and cluster.

Pod Identity is the fit for this cluster. The nodes are Linux EC2, the Pod Identity agent is a managed add-on, and STS, EKS, and EKS Auth are already interface endpoints. The AWS SDK default credential chain picks up `AWS_CONTAINER_CREDENTIALS_FULL_URI`. No service-account annotation is required. IRSA would add an OIDC provider per cluster and still ends in the same temporary role; it is not used. Pod Identity does not cover Fargate or Windows nodes, which this platform does not run.

| Identity | Who assumes it | What it can do |
| --- | --- | --- |
| Node role `RedRoverEksNode-*` | The EC2 instance only | ECR pull, worker node, VPC CNI, Session Manager. No tenant S3, no Secrets Manager, and no Parameter Store. |
| Add-on roles | The named service account only | EBS CSI, Mountpoint, the load balancer controller, Velero. Trust requires that service account, its namespace, and this cluster name. |
| Bedrock gateway | `inference` / `model-gateway` | Invoke the listed profiles through the runtime endpoint. A product pod does not get this role. |
| Solution role `RedRoverSolution-*` | Each service account named on `eks-root` | Its own prefix on the environment bucket and the design-assets bucket, and secrets and parameters under the same name. |
| Operator roles (docs publisher, docs reader, product-document service, secrets read, parameters read, document-store admin) | An IAM principal in this account, or the optional product account for the product-document role | Not a pod credential. Account-root trust remains on these roles so a pipeline can assume them. That trust is broader than a pod needs and is not the workload path. |

IMDSv2 is required on the launch templates with hop limit `1`, so a pod cannot read the node role from the instance metadata service.

### Solution service accounts

`eks-root` accepts up to four service account names in namespace `solutions` (override with `SolutionNamespace`). Leave them empty when no solution needs AWS yet. Naming a service account creates the role, if it does not exist yet, and a Pod Identity association. The role name `RedRoverSolution-<clientId>-<environmentId>` must be 64 characters or fewer.

The permission policy uses the Pod Identity session tag `kubernetes-service-account`. A pod whose service account is `billing` can use only:

- `s3://<environment-bucket>/workloads/billing/`
- `s3://<design-assets-bucket>/workloads/billing/`
- secrets whose names start with `/red-rover/<clientId>/<environmentId>/workloads/billing/`
- parameters whose names start with `/red-rover/<clientId>/<environmentId>/workloads/billing/`

List, get, put, and delete stay on that prefix. The documents key is allowed only when the call arrives through S3. The tenant key is allowed only when the call arrives through Secrets Manager. Secret reads must come from the Secrets Manager endpoint in this VPC. Parameter reads must come from the SSM endpoint in this VPC. The pod cannot read another service account's prefix, the `documentation/` prefix, the mount bucket, or the backup bucket.

The repository creates the namespace and the service account. It does not annotate the account. The container must not set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, or a shared credentials file. Those sit earlier in the SDK chain and would hide the Pod Identity credentials. The SDK has to include the container credential provider (for example Boto3 1.34.41 or the AWS CLI 2.15.0, or later). If the pod uses an HTTP proxy, `169.254.170.23` belongs in `NO_PROXY`.

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: billing
  namespace: solutions
---
apiVersion: apps/v1
kind: Deployment
spec:
  template:
    spec:
      serviceAccountName: billing
```

A different permission set, such as a queue or a table that only one solution should use, is a separate role and a separate association. Do not add that API to `RedRoverSolution-*`. Cross-account access is a second assume from this role into the other account, with an external id. The session tags travel with that assume. Do not put the other account's root on the trust policy.

## Node groups

| Group | Purpose | Placement |
| --- | --- | --- |
| `system` | CNI, CSI, LBC, future Flux | Workload subnets; small; both AZs |
| `workload` | Product Deployments; ALB targets | Workload subnets; scalable |
| `admin` | Break-glass / ops jobs | Workload subnets; taint `workload=admin:NoSchedule` |

Cluster name convention: `red-rover-${ClientId}-${EnvironmentId}`. `EnvironmentId` is the environment name, not a stage.

## ECR

- Repositories follow `red-rover/${ClientId}/${EnvironmentId}/platform` and `…/app` (extend via parameters).
- Scan on push; encryption; lifecycle to expire untagged images. Tagged release images stay until a later retention rule names them.
- Tags are immutable. Git pins the digest. Platform images use the `platform` repository. Product images use the `app` repository with tag `<service>-<git-sha>`.
- GitHub Actions assumes `RedRoverGitHubImage-<client>-<environment>` through the account OIDC provider and pushes. The node role pulls. The publisher role does not receive Kubernetes access.

## GitHub Actions identity

`eks-root` creates an IAM OIDC provider for `token.actions.githubusercontent.com` and the image-publisher role. Trust names the GitHub organization, each product repository on the deployment record, `kevinprice41/red-rover-gitops`, and GitHub Environment `<clientId>-<environmentId>`. The workflow exchanges the GitHub OIDC token for temporary AWS credentials. Access keys stay out of GitHub.

The role may obtain an ECR authorization token and push or describe images in the two tenant repositories. It may not call the EKS API, read tenant secrets, or write Git. Cluster bootstrap stays on the short-lived GitOps access entry. Product deploy stays on Flux. The workflow contract is [the GitOps handoff](../../design/gitops-handoff.md).

## Mountpoint S3 and backups

- **Mount bucket** separate from foundation-docs, product-documents, and backup.
- **Backup bucket** encrypt with tenant or dedicated CMK; retain policy explicit; Velero role least privilege to that bucket only. Prefix `velero/` is cluster metadata. Prefix `clickhouse/` is the logical dump for that database. Copying this bucket does not copy EBS snapshots.
- **Volumes** from storage class `red-rover-gp3` are tagged `red-rover:backup=daily` so AWS Backup can copy them. Velero remains the in-Region restore of Kubernetes metadata and of the snapshots it requested.
- Document-store buckets remain reachable via the solution Pod Identity role and the AWS SDK (not Mountpoint) unless a workload opts in. Objects for a solution stay under `workloads/<service-account>/`.

## Regional recovery

EKS does not stretch across Regions. Mode `az` is one private cluster in the active Region.

`backup-restore` has no second cluster. Promotion installs `eks-root` in the failover Region, restores the backup bucket, and restores volumes from the copied vault. ECR replication for `red-rover/${ClientId}/${EnvironmentId}` is already on, so image pulls do not wait on the impaired Region. Mount and backup bucket names include the Region. The active names stay as they are when an environment moves from `az` to a regional mode later; the new Region gets Region-qualified names.

`warm-standby` installs a second private cluster in the failover Region. System nodes stay at the normal size so Flux can reconcile. Workload desired size is 0, and the public alias does not point at the standby load balancer. The standby reconciles the same Git repository. Promotion scales the workload group and then moves the alias.

The load balancer, ACM certificate, and Web ACL are regional. Warm standby creates them with the standby edge stack. Backup-restore creates them during the promotion install.

Full modes, RPO, and promotion steps: [disaster recovery](../disaster-recovery/design.md).

## Flux handoff

CloudFormation leaves the cluster ready for a repository. It does not install Flux or apply that repository.

The private runner needs the outputs in [design-environment.md](design-environment.md#flux-handoff): private API endpoint, GitOps access entry, ECR URIs, image-publisher role ARN, certificate ARNs, zone IDs, Web ACL ARN when WAF is on, and the deploy-key secrets. The runner then:

1. Installs pinned Flux controllers from the mirrored ECR registry.
2. Seeds the deploy key from Secrets Manager into `flux-system`.
3. Applies `clusters/<client>-<environment>/flux-system/` from `red-rover-gitops`.

The repository owns the load balancer controller, Ingress, Keycloak, the Bedrock gateway Deployment, and product workloads. Those are not created here. After this bootstrap, GitHub Actions publishes images and opens pull requests on `red-rover-gitops`. Flux applies the merge. No long-lived cluster-admin key is stored in Git.

## Ordering

1. Account store `account-root` in every customer environment. Then Phase A `tenant-root` when `solutions` includes `network` or `storage`. A public ALB requires the cluster network’s exposure to be `public-gateway`. An environment that lists `eks` also sets `EnableNat` so Flux can read GitHub.
2. Edge: DNS, certificates, WAF, and identity hooks (`edge-root`), when `edge` or `identity` is listed.
3. EKS: `eks-root`, when `eks` is listed. That root also creates the GitHub OIDC provider, the image-publisher role, the GitOps access entry, and the deploy-key secrets. Bedrock endpoints, then `bedrock.yaml` (profiles, guardrail, gateway role), when `bedrock` is listed.
4. Flux handoff. The repository then installs the load balancer controller and Ingress (WAF ACL and TLS annotations) and aliases `app.<EnvironmentDomain>` to the ALB.
5. GitHub Actions promotion. Product and platform workflows push digests and open pull requests on `red-rover-gitops`. Flux applies them.

## Acceptance tests

- EKS API reachable only privately; public describe endpoint fails from the internet.
- All three node groups report Ready.
- A named solution service account receives Pod Identity credentials and can read its own `workloads/<service-account>/` prefix. It cannot read another prefix, and it cannot read the node role from IMDS.
- ECR pull from a test pod via PrivateLink.
- The GitHub OIDC publisher role is limited to ECR push and describe on the tenant repositories.
- NAT is on when `eks` is listed, and `source-controller` can read the tenant repository.
- Edge Web ACL exists with managed rules + rate limit + logging enabled.
- After LBC + Ingress: ALB is `internet-facing`, associated with the Web ACL, subnets are public-edge, targets are private node/pod IPs, HTTPS with ACM succeeds.

## Relation to Phase A

| Phase A output | EKS / edge use |
| --- | --- |
| `VpcId`, workload / public-edge subnets | Cluster + ALB placement |
| `EndpointClientGroupId` / endpoint SGs | Node and endpoint access patterns |
| `TenantKeyArn` / secrets prefix / parameters prefix | Solution Pod Identity reads `/red-rover/<clientId>/<environmentId>/workloads/<service-account>/` in Secrets Manager and Parameter Store |
| Document store roles/buckets | Operator roles stay on account-root trust. Solution pods use `RedRoverSolution-*` and the `workloads/` prefix, not Mountpoint |
| `EnvironmentDomain` | DNS + ACM + Ingress host |
