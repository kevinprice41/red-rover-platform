# Visuals

These drawings are the shared pictures for the platform documentation. Capability pages and module contracts link here so the same layout is not redrawn in five places.

| Drawing | Shows |
| --- | --- |
| [organization.svg](organization.svg) | Management account, Security OU, Customers OU, customer-owned account |
| [layers.svg](layers.svg) | Organization, account store, Phase A, Phase B, Flux handoff |
| [nested-stacks.svg](nested-stacks.svg) | CloudFormation roots and the templates they nest |
| [install-sequence.svg](install-sequence.svg) | Steps 1–9 and the Flux handoff |
| [sessions.svg](sessions.svg) | Which identity performs which step |
| [customer-environment.svg](customer-environment.svg) | One finished customer account |
| [vpc-standard.svg](vpc-standard.svg) | Standard `/16` carve, two zones, four tiers |
| [traffic-paths.svg](traffic-paths.svg) | Ingress, NAT, endpoints, data ports, hybrid path |
| [storage-secrets.svg](storage-secrets.svg) | Configuration store, object stores, and who can reach each |
| [edge-request.svg](edge-request.svg) | DNS, WAF, ALB, pods, and application sign-in |
| [identity-planes.svg](identity-planes.svg) | Operators, workloads, application users |
| [eks-cluster.svg](eks-cluster.svg) | Private API, node groups, add-ons, ECR, GitHub OIDC |
| [bedrock-path.svg](bedrock-path.svg) | Gateway role, endpoints, profiles, guardrail |
| [security-baseline.svg](security-baseline.svg) | Organization controls and the account baseline |
| [recovery-modes.svg](recovery-modes.svg) | `az`, `backup-restore`, `warm-standby` |
| [gitops-handoff.svg](gitops-handoff.svg) | Where CloudFormation stops and Flux starts |
| [release-and-console.svg](release-and-console.svg) | Template publish, change set, admin console |
| [admin-deploy.svg](admin-deploy.svg) | How the deployed console installs without running the bash scripts |

Open a drawing from the page that uses it. The [architecture](../architecture.md) page is the place to read them in order.
