# GitOps handoff

CloudFormation stops when the customer environment is ready for `red-rover-gitops`. A private runner then installs Flux.

![GitOps handoff](../visuals/gitops-handoff.svg)

## Boundary

| Owner | Owns |
| --- | --- |
| This repository | Private EKS API, node groups, managed add-ons, ECR, backup and mount buckets, load balancer controller role, Velero role, ACM, Route 53, WAF, Pod Identity |
| `red-rover-gitops` | Controllers, platform workloads, environment overlays, product releases |

## Outputs the runner can use today

| Output | Use |
| --- | --- |
| Cluster name, endpoint, ARN | Private kubeconfig |
| ECR repository URIs | Image mirror |
| Certificate ARNs, hosted zone ids | Ingress TLS and DNS |
| Web ACL ARN | Ingress annotation when WAF is on |
| Edge security group ids, workload port | Ingress security-group annotations |
| Tenant key ARN, secrets prefix, parameters prefix | Account configuration store |
| Environment and design-assets bucket names | Solution Pod Identity prefixes |
| Solution workload role ARN | Present when a solution service account is named |
| Bedrock outputs | Present only when Bedrock is on |
| Identity outputs | Application identity mode and issuer |

## Current limits

The templates do not emit:

- GitHub OIDC provider and image-publisher role
- GitOps access entry
- Deploy-key secret `/red-rover/<clientId>/<environmentId>/gitops/deploy-key`

Until those exist, a finished Phase B stack is a private cluster with AWS foundations. The runner still needs a bootstrap principal and a Git read key from outside these templates.

## Runner bootstrap

1. Install Flux controllers.
2. Seed the Git read key into `flux-system`.
3. Apply `clusters/<client>-<environment>/flux-system/` from `red-rover-gitops`.
