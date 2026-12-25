# 8. Foundation proof

Sessions: management account for publish, then the vended account and a customer-owned account. Previous: [Vend the first environment](07-vend-environment.md). Next: [Install the network](09-network.md).

Prove that one CloudFormation release installs in the vended customer environment and in an independent account. Do this before the network if you want the release gate. The network page does not require the proof stacks to still exist.

CLI alternative: [`.docs/setup/07-foundation-proof`](../setup/07-foundation-proof/).

## Before you start

- An S3 bucket in the home Region that the publisher can write
- The vended account from the previous page
- A second AWS account outside this organization, with a named CLI profile such as `customer-owned`
- Permission for each account to read the release prefix. The console does not change the bucket policy

## Open the proof page

Choose **Foundation proof**.

![Foundation proof page](images/admin-foundation-proof.png)

## Publish

1. Enter the release bucket. The default is `red-rover-releases`.
2. Leave version `0.1.0`.
3. Choose **Publish release**.

![Proof release published](images/admin-proof-published.png)

## Vended path

1. Select the vended account and choose **Use this account**.
2. Choose **Deploy execution role**. This creates `RedRoverFoundationExecution`.
3. Grant that account read on the release prefix, then choose **Confirm release read**.
4. Choose **Create install change set**.
5. Review the change set, then execute it.
6. Record the stack ID and release `0.1.0`.

## Customer-owned path

1. Enter the profile name and choose **Read account**.
2. Deploy the same execution role in that account.
3. Confirm release read, create the change set, review, and execute.
4. Record a **different** stack ID and the **same** release `0.1.0`.

## Upgrade and tear down

1. Publish `0.2.0`.
2. Upgrade both paths. The stack IDs stay the same. The marker becomes `0.2.0`.
3. Tear down only the proof stacks.

The vended account stays in Customers. The landing zone stays in place.

## Expected result

After both paths install `0.1.0`, the page should look like this. Upgrade both to `0.2.0`, then tear down only the proof stacks.

![Both proof paths installed](images/admin-proof-paths.png)

![Acceptance record after 0.1.0](images/admin-proof-acceptance.png)

| Check | Expected |
| --- | --- |
| Vended stack ID | Present after install, then deleted after tear-down |
| Customer-owned stack ID | Different from the vended stack ID |
| Release | Same version on both paths |
| Customers OU | Still holds the vended account |

Next: [Install the network](09-network.md).
