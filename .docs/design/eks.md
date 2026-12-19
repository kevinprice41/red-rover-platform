# EKS

Each customer environment that lists `eks` receives a private cluster, ECR, Pod Identity, mount and backup buckets, and the IAM the load balancer controller will use. The full contract is [design-eks.md](../modules/tenant-platform/design-eks.md). Templates are under [modules/tenant-platform/iac](../../modules/tenant-platform/iac/).

Prerequisite: Phase A `tenant-root` is installed. The cluster network uses `public-gateway` and NAT so Flux can read GitHub.

![Private EKS cluster](../visuals/eks-cluster.svg)

## Control plane and application edge

| Surface | Exposure |
| --- | --- |
| Kubernetes API | Private only |
| Application HTTPS | Public ALB on edge subnets, or an internal load balancer on application subnets |

## Cluster contents

| Group | Purpose | Placement |
| --- | --- | --- |
| `system` | CNI, CSI, load balancer controller, later Flux | Application subnets |
| `workload` | Product Deployments and ALB targets | Application subnets |
| `data` | ClickHouse and the graph runtime | Data subnets, taint `workload=data:NoSchedule` |
| `admin` | Break-glass and ops jobs | Application subnets, taint `workload=admin:NoSchedule` |

Defaults are Graviton on Amazon Linux 2023 ARM. System, API, and data desired size is 2. Nodes use Session Manager over the SSM endpoints. There is no SSH and no bastion.

Cluster name: `red-rover-<clientId>-<environmentId>`.

Add-ons: VPC CNI, kube-proxy, CoreDNS, Pod Identity agent, EBS CSI, Mountpoint S3 CSI. The load balancer controller IAM is created here. The controller Deployment is Flux.

## Identity

![Identity planes](../visuals/identity-planes.svg)

Workloads use EKS Pod Identity. They do not use access keys, IRSA annotations, or the node role.

| Identity | Who assumes it | What it can do |
| --- | --- | --- |
| Node role | The EC2 instance only | ECR pull, worker node, VPC CNI, Session Manager |
| Add-on roles | The named service account only | EBS CSI, Mountpoint, load balancer controller, Velero |
| Bedrock gateway | `inference` / `model-gateway` | Invoke listed profiles through the runtime endpoint |
| Solution role | Each named service account in `solutions` | Its own prefix on both object stores, secrets, and parameters |

`eks-root` accepts up to four solution service account names. A pod whose service account is `billing` can use only `workloads/billing/` on each bucket and the matching secrets and parameters prefixes.

Nodes use IMDSv2 with hop limit 1, so a pod cannot use the node role.

## Ingress contract

1. Network exposure is `public-gateway` for a public ALB.
2. Edge subnets are tagged for internet-facing load balancers. Application subnets are tagged for internal load balancers. Data subnets are not load-balancer subnets.
3. ACM covers `app.<EnvironmentDomain>`, and `auth.<EnvironmentDomain>` when identity is on.
4. The load balancer controller runs on `system` with a Pod Identity role.
5. Nodes have no public IPs. The load balancer security group is the only ingress to the node security group on the workload port.
6. Ingress associates the Web ACL when WAF is on.

CloudFormation does not create the ALB. Dual ownership with the load balancer controller causes drift.

## GitHub Actions

`eks-root` creates an IAM OIDC provider for `token.actions.githubusercontent.com` and the image-publisher role. The role may push or describe images in the two tenant repositories. It may not call the EKS API, read tenant secrets, or write Git.

The runbook notes that some of these resources are specified and not yet emitted by every template. Record the publisher role ARN with the other EKS outputs when the stack provides it.

## Templates

- [eks-root.yaml](../../modules/tenant-platform/iac/eks-root.yaml)
- [eks-cluster.yaml](../../modules/tenant-platform/iac/eks-cluster.yaml)
- [eks-nodes.yaml](../../modules/tenant-platform/iac/eks-nodes.yaml)
- [eks-addons-aws.yaml](../../modules/tenant-platform/iac/eks-addons-aws.yaml)
- [eks-workload-identity.yaml](../../modules/tenant-platform/iac/eks-workload-identity.yaml)
- [eks-storage.yaml](../../modules/tenant-platform/iac/eks-storage.yaml)
- [registry.yaml](../../modules/tenant-platform/iac/registry.yaml)

After this install, continue at [gitops-handoff.md](gitops-handoff.md).
