# Control Tower

Vends customer environments: organization, **one** landing zone, Identity Center, the Customers OU, and Account Factory. A deployment is one customer environment, one account. The account’s solution list decides what is installed inside it. There is no production OU and no nonproduction OU.

![Organization topology](../../visuals/organization.svg)

This module is walkthrough steps 3–6. Capability page: [organization](../../design/organization.md). After Account Factory returns an account id, [tenant-platform](../tenant-platform/) fills that account.

### Landing zone ≠ solutions in the account

The Control Tower landing zone governs the **organization** (Security OU, audit/log accounts, baselines, Account Factory). It does **not** create a VPC, an EKS cluster, or any other solution. Those install into the vended account from the deployment record via [tenant-platform](../tenant-platform/).

Every vended account gets the same baseline: enrollment, operator access, and a CloudFormation role that can deploy the catalog. After that role exists, the tenant platform installs that account’s Secrets Manager and Parameter Store. Customer-owned installs never join this organization. See [deployment-foundation/design.md](../deployment-foundation/design.md).

The landing zone is created in the home Region. The platform failover Region is added to `governedRegions` after it is recorded on the management-account setup. Organization-wide Backup stays off. Each environment carries its own vault, and a regional recovery mode copies that vault. Identity Center stays in the home Region. When that Region is down, operators assume `AWSControlTowerExecution` with the regional recovery user. See [disaster recovery](../disaster-recovery/design.md).

## IaC

- [iac/landing-zone.yaml](../../../modules/control-tower/iac/landing-zone.yaml)
- [iac/workload-ou.yaml](../../../modules/control-tower/iac/workload-ou.yaml)
- [iac/workload-account.yaml](../../../modules/control-tower/iac/workload-account.yaml)

## Runbooks (walkthrough steps 3–6)

3. [03-organizations-and-security-accounts](runbooks/03-organizations-and-security-accounts.md)
4. [04-landing-zone](runbooks/04-landing-zone.md)
5. [05-identity-center-administrator](runbooks/05-identity-center-administrator.md)
6. [06-customer-environment](runbooks/06-customer-environment.md)

Scripts live under [modules/control-tower/scripts](../../../modules/control-tower/scripts) with matching step numbers. Later environments reuse [workload-account.yaml](../../../modules/control-tower/iac/workload-account.yaml) into the same Customers OU.

Start from the [walkthrough](../../operations/walkthrough.md). Previous: [management-account](../management-account/). Next: [deployment-foundation](../deployment-foundation/), then [tenant-platform](../tenant-platform/).
