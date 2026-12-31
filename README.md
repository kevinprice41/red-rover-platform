# Red Rover platform

Official repository for the Red Rover AWS platform: organization setup, account vending, tenant networks, and EKS.

Start with the documentation hub: [.docs/README.md](.docs/README.md). The architecture drawings are in [.docs/visuals/](.docs/visuals/README.md).

![Platform layers](.docs/visuals/layers.svg)

## What lives here

| Path | Contents |
| --- | --- |
| [`.docs/implementation/`](.docs/implementation/) | Current state of the platform |
| [`.docs/setup/`](.docs/setup/) | Operator guide, module runbooks, and install scripts |
| [`modules/`](modules/) | CloudFormation templates |

Cluster GitOps charts, Flux repositories, and product workloads belong in [red-rover-gitops](https://github.com/kevinprice41/red-rover-gitops). This repository stops at the Flux handoff.

## Install order

1. Management account and temporary administrator
2. Organizations, Control Tower, Identity Center
3. Customers OU and the first customer environment
4. Foundation proof in a vended account and a customer-owned account
5. Account store, network, and document stores
6. Edge, EKS, and Bedrock when the deployment record lists them

Start with the [operator guide](.docs/setup/guide/README.md). The numbered runbooks are in [.docs/setup/modules/](.docs/setup/modules/README.md).
