# 8. Foundation proof

Sessions: management account for publish, then the vended account and a customer-owned account. Previous: [Vend the first environment](07-vend-environment.md). Next: [Install the network](09-network.md).

Prove that one CloudFormation release installs in the vended customer environment and in an independent account.

Scripts: [`.docs/setup/07-foundation-proof`](../07-foundation-proof/). Full runbook: [07 Foundation proof](../modules/deployment-foundation/runbooks/07-foundation-proof.md).

## Before you start

- An S3 bucket in the home Region that the publisher can write
- The vended account from the previous page
- A second AWS account outside this organization, with a named CLI profile such as `customer-owned`
- Permission for each account to read the release prefix

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/deployment-foundation/iac"
export RELEASE_BUCKET='your-red-rover-release-bucket'
export RELEASE_PREFIX='releases/0.1.0'
```

## Publish and install

```bash
bash .docs/setup/07-foundation-proof/01-publish-release.sh
```

In the vended account, deploy `RedRoverFoundationExecution`, grant release read, then install `red-rover-foundation`. Repeat in the customer-owned account. Record two different stack IDs and the same release `0.1.0`.

Upgrade both paths to `0.2.0`, then delete only the proof stacks.

## Expected result

| Check | Expected |
| --- | --- |
| Vended stack ID | Present after install, then deleted after tear-down |
| Customer-owned stack ID | Different from the vended stack ID |
| Release | Same version on both paths |
| Customers OU | Still holds the vended account |

Next: [Install the network](09-network.md).
