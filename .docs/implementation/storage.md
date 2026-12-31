# Storage and secrets

Current stores from `account-root.yaml`, `crypto.yaml`, `parameters.yaml`, and `document-store.yaml`.

![Configuration store and object stores](../visuals/storage-secrets.svg)

## Configuration store

Installed by `account-root.yaml` in every customer environment.

| Store | Holds |
| --- | --- |
| Secrets Manager | Credentials, keys, identity records, workload secrets |
| Parameter Store | Feature markers, hostnames, bucket names, release ids |

Both stores use `/red-rover/<clientId>/<environmentId>/`. Secrets are encrypted with `alias/red-rover-tenant-<clientId>-<environmentId>`.

`account-root` needs `ClientId` and `EnvironmentId` only. `tenant-root` consumes `TenantKeyArn` and `SecretsPrefix` from that stack.

Operator roles:

- `RedRoverTenantSecretsRead-<clientId>-<environmentId>`
- `RedRoverTenantSecretsAdmin-<clientId>-<environmentId>`
- `RedRoverTenantParametersRead-<clientId>-<environmentId>`
- `RedRoverTenantParametersAdmin-<clientId>-<environmentId>`

A named solution service account reads only `workloads/<service-account>/`.

The GitOps deploy-key secret is not created by the current templates.

## Object stores

| Store | Holds |
| --- | --- |
| Environment | Platform exports and operational files |
| Design assets | Product documentation under `documentation/` |

Each bucket is versioned, TLS-only, public-access blocked, and encrypted. Object APIs are denied unless the request arrives on the VPC S3 gateway.

EKS creates its own mount bucket and backup bucket.
