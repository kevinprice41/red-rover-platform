# Disaster recovery

Regional recovery for a customer environment, and for the organization that vends it. Availability Zone loss is already in the tenant platform. This module is the Region pair, the recovery modes, and the control-plane limits.

![Recovery modes](../../../visuals/recovery-modes.svg)

Capability page: [architecture](../../../implementation/architecture.md). Current templates implement mode `az` only.

It is not a walkthrough step. Read it with [deployment foundation](../deployment-foundation/) and [tenant platform](../tenant-platform/).

Current templates implement mode `az` only: two Availability Zones and a daily vault in the active Region. Modes `backup-restore` and `warm-standby` have no templates.
