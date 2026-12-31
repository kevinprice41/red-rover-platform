# 6. Sign in as the Identity Center administrator

Session: Identity Center administrator in the management account. Previous: [Identity Center administrator](05-identity-center.md). Next: [Vend the first environment](07-vend-environment.md).

Vend, foundation proof, and the network run from the CLI after this session is ready.

## Sign in

```bash
aws login
aws sts get-caller-identity
```

The caller should be the Identity Center administrator role in the management account. Home Region is `us-east-1` unless the setup record names another Region.

If the session expired, run `aws login` again.

Do not continue as root. Do not put access keys in the shell history.

## What you will run next

| Step | Scripts |
| --- | --- |
| Vend | [`.docs/setup/06-customer-environment`](../06-customer-environment/) |
| Foundation proof | [`.docs/setup/07-foundation-proof`](../07-foundation-proof/) |
| Network | [`.docs/setup/08-install-tenant-platform`](../08-install-tenant-platform/) |

Next: [Vend the first environment](07-vend-environment.md).
