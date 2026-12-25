# Glossary

| Term | Meaning |
| --- | --- |
| **Active Region** | The Region currently serving a customer environment. Recorded as `region` on the deployment record. |
| **Account configuration store** | Secrets Manager and Parameter Store in the customer environment, under `/red-rover/<clientId>/<environmentId>/`. Installed in every customer environment. Not a solution flag. |
| **Account Factory** | Control Tower product that vends a member account into the Customers OU. |
| **Customer environment** | One client environment in one AWS account. A second environment is a second account. |
| **Customer-owned install** | The same CloudFormation release installed into an account the customer already owns. That account does not join the Red Rover organization. |
| **Customers OU** | The only workload organizational unit. There is no production OU and no nonproduction OU. |
| **Deployment record** | The inventory for one environment: client id, environment name, solutions, networks, recovery, and GitOps settings. |
| **EnvironmentId** | The environment name, for example `primary`. It is not a stage. |
| **Exposure** | `private` or `public-gateway` on a network. `public-edge` is accepted as the same mode as `public-gateway`. |
| **Flux handoff** | The set of stack outputs and secrets a private runner needs to install Flux. CloudFormation stops here. |
| **Foundation proof** | The dual-path install of a marker release that must pass before network and cluster stacks. |
| **Home Region** | Region of the management account, Control Tower, and Identity Center. Default `us-east-1`. |
| **Hosted path** | Red Rover vends and operates the customer environment inside the organization. |
| **Landing zone** | The single Control Tower landing zone for the organization. It governs accounts. It does not create VPCs or clusters. |
| **Phase A** | Account store, then network, document stores, and account baseline when listed. |
| **Phase B** | Edge, EKS, and Bedrock when listed. |
| **Platform failover Region** | Second Region the landing zone governs. Default `us-west-2` when the home Region is `us-east-1`. |
| **Recovery mode** | `az`, `backup-restore`, or `warm-standby`. Templates currently install `az`. |
| **Release** | Versioned CloudFormation templates published to S3. Nested stacks read `https` URLs. |
| **Solution** | A named install the deployment record may list: `network`, `storage`, `edge`, `identity`, `eks`, `bedrock`. |
| **Tenant platform** | The CloudFormation roots that fill a customer environment after the account exists. |
| **Factory release** | Opinionated hub knowledge shipped to every client at one version, for example `2026.12`. |
| **Platform revision** | The installed-solution slice of the hub for one environment, for example `env-184`. |
| **Generation** | An immutable set of hub object versions published for one product. The projector moves `current.json`. |
| **Pin set** | The versions an evaluation or a run records together: environment, namespace, generation, registry digest, capability versions, model alias, and image digests. |
| **Evaluation execution** | One scored kickoff of an evaluation definition against one pin set, driven through harness runs. |
