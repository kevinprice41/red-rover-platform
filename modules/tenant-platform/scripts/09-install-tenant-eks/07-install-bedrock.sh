#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — Bedrock gateway, profiles, guardrail.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${EXECUTION_ROLE_ARN:?}"
: "${BEDROCK_TEMPLATE_URL:?}"
: "${CLIENT_ID:?}"
: "${ENVIRONMENT_ID:?}"
: "${MODEL_ID_1:?}"
: "${TENANT_PLATFORM_STACK:=red-rover-tenant-platform}"
: "${EKS_STACK:=red-rover-tenant-eks}"
: "${BEDROCK_STACK:=red-rover-tenant-bedrock}"
: "${MODEL_ID_2:=-}"
: "${MODEL_ID_3:=-}"
: "${MODEL_ID_4:=-}"
: "${DEPLOYMENT_MODE:=on-demand}"
: "${GEOGRAPHIC_BOUNDARY:=none}"
: "${GUARDRAIL_STRENGTH:=HIGH}"
: "${INVOCATION_LOG_RETENTION_DAYS:=90}"

out() {
  local stack="$1" key="$2"
  aws cloudformation describe-stacks \
    --stack-name "$stack" \
    --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue" \
    --output text
}

check_len() {
  local label="$1" value="$2" max="$3"
  if ((${#value} > max)); then
    printf 'FAIL: %s is %s characters (max %s): %s\n' "$label" "${#value}" "$max" "$value" >&2
    exit 1
  fi
}

check_len "gateway role name" "RedRoverBedrockGateway-${CLIENT_ID}-${ENVIRONMENT_ID}" 64
check_len "logging role name" "Red RoverBedrockLogging-${CLIENT_ID}-${ENVIRONMENT_ID}" 64
check_len "guardrail name" "rr-${CLIENT_ID}" 50
check_len "inference profile name" "${CLIENT_ID}-m1" 64

runtime_vpce="$(out "$TENANT_PLATFORM_STACK" BedrockRuntimeEndpointId)"
control_vpce="$(out "$TENANT_PLATFORM_STACK" BedrockControlEndpointId)"
if [[ -z "$runtime_vpce" || "$runtime_vpce" == "None" || -z "$control_vpce" || "$control_vpce" == "None" ]]; then
  printf 'Bedrock endpoints are missing on %s. Run 06-enable-bedrock-endpoints.sh first.\n' \
    "$TENANT_PLATFORM_STACK" >&2
  exit 1
fi

cluster="$(out "$EKS_STACK" ClusterName)"
if [[ -z "$cluster" || "$cluster" == "None" ]]; then
  printf 'EKS stack %s has no ClusterName. Install eks-root before Bedrock.\n' "$EKS_STACK" >&2
  exit 1
fi

changeset="install-tenant-bedrock-$(date +%Y%m%d%H%M%S)"
if aws cloudformation describe-stacks --stack-name "$BEDROCK_STACK" --region "$AWS_REGION" >/dev/null 2>&1; then
  change_set_type=UPDATE
else
  change_set_type=CREATE
fi

aws cloudformation create-change-set \
  --region "$AWS_REGION" \
  --stack-name "$BEDROCK_STACK" \
  --change-set-name "$changeset" \
  --change-set-type "$change_set_type" \
  --template-url "$BEDROCK_TEMPLATE_URL" \
  --capabilities CAPABILITY_NAMED_IAM \
  --role-arn "$EXECUTION_ROLE_ARN" \
  --parameters \
    "ParameterKey=ClientId,ParameterValue=${CLIENT_ID}" \
    "ParameterKey=EnvironmentId,ParameterValue=${ENVIRONMENT_ID}" \
    "ParameterKey=ClusterName,ParameterValue=${cluster}" \
    "ParameterKey=BedrockRuntimeEndpointId,ParameterValue=${runtime_vpce}" \
    "ParameterKey=BedrockControlEndpointId,ParameterValue=${control_vpce}" \
    "ParameterKey=ModelId1,ParameterValue=${MODEL_ID_1}" \
    "ParameterKey=ModelId2,ParameterValue=${MODEL_ID_2}" \
    "ParameterKey=ModelId3,ParameterValue=${MODEL_ID_3}" \
    "ParameterKey=ModelId4,ParameterValue=${MODEL_ID_4}" \
    "ParameterKey=DeploymentMode,ParameterValue=${DEPLOYMENT_MODE}" \
    "ParameterKey=GeographicBoundary,ParameterValue=${GEOGRAPHIC_BOUNDARY}" \
    "ParameterKey=GuardrailStrength,ParameterValue=${GUARDRAIL_STRENGTH}" \
    "ParameterKey=InvocationLogRetentionDays,ParameterValue=${INVOCATION_LOG_RETENTION_DAYS}"

aws cloudformation wait change-set-create-complete \
  --region "$AWS_REGION" \
  --stack-name "$BEDROCK_STACK" \
  --change-set-name "$changeset"

aws cloudformation describe-change-set \
  --region "$AWS_REGION" \
  --stack-name "$BEDROCK_STACK" \
  --change-set-name "$changeset" \
  --query '{Status:Status,Changes:Changes}' --output json

printf 'Review the change set, then press Enter to execute (Ctrl-C to abort).\n'
read -r _

aws cloudformation execute-change-set \
  --region "$AWS_REGION" \
  --stack-name "$BEDROCK_STACK" \
  --change-set-name "$changeset"

if [[ "$change_set_type" == "CREATE" ]]; then
  aws cloudformation wait stack-create-complete --region "$AWS_REGION" --stack-name "$BEDROCK_STACK"
else
  aws cloudformation wait stack-update-complete --region "$AWS_REGION" --stack-name "$BEDROCK_STACK"
fi

aws cloudformation describe-stacks --stack-name "$BEDROCK_STACK" --region "$AWS_REGION" \
  --query 'Stacks[0].Outputs' --output table
