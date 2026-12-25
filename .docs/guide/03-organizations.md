# 3. Create the organization and security accounts

Session: `setup-admin` with MFA. Previous: [IAM administrator](02-iam-administrator.md). Next: [Landing zone](04-landing-zone.md).

Turn `red-rover-management` into an organization and create the two shared accounts Control Tower needs.

![Organization topology](../visuals/organization.svg)

Scripts: [`.docs/setup/03-organizations-and-security-accounts`](../setup/03-organizations-and-security-accounts/).

## Before you start

- `aws login` as `setup-admin` if the local session expired
- Home Region from the setup record
- Two unused company emails for log archive and audit

From the repository root:

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
bash .docs/setup/03-organizations-and-security-accounts/00-check-administrator.sh
```

## Enable Organizations

```bash
bash .docs/setup/03-organizations-and-security-accounts/01-create-organization.sh
```

Record the organization ID and root ID.

## Create the Security OU

```bash
bash .docs/setup/03-organizations-and-security-accounts/02-create-security-ou.sh
```

Record the Security OU ID.

## Create log archive and audit

```bash
export LOG_ARCHIVE_EMAIL='aws-log-archive@your-domain'
export AUDIT_EMAIL='aws-audit@your-domain'
bash .docs/setup/03-organizations-and-security-accounts/03-create-security-accounts.sh
```

The script waits until both accounts succeed, moves them into Security, and prints the account IDs.

## Verify

```bash
bash .docs/setup/03-organizations-and-security-accounts/04-verify-security-accounts.sh
```

## Expected result

![Organization ready](images/03-organization-ready.svg)

| Check | Expected |
| --- | --- |
| Organization | All features enabled |
| Security OU | Contains only log archive and audit |
| Landing zone | None yet |
| Customers OU | Not created yet |

Next: [Deploy the landing zone](04-landing-zone.md).
