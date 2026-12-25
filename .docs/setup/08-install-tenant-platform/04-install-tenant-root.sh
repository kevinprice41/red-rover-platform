#!/usr/bin/env bash
# tenant-platform/runbooks/08-install-tenant-platform.md — step 6.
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
: "${ACCOUNT_STACK:=red-rover-tenant-account}"
: "${VPC_CIDR:?}"
: "${ZONE_A:?}"
: "${ZONE_B:?}"
: "${S3_PREFIX_LIST_ID:?}"
: "${FLOW_LOG_BUCKET_ARN:?}"
: "${EXPOSURE_MODE:=private}"
: "${ENABLE_BEDROCK:=false}"
: "${BEDROCK_FIPS:=false}"
: "${ENABLE_CLICKHOUSE_PORTS:=true}"
: "${ENABLE_POSTGRES:=true}"
: "${POSTGRES_PORT:=5432}"
: "${CONNECT_NETWORKS:=true}"
: "${CONNECT_INGRESS:=true}"
: "${CONNECT_EGRESS:=true}"
: "${ENABLE_WAF:=false}"
: "${WAF_RATE_LIMIT:=2000}"
: "${ENABLE_SHIELD_ADVANCED:=false}"
: "${ENABLE_IP_REPUTATION:=true}"
: "${ENABLE_COMMON_RULES:=true}"
: "${ENABLE_KNOWN_BAD_INPUTS:=true}"
: "${WAF_TEMPLATE_URL:=}"

account_out() {
  aws cloudformation describe-stacks --stack-name "$ACCOUNT_STACK" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

tenant_key_arn="$(account_out TenantKeyArn)"
secrets_prefix="$(account_out SecretsPrefix)"
if [[ -z "$tenant_key_arn" || "$tenant_key_arn" == "None" || -z "$secrets_prefix" || "$secrets_prefix" == "None" ]]; then
  printf 'FAIL: install account-root first. %s is missing TenantKeyArn or SecretsPrefix\n' "$ACCOUNT_STACK" >&2
  exit 1
fi

stack=red-rover-tenant-platform
changeset="install-tenant-platform-$(date +%Y%m%d%H%M%S)"

if aws cloudformation describe-stacks --stack-name "$stack" --region "$AWS_REGION" >/dev/null 2>&1; then
  change_set_type=UPDATE
else
  change_set_type=CREATE
fi

# On update, keep a Bedrock choice already stored on the stack unless this shell overrides it.
preserve_param() {
  local key="$1" fallback="$2" env_name="$3" current
  if [[ -n "${!env_name+x}" ]]; then
    printf '%s' "${!env_name}"
    return
  fi
  if [[ "$change_set_type" == "UPDATE" ]]; then
    current="$(aws cloudformation describe-stacks --stack-name "$stack" --region "$AWS_REGION" \
      --query "Stacks[0].Parameters[?ParameterKey=='${key}'].ParameterValue" --output text)"
    if [[ -n "$current" && "$current" != "None" ]]; then
      printf '%s' "$current"
      return
    fi
  fi
  printf '%s' "$fallback"
}
ENABLE_BEDROCK="$(preserve_param EnableBedrock false ENABLE_BEDROCK)"
BEDROCK_FIPS="$(preserve_param BedrockFips false BEDROCK_FIPS)"
NETWORK_NAME="$(preserve_param NetworkName '' NETWORK_NAME)"
WORKLOAD_PORT="$(preserve_param WorkloadPort 443 WORKLOAD_PORT)"
ENABLE_CLICKHOUSE_PORTS="$(preserve_param EnableClickHousePorts true ENABLE_CLICKHOUSE_PORTS)"
ENABLE_POSTGRES="$(preserve_param EnablePostgres true ENABLE_POSTGRES)"
POSTGRES_PORT="$(preserve_param PostgresPort 5432 POSTGRES_PORT)"
CONNECT_NETWORKS="$(preserve_param ConnectNetworks true CONNECT_NETWORKS)"
CONNECT_INGRESS="$(preserve_param ConnectIngress true CONNECT_INGRESS)"
CONNECT_EGRESS="$(preserve_param ConnectEgress true CONNECT_EGRESS)"
ENABLE_WAF="$(preserve_param EnableWaf false ENABLE_WAF)"
WAF_RATE_LIMIT="$(preserve_param WafRateLimit 2000 WAF_RATE_LIMIT)"
ENABLE_SHIELD_ADVANCED="$(preserve_param EnableShieldAdvanced false ENABLE_SHIELD_ADVANCED)"
ENABLE_IP_REPUTATION="$(preserve_param EnableIpReputation true ENABLE_IP_REPUTATION)"
ENABLE_COMMON_RULES="$(preserve_param EnableCommonRules true ENABLE_COMMON_RULES)"
ENABLE_KNOWN_BAD_INPUTS="$(preserve_param EnableKnownBadInputs true ENABLE_KNOWN_BAD_INPUTS)"
WAF_TEMPLATE_URL="$(preserve_param WafTemplateUrl '' WAF_TEMPLATE_URL)"
CUSTOMER_GATEWAY_IP="$(preserve_param CustomerGatewayIp '' CUSTOMER_GATEWAY_IP)"
CUSTOMER_GATEWAY_BGP_ASN="$(preserve_param CustomerGatewayBgpAsn 65000 CUSTOMER_GATEWAY_BGP_ASN)"
VPN_GATEWAY_ASN="$(preserve_param VpnGatewayAsn 64512 VPN_GATEWAY_ASN)"
VPN_ROUTING="$(preserve_param VpnRouting bgp VPN_ROUTING)"
VPN_DESTINATION_CIDR="$(preserve_param VpnDestinationCidr '' VPN_DESTINATION_CIDR)"
VPN_DESTINATION_CIDR_EXTRA="$(preserve_param VpnDestinationCidrExtra '' VPN_DESTINATION_CIDR_EXTRA)"
DIRECT_CONNECT_GATEWAY_ID="$(preserve_param DirectConnectGatewayId '' DIRECT_CONNECT_GATEWAY_ID)"
DIRECT_CONNECT_ACCEPT_ROLE_ARN="$(preserve_param DirectConnectAcceptRoleArn '' DIRECT_CONNECT_ACCEPT_ROLE_ARN)"
HYBRID_CLIENT_CIDR="$(preserve_param HybridClientCidr '' HYBRID_CLIENT_CIDR)"
ENABLE_HYBRID_DNS="$(preserve_param EnableHybridDns false ENABLE_HYBRID_DNS)"
ENABLE_NAT="$(preserve_param EnableNat false ENABLE_NAT)"
SECOND_VPC_CIDR="$(preserve_param SecondVpcCidr '' SECOND_VPC_CIDR)"
SECOND_EXPOSURE_MODE="$(preserve_param SecondExposureMode private SECOND_EXPOSURE_MODE)"
SECOND_NETWORK_NAME="$(preserve_param SecondNetworkName internal SECOND_NETWORK_NAME)"
SECOND_WORKLOAD_PORT="$(preserve_param SecondWorkloadPort 443 SECOND_WORKLOAD_PORT)"
SECOND_CUSTOMER_GATEWAY_IP="$(preserve_param SecondCustomerGatewayIp '' SECOND_CUSTOMER_GATEWAY_IP)"
SECOND_CUSTOMER_GATEWAY_BGP_ASN="$(preserve_param SecondCustomerGatewayBgpAsn 65000 SECOND_CUSTOMER_GATEWAY_BGP_ASN)"
SECOND_VPN_GATEWAY_ASN="$(preserve_param SecondVpnGatewayAsn 64513 SECOND_VPN_GATEWAY_ASN)"
SECOND_VPN_ROUTING="$(preserve_param SecondVpnRouting bgp SECOND_VPN_ROUTING)"
SECOND_VPN_DESTINATION_CIDR="$(preserve_param SecondVpnDestinationCidr '' SECOND_VPN_DESTINATION_CIDR)"
SECOND_VPN_DESTINATION_CIDR_EXTRA="$(preserve_param SecondVpnDestinationCidrExtra '' SECOND_VPN_DESTINATION_CIDR_EXTRA)"
SECOND_DIRECT_CONNECT_GATEWAY_ID="$(preserve_param SecondDirectConnectGatewayId '' SECOND_DIRECT_CONNECT_GATEWAY_ID)"
SECOND_DIRECT_CONNECT_ACCEPT_ROLE_ARN="$(preserve_param SecondDirectConnectAcceptRoleArn '' SECOND_DIRECT_CONNECT_ACCEPT_ROLE_ARN)"
SECOND_HYBRID_CLIENT_CIDR="$(preserve_param SecondHybridClientCidr '' SECOND_HYBRID_CLIENT_CIDR)"
SECOND_ENABLE_HYBRID_DNS="$(preserve_param SecondEnableHybridDns false SECOND_ENABLE_HYBRID_DNS)"
SECOND_ENABLE_NAT="$(preserve_param SecondEnableNat false SECOND_ENABLE_NAT)"

params=(
  "ParameterKey=ClientId,ParameterValue=${CLIENT_ID}"
  "ParameterKey=EnvironmentId,ParameterValue=${ENVIRONMENT_ID}"
  "ParameterKey=VpcCidr,ParameterValue=${VPC_CIDR}"
  "ParameterKey=ZoneA,ParameterValue=${ZONE_A}"
  "ParameterKey=ZoneB,ParameterValue=${ZONE_B}"
  "ParameterKey=S3PrefixListId,ParameterValue=${S3_PREFIX_LIST_ID}"
  "ParameterKey=FlowLogBucketArn,ParameterValue=${FLOW_LOG_BUCKET_ARN}"
  "ParameterKey=ExposureMode,ParameterValue=${EXPOSURE_MODE}"
  "ParameterKey=NetworkName,ParameterValue=${NETWORK_NAME}"
  "ParameterKey=WorkloadPort,ParameterValue=${WORKLOAD_PORT}"
  "ParameterKey=EnableClickHousePorts,ParameterValue=${ENABLE_CLICKHOUSE_PORTS}"
  "ParameterKey=EnablePostgres,ParameterValue=${ENABLE_POSTGRES}"
  "ParameterKey=PostgresPort,ParameterValue=${POSTGRES_PORT}"
  "ParameterKey=EnableBedrock,ParameterValue=${ENABLE_BEDROCK}"
  "ParameterKey=BedrockFips,ParameterValue=${BEDROCK_FIPS}"
  "ParameterKey=CustomerGatewayIp,ParameterValue=${CUSTOMER_GATEWAY_IP}"
  "ParameterKey=CustomerGatewayBgpAsn,ParameterValue=${CUSTOMER_GATEWAY_BGP_ASN}"
  "ParameterKey=VpnGatewayAsn,ParameterValue=${VPN_GATEWAY_ASN}"
  "ParameterKey=VpnRouting,ParameterValue=${VPN_ROUTING}"
  "ParameterKey=VpnDestinationCidr,ParameterValue=${VPN_DESTINATION_CIDR}"
  "ParameterKey=VpnDestinationCidrExtra,ParameterValue=${VPN_DESTINATION_CIDR_EXTRA}"
  "ParameterKey=DirectConnectGatewayId,ParameterValue=${DIRECT_CONNECT_GATEWAY_ID}"
  "ParameterKey=DirectConnectAcceptRoleArn,ParameterValue=${DIRECT_CONNECT_ACCEPT_ROLE_ARN}"
  "ParameterKey=HybridClientCidr,ParameterValue=${HYBRID_CLIENT_CIDR}"
  "ParameterKey=EnableHybridDns,ParameterValue=${ENABLE_HYBRID_DNS}"
  "ParameterKey=EnableNat,ParameterValue=${ENABLE_NAT}"
  "ParameterKey=SecondVpcCidr,ParameterValue=${SECOND_VPC_CIDR}"
  "ParameterKey=SecondExposureMode,ParameterValue=${SECOND_EXPOSURE_MODE}"
  "ParameterKey=SecondNetworkName,ParameterValue=${SECOND_NETWORK_NAME}"
  "ParameterKey=SecondWorkloadPort,ParameterValue=${SECOND_WORKLOAD_PORT}"
  "ParameterKey=SecondCustomerGatewayIp,ParameterValue=${SECOND_CUSTOMER_GATEWAY_IP}"
  "ParameterKey=SecondCustomerGatewayBgpAsn,ParameterValue=${SECOND_CUSTOMER_GATEWAY_BGP_ASN}"
  "ParameterKey=SecondVpnGatewayAsn,ParameterValue=${SECOND_VPN_GATEWAY_ASN}"
  "ParameterKey=SecondVpnRouting,ParameterValue=${SECOND_VPN_ROUTING}"
  "ParameterKey=SecondVpnDestinationCidr,ParameterValue=${SECOND_VPN_DESTINATION_CIDR}"
  "ParameterKey=SecondVpnDestinationCidrExtra,ParameterValue=${SECOND_VPN_DESTINATION_CIDR_EXTRA}"
  "ParameterKey=SecondDirectConnectGatewayId,ParameterValue=${SECOND_DIRECT_CONNECT_GATEWAY_ID}"
  "ParameterKey=SecondDirectConnectAcceptRoleArn,ParameterValue=${SECOND_DIRECT_CONNECT_ACCEPT_ROLE_ARN}"
  "ParameterKey=SecondHybridClientCidr,ParameterValue=${SECOND_HYBRID_CLIENT_CIDR}"
  "ParameterKey=SecondEnableHybridDns,ParameterValue=${SECOND_ENABLE_HYBRID_DNS}"
  "ParameterKey=SecondEnableNat,ParameterValue=${SECOND_ENABLE_NAT}"
  "ParameterKey=ConnectNetworks,ParameterValue=${CONNECT_NETWORKS}"
  "ParameterKey=ConnectIngress,ParameterValue=${CONNECT_INGRESS}"
  "ParameterKey=ConnectEgress,ParameterValue=${CONNECT_EGRESS}"
  "ParameterKey=EnableWaf,ParameterValue=${ENABLE_WAF}"
  "ParameterKey=WafRateLimit,ParameterValue=${WAF_RATE_LIMIT}"
  "ParameterKey=EnableShieldAdvanced,ParameterValue=${ENABLE_SHIELD_ADVANCED}"
  "ParameterKey=EnableIpReputation,ParameterValue=${ENABLE_IP_REPUTATION}"
  "ParameterKey=EnableCommonRules,ParameterValue=${ENABLE_COMMON_RULES}"
  "ParameterKey=EnableKnownBadInputs,ParameterValue=${ENABLE_KNOWN_BAD_INPUTS}"
  "ParameterKey=TenantKeyArn,ParameterValue=${tenant_key_arn}"
  "ParameterKey=SecretsPrefix,ParameterValue=${secrets_prefix}"
  "ParameterKey=NetworkTemplateUrl,ParameterValue=${NETWORK_TEMPLATE_URL}"
  "ParameterKey=WafTemplateUrl,ParameterValue=${WAF_TEMPLATE_URL}"
  "ParameterKey=DocumentStoreTemplateUrl,ParameterValue=${DOCUMENT_STORE_TEMPLATE_URL}"
  "ParameterKey=AccountBaselineTemplateUrl,ParameterValue=${ACCOUNT_BASELINE_TEMPLATE_URL}"
)
if [[ "$change_set_type" == "UPDATE" ]]; then
  existing="$(aws cloudformation describe-stacks --stack-name "$stack" --region "$AWS_REGION" \
    --query 'Stacks[0].Parameters[].ParameterKey' --output text | tr '\t' '\n')"
  for key in TrustedProductAccountId AlertEmail MonthlyBudgetUsd \
    OrganizationDelegatedSecurity IncludeManagementEvents; do
    if printf '%s\n' "$existing" | grep -qx "$key"; then
      params+=("ParameterKey=${key},UsePreviousValue=true")
    fi
  done
fi

aws cloudformation create-change-set \
  --region "$AWS_REGION" \
  --stack-name "$stack" \
  --change-set-name "$changeset" \
  --change-set-type "$change_set_type" \
  --include-nested-stacks \
  --template-url "$TENANT_ROOT_TEMPLATE_URL" \
  --capabilities CAPABILITY_NAMED_IAM \
  --role-arn "$EXECUTION_ROLE_ARN" \
  --parameters "${params[@]}"

aws cloudformation wait change-set-create-complete \
  --region "$AWS_REGION" \
  --stack-name "$stack" \
  --change-set-name "$changeset"

aws cloudformation describe-change-set \
  --region "$AWS_REGION" \
  --stack-name "$stack" \
  --change-set-name "$changeset" \
  --query '{Status:Status,Changes:Changes}' --output json

printf 'Review the change set, then press Enter to execute (Ctrl-C to abort).\n'
read -r _

aws cloudformation execute-change-set \
  --region "$AWS_REGION" \
  --stack-name "$stack" \
  --change-set-name "$changeset"

if [[ "$change_set_type" == "CREATE" ]]; then
  aws cloudformation wait stack-create-complete --region "$AWS_REGION" --stack-name "$stack"
else
  aws cloudformation wait stack-update-complete --region "$AWS_REGION" --stack-name "$stack"
fi

aws ec2 enable-ebs-encryption-by-default --region "$AWS_REGION"
aws ec2 modify-instance-metadata-defaults --region "$AWS_REGION" \
  --http-tokens required --http-put-response-hop-limit 1 --http-endpoint enabled

aws cloudformation describe-stacks --stack-name "$stack" --region "$AWS_REGION" \
  --query 'Stacks[0].Outputs' --output table
