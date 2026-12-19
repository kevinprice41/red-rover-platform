# Bedrock

Bedrock is on only when `solutions` includes `bedrock`. It requires `network` and `eks`. The network template creates the endpoints. [bedrock.yaml](../../modules/tenant-platform/iac/bedrock.yaml) creates the gateway role, application inference profiles, guardrail, and invocation-log destination. The gateway process stays in the GitOps repository.

The full contract is [design-environment.md](../modules/tenant-platform/design-environment.md#bedrock).

![Bedrock private path](../visuals/bedrock-path.svg)

## Private path

Both endpoints are interface endpoints on the primary network’s endpoint subnets, with private DNS, in both Availability Zones. NAT is not a path to Bedrock. The peered second network does not get these endpoints.

| Endpoint | Who may call | Actions |
| --- | --- | --- |
| Runtime | Gateway role | `InvokeModel`, `InvokeModelWithResponseStream`, `ApplyGuardrail` |
| Control plane | Same role | `GetInferenceProfile`, `ListInferenceProfiles`, `GetFoundationModel`, `GetGuardrail` |

`BedrockFips=true` switches both service names to the FIPS variants. Mantle, Agents, and Agent Runtime endpoints are not created.

The endpoint policy names the gateway role and does not list model ids, so a model change does not update the VPC. The role denies every model that is not listed.

## Deployment models

Each listed model id, up to four, gets an application inference profile. The gateway invokes that profile ARN, not the bare foundation-model id.

| Mode | Record | Where inference runs |
| --- | --- | --- |
| `on-demand` | Default. `geographicBoundary` is `none`. | This Region |
| `cross-region` | `geographicBoundary` is `us`, `eu`, `apac`, `uk`, or `global` | Inside that boundary. `global` can leave it. This is throughput, not the failover path. |

Provisioned throughput is not created.

## Guardrail

One guardrail, encrypted with the Bedrock CMK, and one published version. Content filters use `guardrailStrength` (default `HIGH`). Prompt-attack filtering is input only. Standard PII entities are anonymized. The gateway sends the guardrail ARN and published version on every invoke. A call that does not carry that guardrail does not match the role.

Guardrail anonymize does not redact invocation logs. Prompt and completion bodies are therefore not delivered to the log. The log keeps model id, token counts, caller, and request id, for 90 days.

## Gateway identity

Pod Identity role `RedRoverBedrockGateway-<clientId>-<environmentId>` for service account `model-gateway` in namespace `inference`. A product pod has no Bedrock permission.

The administration console can record Bedrock endpoints when the account has EKS. Saving that choice records `bedrock` on the deployment record. Calls stay on the endpoints.

## Related documents

- [Network](network.md)
- [EKS](eks.md)
- [GitOps handoff](gitops-handoff.md)
- [Runbook 09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md)
