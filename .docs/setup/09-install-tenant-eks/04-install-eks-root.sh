#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — step 4.
set -euo pipefail
export AWS_PAGER=""

: "${SOLUTION_NAMESPACE:=foundations}"
if [[ "$SOLUTION_NAMESPACE" != "foundations" ]]; then
  printf 'FAIL: SOLUTION_NAMESPACE must be foundations\n' >&2
  exit 1
fi
: "${AWS_REGION:?}"
: "${EXECUTION_ROLE_ARN:?}"
: "${EKS_ROOT_TEMPLATE_URL:?}"
: "${REGISTRY_TEMPLATE_URL:?}"
: "${EKS_CLUSTER_TEMPLATE_URL:?}"
: "${EKS_NODES_TEMPLATE_URL:?}"
: "${EKS_ADDONS_TEMPLATE_URL:?}"
: "${EKS_STORAGE_TEMPLATE_URL:?}"
: "${EKS_WORKLOAD_IDENTITY_TEMPLATE_URL:?}"
: "${EKS_KNOWLEDGE_TEMPLATE_URL:?}"
: "${SOLUTION_SERVICE_ACCOUNT_1:=}"
: "${SOLUTION_SERVICE_ACCOUNT_2:=}"
: "${SOLUTION_SERVICE_ACCOUNT_3:=}"
: "${SOLUTION_SERVICE_ACCOUNT_4:=}"
: "${CLIENT_ID:?}"
: "${ENVIRONMENT_ID:?}"
: "${TENANT_PLATFORM_STACK:=red-rover-tenant-platform}"
: "${ACCOUNT_STACK:=red-rover-tenant-account}"
: "${EDGE_STACK:=red-rover-tenant-edge}"
: "${EKS_STACK:=red-rover-tenant-eks}"
: "${KUBERNETES_VERSION:=1.37}"

out() {
  local stack="$1" key="$2"
  aws cloudformation describe-stacks \
    --stack-name "$stack" \
    --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue" \
    --output text
}

blank() {
  if [[ -z "${1:-}" || "$1" == "None" || "$1" == "null" ]]; then
    printf ''
  else
    printf '%s' "$1"
  fi
}

vpc="$(out "$TENANT_PLATFORM_STACK" VpcId)"
workload_subnets="$(out "$TENANT_PLATFORM_STACK" WorkloadSubnetIds)"
data_subnets="$(out "$TENANT_PLATFORM_STACK" DataSubnetIds)"
data_group="$(out "$TENANT_PLATFORM_STACK" DataGroupId)"
endpoint_group="$(out "$TENANT_PLATFORM_STACK" EndpointGroupId)"
endpoint_client="$(out "$TENANT_PLATFORM_STACK" EndpointClientGroupId)"
edge_group="$(blank "$(out "$TENANT_PLATFORM_STACK" EdgeGroupId)")"
internal_edge_group="$(blank "$(out "$TENANT_PLATFORM_STACK" InternalEdgeGroupId)")"
peer_group="$(blank "$(out "$TENANT_PLATFORM_STACK" SecondEndpointClientGroupId)")"
workload_port="$(blank "$(out "$TENANT_PLATFORM_STACK" WorkloadPort)")"
workload_port="${workload_port:-443}"
s3_endpoint="$(out "$TENANT_PLATFORM_STACK" S3EndpointId)"
environment_bucket_arn="$(out "$TENANT_PLATFORM_STACK" FoundationDocsBucketArn)"
design_assets_bucket_arn="$(out "$TENANT_PLATFORM_STACK" ProductDocumentsBucketArn)"
documents_key_arn="$(out "$TENANT_PLATFORM_STACK" DocumentsKeyArn)"
knowledge_queue_arn="$(out "$TENANT_PLATFORM_STACK" KnowledgeQueueArn)"
if [[ -z "$knowledge_queue_arn" || "$knowledge_queue_arn" == "None" ]]; then
  printf 'FAIL: %s is missing KnowledgeQueueArn. Update tenant-root so the document store emits the knowledge queue.\n' "$TENANT_PLATFORM_STACK" >&2
  exit 1
fi
tenant_key_arn="$(out "$ACCOUNT_STACK" TenantKeyArn)"
secrets_endpoint="$(out "$TENANT_PLATFORM_STACK" SecretsEndpointId)"
ssm_endpoint="$(out "$TENANT_PLATFORM_STACK" SsmEndpointId)"
if [[ -z "$tenant_key_arn" || "$tenant_key_arn" == "None" ]]; then
  printf 'FAIL: %s is missing TenantKeyArn. Install account-root first.\n' "$ACCOUNT_STACK" >&2
  exit 1
fi
if aws cloudformation describe-stacks --stack-name "$EDGE_STACK" --region "$AWS_REGION" >/dev/null 2>&1; then
  cert_arn="$(blank "$(out "$EDGE_STACK" CertificateArn)")"
else
  cert_arn=""
fi

changeset="install-tenant-eks-$(date +%Y%m%d%H%M%S)"
if aws cloudformation describe-stacks --stack-name "$EKS_STACK" --region "$AWS_REGION" >/dev/null 2>&1; then
  change_set_type=UPDATE
else
  change_set_type=CREATE
fi

aws cloudformation create-change-set \
  --region "$AWS_REGION" \
  --stack-name "$EKS_STACK" \
  --change-set-name "$changeset" \
  --change-set-type "$change_set_type" \
  --include-nested-stacks \
  --template-url "$EKS_ROOT_TEMPLATE_URL" \
  --capabilities CAPABILITY_NAMED_IAM \
  --role-arn "$EXECUTION_ROLE_ARN" \
  --parameters \
    "ParameterKey=ClientId,ParameterValue=${CLIENT_ID}" \
    "ParameterKey=EnvironmentId,ParameterValue=${ENVIRONMENT_ID}" \
    "ParameterKey=KubernetesVersion,ParameterValue=${KUBERNETES_VERSION}" \
    "ParameterKey=VpcId,ParameterValue=${vpc}" \
    "ParameterKey=WorkloadSubnetIds,ParameterValue=${workload_subnets}" \
    "ParameterKey=DataSubnetIds,ParameterValue=${data_subnets}" \
    "ParameterKey=DataGroupId,ParameterValue=${data_group}" \
    "ParameterKey=EndpointGroupId,ParameterValue=${endpoint_group}" \
    "ParameterKey=EndpointClientGroupId,ParameterValue=${endpoint_client}" \
    "ParameterKey=EdgeGroupId,ParameterValue=${edge_group}" \
    "ParameterKey=InternalEdgeGroupId,ParameterValue=${internal_edge_group}" \
    "ParameterKey=PeerWorkloadGroupId,ParameterValue=${peer_group}" \
    "ParameterKey=WorkloadPort,ParameterValue=${workload_port}" \
    "ParameterKey=S3EndpointId,ParameterValue=${s3_endpoint}" \
    "ParameterKey=CertificateArn,ParameterValue=${cert_arn}" \
    "ParameterKey=RegistryTemplateUrl,ParameterValue=${REGISTRY_TEMPLATE_URL}" \
    "ParameterKey=EksClusterTemplateUrl,ParameterValue=${EKS_CLUSTER_TEMPLATE_URL}" \
    "ParameterKey=EksNodesTemplateUrl,ParameterValue=${EKS_NODES_TEMPLATE_URL}" \
    "ParameterKey=EksAddonsTemplateUrl,ParameterValue=${EKS_ADDONS_TEMPLATE_URL}" \
    "ParameterKey=EksStorageTemplateUrl,ParameterValue=${EKS_STORAGE_TEMPLATE_URL}" \
    "ParameterKey=EksWorkloadIdentityTemplateUrl,ParameterValue=${EKS_WORKLOAD_IDENTITY_TEMPLATE_URL}" \
    "ParameterKey=EksKnowledgeTemplateUrl,ParameterValue=${EKS_KNOWLEDGE_TEMPLATE_URL}" \
    "ParameterKey=KnowledgeQueueArn,ParameterValue=${knowledge_queue_arn}" \
    "ParameterKey=EnvironmentBucketArn,ParameterValue=${environment_bucket_arn}" \
    "ParameterKey=DesignAssetsBucketArn,ParameterValue=${design_assets_bucket_arn}" \
    "ParameterKey=DocumentsKeyArn,ParameterValue=${documents_key_arn}" \
    "ParameterKey=TenantKeyArn,ParameterValue=${tenant_key_arn}" \
    "ParameterKey=SecretsEndpointId,ParameterValue=${secrets_endpoint}" \
    "ParameterKey=SsmEndpointId,ParameterValue=${ssm_endpoint}" \
    "ParameterKey=SolutionNamespace,ParameterValue=${SOLUTION_NAMESPACE}" \
    "ParameterKey=SolutionServiceAccount1,ParameterValue=${SOLUTION_SERVICE_ACCOUNT_1}" \
    "ParameterKey=SolutionServiceAccount2,ParameterValue=${SOLUTION_SERVICE_ACCOUNT_2}" \
    "ParameterKey=SolutionServiceAccount3,ParameterValue=${SOLUTION_SERVICE_ACCOUNT_3}" \
    "ParameterKey=SolutionServiceAccount4,ParameterValue=${SOLUTION_SERVICE_ACCOUNT_4}"

aws cloudformation wait change-set-create-complete \
  --region "$AWS_REGION" \
  --stack-name "$EKS_STACK" \
  --change-set-name "$changeset"

aws cloudformation describe-change-set \
  --region "$AWS_REGION" \
  --stack-name "$EKS_STACK" \
  --change-set-name "$changeset" \
  --query '{Status:Status,Changes:Changes}' --output json

printf 'Review the change set, then press Enter to execute (Ctrl-C to abort).\n'
read -r _

aws cloudformation execute-change-set \
  --region "$AWS_REGION" \
  --stack-name "$EKS_STACK" \
  --change-set-name "$changeset"

if [[ "$change_set_type" == "CREATE" ]]; then
  aws cloudformation wait stack-create-complete --region "$AWS_REGION" --stack-name "$EKS_STACK"
else
  aws cloudformation wait stack-update-complete --region "$AWS_REGION" --stack-name "$EKS_STACK"
fi

aws cloudformation describe-stacks --stack-name "$EKS_STACK" --region "$AWS_REGION" \
  --query 'Stacks[0].Outputs' --output table
