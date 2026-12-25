# Before you start

Collect these before you open the AWS console. Use company values, not a personal mailbox or phone.

## Company items

| Item | Why it matters |
| --- | --- |
| Root email for `red-rover-management` | Root sign-in and recovery. At least two people must be able to read it |
| Log archive email | Unique across all AWS accounts. Not the management root email |
| Audit email | Unique across all AWS accounts. Not the management root email |
| First customer account email | Unique. Example: `aws-acme-primary@your-domain` |
| Cloud owner email | Identity Center administrator and break-glass operator |
| Company phone | Account sign-up and recovery |
| Payment method | AWS requires it before the account activates |
| Password manager | Root, `setup-admin`, and Identity Center secrets |
| MFA devices | Root hardware key or passkey if you have one. Authenticator app for `setup-admin` and Identity Center |
| Home Region | Default `us-east-1`. Identity Center and Control Tower live here |
| Platform failover Region | Default `us-west-2`. Record it now. This guide does not enable it |

## Workstation

- AWS CLI 2.32 or later, so `aws login` works
- Node 24 for the admin console
- This repository cloned locally
- A browser that can reach the AWS console and `http://127.0.0.1:5173`

Check the CLI:

```bash
aws --version
```

## What you will not do yet

- Do not enable Organizations during account sign-up. Use [Sign up for AWS (advanced)](https://docs.aws.amazon.com/accounts/latest/reference/getting-started.html)
- Do not create Control Tower roles until the landing-zone page
- Do not open the admin console until Identity Center has a named administrator
- Do not paste the IAM sign-in URL into an Identity Center start URL field

## Record

Open [the setup record](record.md) and keep it with the company vault. Leave passwords and MFA seeds out of this repository.

Next: [Set up the AWS account](01-aws-account.md).
