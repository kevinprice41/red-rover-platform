#!/usr/bin/env bash
# tenant-platform/runbooks/08-install-tenant-platform.md — step 5.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
stack=red-rover-tenant-account

out() {
  aws cloudformation describe-stacks --stack-name "$stack" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

prefix="$(out SecretsPrefix)"
parameters_prefix="$(out ParametersPrefix)"
secret_arn="$(out BootstrapSecretArn)"
parameter_name="$(out BootstrapParameterName)"
secrets_read_role="$(out TenantSecretsReadRoleArn)"
parameters_read_role="$(out TenantParametersReadRoleArn)"
tenant_key="$(out TenantKeyArn)"

if [[ -z "$tenant_key" || "$tenant_key" == "None" ]]; then
  printf 'FAIL: TenantKeyArn missing from %s\n' "$stack" >&2
  exit 1
fi
if [[ "$prefix" != /red-rover/* ]]; then
  printf 'FAIL: SecretsPrefix is %s\n' "$prefix" >&2
  exit 1
fi
if [[ "$parameters_prefix" != "$prefix" ]]; then
  printf 'FAIL: ParametersPrefix %s does not match SecretsPrefix %s\n' "$parameters_prefix" "$prefix" >&2
  exit 1
fi

assume() {
  local role_arn="$1" session="$2" creds
  creds="$(aws sts assume-role --role-arn "$role_arn" --role-session-name "$session" \
    --query 'Credentials' --output json)"
  export AWS_ACCESS_KEY_ID="$(printf '%s' "$creds" | python3 -c 'import json,sys; print(json.load(sys.stdin)["AccessKeyId"])')"
  export AWS_SECRET_ACCESS_KEY="$(printf '%s' "$creds" | python3 -c 'import json,sys; print(json.load(sys.stdin)["SecretAccessKey"])')"
  export AWS_SESSION_TOKEN="$(printf '%s' "$creds" | python3 -c 'import json,sys; print(json.load(sys.stdin)["SessionToken"])')"
}

assume "$secrets_read_role" verify-tenant-secrets
aws secretsmanager get-secret-value --secret-id "$secret_arn" --region "$AWS_REGION" \
  --query 'Name' --output text
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN

assume "$parameters_read_role" verify-tenant-parameters
aws ssm get-parameter --name "$parameter_name" --region "$AWS_REGION" \
  --query 'Parameter.Name' --output text
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN

printf 'TenantKeyArn=%s\n' "$tenant_key"
printf 'SecretsPrefix=%s\n' "$prefix"
printf 'ParametersPrefix=%s\n' "$parameters_prefix"
printf 'Account store verification passed.\n'
