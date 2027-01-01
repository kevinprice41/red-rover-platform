# Install tenant edge + EKS (public ALB ingress path)

Walkthrough **step 9**. Session: customer environment. Previous: [08 Tenant platform](08-install-tenant-platform.md). After this step, record the [Flux handoff](../../../../implementation/handoff.md). Capability: [EKS](../../../../implementation/eks.md).

![Private EKS cluster](../../../../visuals/eks-cluster.svg)

![Edge request path](../../../../visuals/edge-request.svg)

After Phase A ([08-install-tenant-platform](08-install-tenant-platform.md)), install the solutions still missing from the deployment record.

- `edge` or `identity` — install DNS, certificates, identity, and **WAF/Shield** (`edge-root`). A public zone, certificate, and Web ACL are created when exposure is `public-gateway`. `IDENTITY_MODE=none` skips application identity. `cognito` creates a user pool. `broker` records upstream providers. Skip when neither `edge` nor `identity` is listed.
- `eks` — install the private EKS platform (`eks-root`). Skip when `eks` is not listed. EKS requires `network` from step 8. It does not require `edge` unless the workload needs a public ALB.
- `bedrock` — turn on the runtime and control-plane endpoints, then install profiles, the guardrail, and the gateway role (`bedrock.yaml`). Skip when `bedrock` is not listed. Requires `network` and `eks`.

Application HTTPS enters via an internet-facing ALB created later by the AWS Load Balancer Controller from Kubernetes Ingress; the EKS API stays private. Public ingress needs both `edge` and `eks`.

Current cluster shape: [EKS](../../../../implementation/eks.md).

## Before you start

- The account’s `solutions` list includes `edge`, `eks`, `bedrock`, or a combination of those
- Account store stack `red-rover-tenant-account` is `CREATE_COMPLETE` / `UPDATE_COMPLETE`
- Phase A stack `red-rover-tenant-platform` is `CREATE_COMPLETE` / `UPDATE_COMPLETE` when either solution is selected (`network` is a prerequisite)
- Session in the **customer environment**, home Region
- Parent DNS delegation ready for `EnvironmentDomain` (or you can create the public zone and delegate NS later)
- Templates under [../iac](../../../../../modules/tenant-platform/iac)

```bash
export AWS_REGION=us-east-1
export AWS_DEFAULT_REGION="$AWS_REGION"
export TEMPLATE_DIR="$PWD/modules/tenant-platform/iac"
export CLIENT_ID=acme
export ENVIRONMENT_ID=primary
export SOLUTIONS='network,edge,eks,bedrock'
export MODEL_ID_1='anthropic.claude-3-5-sonnet-20241022-v2:0'
export MODEL_ID_2='-'
export MODEL_ID_3='-'
export MODEL_ID_4='-'
export DEPLOYMENT_MODE='on-demand'
export GEOGRAPHIC_BOUNDARY='none'
export GUARDRAIL_STRENGTH='HIGH'
export BEDROCK_FIPS='false'
export BEDROCK_STACK='red-rover-tenant-bedrock'
export ENVIRONMENT_DOMAIN='primary.acme.platform.example'
export APP_HOSTNAME="app.${ENVIRONMENT_DOMAIN}"
export EXPOSURE_MODE=public-edge
export WAF_RATE_LIMIT=2000
export ENABLE_SHIELD_ADVANCED=false
export IDENTITY_MODE=none
export AUTH_HOSTNAME="auth.${ENVIRONMENT_DOMAIN}"
export UPSTREAM_PROVIDERS=entra
export COGNITO_DOMAIN_PREFIX="rr-${CLIENT_ID}-${ENVIRONMENT_ID}"
export IDENTITY_SIGN_UP=admin
export KUBERNETES_VERSION=1.37
export SOLUTION_NAMESPACE=foundations
export SOLUTION_SERVICE_ACCOUNT_1=
export SOLUTION_SERVICE_ACCOUNT_2=
export SOLUTION_SERVICE_ACCOUNT_3=
export SOLUTION_SERVICE_ACCOUNT_4=
export RELEASE_BUCKET='your-red-rover-release-bucket'
export RELEASE_PREFIX='tenant-platform/0.2.0'
export TENANT_PLATFORM_STACK=red-rover-tenant-platform
export EDGE_STACK=red-rover-tenant-edge
export EKS_STACK=red-rover-tenant-eks
```

```bash
bash .docs/setup/09-install-tenant-eks/00-check-prerequisites.sh
```

## 1. Ensure public-edge on the VPC

Run this section when `solutions` includes `edge`. If Phase A was installed with `EXPOSURE_MODE=private`, update the tenant-platform stack to `public-edge` (IGW + public-edge default route) and wait for `UPDATE_COMPLETE`. Network also carries EKS/ECR PrivateLink endpoints and ELB subnet tags.

```bash
bash .docs/setup/09-install-tenant-eks/01-ensure-public-edge.sh
```

## 2. Publish edge + EKS templates

```bash
bash .docs/setup/09-install-tenant-eks/02-publish-release.sh
# exports DNS_TEMPLATE_URL, EDGE_CERTIFICATE_TEMPLATE_URL, EDGE_WAF_TEMPLATE_URL, EDGE_ROOT_TEMPLATE_URL, IDENTITY_TEMPLATE_URL,
# REGISTRY_TEMPLATE_URL, EKS_*_TEMPLATE_URL, EKS_ROOT_TEMPLATE_URL, BEDROCK_TEMPLATE_URL,
# ACCOUNT_BASELINE_TEMPLATE_URL
```

Grant the execution role `s3:GetObject` on the release prefix if not already.

## 3. Install edge-root (DNS, certificates, identity, WAF)

Skip this section when `solutions` includes neither `edge` nor `identity`.

`IDENTITY_MODE=cognito` creates the user pool during this step. Set `COGNITO_DOMAIN_PREFIX` to a globally unique prefix of 63 characters or fewer. `IDENTITY_MODE=broker` requires `UPSTREAM_PROVIDERS` (`auth0`, `entra`, `okta`, `google`). `IDENTITY_MODE=none` leaves application identity off. A custom Cognito domain at `auth.<EnvironmentDomain>` is created only in `us-east-1`.

```bash
export EXECUTION_ROLE_ARN="$(aws cloudformation describe-stacks \
  --stack-name red-rover-tenant-platform-execution \
  --query "Stacks[0].Outputs[?OutputKey=='ExecutionRoleArn'].OutputValue" \
  --output text)"

bash .docs/setup/09-install-tenant-eks/03-install-edge-root.sh
```

Record `PrivateHostedZoneId`, `PublicHostedZoneId`, `PublicNameServers`, `CertificateArn`, `AppHostname`, `WebACLArn`, `WafLogGroupName`, `IdentityMode`, and when Cognito is on `UserPoolId`, `IssuerUrl`, and `HostedUiUrl`. Delegate `PublicNameServers` at the parent zone if this is a new child zone. The certificate stays pending until that delegation exists.

**Shield:** Standard protection applies automatically once the ALB exists. If `ENABLE_SHIELD_ADVANCED=true`, subscribe the account to Shield Advanced (billing) and after Ingress creates the ALB, protect the ALB ARN and the public hosted zone (see stack output `ShieldAdvancedNextStep`).

## 4. Install eks-root

Skip this section when `solutions` does not include `eks`.

```bash
python3 modules/tenant-platform/scripts/check-namespace-identity.py
bash .docs/setup/09-install-tenant-eks/04-install-eks-root.sh
```

Creates ECR, private cluster, system/workload/admin node groups, managed add-ons (incl. Pod Identity agent, EBS CSI, Mountpoint CSI), LBC/Velero IAM + Pod Identity associations, mount + backup buckets, knowledge Pod Identity for `projector`, `semantic-runtime`, and `semantic-gateway` in namespace `foundations`, and the solution Pod Identity role when `SOLUTION_SERVICE_ACCOUNT_1` (through `_4`) is set. Leave those variables empty to install no solution role. `SOLUTION_NAMESPACE` must stay `foundations`. GitOps creates `foundations` before those pods start. Client application namespaces receive no direct AWS identity from this stack. A named foundations account must exist in `SOLUTION_NAMESPACE` before its pods start. The pod uses that service account and the AWS SDK default credential chain. It can use `workloads/<service-account>/` on the environment and design-assets buckets, and secrets and parameters under `/red-rover/<clientId>/<environmentId>/workloads/<service-account>/`.

The current templates do not create a GitHub OIDC provider, `RedRoverGitHubImage-<client>-<environment>`, the GitOps access entry, or the deploy-key secrets. See [EKS](../../../../implementation/eks.md) and [the GitOps handoff](../../../../implementation/handoff.md). An environment that lists `eks` needs the VPC on `public-edge` with NAT so Flux can read GitHub.

## 5. Bedrock endpoints, profiles, and guardrail

Skip this section when `solutions` does not include `bedrock`. `eks-root` must already be installed. `DEPLOYMENT_MODE=on-demand` keeps inference in this Region. `cross-region` requires `GEOGRAPHIC_BOUNDARY` of `us`, `eu`, `apac`, `uk`, or `global`. Up to four model ids. Unused slots stay `-`.

```bash
bash .docs/setup/09-install-tenant-eks/06-enable-bedrock-endpoints.sh
bash .docs/setup/09-install-tenant-eks/07-install-bedrock.sh
bash .docs/setup/09-install-tenant-eks/08-enable-invocation-logging.sh
```

The first update adds the runtime and control-plane interface endpoints on the existing endpoint subnets. The second creates the gateway role (`foundations` / `model-gateway`), one application inference profile per model id, and the guardrail. The third turns on account-level invocation logging with prompt and completion bodies off. The caller needs `bedrock:PutModelInvocationLoggingConfiguration` and `iam:PassRole` on the logging role.

Record `BedrockGatewayRoleArn`, `BedrockRuntimeEndpointId`, `BedrockControlEndpointId`, `Model1InferenceProfileArn`, `GuardrailArn`, `GuardrailVersion`. The Flux gateway invokes the profile ARN and sends the guardrail ARN plus the published version on every call.

## 6. Verify

```bash
bash .docs/setup/09-install-tenant-eks/05-verify-tenant-eks.sh
```

The script checks only the names in `SOLUTIONS`. EKS: private API, node groups Active, LBC role and association, knowledge and gateway associations in `foundations`, no Pod Identity association in `$CLIENT_ID`, a Pod Identity association for each named solution service account, mount and backup buckets. Edge: public-edge exposure, ACM, Web ACL, WAF logging, and public-edge subnet tags. Bedrock: both endpoints available with private DNS, the gateway Pod Identity association, an `ACTIVE` profile, a published guardrail version, and invocation logging with data delivery off.

## Public Ingress contract (after LBC install)

Install AWS Load Balancer Controller (Flux later) with service account `kube-system/aws-load-balancer-controller` (Pod Identity already associated). Example Ingress annotations:

```yaml
alb.ingress.kubernetes.io/scheme: internet-facing
alb.ingress.kubernetes.io/target-type: ip
alb.ingress.kubernetes.io/certificate-arn: <CertificateArn from edge-root>
alb.ingress.kubernetes.io/wafv2-acl-arn: <WebACLArn from edge-root>
alb.ingress.kubernetes.io/ssl-policy: ELBSecurityPolicy-TLS13-1-2-2021-06
alb.ingress.kubernetes.io/listen-ports: '[{"HTTPS":443}]'
alb.ingress.kubernetes.io/ssl-redirect: '443'
```

Host: `AppHostname`. After the ALB appears, create a Route 53 alias in the public zone to the ALB DNS name. Confirm the ALB shows the Web ACL association in the EC2/ELB console (or `get-web-acl-for-resource`).

## Acceptance record

```text
Account ID:
ClientId:
EnvironmentId:
Solutions:
ExposureMode: public-edge
EnvironmentDomain:
AppHostname:
Edge stack: red-rover-tenant-edge
PublicHostedZoneId:
PublicNameServers:
CertificateArn:
IdentityMode:
UserPoolId:
IssuerUrl:
HostedUiUrl:
WebACLArn:
WafLogGroupName:
Shield Standard: automatic on ALB
Shield Advanced enabled: false / true
EKS stack: red-rover-tenant-eks
ClusterName:
ClusterEndpoint: (private)
PlatformRepositoryUri:
AppRepositoryUri:
MountBucketName:
BackupBucketName:
LoadBalancerControllerRoleArn:
GitHub OIDC provider ARN:
Image publisher role ARN:
System / workload / admin node groups Active: yes / yes / yes
Public-edge subnet tags kubernetes.io/role/elb=1: yes
Bedrock stack: red-rover-tenant-bedrock
DeploymentMode: on-demand
BedrockRuntimeEndpointId:
BedrockControlEndpointId:
BedrockGatewayRoleArn:
Model1InferenceProfileArn:
GuardrailArn:
GuardrailVersion:
Invocation log data delivery: off
```
