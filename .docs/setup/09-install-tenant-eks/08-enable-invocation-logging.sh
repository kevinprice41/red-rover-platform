#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — account invocation logging, metadata only.
# One environment is one account. This replaces the Region's Bedrock logging configuration.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${BEDROCK_STACK:=red-rover-tenant-bedrock}"

out() {
  local key="$1"
  aws cloudformation describe-stacks \
    --stack-name "$BEDROCK_STACK" \
    --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue" \
    --output text
}

log_group="$(out InvocationLogGroupName)"
role_arn="$(out InvocationLoggingRoleArn)"
if [[ -z "$log_group" || "$log_group" == "None" || -z "$role_arn" || "$role_arn" == "None" ]]; then
  printf 'Bedrock stack %s is missing the invocation log outputs.\n' "$BEDROCK_STACK" >&2
  exit 1
fi

# Bodies stay off. Guardrail anonymize does not redact what invocation logging stores.
aws bedrock put-model-invocation-logging-configuration \
  --region "$AWS_REGION" \
  --logging-config "{\"cloudWatchConfig\":{\"logGroupName\":\"${log_group}\",\"roleArn\":\"${role_arn}\"},\"textDataDeliveryEnabled\":false,\"imageDataDeliveryEnabled\":false,\"embeddingDataDeliveryEnabled\":false}"

printf 'Invocation logging enabled for metadata only.\n'
printf 'Log group: %s\n' "$log_group"
aws bedrock get-model-invocation-logging-configuration --region "$AWS_REGION" \
  --query 'loggingConfig.{logGroup:cloudWatchConfig.logGroupName,text:textDataDeliveryEnabled,image:imageDataDeliveryEnabled,embedding:embeddingDataDeliveryEnabled}' \
  --output table
