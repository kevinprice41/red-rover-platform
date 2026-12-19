#!/usr/bin/env bash
# tenant-platform/runbooks/08-install-tenant-platform.md — step 7.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${ACCOUNT_STACK:=red-rover-tenant-account}"
stack=red-rover-tenant-platform

out() {
  aws cloudformation describe-stacks --stack-name "$stack" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

account_out() {
  aws cloudformation describe-stacks --stack-name "$ACCOUNT_STACK" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

vpc_id="$(out VpcId)"
prefix="$(out SecretsPrefix)"
read_role="$(account_out TenantSecretsReadRoleArn)"
secret_arn="$(account_out BootstrapSecretArn)"

subnet_count="$(aws ec2 describe-subnets --region "$AWS_REGION" \
  --filters "Name=vpc-id,Values=${vpc_id}" \
  --query 'length(Subnets)' --output text)"
if [[ "$subnet_count" != "8" ]]; then
  printf 'Expected 8 subnets in %s, found %s\n' "$vpc_id" "$subnet_count" >&2
  exit 1
fi
printf 'VPC %s has %s subnets\n' "$vpc_id" "$subnet_count"

exposure="$(out ExposureMode)"
igw_count="$(aws ec2 describe-internet-gateways --region "$AWS_REGION" \
  --filters "Name=attachment.vpc-id,Values=${vpc_id}" \
  --query 'length(InternetGateways)' --output text)"
edge_group="$(out EdgeGroupId)"
internal_edge="$(out InternalEdgeGroupId)"
if [[ -z "$edge_group" || "$edge_group" == "None" || -z "$internal_edge" || "$internal_edge" == "None" ]]; then
  printf 'FAIL: edge security groups missing from %s\n' "$stack" >&2
  exit 1
fi
printf 'ExposureMode: %s\nEdgeGroupId: %s\nInternalEdgeGroupId: %s\n' \
  "$exposure" "$edge_group" "$internal_edge"
if [[ "$exposure" == "private" && "$igw_count" != "0" ]]; then
  printf 'FAIL: internal-only network has an internet gateway\n' >&2
  exit 1
fi
if [[ "$exposure" != "private" && "$igw_count" != "1" ]]; then
  printf 'FAIL: external network expected one internet gateway, found %s\n' "$igw_count" >&2
  exit 1
fi
data_rt="$(out DataRouteTableId)"
data_default="$(aws ec2 describe-route-tables --region "$AWS_REGION" \
  --route-table-ids "$data_rt" \
  --query "length(RouteTables[0].Routes[?DestinationCidrBlock=='0.0.0.0/0'])" --output text)"
if [[ "$data_default" != "0" ]]; then
  printf 'FAIL: data route table has a default route\n' >&2
  exit 1
fi
printf 'Data route table %s has no default route\n' "$data_rt"
app_rt="$(out WorkloadRouteTableId)"
app_rt_b="$(out WorkloadRouteTableIdB)"
enable_nat="$(out EnableNat)"
default_count() {
  aws ec2 describe-route-tables --region "$AWS_REGION" \
    --route-table-ids "$1" \
    --query "length(RouteTables[0].Routes[?DestinationCidrBlock=='0.0.0.0/0'])" --output text
}
app_default="$(default_count "$app_rt")"
app_default_b="$(default_count "$app_rt_b")"
nat_count="$(aws ec2 describe-nat-gateways --region "$AWS_REGION" \
  --filter "Name=vpc-id,Values=${vpc_id}" "Name=state,Values=available,pending" \
  --query 'length(NatGateways)' --output text)"
printf 'NAT gateways in %s: %s (EnableNat=%s)\n' "$vpc_id" "$nat_count" "$enable_nat"
if [[ "$enable_nat" == "true" ]]; then
  if [[ "$nat_count" != "2" || "$app_default" != "1" || "$app_default_b" != "1" ]]; then
    printf 'FAIL: EnableNat expects one NAT per edge subnet and a default route on each application table\n' >&2
    exit 1
  fi
elif [[ "$nat_count" != "0" || "$app_default" != "0" || "$app_default_b" != "0" ]]; then
  printf 'FAIL: application tables have a default route while NAT is off\n' >&2
  exit 1
fi

endpoint="$(out SecretsEndpointId)"
aws ec2 describe-vpc-endpoints --region "$AWS_REGION" --vpc-endpoint-ids "$endpoint" \
  --query 'VpcEndpoints[0].[VpcEndpointId,State,ServiceName]' --output text
ssm_endpoint="$(out SsmEndpointId)"
aws ec2 describe-vpc-endpoints --region "$AWS_REGION" --vpc-endpoint-ids "$ssm_endpoint" \
  --query 'VpcEndpoints[0].[VpcEndpointId,State,ServiceName]' --output text

creds="$(aws sts assume-role --role-arn "$read_role" --role-session-name verify-tenant-secrets \
  --query 'Credentials' --output json)"
export AWS_ACCESS_KEY_ID="$(printf '%s' "$creds" | python3 -c 'import json,sys; print(json.load(sys.stdin)["AccessKeyId"])')"
export AWS_SECRET_ACCESS_KEY="$(printf '%s' "$creds" | python3 -c 'import json,sys; print(json.load(sys.stdin)["SecretAccessKey"])')"
export AWS_SESSION_TOKEN="$(printf '%s' "$creds" | python3 -c 'import json,sys; print(json.load(sys.stdin)["SessionToken"])')"
aws secretsmanager get-secret-value --secret-id "$secret_arn" --region "$AWS_REGION" \
  --query 'Name' --output text
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN

foundation_bucket="$(out FoundationDocsBucketName)"
product_bucket="$(out ProductDocumentsBucketName)"
aws s3api head-bucket --bucket "$foundation_bucket"
aws s3api head-bucket --bucket "$product_bucket"
printf 'FoundationDocsBucketName=%s\n' "$foundation_bucket"
printf 'ProductDocumentsBucketName=%s\n' "$product_bucket"
printf 'SecretsPrefix=%s\n' "$prefix"
printf 'Phase A verification passed.\n'
