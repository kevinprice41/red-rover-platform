#!/usr/bin/env bash
# tenant-platform/runbooks/08-install-tenant-platform.md — step 3.
set -euo pipefail
export AWS_PAGER=""

: "${AWS_REGION:?}"
: "${RELEASE_BUCKET:?}"
: "${RELEASE_PREFIX:?}"
: "${TEMPLATE_DIR:?}"

for f in crypto.yaml parameters.yaml account-root.yaml network.yaml document-store.yaml account-baseline.yaml tenant-root.yaml edge-waf.yaml; do
  aws s3 cp "${TEMPLATE_DIR}/${f}" "s3://${RELEASE_BUCKET}/${RELEASE_PREFIX}/${f}"
done

base="https://s3.${AWS_REGION}.amazonaws.com/${RELEASE_BUCKET}/${RELEASE_PREFIX}"
printf 'CRYPTO_TEMPLATE_URL=%s/crypto.yaml\n' "$base"
printf 'PARAMETERS_TEMPLATE_URL=%s/parameters.yaml\n' "$base"
printf 'ACCOUNT_ROOT_TEMPLATE_URL=%s/account-root.yaml\n' "$base"
printf 'NETWORK_TEMPLATE_URL=%s/network.yaml\n' "$base"
printf 'DOCUMENT_STORE_TEMPLATE_URL=%s/document-store.yaml\n' "$base"
printf 'ACCOUNT_BASELINE_TEMPLATE_URL=%s/account-baseline.yaml\n' "$base"
printf 'TENANT_ROOT_TEMPLATE_URL=%s/tenant-root.yaml\n' "$base"
printf 'WAF_TEMPLATE_URL=%s/edge-waf.yaml\n' "$base"
