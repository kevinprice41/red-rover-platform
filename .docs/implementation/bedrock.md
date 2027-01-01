# Bedrock

Bedrock installs only when `solutions` includes `bedrock`. It requires `network` and `eks`.

![Bedrock private path](../visuals/bedrock-path.svg)

The network template creates the runtime and control-plane endpoints when `EnableBedrock` is true. `bedrock.yaml` creates the gateway role, application inference profiles, guardrail, and invocation-log destination. The gateway process stays in GitOps.

## Private path

Both endpoints are interface endpoints on the primary network. NAT is not a Bedrock path. The peered second network does not get these endpoints.

| Endpoint | Who may call |
| --- | --- |
| Runtime | Gateway role |
| Control plane | Gateway role |

`BedrockFips=true` switches both service names to the FIPS variants.

## Profiles and guardrail

Each listed model id gets an application inference profile. The gateway invokes that profile ARN.

One guardrail is created and one version is published. Invocation logging keeps metadata. Prompt and completion bodies are not delivered to the log.

## Gateway identity

Pod Identity role `RedRoverBedrockGateway-<clientId>-<environmentId>` for service account `model-gateway` in namespace `foundations`.
