# GitOps handoff

CloudFormation stops when the customer environment is ready for a repository. A private runner then installs Flux and points it at [red-rover-gitops](https://github.com/kevinprice41/red-rover-gitops). GitHub Actions later publishes images and opens promotion pull requests. Flux applies the merge.

This repository does not apply cluster manifests. Chart catalogs, environment overlays, and product workloads belong in the GitOps repository. The deploy record for that repository starts at its [architecture](https://github.com/kevinprice41/red-rover-gitops/blob/main/.docs/architecture.md).

![GitOps handoff](../visuals/gitops-handoff.svg)

## Boundary

| Owner | Owns |
| --- | --- |
| CloudFormation | Private EKS API, node groups, managed add-ons, ECR, backup and mount buckets, load balancer controller role, Velero role, ACM, Route 53, WAF, GitHub OIDC provider, image-publisher role, GitOps access entry, deploy-key secret |
| GitOps repository `platform/` and `charts/` | Controllers and platform workloads, chart values that are safe for every tenant |
| GitOps repository `environments/<id>/` | Hostnames, account ARNs, bucket names, VPC id, certificate and Web ACL annotations, network policy, product releases |
| Secrets Manager | Passwords, OAuth client secrets, deploy key. External Secrets projects them into the cluster after Flux is installed. |

Pod Identity associations stay in CloudFormation. The ServiceAccount name in the chart must match the association.

## What the runner needs

| Output | Use |
| --- | --- |
| `clusterName`, `clusterEndpoint`, `clusterArn` | Private kubeconfig |
| `gitopsAccessEntry` | Short-lived bootstrap principal |
| `githubOidcProviderArn`, `imagePublisherRoleArn` | GitHub Actions assumes this role to push tenant ECR images |
| `ecrRepositoryUris` | Image mirror |
| `certificateArns`, `publicHostedZoneId`, `privateHostedZoneId` | Ingress TLS and DNS |
| `webAclArn` | Ingress annotation when WAF is on |
| `edgeGroupId`, `internalEdgeGroupId`, `workloadPort` | Ingress security-group annotations |
| `tenantKeyArn`, `secretsPrefix`, `parametersPrefix` | Account configuration store |
| `environmentBucketName`, `designAssetsBucketName` | Solution Pod Identity prefixes |
| `solutionWorkloadRoleArn`, `solutionNamespace` | Present when at least one solution service account is named |
| Bedrock outputs | Present only when Bedrock is on |
| Identity outputs | Application identity mode and issuer |
| `gitopsSecretPrefix`, `repositoryUrl`, `branch` | Flux source. `repositoryUrl` is `red-rover-gitops` |
| `productRepositories` | GitHub repositories allowed to assume the image-publisher role |
| Security and recovery outputs | Baseline ARNs, `recoveryMode`, `failoverRegion`, `backupVaultName` |

The Git deploy key is `/red-rover/<clientId>/<environmentId>/gitops/deploy-key`. One repository needs one read key.

The full output table is [design-environment.md](../modules/tenant-platform/design-environment.md#flux-handoff).

## Runner bootstrap

1. Install pinned Flux controllers from the mirrored ECR registry.
2. Seed the deploy key from Secrets Manager into `flux-system`.
3. Apply `clusters/<client>-<environment>/flux-system/` from `red-rover-gitops`.

The repository owns the load balancer controller, Ingress, Keycloak, the Bedrock gateway Deployment, and product workloads. After bootstrap, GitHub Actions publishes a digest and opens a pull request on `red-rover-gitops`. No long-lived cluster-admin key is stored in Git.

## Cluster storage after the handoff

The EKS backup bucket holds Velero metadata under `velero/` and logical dumps such as `clickhouse/`. Volumes from storage class `red-rover-gp3` are tagged `red-rover:backup=daily` so the environment vault can copy them. Velero remains the in-Region cluster restore path. A Region loss follows [recovery](recovery.md). Storage after the handoff is documented in the GitOps repository.

## Network requirement

An environment that lists `eks` sets the EKS network to `public-gateway` and `EnableNat: true` so `source-controller` can read GitHub. Product pods stay on the environment network policy. AWS API calls stay on VPC endpoints.

## Related documents

- [EKS](eks.md)
- [Edge and identity](edge-identity.md)
- [Bedrock](bedrock.md)
- [Runbook 09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md)
