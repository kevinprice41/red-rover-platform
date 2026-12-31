# 9. Install the network

Session: customer environment. Previous: [Foundation proof](08-foundation-proof.md). Stop here after this page.

Install the account store, then Phase A: the VPC, document stores, and the account baseline.

![Standard VPC layout](../../visuals/vpc-standard.svg)

Scripts: [`.docs/setup/08-install-tenant-platform`](../08-install-tenant-platform/). Full runbook: [08 Tenant platform](../modules/tenant-platform/runbooks/08-install-tenant-platform.md).

## Before you start

- The account is vended
- `network` is on the solutions list
- The catalog role exists
- Client id and environment name are at least three characters
- A release bucket the publisher can write
- The tenant account can read that release prefix

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/tenant-platform/iac"
export CLIENT_ID=acme
export ENVIRONMENT_ID=primary
export RELEASE_BUCKET='your-red-rover-release-bucket'
export RELEASE_PREFIX='tenant-platform/0.1.0'
export VPC_CIDR=10.64.0.0/16
export ZONE_A=us-east-1a
export ZONE_B=us-east-1b
export EXPOSURE_MODE=public-gateway
export ENABLE_NAT=true
```

## Install

```bash
bash .docs/setup/08-install-tenant-platform/00-check-tenant-account.sh
bash .docs/setup/08-install-tenant-platform/02-deploy-execution-role.sh
bash .docs/setup/08-install-tenant-platform/03-publish-release.sh
bash .docs/setup/08-install-tenant-platform/04-install-account-root.sh
bash .docs/setup/08-install-tenant-platform/05-verify-account-store.sh
bash .docs/setup/08-install-tenant-platform/01-prepare-network-inputs.sh
bash .docs/setup/08-install-tenant-platform/04-install-tenant-root.sh
bash .docs/setup/08-install-tenant-platform/05-verify-tenant-platform.sh
```

`04-install-tenant-root.sh` reads `TenantKeyArn` and `SecretsPrefix` from `red-rover-tenant-account`. Review each change set before execute. The stack runs as `RedRoverTenantPlatformExecution`.

## Expected result

![Phase A network ready](images/09-network-ready.svg)

| Check | Expected |
| --- | --- |
| Account stack | `red-rover-tenant-account` |
| Platform stack | `red-rover-tenant-platform` |
| VPC | Present, with the CIDR you chose |
| Endpoints | Secrets Manager and SSM available |
| Stores | Environment store and design-assets store |
| Baseline | Bound to the VPC |

## Stop here

This guide ends when the network is in the account. Do not start DNS, certificates, load-balancer association, or EKS until you confirm this path. Those installs are [runbook 09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md).
