# Edge and identity

Current DNS, certificate, identity, and WAF shape from `edge-root.yaml`.

![Edge request path](../visuals/edge-request.svg)

CloudFormation creates DNS, certificates, identity hooks, and the Web ACL. The load balancer controller creates the ALB from Kubernetes Ingress after Flux is installed.

## DNS

| Zone | When |
| --- | --- |
| Private `internal.<environmentDomain>` | DNS is on |
| Public `<environmentDomain>` | Public DNS is on, required when a network is `public-gateway` |

## Certificates

ACM issues one regional certificate. The primary name is the application hostname. When identity is on, `auth.<environmentDomain>` is a subject alternative name. Private CA is not a template yet.

## Identity

| Mode | What this repository creates |
| --- | --- |
| `none` | No user pool and no broker secret |
| `cognito` | User pool, email sign-in, MFA, public app client |
| `broker` | Auth hostname, certificate name, secrets prefix, upstream provider list |

Operators stay in Identity Center. Workloads stay on Pod Identity. Keycloak is installed later by GitOps.

## WAF

When WAF is on and the network is `public-gateway`, `edge-waf.yaml` creates a regional Web ACL. Phase A `tenant-root` can also create that ACL when `EnableWaf` is true. Both use `red-rover-<clientId>-<environmentId>-edge`.

Shield Advanced association happens after the ALB exists.
