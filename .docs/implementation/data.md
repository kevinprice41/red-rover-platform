# Platform data

Current names, tags, roles, and prefixes as implemented.

## Accounts and organization

| Item | Name |
| --- | --- |
| Management account alias | `red-rover-management` |
| Security OU | Security |
| Workload OU | Customers |
| Temporary bootstrap user | `setup-admin` |
| Identity Center permission set | `RedRoverAdministrator` |

## Tags

| Tag | Example |
| --- | --- |
| `red-rover:clientId` | `acme` |
| `red-rover:environmentId` | `primary` |
| `red-rover:solutions` | `network,eks` |
| `red-rover:backup` | `daily` |

## Stacks

| Stack | Account |
| --- | --- |
| `red-rover-hosted-landing-zone` | Management |
| `red-rover-ou-customers` | Management |
| `red-rover-account-{accountName}` | Management |
| `red-rover-foundation` | Proof install |
| `red-rover-tenant-account` | Customer environment |
| `red-rover-tenant-platform` | Customer environment, Phase A |
| `red-rover-tenant-edge` | Customer environment, edge |
| `red-rover-tenant-eks` | Customer environment, EKS |
| `red-rover-tenant-bedrock` | Customer environment, Bedrock |

## Roles

| Role | Purpose |
| --- | --- |
| `RedRoverFoundationExecution` | Foundation proof |
| `RedRoverTenantPlatformExecution` | Account store and solution stacks |
| `AWSControlTowerExecution` | Cross-account operator path into a vended account |
| `RedRoverTenantSecretsRead-<client>-<environment>` | Read the secrets prefix |
| `RedRoverTenantSecretsAdmin-<client>-<environment>` | Create and rotate secrets |
| `RedRoverTenantParametersRead-<client>-<environment>` | Read parameters |
| `RedRoverTenantParametersAdmin-<client>-<environment>` | Write parameters |
| `RedRoverEksNode-*` | Node role |
| `RedRoverSolution-<client>-<environment>` | Pod Identity for named solution service accounts |
| `RedRoverBedrockGateway-<client>-<environment>` | Model gateway Pod Identity |

Several add-on and cluster role names contain a space, for example `Red RoverEksCluster-<client>-<environment>`.

## Prefixes and stores

| Item | Pattern |
| --- | --- |
| Secrets and parameters | `/red-rover/<clientId>/<environmentId>/` |
| Bootstrap secret | `/red-rover/<clientId>/<environmentId>/bootstrap/platform` |
| Platform config parameter | `/red-rover/<clientId>/<environmentId>/config/platform` |
| Identity secrets | `/red-rover/<clientId>/<environmentId>/identity/` |
| Tenant CMK alias | `alias/red-rover-tenant-<clientId>-<environmentId>` |
| Cluster name | `red-rover-<clientId>-<environmentId>` |
| ECR | `red-rover/<clientId>/<environmentId>/platform` and `/app` |
| Cognito domain prefix | `rr-<clientId>-<environmentId>` |
| Storage class | `red-rover-gp3` |
| Flow-log bucket | Created by the Phase A prepare script when none exists |
| Foundation proof marker | `/red-rover/foundation/<stackName>/release` |

`ClientId` and `EnvironmentId` match `^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$`.
