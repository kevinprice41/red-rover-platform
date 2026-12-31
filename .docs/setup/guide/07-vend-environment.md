# 7. Vend the first environment

Session: Identity Center administrator. Previous: [Sign in](06-sign-in.md). Next: [Foundation proof](08-foundation-proof.md).

Create the Customers OU once, vend one account, assign operators, and deploy the catalog role. Later environments reuse the same OU.

Scripts: [`.docs/setup/06-customer-environment`](../06-customer-environment/). Full runbook: [06 Customer environment](../modules/control-tower/runbooks/06-customer-environment.md).

## Before you start

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/control-tower/iac"
```

Replace `acme` / `primary` with the real client and environment.

## 1. Resolve baselines and register Customers

```bash
bash .docs/setup/06-customer-environment/01-resolve-baselines.sh
export OU_NAME=Customers
bash .docs/setup/06-customer-environment/02-deploy-workload-ou.sh
bash .docs/setup/06-customer-environment/03-resolve-account-factory.sh
```

Export the printed values. Register Customers once.

## 2. Vend and tag the account

```bash
export MANAGED_OU='Customers (ou-xxxx-xxxxxxxx)'
export CLIENT_ID=acme
export ENVIRONMENT_ID=primary
export ACCOUNT_NAME=acme-primary
export ACCOUNT_EMAIL='aws-acme-primary@your-domain'
export SSO_USER_EMAIL='cloud-owner@your-domain'
export SSO_USER_FIRST_NAME=Cloud
export SSO_USER_LAST_NAME=Owner
export SOLUTIONS='network,eks'
bash .docs/setup/06-customer-environment/04-vend-account.sh
bash .docs/setup/06-customer-environment/05-verify-account.sh
export ACCOUNT_ID='123456789012'
bash .docs/setup/06-customer-environment/06-tag-account.sh
```

## 3. Assign operators

1. Open **IAM Identity Center** in the management account.
2. Confirm permission set `RedRoverAdministrator`.
3. Assign that permission set to the platform operators group on **this account only**.

## 4. Catalog role

In the new account, deploy `RedRoverTenantPlatformExecution`:

```bash
export TEMPLATE_DIR="$PWD/modules/tenant-platform/iac"
bash .docs/setup/08-install-tenant-platform/02-deploy-execution-role.sh
```

## Expected result

![Customer environment ready](images/08-vend-ready.svg)

| Check | Expected |
| --- | --- |
| Customers OU | Registered once |
| Account | Available, parent is Customers |
| Tags | `red-rover:clientId`, `red-rover:environmentId`, `red-rover:solutions` |
| Operators | `RedRoverAdministrator` assigned on this account |
| Catalog role | `RedRoverTenantPlatformExecution` |

Next: [Foundation proof](08-foundation-proof.md).
