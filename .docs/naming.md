# Naming

Names are stable for the life of an environment. `ClientId` and `EnvironmentId` do not change. Changing either requires a new account.

## Accounts and organization

| Item | Name |
| --- | --- |
| Management account alias | `red-rover-management` |
| Security OU | Security |
| Workload OU | Customers |
| Temporary bootstrap user | `setup-admin` |
| Identity Center permission set | `RedRoverAdministrator` |
| Regional recovery user | `red-rover-regional-recovery` |

## Tags

| Tag | Example | Use |
| --- | --- | --- |
| `red-rover:clientId` | `acme` | Client |
| `red-rover:environmentId` | `primary` | Environment name |
| `red-rover:solutions` | `network,eks` | Solutions installed in the account |
| `red-rover:backup` | `daily` | Resources copied by the environment vault |
| `red-rover:modelId` | model id | Bedrock application inference profile |
| `red-rover:deploymentMode` | `on-demand` | Bedrock routing mode |

## Stacks

| Stack | Account |
| --- | --- |
| `red-rover-hosted-landing-zone` | Management |
| `red-rover-ou-customers` | Management |
| `red-rover-foundation` | Proof install |
| `red-rover-tenant-account` | Customer environment |
| `red-rover-tenant-platform` | Customer environment, Phase A |
| `red-rover-tenant-edge` | Customer environment, edge |
| `red-rover-tenant-eks` | Customer environment, EKS |
| `red-rover-tenant-bedrock` | Customer environment, Bedrock |

## Roles

| Role | Purpose |
| --- | --- |
| `RedRoverFoundationExecution` | Foundation proof only |
| `RedRoverTenantPlatformExecution` | Account store and solution stacks |
| `AWSControlTowerExecution` | Cross-account operator path into a vended account |
| `RedRoverTenantSecretsRead-<client>-<environment>` | Read the secrets prefix |
| `RedRoverTenantSecretsAdmin-<client>-<environment>` | Create and rotate secrets |
| `RedRoverTenantParametersRead-<client>-<environment>` | Read parameters |
| `RedRoverTenantParametersAdmin-<client>-<environment>` | Write `String` parameters |
| `RedRoverEksNode-*` | Node role. No tenant S3, secrets, or parameters |
| `RedRoverSolution-<client>-<environment>` | Pod Identity for named solution service accounts |
| `RedRoverBedrockGateway-<client>-<environment>` | Model gateway Pod Identity |
| `RedRoverGitHubImage-<client>-<environment>` | GitHub Actions image publisher |

## Prefixes and stores

| Item | Pattern |
| --- | --- |
| Secrets and parameters | `/red-rover/<clientId>/<environmentId>/` |
| Tenant CMK alias | `alias/red-rover-tenant-<clientId>-<environmentId>` |
| Cluster name | `red-rover-<clientId>-<environmentId>` |
| ECR | `red-rover/<clientId>/<environmentId>/platform` and `…/app` |
| Cognito domain prefix | `rr-<clientId>-<environmentId>` |
| Guardrail name | `rr-<clientId>` |
| Storage class | `red-rover-gp3` |
| Flow-log bucket | `red-rover-flow-logs-<clientId>-<environmentId>-<accountId>` |

Known secret names under the environment prefix: `bootstrap/platform`, `identity/cognito`, `identity/broker`, `gitops/deploy-key`, and `workloads/<service-account>/`. The GitOps repository is `red-rover-gitops`. One read key is enough.

## Identifiers

`ClientId` and `EnvironmentId` match `^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$`. Both need at least three characters. Role names, the Cognito prefix, and the guardrail name have AWS length limits; the install scripts check those lengths before create.
