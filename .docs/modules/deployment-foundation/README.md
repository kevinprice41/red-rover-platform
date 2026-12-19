# Deployment foundation

Portable CloudFormation release that installs the same way in a **vended customer environment** and in a **customer-owned** account.

![Release and change set](../../visuals/release-and-console.svg)

This module is walkthrough step 7. It is the acceptance gate before VPC, EKS, or data templates. Capability page: [ownership](../../design/ownership.md).

## Design

- [design.md](design.md) — multi-tenant model, CloudFormation choice, proof acceptance
- [Disaster recovery](../disaster-recovery/design.md) — failover Region in the same account; not a walkthrough step

## IaC

- [iac/execution-role.yaml](../../../modules/deployment-foundation/iac/execution-role.yaml)
- [iac/environment-root.yaml](../../../modules/deployment-foundation/iac/environment-root.yaml)
- [iac/environment-proof.yaml](../../../modules/deployment-foundation/iac/environment-proof.yaml)

## Runbooks (walkthrough step 7)

7. [07-foundation-proof](runbooks/07-foundation-proof.md)

Scripts: [modules/deployment-foundation/scripts/07-foundation-proof](../../../modules/deployment-foundation/scripts/07-foundation-proof)

Start from the [walkthrough](../../operations/walkthrough.md). Previous: [control-tower](../control-tower/). Next: [tenant-platform](../tenant-platform/).
