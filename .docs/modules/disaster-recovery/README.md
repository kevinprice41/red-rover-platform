# Disaster recovery

Regional recovery for a customer environment, and for the organization that vends it. Availability Zone loss is already in the tenant platform. This module is the Region pair, the recovery modes, and the control-plane limits.

![Recovery modes](../../visuals/recovery-modes.svg)

Capability page: [recovery](../../design/recovery.md). Current templates implement mode `az` only.

It is not a walkthrough step. Read it with [deployment foundation](../deployment-foundation/design.md) and [customer environment capabilities](../tenant-platform/design-environment.md).

## Design

- [design.md](design.md) — failure domains, modes, promotion, organization control plane

Current templates implement mode `az` only: two Availability Zones and a daily vault in the active Region.
