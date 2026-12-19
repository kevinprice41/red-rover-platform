# Install the foundation proof

Walkthrough **step 7**. Sessions: vended account and a customer-owned account. Previous: [06 Customer environment](../../control-tower/runbooks/06-customer-environment.md). Next: [08 Tenant platform](../../tenant-platform/runbooks/08-install-tenant-platform.md). The administration console also covers this step. Capability: [ownership](../../../design/ownership.md).

![Release and change set](../../../visuals/release-and-console.svg)

Prove that one CloudFormation release installs cleanly in a **vended customer environment** and as a **customer-owned install**. This is the acceptance gate from [AWS deployment foundation](../design.md). Do not start VPC, EKS, or data templates until both paths succeed. The proof does not install the solutions on the account’s deployment record.

## What you are proving

| Path | Account | Role | Expectation |
| --- | --- | --- | --- |
| **Customer environment** | The account vended in step 6, in the Customers OU | `RedRoverFoundationExecution` in that account | Stack ID A, release `0.1.0` |
| **Customer-owned install** | Independent account you control (not in the Red Rover org) | Local execution role in that account | Stack ID B ≠ A, release `0.1.0` |

Same published template URLs. No trust from the customer-owned account to a Red Rover principal. `RedRoverFoundationExecution` is only for this proof. Network, edge, and EKS use `RedRoverTenantPlatformExecution`, deployed in step 6.

Templates:

- [execution-role.yaml](../../../../modules/deployment-foundation/iac/execution-role.yaml)
- [environment-proof.yaml](../../../../modules/deployment-foundation/iac/environment-proof.yaml)
- [environment-root.yaml](../../../../modules/deployment-foundation/iac/environment-root.yaml)

Scripts: [scripts/07-foundation-proof](../../../../modules/deployment-foundation/scripts/07-foundation-proof).

## Before you start

Finish [Register the Customers OU and vend a customer environment](../../control-tower/runbooks/06-customer-environment.md). Also prepare:

- An S3 bucket in the home Region for release objects (management or shared tooling account is fine)
- Credentials that can assume into the vended account (Identity Center / AWSControlTowerExecution / account admin)
- A second AWS account for the customer-owned rehearsal, with an administrator session

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/deployment-foundation/iac"
export RELEASE_BUCKET='your-red-rover-release-bucket'
export RELEASE_PREFIX='releases/0.1.0'
```

## 1. Publish the proof release

From a session that can write the release bucket:

```bash
bash modules/deployment-foundation/scripts/07-foundation-proof/01-publish-release.sh
```

The script uploads `environment-proof.yaml` and `environment-root.yaml` under `$RELEASE_PREFIX` and prints the HTTPS URLs. Record them.

## 2. Vended account — execution role and install

In a session in the **customer environment** from step 6:

```bash
bash modules/deployment-foundation/scripts/07-foundation-proof/02-deploy-execution-role.sh
export EXECUTION_ROLE_ARN='arn:aws:iam::ACCOUNT:role/RedRoverFoundationExecution'
export ROOT_TEMPLATE_URL='https://s3.REGION.amazonaws.com/BUCKET/releases/0.1.0/environment-root.yaml'
export PROOF_TEMPLATE_URL='https://s3.REGION.amazonaws.com/BUCKET/releases/0.1.0/environment-proof.yaml'
bash modules/deployment-foundation/scripts/07-foundation-proof/03-install-root.sh
```

Grant the vended account (or its execution role) `s3:GetObject` on the release prefix before installing. Record stack ID and `Release` output.

## 3. Customer-owned path — independent account

Sign in to the **independent** account. Create the same execution role, grant it read access to the release objects (or mirror the two templates into a bucket in that account and use those URLs), then:

```bash
bash modules/deployment-foundation/scripts/07-foundation-proof/02-deploy-execution-role.sh
export EXECUTION_ROLE_ARN='arn:aws:iam::OWNED:role/RedRoverFoundationExecution'
# same published URLs, or mirrored URLs in the customer-owned account
bash modules/deployment-foundation/scripts/07-foundation-proof/03-install-root.sh
```

Record a **different** stack ID and the **same** release output `0.1.0`.

## 4. Upgrade both to 0.2.0

1. Edit `environment-proof.yaml` so the marker value is `0.2.0`.
2. Publish under `releases/0.2.0`.
3. In each account, run an UPDATE change set on `red-rover-foundation` with the new root and nested URLs:

```bash
export RELEASE_PREFIX='releases/0.2.0'
bash modules/deployment-foundation/scripts/07-foundation-proof/01-publish-release.sh
export ROOT_TEMPLATE_URL=...   # 0.2.0 root
export PROOF_TEMPLATE_URL=...  # 0.2.0 proof
bash modules/deployment-foundation/scripts/07-foundation-proof/04-upgrade-root.sh
```

Confirm both markers show `0.2.0`.

## 5. Tear down the proof stacks

In each account:

```bash
bash modules/deployment-foundation/scripts/07-foundation-proof/05-delete-proof.sh
```

Confirm:

- The SSM marker is gone
- The vended account is still in the Customers OU
- The landing zone and org trail remain

## Acceptance record

```text
Release bucket:
Customer environment account ID:
Customer environment stack ID (0.1.0):
Customer environment stack ID (0.2.0):
Customer-owned account ID:
Customer-owned stack ID (0.1.0):
Customer-owned stack ID (0.2.0):
Execution role name: RedRoverFoundationExecution
```

When this record is complete, the installation boundary is proven. Next, install the solutions named on that account’s deployment record.
