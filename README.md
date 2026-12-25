# Red Rover platform

Official repository for the Red Rover AWS platform: organization setup, account vending, tenant networks, EKS, and the operator console that runs those installs.

Start with the documentation hub: [.docs/README.md](.docs/README.md). The architecture drawings are in [.docs/visuals/](.docs/visuals/README.md).

![Platform layers](.docs/visuals/layers.svg)

## What lives here

| Path | Contents |
| --- | --- |
| [`.docs/`](.docs/) | Architecture, design, runbooks, operator guide, and setup scripts |
| [`modules/`](modules/) | CloudFormation templates, plus step 9 install scripts |
| [`admin/app/`](admin/app/) | Administration console |

Cluster GitOps charts, Flux repositories, and product workloads belong in [red-rover-gitops](https://github.com/kevinprice41/red-rover-gitops). This repository stops at the Flux handoff: a private EKS cluster, ECR, identity hooks, and the outputs a runner needs to install Flux.

## Install order

1. Management account and temporary administrator
2. Organizations, Control Tower, Identity Center
3. Customers OU and the first customer environment
4. Foundation proof in a vended account and a customer-owned account
5. Account store, network, and document stores
6. Edge, EKS, and Bedrock when the deployment record lists them

Start the first organization and network with the [operator guide](.docs/guide/README.md). The ordered walkthrough, including edge and EKS, is [.docs/operations/walkthrough.md](.docs/operations/walkthrough.md).
