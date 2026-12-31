#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — step 1.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${EXECUTION_ROLE_ARN:?}"
: "${TENANT_ROOT_TEMPLATE_URL:?}"
: "${NETWORK_TEMPLATE_URL:?}"
: "${DOCUMENT_STORE_TEMPLATE_URL:?}"
: "${ACCOUNT_BASELINE_TEMPLATE_URL:?}"
: "${CLIENT_ID:?}"
: "${ENVIRONMENT_ID:?}"
: "${VPC_CIDR:?}"
: "${ZONE_A:?}"
: "${ZONE_B:?}"
: "${S3_PREFIX_LIST_ID:?}"
: "${FLOW_LOG_BUCKET_ARN:?}"
: "${EXPOSURE_MODE:=public-gateway}"
: "${TENANT_PLATFORM_STACK:=red-rover-tenant-platform}"

if [[ "$EXPOSURE_MODE" != "public-edge" && "$EXPOSURE_MODE" != "public-gateway" ]]; then
  printf 'EXPOSURE_MODE must be public-gateway for public ALB ingress (got %s)\n' "$EXPOSURE_MODE" >&2
  exit 1
fi

current="$(aws cloudformation describe-stacks \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --region "$AWS_REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='ExposureMode'].OutputValue" --output text)"

if [[ "$current" == "public-edge" || "$current" == "public-gateway" ]]; then
  printf 'ExposureMode already public-gateway on %s\n' "$TENANT_PLATFORM_STACK"
  exit 0
fi

changeset="enable-public-gateway-$(date +%Y%m%d%H%M%S)"
params=(
  "ParameterKey=ExposureMode,ParameterValue=${EXPOSURE_MODE}"
  "ParameterKey=NetworkTemplateUrl,ParameterValue=${NETWORK_TEMPLATE_URL}"
  "ParameterKey=DocumentStoreTemplateUrl,ParameterValue=${DOCUMENT_STORE_TEMPLATE_URL}"
  "ParameterKey=AccountBaselineTemplateUrl,ParameterValue=${ACCOUNT_BASELINE_TEMPLATE_URL}"
)
while IFS= read -r key; do
  case "$key" in
    ''|ExposureMode|NetworkTemplateUrl|DocumentStoreTemplateUrl|AccountBaselineTemplateUrl)
      ;;
    *)
      params+=("ParameterKey=${key},UsePreviousValue=true")
      ;;
  esac
done < <(aws cloudformation describe-stacks \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --region "$AWS_REGION" \
  --query 'Stacks[0].Parameters[].ParameterKey' \
  --output text | tr '\t' '\n')

aws cloudformation create-change-set \
  --region "$AWS_REGION" \
  --stack-name "$TENANT_PLATFORM_STACK" \
  --change-set-name "$changeset" \
  --change-set-type UPDATE \
  --include-nested-stacks \
  --template-url "$TENANT_ROOT_TEMPLATE_URL" \
  --capabilities CAPABILITY_NAMED_IAM \
  --role-arn "$EXECUTION_ROLE_ARN" \
  --parameters "${params[@]}" \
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

printf 'ExposureMode updated to %s.\n' "$EXPOSURE_MODE"
