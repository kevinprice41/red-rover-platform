# EKS

Current cluster shape from `eks-root.yaml` and nested templates.

![Private EKS cluster](../visuals/eks-cluster.svg)

Prerequisite: Phase A `tenant-root` is installed. An environment that lists `eks` uses `public-gateway` and NAT so Flux can read GitHub.

## Control plane and application edge

| Surface | Exposure |
| --- | --- |
| Kubernetes API | Private only |
| Application HTTPS | Public ALB on edge subnets, or an internal load balancer on application subnets, created later by the load balancer controller |

## Cluster contents

| Group | Purpose | Placement |
| --- | --- | --- |
| `system` | CNI, CSI, later Flux and the load balancer controller | Application subnets |
| `workload` | Product Deployments | Application subnets |
| `data` | ClickHouse and the graph runtime | Data subnets, taint `workload=data:NoSchedule` |
| `admin` | Break-glass and ops jobs | Application subnets, taint `workload=admin:NoSchedule` |

Cluster name: `red-rover-<clientId>-<environmentId>`. Default Kubernetes version in the current working tree: `1.37`. Nodes use Amazon Linux 2023 ARM.

Add-ons: VPC CNI, kube-proxy, CoreDNS, Pod Identity agent, EBS CSI, Mountpoint S3 CSI. The load balancer controller IAM and Pod Identity association are created here. The controller Deployment is Flux.

## Identity

Workloads use EKS Pod Identity.

| Identity | Who assumes it |
| --- | --- |
| Node role | The EC2 instance |
| Add-on roles | Named service accounts for EBS CSI, Mountpoint, load balancer controller, Velero |
| Knowledge roles | `projector`, `semantic-runtime`, `semantic-gateway` in `foundations` |
| Solution role | Each named service account in `foundations` |

`eks-root` accepts up to four solution service account names. `SolutionNamespace` accepts only `foundations`. Client application namespaces receive no Pod Identity.

## Current limits

The templates do not create a GitHub OIDC provider, image-publisher role, GitOps access entry, or deploy-key secret.
