# 5. Create the Identity Center administrator

Session: `setup-admin`, then the named Identity Center administrator. Previous: [Landing zone](04-landing-zone.md). Next: [Start the admin console](06-start-admin.md).

Assign a named company administrator, confirm that person can sign in, then remove `setup-admin`.

## Create the user and permission set

1. Sign in to the management account in the home Region as `setup-admin`.
2. Open **IAM Identity Center**.
3. Add a user for the cloud owner with their company email.
4. Create a permission set named `RedRoverAdministrator` with the AWS managed policy `AdministratorAccess`.
5. Assign that permission set to the user on the **management account**.
6. Have the user complete the invitation, set a password in the vault, and register MFA.
7. Confirm they can open the console through the Identity Center start URL.

The start URL is the AWS access portal URL from the previous page. It is not `https://red-rover-management.signin.aws.amazon.com/console`.

## Sign in as the named administrator

1. Open the start URL.
2. Sign in as the Identity Center user.
3. Open the management account with `RedRoverAdministrator`.
4. In a local terminal:

```bash
aws login
aws sts get-caller-identity
```

The ARN should be an Identity Center role, not `user/setup-admin`.

## Remove setup-admin

Only after the named administrator can sign in and read Organizations and Control Tower:

```bash
bash .docs/setup/05-identity-center-administrator/01-delete-setup-admin.sh
aws iam get-user --user-name setup-admin
```

The last command should return `NoSuchEntity`.

## Expected result

![Identity Center administrator ready](images/05-identity-center-ready.svg)

Record the start URL, Region, administrator username, and permission set `RedRoverAdministrator`.

From here, operator work uses Identity Center. The admin console starts on the next page.

Next: [Start the admin console](06-start-admin.md).
