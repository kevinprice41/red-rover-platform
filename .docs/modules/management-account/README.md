# Management account

Bootstrap the Red Rover management AWS account before Organizations or Control Tower. The account setup records the home Region and the platform failover Region. Governing the second Region is a later landing-zone update, described in [disaster recovery](../disaster-recovery/design.md).

![Organization topology](../../visuals/organization.svg)

This module is walkthrough steps 1–2. It creates the account that later becomes the management account. It does not create Organizations, Control Tower, or a customer environment. Capability page: [organization](../../design/organization.md). Sessions: [sessions](../../sessions.md).

## Runbooks (walkthrough steps 1–2)

1. [01-aws-account](runbooks/01-aws-account.md)
2. [02-iam-administrator](runbooks/02-iam-administrator.md)

Scripts: [modules/management-account/scripts/02-iam-administrator](../../../modules/management-account/scripts/02-iam-administrator)

Start from the [walkthrough](../../operations/walkthrough.md). Next module: [control-tower](../control-tower/).
