#!/usr/bin/env bash
# control-tower/runbooks/06-customer-environment.md — step 5.
set -euo pipefail
export AWS_PAGER=""

: "${ACCOUNT_ID:?}"
: "${CLIENT_ID:?}"
: "${ENVIRONMENT_ID:?}"
: "${SOLUTIONS?Set SOLUTIONS to a comma-separated list, or empty}"

aws organizations tag-resource \
  --resource-id "$ACCOUNT_ID" \
  --tags \
    "Key=red-rover:clientId,Value=${CLIENT_ID}" \
    "Key=red-rover:environmentId,Value=${ENVIRONMENT_ID}" \
    "Key=red-rover:solutions,Value=${SOLUTIONS}"

aws organizations list-tags-for-resource --resource-id "$ACCOUNT_ID" --output table
