#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — Bedrock private endpoints.
# Turns on the runtime and control-plane interface endpoints without resetting the rest of tenant-root.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${EXECUTION_ROLE_ARN:?}"
: "${TENANT_ROOT_TEMPLATE_URL:?}"
: "${NETWORK_TEMPLATE_URL:?}"
: "${DOCUMENT_STORE_TEMPLATE_URL:?}"
: "${ACCOUNT_BASELINE_TEMPLATE_URL:?}"
: "${TENANT_PLATFORM_STACK:=red-rover-tenant-platform}"
: "${BEDROCK_FIPS:=false}"

if [[ "$BEDROCK_FIPS" != "true" && "$BEDROCK_FIPS" != "false" ]]; then
  printf 'BEDROCK_FIPS must be true or false (got %s)\n' "$BEDROCK_FIPS" >&2
  exit 1
fi

current="$(aws cloudformation describe-stacks \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --region "$AWS_REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='BedrockRuntimeEndpointId'].OutputValue" \
  --output text)"
current_fips="$(aws cloudformation describe-stacks \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --region "$AWS_REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='BedrockFips'].OutputValue" \
  --output text)"

if [[ -n "$current" && "$current" != "None" && "$current_fips" == "$BEDROCK_FIPS" ]]; then
  printf 'Bedrock endpoints already match EnableBedrock=true BedrockFips=%s on %s\n' \
    "$BEDROCK_FIPS" "$TENANT_PLATFORM_STACK"
  exit 0
fi

changeset="enable-bedrock-endpoints-$(date +%Y%m%d%H%M%S)"
aws cloudformation create-change-set \
  --region "$AWS_REGION" \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --change-set-name "$changeset" \
  --change-set-type UPDATE \
  --include-nested-stacks \
  --template-url "$TENANT_ROOT_TEMPLATE_URL" \
  --capabilities CAPABILITY_NAMED_IAM \
  --role-arn "$EXECUTION_ROLE_ARN" \
  --parameters \
    "ParameterKey=EnableBedrock,ParameterValue=true" \
    "ParameterKey=BedrockFips,ParameterValue=${BEDROCK_FIPS}" \
    "ParameterKey=NetworkTemplateUrl,ParameterValue=${NETWORK_TEMPLATE_URL}" \
    "ParameterKey=DocumentStoreTemplateUrl,ParameterValue=${DOCUMENT_STORE_TEMPLATE_URL}" \
    "ParameterKey=TenantKeyArn,UsePreviousValue=true" \
    "ParameterKey=SecretsPrefix,UsePreviousValue=true" \
    "ParameterKey=AccountBaselineTemplateUrl,ParameterValue=${ACCOUNT_BASELINE_TEMPLATE_URL}" \
    "ParameterKey=ClientId,UsePreviousValue=true" \
    "ParameterKey=EnvironmentId,UsePreviousValue=true" \
    "ParameterKey=VpcCidr,UsePreviousValue=true" \
    "ParameterKey=ZoneA,UsePreviousValue=true" \
    "ParameterKey=ZoneB,UsePreviousValue=true" \
    "ParameterKey=S3PrefixListId,UsePreviousValue=true" \
    "ParameterKey=FlowLogBucketArn,UsePreviousValue=true" \
    "ParameterKey=ExposureMode,UsePreviousValue=true" \
    "ParameterKey=NetworkName,UsePreviousValue=true" \
    "ParameterKey=WorkloadPort,UsePreviousValue=true" \
    "ParameterKey=CustomerGatewayIp,UsePreviousValue=true" \
    "ParameterKey=CustomerGatewayBgpAsn,UsePreviousValue=true" \
    "ParameterKey=VpnGatewayAsn,UsePreviousValue=true" \
    "ParameterKey=VpnRouting,UsePreviousValue=true" \
    "ParameterKey=VpnDestinationCidr,UsePreviousValue=true" \
    "ParameterKey=VpnDestinationCidrExtra,UsePreviousValue=true" \
    "ParameterKey=DirectConnectGatewayId,UsePreviousValue=true" \
    "ParameterKey=DirectConnectAcceptRoleArn,UsePreviousValue=true" \
    "ParameterKey=HybridClientCidr,UsePreviousValue=true" \
    "ParameterKey=EnableHybridDns,UsePreviousValue=true" \
    "ParameterKey=SecondVpcCidr,UsePreviousValue=true" \
    "ParameterKey=SecondExposureMode,UsePreviousValue=true" \
    "ParameterKey=SecondNetworkName,UsePreviousValue=true" \
    "ParameterKey=SecondWorkloadPort,UsePreviousValue=true" \
    "ParameterKey=SecondCustomerGatewayIp,UsePreviousValue=true" \
    "ParameterKey=SecondCustomerGatewayBgpAsn,UsePreviousValue=true" \
    "ParameterKey=SecondVpnGatewayAsn,UsePreviousValue=true" \
    "ParameterKey=SecondVpnRouting,UsePreviousValue=true" \
    "ParameterKey=SecondVpnDestinationCidr,UsePreviousValue=true" \
    "ParameterKey=SecondVpnDestinationCidrExtra,UsePreviousValue=true" \
    "ParameterKey=SecondDirectConnectGatewayId,UsePreviousValue=true" \
    "ParameterKey=SecondDirectConnectAcceptRoleArn,UsePreviousValue=true" \
    "ParameterKey=SecondHybridClientCidr,UsePreviousValue=true" \
    "ParameterKey=SecondEnableHybridDns,UsePreviousValue=true" \
    "ParameterKey=TrustedProductAccountId,UsePreviousValue=true" \
    "ParameterKey=AlertEmail,UsePreviousValue=true" \
    "ParameterKey=MonthlyBudgetUsd,UsePreviousValue=true" \
    "ParameterKey=OrganizationDelegatedSecurity,UsePreviousValue=true" \
    "ParameterKey=IncludeManagementEvents,UsePreviousValue=true"

aws cloudformation wait change-set-create-complete \
  --region "$AWS_REGION" \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --change-set-name "$changeset"

printf 'Review change set %s, then press Enter to execute (Ctrl-C to abort).\n' "$changeset"
read -r _

aws cloudformation execute-change-set \
  --region "$AWS_REGION" \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --change-set-name "$changeset"

aws cloudformation wait stack-update-complete \
  --region "$AWS_REGION" \
  --stack-name "$TENANT_PLATFORM_STACK"

printf 'Bedrock endpoints enabled (FIPS=%s).\n' "$BEDROCK_FIPS"
