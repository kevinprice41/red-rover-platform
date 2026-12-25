# 7. Vend the first environment

Session: Identity Center administrator. Previous: [Start the admin console](06-start-admin.md). Next: [Foundation proof](08-foundation-proof.md).

Create the Customers OU once, vend one account, assign operators, and deploy the catalog role. Later environments reuse the same OU.

CLI alternative: [`.docs/setup/06-customer-environment`](../setup/06-customer-environment/). Prefer the console unless you need the scripts.

## Open the vend wizard

1. Stay on **Environments**.
2. Confirm the Region is the home Region.
3. Confirm the console is in **Live** if you intend to create a real account.
4. Choose **Vend account** or **Vend the first account**.

## Step 1. Customers home

![Prepare Customers](images/admin-vend-customers-home.png)

Choose **Prepare Customers**. The console resolves baselines, registers Customers, and resolves Account Factory.

![Customers ready](images/admin-vend-customers-ready.png)

When the facts appear, choose **Continue**. Later accounts skip this registration and reuse the same OU.

## Step 2. Client

Enter:

- **Client id**, lowercase, at least three characters, for example `acme`
- **Environment name**, the place, not a stage, for example `primary`

The account name becomes `acme-primary`. Choose **Continue**.

## Step 3. Mailbox

Enter an email that has never been used for an AWS account. Choose **Continue**.

## Step 4. Break-glass operator

Enter a Red Rover operator, not a person at the client. Account Factory creates this Identity Center user. Day-to-day access is the operators group on a later step. Choose **Continue**.

## Step 5. Solutions

Turn on **Network**. Turn on **EKS** if this environment will receive a cluster later. Leave **Edge** and **Bedrock** for later unless you already know they belong on the record. Bedrock requires both network and EKS.

These are intent tags. The console does not install EKS on this page.

Choose **Continue**.

## Step 6. Vend

Review the record, then choose **Vend account**. Wait until the account ID and Customers parent appear. Live vending can take several minutes.

## Step 7. Operators

The console cannot assign Identity Center access. Do this in AWS, then record it:

1. Open **IAM Identity Center** in the management account.
2. Confirm permission set `RedRoverAdministrator`.
3. Assign that permission set to the platform operators group on **this account only**.
4. Return to the console and choose **I assigned the operators**.

Repeat this assignment for every later environment. The assignment does not carry forward.

## Step 8. Catalog role

Choose **Deploy catalog role**. The console assumes `AWSControlTowerExecution` in the new account and creates `RedRoverTenantPlatformExecution`. That role is the handoff for network, edge, and EKS. It is not the foundation-proof role.

When the role ARN appears, the account is ready to hand off.

![Account ready to hand off](images/admin-vend-complete.png)

## Expected result

![Customer environment ready](images/08-vend-ready.svg)

![Environments list after vend](images/admin-environments-complete.png)

| Check | Expected |
| --- | --- |
| Customers OU | Registered once |
| Account | Available, parent is Customers |
| Tags | `red-rover:clientId`, `red-rover:environmentId`, `red-rover:solutions` |
| Operators | `RedRoverAdministrator` assigned on this account |
| Catalog role | `RedRoverTenantPlatformExecution` |

Record the account ID, OU, client, environment, solutions, and role ARN.

Next: [Foundation proof](08-foundation-proof.md).
