# Glossary

| Term | Meaning |
| --- | --- |
| Account configuration store | Secrets Manager and Parameter Store under `/red-rover/<clientId>/<environmentId>/`. Installed in every customer environment. |
| Account Factory | Control Tower product that vends a member account into the Customers OU. |
| Customer environment | One client environment in one AWS account. |
| Customer-owned install | The same CloudFormation release installed into an account the customer already owns. |
| Customers OU | The only workload organizational unit. |
| Deployment record | Client id, environment name, and solutions for one environment. |
| EnvironmentId | The environment name, for example `primary`. It is not a stage. |
| Exposure | `private` or `public-gateway`. The template also accepts `public-edge` as `public-gateway`. |
| Flux handoff | Stack outputs a private runner needs to install Flux. |
| Foundation proof | Dual-path install of a marker release before network and cluster stacks. |
| Home Region | Region of the management account, Control Tower, and Identity Center. Default `us-east-1`. |
| Hosted path | Red Rover vends and operates the customer environment inside the organization. |
| Landing zone | The single Control Tower landing zone. It governs accounts. It does not create VPCs or clusters. |
| Phase A | Account store, then network, document stores, and account baseline when listed. |
| Phase B | Edge, EKS, and Bedrock when listed. |
| Recovery mode | Templates currently install `az`. |
| Release | Versioned CloudFormation templates published to S3. |
| Solution | `network`, `storage`, `edge`, `identity`, `eks`, or `bedrock`. |
| Tenant platform | The CloudFormation roots that fill a customer environment after the account exists. |
