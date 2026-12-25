# 4. Deploy the Control Tower landing zone

Session: `setup-admin` with MFA. Previous: [Organization](03-organizations.md). Next: [Identity Center administrator](05-identity-center.md).

Create the Control Tower service roles, then deploy the landing zone. This turns on Identity Center. Customer accounts cannot be vended until the landing zone is `ACTIVE`.

Scripts: [`.docs/setup/04-landing-zone`](../setup/04-landing-zone/). Template: [`modules/control-tower/iac/landing-zone.yaml`](../../modules/control-tower/iac/landing-zone.yaml).

## Before you start

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export LOG_ARCHIVE_ACCOUNT_ID='123456789012'
export AUDIT_ACCOUNT_ID='210987654321'
bash .docs/setup/03-organizations-and-security-accounts/00-check-administrator.sh
```

Use the account IDs from the previous page.

## Create the Control Tower roles

Run this from the script directory so the JSON trust files resolve:

```bash
cd .docs/setup/04-landing-zone
bash 01-create-control-tower-roles.sh
cd -
```

| Role | Assumed by |
| --- | --- |
| `AWSControlTowerAdmin` | `controltower.amazonaws.com` |
| `AWSControlTowerCloudTrailRole` | `cloudtrail.amazonaws.com` |
| `AWSControlTowerStackSetRole` | `cloudformation.amazonaws.com` |

Landing zone 4.0 requires the AWS managed policy on the CloudTrail role. An inline policy with the same name is not enough. From the repository root:

```bash
aws iam attach-role-policy \
  --role-name AWSControlTowerCloudTrailRole \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSControlTowerCloudTrailRolePolicy
aws iam list-attached-role-policies --role-name AWSControlTowerCloudTrailRole
```

Expect `AWSControlTowerCloudTrailRolePolicy` with ARN `arn:aws:iam::aws:policy/service-role/AWSControlTowerCloudTrailRolePolicy`.

## Review the change set

Run this from the repository root:

```bash
export TEMPLATE_DIR="$PWD/modules/control-tower/iac"
bash .docs/setup/04-landing-zone/02-create-landing-zone-changeset.sh
```

Inspect the change set. The stack name is `red-rover-hosted-landing-zone`. In the CloudFormation console, open that stack, then **Change sets**, then **create-landing-zone**.

If the stack already exists in `ROLLBACK_COMPLETE`, delete it and wait until it is gone, then create the change set again:

```bash
aws cloudformation delete-stack --stack-name red-rover-hosted-landing-zone --region "$AWS_REGION"
aws cloudformation wait stack-delete-complete --stack-name red-rover-hosted-landing-zone --region "$AWS_REGION"
```

## Execute and wait

```bash
bash .docs/setup/04-landing-zone/03-execute-landing-zone.sh
```

Landing zone creation can take about an hour. The script waits for CloudFormation, then polls until Control Tower reports `ACTIVE`.

If CloudFormation reports that `AWSControlTowerCloudTrailRole` does not exist or lacks permissions, attach the managed policy above, delete the rolled-back stack, and start again at **Review the change set**.

## Verify

```bash
bash .docs/setup/04-landing-zone/04-verify-landing-zone.sh
```

## Find the Identity Center start URL

1. Stay signed in as `setup-admin`.
2. Open **IAM Identity Center**.
3. On **Dashboard**, under **Settings summary**, copy the **AWS access portal URL**.

The default URL looks like `https://d-xxxxxxxxxx.awsapps.com/start`. Record it. The admin console and later operator sign-in use this URL.

## Expected result

![Landing zone ready](images/04-landing-zone-ready.svg)

| Check | Expected |
| --- | --- |
| Landing zone | `ACTIVE` |
| Identity Center | Enabled |
| Start URL | Recorded |
| Named administrator | Not created yet |

Next: [Create the Identity Center administrator](05-identity-center.md).
