# Deploy the Control Tower landing zone

Walkthrough **step 4**. Session: `setup-admin` with MFA. Previous: [03 Organizations](03-organizations-and-security-accounts.md). Next: [05 Identity Center administrator](05-identity-center-administrator.md). Capability: [organization](../../../design/organization.md).

![Platform layers](../../../visuals/layers.svg)

Create the Control Tower service roles in the management account, then deploy the Red Rover landing zone with CloudFormation. This governs the home Region and turns on Identity Center, central logging, Config, and security roles. Organization-wide Backup stays off. Recovery copies live in each environment’s own vault. After the platform failover Region is on the setup record, update this landing zone so `governedRegions` lists both Regions before any environment uses a regional recovery mode. This runbook still governs the home Region only. See [disaster recovery](../../disaster-recovery/design.md).

Customer environments can only be vended after this landing zone is healthy. Customer-owned installs still do not use it.

## Before you start

Finish [Create the organization and security accounts](03-organizations-and-security-accounts.md). You need:

- `setup-admin` session in the home Region
- Log archive account ID and audit account ID
- Templates in [../iac](../../../../modules/control-tower/iac)

Commands live in [`.docs/setup/04-landing-zone`](../../../../.docs/setup/04-landing-zone).

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export LOG_ARCHIVE_ACCOUNT_ID='123456789012'
export AUDIT_ACCOUNT_ID='210987654321'
bash .docs/setup/03-organizations-and-security-accounts/00-check-administrator.sh
```

## 1. Create Control Tower service roles

Run [01-create-control-tower-roles.sh](../../../../.docs/setup/04-landing-zone/01-create-control-tower-roles.sh) from the script directory so the JSON trust files resolve:

```bash
cd .docs/setup/04-landing-zone
bash 01-create-control-tower-roles.sh
cd -
```

Creates under `/service-role/`:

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

## 2. Review the landing zone change set

Point `TEMPLATE_DIR` at the CloudFormation directory, then run [02-create-landing-zone-changeset.sh](../../../../.docs/setup/04-landing-zone/02-create-landing-zone-changeset.sh) from the repository root:

```bash
export TEMPLATE_DIR="$PWD/modules/control-tower/iac"
bash .docs/setup/04-landing-zone/02-create-landing-zone-changeset.sh
```

Inspect the change set before executing. The stack name is `red-rover-hosted-landing-zone`. In the CloudFormation console, open that stack, then **Change sets**, then **create-landing-zone**.

If the stack already exists in `ROLLBACK_COMPLETE`, delete it and wait until it is gone, then create the change set again:

```bash
aws cloudformation delete-stack --stack-name red-rover-hosted-landing-zone --region "$AWS_REGION"
aws cloudformation wait stack-delete-complete --stack-name red-rover-hosted-landing-zone --region "$AWS_REGION"
```

## 3. Execute and wait

```bash
bash .docs/setup/04-landing-zone/03-execute-landing-zone.sh
```

Landing zone creation can take about an hour. The script waits for the CloudFormation stack, then polls Control Tower until the landing zone reports `ACTIVE`.

If CloudFormation reports that `AWSControlTowerCloudTrailRole` does not exist or lacks permissions, attach the managed policy above, delete the rolled-back stack, and start again at **Review the landing zone change set**.

## 4. Verify

```bash
bash .docs/setup/04-landing-zone/04-verify-landing-zone.sh
```

Record:

```text
Landing zone ARN:
Home Region:
```

The next instruction, [Create the Identity Center administrator](05-identity-center-administrator.md), assigns a named person and retires `setup-admin`.
