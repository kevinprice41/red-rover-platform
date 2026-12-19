# Edge and identity

DNS, certificates, application identity, and WAF install with `edge-root` when the record lists `edge` or `identity`. The full contract is [design-environment.md](../modules/tenant-platform/design-environment.md). The templates are under [modules/tenant-platform/iac](../../modules/tenant-platform/iac/).

![Edge request path](../visuals/edge-request.svg)

## Request path

CloudFormation creates DNS, certificates, identity hooks, and the Web ACL. It does not create the ALB. The load balancer controller creates the ALB from Kubernetes Ingress after Flux is installed. Dual ownership would cause drift.

## DNS

| Zone | When |
| --- | --- |
| Private `internal.<environmentDomain>` | `dns` is on. Associated with every VPC in the environment, including a peered second network. |
| Public `<environmentDomain>` | `dns.public` is true, which is required when any network is `public-gateway`. |

The public zone output `PublicNameServers` is what the parent zone owner delegates. Resolver query logs go to `/red-rover/<clientId>/<environmentId>/dns` and are kept 90 days.

Kubernetes Service DNS stays on `cluster.local`. PrivateLink names stay on the AWS service zones.

Template: [dns.yaml](../../modules/tenant-platform/iac/dns.yaml).

## Certificates

ACM issues one regional certificate. The primary name is the application hostname. When identity is on, `auth.<environmentDomain>` is a subject alternative name on that same certificate. An internal-only network does not request a public certificate.

`certificates.privateCa: true` is the contract for a subordinate AWS Private CA. That CA is not a template yet. Leave `privateCa` false when the environment does not need mutual TLS.

Template: [edge-certificate.yaml](../../modules/tenant-platform/iac/edge-certificate.yaml).

## Identity

![Identity planes](../visuals/identity-planes.svg)

| Mode | What this repository creates |
| --- | --- |
| `none` | No user pool and no broker secret |
| `cognito` | User pool, Essentials tier, email sign-in, required TOTP MFA, authorization-code grant with PKCE, public app client, managed login |
| `broker` | Auth hostname, certificate name, secrets prefix, and the upstream provider list (`auth0`, `entra`, `okta`, `google`) |

Operators stay in Identity Center. Workloads stay on Pod Identity. This module does not create an identity pool, because the browser calls the application APIs with a JWT and does not call AWS APIs directly.

Cognito sign-in is `https://<prefix>.auth.<region>.amazoncognito.com`. The prefix defaults to `rr-<clientId>-<environmentId>`. A custom sign-in name `auth.<environmentDomain>` is created only when the environment Region is `us-east-1`, because Cognito’s custom domain certificate has to live in that Region.

Broker mode writes `/red-rover/<clientId>/<environmentId>/identity/broker`. The broker Deployment stays in the GitOps repository. The template does not install Keycloak.

Template: [identity.yaml](../../modules/tenant-platform/iac/identity.yaml).

## WAF and Shield

When `waf.enabled` is true and the EKS network is `public-gateway`, [edge-waf.yaml](../../modules/tenant-platform/iac/edge-waf.yaml) creates a regional Web ACL: Amazon IP reputation, common rule set, known bad inputs, a rate-based rule, and logging with `authorization` and `cookie` redacted. Shield Standard applies to the ALB automatically. Shield Advanced is an optional association after the ALB exists.

An internal load balancer does not receive the Web ACL.

## Ingress annotations Flux will set

Internet-facing:

- scheme `internet-facing`
- external edge security group
- Web ACL ARN
- certificate ARN
- TLS 1.2+ policy

Internal:

- scheme `internal`
- internal edge security group
- no Web ACL and no public certificate

## Related documents

- [Network](network.md)
- [EKS](eks.md)
- [GitOps handoff](gitops-handoff.md)
- [Runbook 09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md)
