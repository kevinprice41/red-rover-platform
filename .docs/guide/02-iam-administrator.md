# 2. Create the IAM administrator

Session: root CloudShell. Previous: [AWS account](01-aws-account.md). Next: [Organization](03-organizations.md).

Create one IAM user, `setup-admin`, and use it for the landing zone. Root creates this user and then stops. The user is temporary. Remove it after Identity Center has a named administrator.

Scripts: [`.docs/setup/02-iam-administrator`](../setup/02-iam-administrator/).

## Open CloudShell as root

1. Stay signed in as root in the home Region.
2. Open AWS CloudShell.
3. Upload the directory `.docs/setup/02-iam-administrator`.
4. In CloudShell:

```bash
bash 00-check-root.sh
```

The script stops unless the caller is the root user.

## Create the user

```bash
bash 01-create-user.sh
```

Copy the printed password into the vault immediately. The user must change it at first sign-in. No access key is created.

If `setup-admin` already exists and the password was never printed, run `bash 01-set-password.sh` instead.

## Require MFA

```bash
bash 02-require-mfa.sh
```

Until a sign-in includes MFA, the user can change the password and manage only that MFA device.

## Enroll the authenticator

```bash
bash 03-create-mfa-device.sh
```

Scan the QR code. Copy the printed seed into the vault. Delete the QR image. If the device already exists:

```bash
pbpaste | bash 03-show-qr.sh
```

Wait for a fresh code, then:

```bash
bash 04-enable-mfa-device.sh
```

If the device is wrong, run `bash 05-delete-mfa-device.sh` and create it again.

## Set the sign-in alias

```bash
bash 06-create-account-alias.sh
```

If the alias is taken, run `bash 06-create-account-alias.sh your-alias`. The IAM user sign-in URL is:

```text
https://red-rover-management.signin.aws.amazon.com/console
```

That URL is for `setup-admin`. It is not the Identity Center start URL you will use later.

## Leave root

```bash
bash 07-verify-administrator.sh
```

Expect `AdministratorAccess`, `SetupAdminRequireMfa`, one MFA device, and no access keys. Close the CloudShell session with **Actions**, **Delete session**. Sign out of root.

## Sign in as setup-admin

1. Open the alias URL.
2. Choose **IAM user**, enter the account ID or alias, and sign in as `setup-admin`.
3. Set a new password and store it in the vault.
4. Enter the authenticator code.
5. In a local terminal:

```bash
aws login
bash .docs/setup/02-iam-administrator/08-check-administrator-session.sh
```

The browser must be signed in as `setup-admin` when you approve `aws login`.

## Expected result

![Temporary administrator ready](images/02-setup-admin-ready.svg)

Next: [Create the organization](03-organizations.md).
