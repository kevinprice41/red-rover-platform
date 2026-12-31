#!/usr/bin/env bash
# tenant-platform/runbooks/09-install-tenant-eks.md — step 2.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${RELEASE_BUCKET:?}"
: "${RELEASE_PREFIX:?}"
: "${TEMPLATE_DIR:?}"

files=(
  network.yaml
  crypto.yaml
  parameters.yaml
  account-root.yaml
  document-store.yaml
  tenant-root.yaml
  dns.yaml
  edge-certificate.yaml
  edge-waf.yaml
  edge-root.yaml
  identity.yaml
  registry.yaml
  eks-cluster.yaml
  eks-nodes.yaml
  eks-addons-aws.yaml
  eks-storage.yaml
  eks-workload-identity.yaml
  eks-knowledge.yaml
  eks-root.yaml
  account-baseline.yaml
  bedrock.yaml
)

for f in "${files[@]}"; do
  aws s3 cp "${TEMPLATE_DIR}/${f}" "s3://${RELEASE_BUCKET}/${RELEASE_PREFIX}/${f}"
done

base="https://s3.${AWS_REGION}.amazonaws.com/${RELEASE_BUCKET}/${RELEASE_PREFIX}"
printf 'NETWORK_TEMPLATE_URL=%s/network.yaml\n' "$base"
printf 'CRYPTO_TEMPLATE_URL=%s/crypto.yaml\n' "$base"
printf 'PARAMETERS_TEMPLATE_URL=%s/parameters.yaml\n' "$base"
printf 'ACCOUNT_ROOT_TEMPLATE_URL=%s/account-root.yaml\n' "$base"
printf 'DOCUMENT_STORE_TEMPLATE_URL=%s/document-store.yaml\n' "$base"
printf 'TENANT_ROOT_TEMPLATE_URL=%s/tenant-root.yaml\n' "$base"
printf 'DNS_TEMPLATE_URL=%s/dns.yaml\n' "$base"
printf 'EDGE_CERTIFICATE_TEMPLATE_URL=%s/edge-certificate.yaml\n' "$base"
printf 'EDGE_WAF_TEMPLATE_URL=%s/edge-waf.yaml\n' "$base"
printf 'EDGE_ROOT_TEMPLATE_URL=%s/edge-root.yaml\n' "$base"
printf 'IDENTITY_TEMPLATE_URL=%s/identity.yaml\n' "$base"
printf 'REGISTRY_TEMPLATE_URL=%s/registry.yaml\n' "$base"
printf 'EKS_CLUSTER_TEMPLATE_URL=%s/eks-cluster.yaml\n' "$base"
printf 'EKS_NODES_TEMPLATE_URL=%s/eks-nodes.yaml\n' "$base"
printf 'EKS_ADDONS_TEMPLATE_URL=%s/eks-addons-aws.yaml\n' "$base"
printf 'EKS_STORAGE_TEMPLATE_URL=%s/eks-storage.yaml\n' "$base"
printf 'EKS_WORKLOAD_IDENTITY_TEMPLATE_URL=%s/eks-workload-identity.yaml\n' "$base"
printf 'EKS_KNOWLEDGE_TEMPLATE_URL=%s/eks-knowledge.yaml\n' "$base"
printf 'EKS_ROOT_TEMPLATE_URL=%s/eks-root.yaml\n' "$base"
printf 'ACCOUNT_BASELINE_TEMPLATE_URL=%s/account-baseline.yaml\n' "$base"
printf 'BEDROCK_TEMPLATE_URL=%s/bedrock.yaml\n' "$base"
