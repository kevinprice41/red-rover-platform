# 1. Set up the AWS account

Session: root user, then stop using root. Previous: [Before you start](00-before-you-start.md). Next: [IAM administrator](02-iam-administrator.md).

Create the standalone account that becomes the Red Rover management account. Protect root. Do not enable Organizations yet.

## Create the account

1. Open [Sign up for AWS (advanced)](https://docs.aws.amazon.com/accounts/latest/reference/getting-started.html).
2. Enter the root email and the account name `red-rover-management`.
3. Verify the email, set the root password in the vault, and choose the **Business** plan.
4. Enter company contact, payment, and phone details.
5. Choose the **Basic** support plan unless the company already has a paid agreement.
6. Wait for the activation email before signing in.

## Sign in and record the account

1. Open the [AWS Management Console](https://console.aws.amazon.com/) and sign in as **Root user**.
2. Copy the 12-digit account ID.
3. Select the home Region and leave it selected.

## Protect root

1. Open **Security credentials**.
2. Assign a passkey, hardware key, or authenticator app.
3. Confirm **Access keys** is empty.
4. Confirm the account email and phone are the company values.

## Billing, contacts, and budget

1. On **Account**, activate **IAM user and role access to Billing information**.
2. Add billing, operations, and security alternate contacts.
3. Create a monthly `$25` budget with alerts at 50 percent forecasted and 100 percent actual.

## Expected result

![Management account ready](images/01-account-ready.svg)

| Check | Expected |
| --- | --- |
| Account name | `red-rover-management` |
| Root MFA | Assigned |
| Root access keys | None |
| Organizations | Not enabled |
| Control Tower | Not enabled |

Stay signed in as root. The next page uses this session in CloudShell.

Next: [Create the IAM administrator](02-iam-administrator.md).
