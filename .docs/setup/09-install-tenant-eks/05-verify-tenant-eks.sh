#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — step 5.
# Checks only the solutions named in SOLUTIONS (comma-separated).
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${CLIENT_ID:?}"
: "${ENVIRONMENT_ID:?}"
: "${SOLUTIONS:?Set SOLUTIONS to the account list, for example network,edge,eks}"
: "${TENANT_PLATFORM_STACK:=red-rover-tenant-platform}"
: "${EDGE_STACK:=red-rover-tenant-edge}"
: "${EKS_STACK:=red-rover-tenant-eks}"
: "${BEDROCK_STACK:=red-rover-tenant-bedrock}"

contains() {
  [[ ",${SOLUTIONS}," == *",$1,"* ]]
}

out() {
  local stack="$1" key="$2"
  aws cloudformation describe-stacks \
    --stack-name "$stack" \
    --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='${key}'].OutputValue" \
    --output text
}

if ! contains edge && ! contains eks && ! contains bedrock; then
  printf 'Nothing to verify: solutions has neither edge, eks, nor bedrock (%s)\n' "$SOLUTIONS"
  exit 0
fi

if ! contains network; then
  printf 'FAIL: edge, eks, and bedrock require network on the solution list\n' >&2
  exit 1
fi

if contains bedrock && ! contains eks; then
  printf 'FAIL: bedrock requires eks on the solution list\n' >&2
  exit 1
fi

exposure="$(out "$TENANT_PLATFORM_STACK" ExposureMode)"
printf 'ExposureMode: %s\n' "$exposure"

if contains eks; then
  cluster="$(out "$EKS_STACK" ClusterName)"
  endpoint="$(out "$EKS_STACK" ClusterEndpoint)"
  lbc_role="$(out "$EKS_STACK" LoadBalancerControllerRoleArn)"
  mount_bucket="$(out "$EKS_STACK" MountBucketName)"
  backup_bucket="$(out "$EKS_STACK" BackupBucketName)"
  printf 'Cluster: %s\nEndpoint: %s\n' "$cluster" "$endpoint"
  printf 'LBC role: %s\nMount: %s\nBackup: %s\n' "$lbc_role" "$mount_bucket" "$backup_bucket"

  ep_access="$(aws eks describe-cluster --name "$cluster" --region "$AWS_REGION" \
    --query 'cluster.resourcesVpcConfig.{public:endpointPublicAccess,private:endpointPrivateAccess}' \
    --output json)"
  printf 'API access: %s\n' "$ep_access"
  public_api="$(aws eks describe-cluster --name "$cluster" --region "$AWS_REGION" \
    --query 'cluster.resourcesVpcConfig.endpointPublicAccess' --output text)"
  if [[ "$public_api" != "False" && "$public_api" != "false" ]]; then
    printf 'FAIL: EKS endpointPublicAccess must be false\n' >&2
    exit 1
  fi

  for ng in system workload admin; do
    status="$(aws eks describe-nodegroup --cluster-name "$cluster" --nodegroup-name "$ng" \
      --region "$AWS_REGION" --query 'nodegroup.status' --output text)"
    printf 'Node group %s: %s\n' "$ng" "$status"
    if [[ "$status" != "ACTIVE" ]]; then
      printf 'FAIL: node group %s not ACTIVE\n' "$ng" >&2
      exit 1
    fi
  done

  assoc="$(aws eks list-pod-identity-associations --cluster-name "$cluster" --region "$AWS_REGION" \
    --query "associations[?serviceAccount=='aws-load-balancer-controller'].associationId" \
    --output text)"
  if [[ -z "$assoc" || "$assoc" == "None" ]]; then
    printf 'FAIL: missing Pod Identity association for aws-load-balancer-controller\n' >&2
    exit 1
  fi
  printf 'LBC Pod Identity association: %s\n' "$assoc"

  for sa in projector semantic-runtime semantic-gateway; do
    knowledge_assoc="$(aws eks list-pod-identity-associations --cluster-name "$cluster" --region "$AWS_REGION" \
      --query "associations[?serviceAccount=='${sa}' && namespace=='foundations'].associationId" \
      --output text)"
    if [[ -z "$knowledge_assoc" || "$knowledge_assoc" == "None" ]]; then
      printf 'FAIL: missing Pod Identity association for foundations/%s\n' "$sa" >&2
      exit 1
    fi
    printf 'Knowledge Pod Identity association foundations/%s: %s\n' "$sa" "$knowledge_assoc"
  done

  client_assoc="$(aws eks list-pod-identity-associations --cluster-name "$cluster" --region "$AWS_REGION" \
    --namespace "$CLIENT_ID" \
    --query 'associations[].associationId' --output text)"
  if [[ -n "$client_assoc" && "$client_assoc" != "None" ]]; then
    printf 'FAIL: client namespace %s has a Pod Identity association\n' "$CLIENT_ID" >&2
    exit 1
  fi
  printf 'Client namespace %s has no Pod Identity association.\n' "$CLIENT_ID"

  solution_ns="$(out "$EKS_STACK" SolutionNamespace)"
  for index in 1 2 3 4; do
    sa="$(out "$EKS_STACK" "SolutionServiceAccount${index}")"
    if [[ -z "$sa" || "$sa" == "None" ]]; then
      continue
    fi
    solution_assoc="$(aws eks list-pod-identity-associations --cluster-name "$cluster" --region "$AWS_REGION" \
      --namespace "$solution_ns" --service-account "$sa" \
      --query 'associations[0].associationId' --output text)"
    if [[ -z "$solution_assoc" || "$solution_assoc" == "None" ]]; then
      printf 'FAIL: missing Pod Identity association for %s/%s\n' "$solution_ns" "$sa" >&2
      exit 1
    fi
    printf 'Solution Pod Identity association %s/%s: %s\n' "$solution_ns" "$sa" "$solution_assoc"
  done

  aws s3api head-bucket --bucket "$mount_bucket" >/dev/null
  aws s3api head-bucket --bucket "$backup_bucket" >/dev/null
  printf 'Mount and backup buckets reachable.\n'
fi

if contains edge; then
  if [[ "$exposure" == "private" ]]; then
    private_zone="$(out "$EDGE_STACK" PrivateHostedZoneId)"
    web_acl_arn="$(out "$EDGE_STACK" WebACLArn)"
    if [[ -z "$private_zone" || "$private_zone" == "None" ]]; then
      printf 'FAIL: private hosted zone missing for internal-only edge\n' >&2
      exit 1
    fi
    if [[ -n "$web_acl_arn" && "$web_acl_arn" != "None" ]]; then
      printf 'FAIL: internal-only edge created a public Web ACL\n' >&2
      exit 1
    fi
    printf 'Internal edge: private zone %s, no public Web ACL\n' "$private_zone"
  elif [[ "$exposure" != "public-edge" && "$exposure" != "public-gateway" ]]; then
    printf 'FAIL: ExposureMode is %s\n' "$exposure" >&2
    exit 1
  else

  cert_arn="$(out "$EDGE_STACK" CertificateArn)"
  app_host="$(out "$EDGE_STACK" AppHostname)"
  web_acl_arn="$(out "$EDGE_STACK" WebACLArn)"
  waf_log_group="$(out "$EDGE_STACK" WafLogGroupName)"
  public_subnets="$(out "$TENANT_PLATFORM_STACK" PublicEdgeSubnetIds)"
  printf 'AppHostname: %s\nCertificateArn: %s\n' "$app_host" "$cert_arn"
  printf 'WebACLArn: %s\nWafLogGroup: %s\n' "$web_acl_arn" "$waf_log_group"

  cert_status="$(aws acm describe-certificate --certificate-arn "$cert_arn" --region "$AWS_REGION" \
    --query 'Certificate.Status' --output text)"
  printf 'ACM status: %s\n' "$cert_status"
  if [[ "$cert_status" != "ISSUED" ]]; then
    printf 'WARN: certificate not ISSUED yet (DNS validation / NS delegation may be pending)\n' >&2
  fi

  if [[ -z "$web_acl_arn" || "$web_acl_arn" == "None" ]]; then
    printf 'FAIL: WebACLArn missing from edge stack\n' >&2
    exit 1
  fi
  waf_id="$(aws wafv2 list-web-acls --scope REGIONAL --region "$AWS_REGION" \
    --query "WebACLs[?ARN=='${web_acl_arn}'].Id | [0]" --output text)"
  if [[ -z "$waf_id" || "$waf_id" == "None" ]]; then
    printf 'FAIL: Web ACL not found in Region\n' >&2
    exit 1
  fi
  printf 'WAF Web ACL present: %s\n' "$waf_id"

  aws logs describe-log-groups --region "$AWS_REGION" \
    --log-group-name-prefix "$waf_log_group" \
    --query "logGroups[?logGroupName=='${waf_log_group}'].logGroupName" \
    --output text | grep -qx "$waf_log_group"
  printf 'WAF log group present: %s\n' "$waf_log_group"
  printf 'Shield Standard: automatic for internet-facing ALB once Ingress creates it.\n'

  IFS=',' read -r -a subnet_ids <<< "$public_subnets"
  elb_tag_key='kubernetes.io/role/elb'
  for sid in "${subnet_ids[@]}"; do
    tag="$(aws ec2 describe-tags --region "$AWS_REGION" \
      --filters "Name=resource-id,Values=${sid}" "Name=key,Values=${elb_tag_key}" \
      --query 'Tags[0].Value' --output text)"
    printf 'Subnet %s %s=%s\n' "$sid" "$elb_tag_key" "$tag"
    if [[ "$tag" != "1" ]]; then
      printf 'FAIL: public-edge subnet missing %s=1\n' "$elb_tag_key" >&2
      exit 1
    fi
  done
  fi
  identity_mode="$(out "$EDGE_STACK" IdentityMode)"
  printf 'IdentityMode: %s\n' "$identity_mode"
  if [[ "$identity_mode" == "cognito" ]]; then
    pool_id="$(out "$EDGE_STACK" UserPoolId)"
    client_id="$(out "$EDGE_STACK" UserPoolClientId)"
    if [[ -z "$pool_id" || "$pool_id" == "None" || -z "$client_id" || "$client_id" == "None" ]]; then
      printf 'FAIL: Cognito user pool outputs missing\n' >&2
      exit 1
    fi
    aws cognito-idp describe-user-pool --user-pool-id "$pool_id" --region "$AWS_REGION" \
      --query 'UserPool.[Id,Name]' --output text
    printf 'Cognito issuer: %s\n' "$(out "$EDGE_STACK" IssuerUrl)"
    printf 'Cognito hosted UI: %s\n' "$(out "$EDGE_STACK" HostedUiUrl)"
  elif [[ "$identity_mode" == "broker" ]]; then
    providers="$(out "$EDGE_STACK" UpstreamProviders)"
    if [[ -z "$providers" || "$providers" == "None" ]]; then
      printf 'FAIL: broker identity has no upstream providers\n' >&2
      exit 1
    fi
    printf 'Broker providers: %s\n' "$providers"
    printf 'Auth hostname: %s\n' "$(out "$EDGE_STACK" AuthHostname)"
  fi
fi

if contains bedrock; then
  runtime_vpce="$(out "$TENANT_PLATFORM_STACK" BedrockRuntimeEndpointId)"
  control_vpce="$(out "$TENANT_PLATFORM_STACK" BedrockControlEndpointId)"
  if [[ -z "$runtime_vpce" || "$runtime_vpce" == "None" || -z "$control_vpce" || "$control_vpce" == "None" ]]; then
    printf 'FAIL: Bedrock endpoint outputs missing from %s\n' "$TENANT_PLATFORM_STACK" >&2
    exit 1
  fi
  for vpce in "$runtime_vpce" "$control_vpce"; do
    read -r state private_dns service <<<"$(aws ec2 describe-vpc-endpoints --region "$AWS_REGION" \
      --vpc-endpoint-ids "$vpce" \
      --query 'VpcEndpoints[0].[State,PrivateDnsEnabled,ServiceName]' --output text)"
    printf 'Endpoint %s state=%s privateDns=%s service=%s\n' "$vpce" "$state" "$private_dns" "$service"
    if [[ "$state" != "available" ]]; then
      printf 'FAIL: endpoint %s is %s\n' "$vpce" "$state" >&2
      exit 1
    fi
    if [[ "$private_dns" != "True" && "$private_dns" != "true" ]]; then
      printf 'FAIL: endpoint %s does not have private DNS\n' "$vpce" >&2
      exit 1
    fi
  done

  role_arn="$(out "$BEDROCK_STACK" BedrockGatewayRoleArn)"
  guardrail_id="$(out "$BEDROCK_STACK" GuardrailId)"
  guardrail_version="$(out "$BEDROCK_STACK" GuardrailVersion)"
  profile_arn="$(out "$BEDROCK_STACK" Model1InferenceProfileArn)"
  log_group="$(out "$BEDROCK_STACK" InvocationLogGroupName)"
  printf 'Gateway role: %s\nGuardrail: %s version %s\nProfile: %s\n' \
    "$role_arn" "$guardrail_id" "$guardrail_version" "$profile_arn"

  cluster="$(out "$EKS_STACK" ClusterName)"
  assoc="$(aws eks list-pod-identity-associations --cluster-name "$cluster" --region "$AWS_REGION" \
    --query "associations[?serviceAccount=='model-gateway' && namespace=='foundations'].associationId" \
    --output text)"
  if [[ -z "$assoc" || "$assoc" == "None" ]]; then
    printf 'FAIL: missing Pod Identity association for foundations/model-gateway\n' >&2
    exit 1
  fi
  printf 'Gateway Pod Identity association: %s\n' "$assoc"

  profile_status="$(aws bedrock get-inference-profile --region "$AWS_REGION" \
    --inference-profile-identifier "$profile_arn" --query 'status' --output text)"
  printf 'Inference profile status: %s\n' "$profile_status"
  if [[ "$profile_status" != "ACTIVE" ]]; then
    printf 'FAIL: inference profile %s is %s\n' "$profile_arn" "$profile_status" >&2
    exit 1
  fi

  text="$(aws bedrock get-model-invocation-logging-configuration --region "$AWS_REGION" \
    --query 'loggingConfig.textDataDeliveryEnabled' --output text)"
  image="$(aws bedrock get-model-invocation-logging-configuration --region "$AWS_REGION" \
    --query 'loggingConfig.imageDataDeliveryEnabled' --output text)"
  embedding="$(aws bedrock get-model-invocation-logging-configuration --region "$AWS_REGION" \
    --query 'loggingConfig.embeddingDataDeliveryEnabled' --output text)"
  logged_group="$(aws bedrock get-model-invocation-logging-configuration --region "$AWS_REGION" \
    --query 'loggingConfig.cloudWatchConfig.logGroupName' --output text)"
  printf 'Invocation log group: %s (stack %s)\n' "$logged_group" "$log_group"
  printf 'Data delivery text=%s image=%s embedding=%s\n' "$text" "$image" "$embedding"
  if [[ "$logged_group" != "$log_group" ]]; then
    printf 'FAIL: invocation logging is not pointed at the stack log group\n' >&2
    exit 1
  fi
  for flag in "$text" "$image" "$embedding"; do
    if [[ "$flag" != "False" && "$flag" != "false" ]]; then
      printf 'FAIL: invocation data delivery must stay off (got %s)\n' "$flag" >&2
      exit 1
    fi
  done
  if [[ -z "$guardrail_version" || "$guardrail_version" == "None" || "$guardrail_version" == "DRAFT" ]]; then
    printf 'FAIL: guardrail has no published version\n' >&2
    exit 1
  fi
fi

printf '\nVerification passed for: %s\n' "$SOLUTIONS"
if contains edge && contains eks && [[ "$exposure" != "private" ]]; then
  printf 'Next: install AWS Load Balancer Controller + Ingress\n'
  printf '(include wafv2-acl-arn=%s, security-groups=%s, and the TLS policy),\n' \
    "$web_acl_arn" "$(out "$TENANT_PLATFORM_STACK" EdgeGroupId)"
  printf 'confirm ALB is internet-facing in public-edge subnets with Web ACL attached,\n'
  printf 'then alias %s to the ALB.\n' "$app_host"
fi
