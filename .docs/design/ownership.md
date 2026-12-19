# Ownership and release model

Red Rover installs platform infrastructure so the same release works for many customer environments Red Rover vends, and for a customer who installs into an account they already own.

The full contract is [deployment foundation](../modules/deployment-foundation/design.md). Operator steps 1–7 are in the [walkthrough](../operations/walkthrough.md).

![Release and change set](../visuals/release-and-console.svg)

## Two tenancy questions

Keep these separate.

| Question | Answer in this platform |
| --- | --- |
| Who owns the AWS account and who may create or update the platform stack? | This document |
| How product data and agents isolate customers inside a running environment | Later product design. It does not change the AWS installation model |

One customer environment is one AWS account. That account is the billing, blast-radius, and operations boundary. A failover Region is a second Region in that same account.

## Install modes

| Mode | Account | Who deploys | Who operates |
| --- | --- | --- | --- |
| Customer environment | Account in the Red Rover organization, vended into Customers | Red Rover, using a deployment role in that account | Red Rover operations |
| Customer-owned install | Account the customer already owns | Customer administrator, using a role they control | Customer operations |

Both modes install the same release artifacts. Control Tower belongs on the hosted path only.

```mermaid
flowchart TB
  Release["Versioned CloudFormation release"]
  Hosted["Hosted path"]
  Owned["Customer-owned path"]

  Release --> Hosted
  Release --> Owned

  Hosted --> Vend["Account Factory into Customers"]
  Vend --> RoleH["RedRoverTenantPlatformExecution in the vended account"]
  RoleH --> StacksH["Same roots"]

  Owned --> Prep["Customer account and local execution role"]
  Prep --> StacksO["Same roots"]
```

| | Hosted path | Customer-owned path |
| --- | --- | --- |
| Organization | Red Rover Customers OU | Customer’s own account or organization |
| Account preparation | Account Factory, tags, catalog role | Customer creates the account and the execution role |
| Execution role | `RedRoverTenantPlatformExecution` | Local role the customer controls |
| Cross-account S3 | Tenant reads the published release prefix | Customer may mirror the verified release |
| Red Rover principal in the account | Hosted operators and the catalog role | None required |
| Landing zone | Control Tower | Not used |

## Why CloudFormation

Landing zone, OU baselines, and Account Factory expose CloudFormation resources. The portable environment release is also CloudFormation. One change-set workflow covers hosted automation and customer console or CLI installs.

CDK and Terraform are not used for this boundary. Later application modules inside an environment may use another tool if they still ship as artifacts the environment root can install.

## Release rules

1. One root template is the entry point. Nested stacks compose the environment.
2. Account and Region come from the installer session and CloudFormation pseudo parameters.
3. Parameters carry only environment-specific inputs.
4. The execution role lives in the target account, trusts `cloudformation.amazonaws.com`, and holds the permissions for that release.
5. A customer-owned account requires no Red Rover principal. If the customer blocks cross-account S3 reads, they mirror the verified release into their own bucket.

Upgrades create a change set against the existing root with a new release URL. Deleting the root retires the environment. Closing or reassigning an AWS account is a separate account-owner decision.

## Handoff

After account preparation, the handoff is always:

- account id
- active Region
- recovery record
- execution role ARN
- solution list

Everything before that handoff is account preparation. Everything after is the configuration store, then the solutions the record names. Mode `az` still hands off a recovery record; its failover Region is empty.

## Proof gate

Do not start VPC, EKS, or data templates until the proof release has been installed both ways, upgraded in place, and deleted, with the vended account still enrolled. The procedure is [runbook 07](../modules/deployment-foundation/runbooks/07-foundation-proof.md).

| Proof step | Expectation |
| --- | --- |
| Publish `0.1.0` | Root and nested marker on a versioned S3 prefix |
| Install in the vended account | Stack id A, release `0.1.0` |
| Install the same URLs in a customer-owned account | Stack id B, same release |
| Publish `0.2.0` and update both | In-place marker update |
| Delete both proof stacks | Vended account stays enrolled; organization logging stays intact |

`RedRoverFoundationExecution` is only for this proof. Network, edge, and EKS use `RedRoverTenantPlatformExecution`.

## Related documents

- [Organization](organization.md)
- [Tenant environment](tenant-environment.md)
- [Admin console](../admin/architecture.md)
- [Deployment foundation design](../modules/deployment-foundation/design.md)
