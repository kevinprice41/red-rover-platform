#!/usr/bin/env bash
# control-tower/runbooks/06-customer-environment.md — step 4.
set -euo pipefail
export AWS_PAGER=""
: "${AWS_REGION:?}"
: "${ACCOUNT_NAME:?}"
: "${ACCOUNT_EMAIL:?}"

stack="red-rover-account-$(printf '%s' "$ACCOUNT_NAME" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9-')"

aws servicecatalog describe-provisioned-product \
  --name "$stack" --region "$AWS_REGION" --output json

account_id="$(aws organizations list-accounts \
  --query "Accounts[?Email=='${ACCOUNT_EMAIL}'].Id | [0]" --output text)"
printf 'Account ID: %s\n' "$account_id"
aws organizations describe-account --account-id "$account_id" --output json
aws organizations list-parents --child-id "$account_id" --output json
