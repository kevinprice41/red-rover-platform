# Management account

Bootstrap the Red Rover management AWS account before Organizations or Control Tower. The account setup records the home Region and the platform failover Region. Governing the second Region is a later landing-zone update, described in [recovery](../../../implementation/architecture.md).

![Organization topology](../../../visuals/organization.svg)

This module is walkthrough steps 1–2. It creates the account that later becomes the management account. It does not create Organizations, Control Tower, or a customer environment. Capability page: [organization](../../../implementation/architecture.md). Sessions: [sessions](../../../implementation/sessions.md).

## Runbooks (walkthrough steps 1–2)

1. [01-aws-account](runbooks/01-aws-account.md)
2. [02-iam-administrator](runbooks/02-iam-administrator.md)

Scripts: [`.docs/setup/02-iam-administrator`](../../02-iam-administrator/)

Start from the [walkthrough](../README.md). Next module: [control-tower](../control-tower/).
