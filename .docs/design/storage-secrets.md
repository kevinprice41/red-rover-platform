# Storage and secrets

Every customer environment keeps its own secrets, parameters, and document stores. There is no shared organization secrets account. The full contract is [design-environment.md](../modules/tenant-platform/design-environment.md).

![Configuration store and object stores](../visuals/storage-secrets.svg)

## Configuration store

Installed by [account-root.yaml](../../modules/tenant-platform/iac/account-root.yaml) in every customer environment, including a customer-owned install, and including an account whose record lists no solutions.

| Store | Holds | Does not hold |
| --- | --- | --- |
| Secrets Manager | Credentials, keys, broker client secrets, VPN material, GitOps deploy keys, identity records | Non-secret settings |
| Parameter Store | Feature markers, hostnames, bucket names, release ids | Passwords, tokens, private keys, `SecureString` values |

Both stores use the prefix `/red-rover/<clientId>/<environmentId>/`. Known secret names stay `bootstrap/platform`, `identity/cognito`, `identity/broker`, `gitops/deploy-key`, and `workloads/<service-account>/`. Platform parameters live under `config/`, starting with `config/platform`.

Secrets are encrypted with `alias/red-rover-tenant-<clientId>-<environmentId>`. Identity and GitOps secrets require that CMK. They do not fall back to the AWS managed key.

`account-root` needs `ClientId` and `EnvironmentId` only. It does not wait for a VPC. `tenant-root` consumes `TenantKeyArn` from that stack.

Operator roles:

- `RedRoverTenantSecretsRead-<clientId>-<environmentId>`
- `RedRoverTenantSecretsAdmin-<clientId>-<environmentId>`
- `RedRoverTenantParametersRead-<clientId>-<environmentId>`
- `RedRoverTenantParametersAdmin-<clientId>-<environmentId>`

A named solution service account reads only `workloads/<service-account>/` in both stores. Nodes have no Secrets Manager or Parameter Store rights.

When a VPC exists, secret and parameter reads stay on the Secrets Manager and SSM interface endpoints. Operator writes stay on the account API from an Identity Center session.

Templates: [crypto.yaml](../../modules/tenant-platform/iac/crypto.yaml), [parameters.yaml](../../modules/tenant-platform/iac/parameters.yaml).

## Object stores

Both stores are buckets in the customer environment account. Each is versioned, TLS-only, public access blocked, and encrypted with the environment documents key.

| Store | Holds | Does not hold |
| --- | --- | --- |
| Environment | Objects this environment owns: platform exports and operational files | Product design material |
| Design assets | Product documentation under `documentation/`. Further asset types are new prefixes, not new buckets | Cluster mount data or Velero backups |

EKS keeps its own mount bucket and backup bucket. Those stay on the `eks` solution.

- The environment role cannot write the design-assets bucket.
- The design-assets reader cannot write.
- Neither operator role can reach the other bucket.
- A pod does not assume the operator roles.
- A solution pod can use only `workloads/<service-account>/` on each bucket.

Template: [document-store.yaml](../../modules/tenant-platform/iac/document-store.yaml). Object APIs on these buckets are denied unless the request arrives on the VPC S3 gateway.

## What operators record

After `account-root`: `tenantKeyArn`, `secretsPrefix`, `parametersPrefix`, and the four operator role ARNs.

After `storage`: `environmentBucketName`, `designAssetsBucketName`, and the role ARNs.

## Related documents

- [Tenant environment](tenant-environment.md)
- [EKS](eks.md)
- [Security](security.md)
- [Runbook 08](../modules/tenant-platform/runbooks/08-install-tenant-platform.md)
