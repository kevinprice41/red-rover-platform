# Install tenant platform (Phase A)

Walkthrough **step 8**. Session: customer environment. Previous: [07 Foundation proof](../../deployment-foundation/runbooks/07-foundation-proof.md). Next: [09 Edge and EKS](09-install-tenant-eks.md). The administration console covers Phase A after the catalog role exists. Capability: [tenant environment](../../../design/tenant-environment.md).

![Nested stacks](../../../visuals/nested-stacks.svg)

![Standard VPC layout](../../../visuals/vpc-standard.svg)

Install the account configuration store in every customer environment, then deploy `tenant-root` when the deployment record lists `network` or `storage`. The store is Secrets Manager and Parameter Store in that account. It is not a solution flag. Skip the network half of this runbook when `network` is absent.

This is not another Control Tower landing zone. The org landing zone and the Customers OU already exist.

The account store delivers the tenant CMK, the secrets prefix `/red-rover/<clientId>/<environmentId>/`, the matching Parameter Store prefix, and the read and admin roles. Phase A then delivers the VPC (reserved public-edge subnets, EKS/ECR PrivateLink endpoints, and ELB subnet tags), the edge security groups, Secrets Manager endpoint, SSM endpoint, S3 gateway, and foundation-docs + product-documents buckets. `EXPOSURE_MODE=private` is internal only. `EXPOSURE_MODE=public-gateway` is the external network. DNS, ACM, WAF, and EKS are [step 9](09-install-tenant-eks.md), and only when the record lists `edge` or `eks`.

Optional network features are environment variables on the install script. Leave them unset and the path stays off. Set `SECOND_VPC_CIDR` to add an internal or external network peered to the first. Set `CUSTOMER_GATEWAY_IP` for Site-to-Site VPN on the first network, or `SECOND_CUSTOMER_GATEWAY_IP` for the second. Set `DIRECT_CONNECT_GATEWAY_ID` to associate an existing Direct Connect gateway. `VPN_ROUTING=static` also needs `VPN_DESTINATION_CIDR`. `ENABLE_HYBRID_DNS=true` needs `HYBRID_CLIENT_CIDR` and a VPN or Direct Connect on that same network. `ENABLE_NAT=true` adds one NAT gateway per edge subnet and a default route on each application route table. It requires `public-gateway` on that network. The data tier stays without a default route. `SECOND_ENABLE_NAT` is the same switch for the second network. The second network uses the `SECOND_` names. On an update, an unset variable keeps the value already on the stack.

Automation contract: [../automation.md](../automation.md). Store contract: [../design-environment.md](../design-environment.md#account-configuration-store).

## Before you start

Finish [Register the Customers OU and vend a customer environment](../../control-tower/runbooks/06-customer-environment.md) (and preferably [foundation proof](../../deployment-foundation/runbooks/07-foundation-proof.md)). You need:

- Session in the **customer environment**
- Home Region
- `CLIENT_ID` and `ENVIRONMENT_ID` from the deployment record
- Templates under [../iac](../../../../modules/tenant-platform/iac)
- An S3 bucket the publisher can write (release artifacts)
- When `network` is listed: two AZs in that Region, and a flow-log destination bucket ARN the tenant account may use

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/tenant-platform/iac"
export CLIENT_ID=acme
export ENVIRONMENT_ID=primary
export RELEASE_BUCKET='your-red-rover-release-bucket'
export RELEASE_PREFIX='tenant-platform/0.1.0'
```

Confirm the account:

```bash
export TENANT_ACCOUNT_ID='123456789012'   # customer environment from step 6
bash modules/tenant-platform/scripts/08-install-tenant-platform/00-check-tenant-account.sh
```

## 1. Deploy the execution role

Step 6 may already have created this stack. Re-running the script is a no-op when it has.

```bash
bash modules/tenant-platform/scripts/08-install-tenant-platform/02-deploy-execution-role.sh
export EXECUTION_ROLE_ARN="$(aws cloudformation describe-stacks \
  --stack-name red-rover-tenant-platform-execution \
  --query "Stacks[0].Outputs[?OutputKey=='ExecutionRoleArn'].OutputValue" \
  --output text)"
```

## 2. Publish nested templates

```bash
bash modules/tenant-platform/scripts/08-install-tenant-platform/03-publish-release.sh
# exports CRYPTO_TEMPLATE_URL, PARAMETERS_TEMPLATE_URL, ACCOUNT_ROOT_TEMPLATE_URL,
# NETWORK_TEMPLATE_URL, DOCUMENT_STORE_TEMPLATE_URL, TENANT_ROOT_TEMPLATE_URL
```

Grant the tenant account (or execution role) `s3:GetObject` on the release prefix before installing.

## 3. Install account-root

This step runs for every customer environment, including an account whose solution list is empty.

```bash
bash modules/tenant-platform/scripts/08-install-tenant-platform/04-install-account-root.sh
```

Review the change set, then confirm. Record `TenantKeyArn`, `SecretsPrefix`, and `ParametersPrefix`.

## 4. Verify the account store

```bash
bash modules/tenant-platform/scripts/08-install-tenant-platform/05-verify-account-store.sh
```

Checks: bootstrap secret readable after assuming the secrets read role; bootstrap parameter readable after assuming the parameters read role.

If the record lists neither `network` nor `storage`, stop here.

## 5. Resolve the S3 prefix list and flow-log bucket

Skip this section and the two that follow when `network` is absent. Confirm `red-rover:solutions` includes `network` before continuing.

```bash
export VPC_CIDR=10.64.0.0/16
export ZONE_A=us-east-1a
export ZONE_B=us-east-1b
export EXPOSURE_MODE=private
bash modules/tenant-platform/scripts/08-install-tenant-platform/01-prepare-network-inputs.sh
```

Export the printed `S3_PREFIX_LIST_ID` and `FLOW_LOG_BUCKET_ARN` (the script can create a retained flow-log bucket in this account when `FLOW_LOG_BUCKET_ARN` is unset).

## 6. Install tenant-root

```bash
bash modules/tenant-platform/scripts/08-install-tenant-platform/04-install-tenant-root.sh
```

The script reads `TenantKeyArn` and `SecretsPrefix` from `red-rover-tenant-account`. Review the change set, then confirm. Record all stack outputs.

## 7. Verify Phase A

```bash
bash modules/tenant-platform/scripts/08-install-tenant-platform/05-verify-tenant-platform.sh
```

Checks: VPC exists with eight subnets; Secrets Manager and SSM endpoints available; bootstrap secret readable after assuming the read role.

## Acceptance record

```text
Account ID:
ClientId:
EnvironmentId:
Account stack: red-rover-tenant-account
TenantKeyArn:
SecretsPrefix:
ParametersPrefix:
Solutions: network, document-store
ExposureMode: private
Stack: red-rover-tenant-platform
VpcId:
WorkloadSubnetIds:
PublicEdgeSubnetIds:
SecretsEndpointId:
SsmEndpointId:
FoundationDocsBucketName:
ProductDocumentsBucketName:
KnowledgeQueueUrl:
KnowledgeQueueArn:
FoundationDocsPublisherRoleArn:
ProductDocumentServiceRoleArn:
Release prefix:
```

Copy these into the tenant inventory (see [automation.md](../automation.md)). Phase B will consume `VpcId`, public-edge subnets, `TenantKeyArn`, and `EnvironmentDomain` for Route 53 / ACM / ALB.
