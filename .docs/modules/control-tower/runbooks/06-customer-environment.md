# Register the Customers OU and vend a customer environment

Walkthrough **step 6**. Session: Identity Center administrator. Previous: [05 Identity Center administrator](05-identity-center-administrator.md). Next: [07 Foundation proof](../../deployment-foundation/runbooks/07-foundation-proof.md). The administration console also covers this step. Capability: [organization](../../../design/organization.md).

![Organization topology](../../../visuals/organization.svg)

Create the Customers OU, register it with Control Tower, and vend one **customer environment** through Account Factory. That account is one client environment. Later environments use the same OU and the same template. There is no production OU and no nonproduction OU.

The first environment is also the hosted half of the foundation proof. Its solution list is the intent for that account. After the catalog role exists, that account receives its own Secrets Manager and Parameter Store. Network and EKS install later, and only when the list includes them. Customer-owned installs stay outside this organization.

## What this step means

| Action | Effect |
| --- | --- |
| Register the Customers OU | Every customer environment gets the same governed home |
| Vend one account | One client environment Red Rover will operate |
| Tag the deployment record | `clientId`, `environmentId`, and the solutions that account will receive |
| Leave customer-owned accounts alone | Those installs stay outside this organization |

`environmentId` is the environment’s name (`primary`, `eu`), not a stage. A second environment for the same client is a second account.

## Before you start

Finish [Create the Identity Center administrator](05-identity-center-administrator.md). You need:

- Identity Center administrator session in the home Region
- Unique account email, for example `aws-acme-primary@your-domain`
- A Red Rover operator for the account’s break-glass SSO user (not a person at the client)
- Client id, environment name, and solution list for this environment

Replace `acme` / `primary` with the real client and environment. Commands live in [scripts/06-customer-environment](../../../../modules/control-tower/scripts/06-customer-environment). Templates: [workload-ou.yaml](../../../../modules/control-tower/iac/workload-ou.yaml), [workload-account.yaml](../../../../modules/control-tower/iac/workload-account.yaml).

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/control-tower/iac"
```

## 1. Resolve baseline ARNs

```bash
bash modules/control-tower/scripts/06-customer-environment/01-resolve-baselines.sh
```

Export the printed values:

```bash
export ROOT_ID=...
export BASELINE_ARN=...
export BASELINE_VERSION=...
export IDENTITY_CENTER_ENABLED_BASELINE_ARN=...
```

## 2. Register Customers

```bash
export OU_NAME=Customers
bash modules/control-tower/scripts/06-customer-environment/02-deploy-workload-ou.sh
```

Record the `AccountFactoryTarget` output. You need it for Account Factory. Register this OU once. Do not create another workload OU for a later environment.

## 3. Resolve Account Factory product IDs

```bash
bash modules/control-tower/scripts/06-customer-environment/03-resolve-account-factory.sh
```

Export `PRODUCT_ID`, `PROVISIONING_ARTIFACT_ID`, and `PATH_ID`.

## 4. Vend the account

```bash
export MANAGED_OU='Customers (ou-xxxx-xxxxxxxx)'   # from step 2
export CLIENT_ID=acme
export ENVIRONMENT_ID=primary
export ACCOUNT_NAME=acme-primary
export ACCOUNT_EMAIL='aws-acme-primary@your-domain'
export SSO_USER_EMAIL='cloud-owner@your-domain'
export SSO_USER_FIRST_NAME=Cloud
export SSO_USER_LAST_NAME=Owner
export SOLUTIONS='network,eks'
bash modules/control-tower/scripts/06-customer-environment/04-vend-account.sh
```

`SOLUTIONS` is a comma-separated list of what this environment will receive (`network`, `edge`, `eks`). Leave it empty when the account should stay at the baseline until a later decision. Wait until the provisioned product is `AVAILABLE`, then:

```bash
bash modules/control-tower/scripts/06-customer-environment/05-verify-account.sh
```

The parent of the account is the Customers OU.

## 5. Tag the deployment record

Still in the management account. `ACCOUNT_ID` is the id printed by step 4.

```bash
export ACCOUNT_ID='123456789012'
bash modules/control-tower/scripts/06-customer-environment/06-tag-account.sh
```

Tags on the account: `red-rover:clientId`, `red-rover:environmentId`, `red-rover:solutions`. The installer reads `red-rover:solutions`. The OU does not select solutions.

## 6. Assign operators to the account

Identity Center assignments are per account. They do not carry forward to the next account you vend.

1. Open **IAM Identity Center** in the management account.
2. Confirm permission set `RedRoverAdministrator` from [the Identity Center administrator](05-identity-center-administrator.md).
3. Assign that permission set to the platform operators group on **this account**.

Repeat this assignment for every later environment. The Account Factory SSO user is only the break-glass operator named in step 4.

## 7. Catalog execution role

Switch to a session **in the new account** (the operator permission set, or `AWSControlTowerExecution` from the management account). Deploy the role that can create network, edge, and EKS. The foundation-proof role from the next guide cannot.

```bash
export AWS_REGION=us-east-1
export TEMPLATE_DIR="$PWD/modules/tenant-platform/iac"
bash modules/tenant-platform/scripts/08-install-tenant-platform/02-deploy-execution-role.sh
```

Step 8 runs this same script. A second deploy is a no-op when the stack already exists.

## Record

```text
Account ID:
Customers OU:
AccountFactoryTarget:
ClientId:
EnvironmentId:
Solutions:
SSO user email:
Execution role ARN:
```

## Handoff

The installer for this environment needs:

```text
Account ID:
Region:
Recovery:
Execution role ARN:
Solutions:
```

`Recovery` is the mode on the deployment record. `az` leaves the failover Region empty. A regional mode is specified in [disaster recovery](../../disaster-recovery/design.md) and is not installed by this instruction.

The next instruction, [Install the foundation proof](../../deployment-foundation/runbooks/07-foundation-proof.md), installs the proof release in this account **and** in an independent customer-owned account. It does not install the configuration store or the solutions on the record. Those start at [Install tenant platform](../../tenant-platform/runbooks/08-install-tenant-platform.md). The store installs in every customer environment. Solutions install only when the record lists them.

Another environment repeats steps 4–7 with a new name, email, and solution list. It does not get its own OU.
