# 9. Install the network

Session: Identity Center administrator, assuming into the vended account. Previous: [Foundation proof](08-foundation-proof.md). Stop here after this page.

Install Phase A in the customer environment: the VPC, secrets key, both document stores, and the account baseline. The stepper is about the network. The install ships those stacks together.

![Standard VPC layout](../visuals/vpc-standard.svg)

CLI alternative: [`.docs/setup/08-install-tenant-platform`](../setup/08-install-tenant-platform/).

## Before you start

- The account is vended
- `network` is on the solutions list
- The catalog role exists
- Client id and environment name are at least three characters
- A release bucket the publisher can write
- The tenant account can read that release prefix

## Open the network page

Choose **Network**.

![Network page before an account is ready](images/admin-network-empty.png)

If the page says no account is ready, finish [vend](07-vend-environment.md) first. Then open the account.

![Network list with a ready account](images/admin-network-ready.png)

![Network form for the vended account](images/admin-network-form.png)

## Collect the decisions

| Step | What to enter | Rule |
| --- | --- | --- |
| Account | Confirm the vended environment | Names come from the deployment record |
| External gateway | Yes or no, VPC CIDR, two zones, optional name | Yes attaches the internet gateway. Aligned `/16`. Zones differ. Example: `10.64.0.0/16`, `us-east-1a`, `us-east-1b` |
| Ports | Workload, ClickHouse, Postgres | Recommended: 443, ClickHouse 8123/8443/9000, Postgres 5432 |
| Egress | NAT on or off | NAT requires the external gateway |
| VPN | VPN, Direct Connect, client prefix, hybrid DNS | Leave off unless the client needs an on-premises path. If an internal network is added later, VPN attaches there |
| WAF | On or off, rate limit, managed rules | Only when the external gateway is on |
| Internal network | Off, or a second `/16` | Private. No internet gateway |
| Connectivity | Ingress, egress, or isolated | Leave both off to keep the internal network isolated |
| Bedrock | Off unless EKS is on the account | Endpoints only. The gateway role is a later EKS step |
| Release | Bucket and prefix | Default prefix `tenant-platform/0.1.0` |

The diagram beside the form grows as you make decisions. A piece stays absent until you choose it.

For a first external environment, choose the external gateway, keep the recommended ports, turn NAT on if the application tier needs internet egress, add VPN if operators need it, install WAF, and add the internal network only when that isolated path is required.

## Publish and review

On **Release**:

1. Choose **Resolve network inputs**. The console finds the S3 prefix list and creates the flow-log bucket if needed.
2. Choose **Publish templates**. The Phase A files, including the WAF template, go to the release prefix.
3. Grant the tenant account read on that prefix, then choose **Confirm release read**.

On **Review**:

1. Choose **Create change set**.
2. Read the nested stack changes.
3. Choose **I reviewed this change set**.
4. Choose **Execute change set**.

The stack runs as `RedRoverTenantPlatformExecution`. Wait until the page shows the VPC id.

## Expected result

![Phase A network ready](images/09-network-ready.svg)

| Check | Expected |
| --- | --- |
| Stack | `red-rover-tenant-platform` |
| VPC | Present, with the CIDR you chose |
| Endpoints | Secrets Manager and SSM available |
| Stores | Environment store and design-assets store |
| Baseline | Bound to the VPC |

Record the VPC id, release prefix, and stack outputs.

## Stop here

This guide ends when the network is in the account. The Web ACL can be created with that network. Do not start DNS, certificates, load-balancer association, or EKS until you confirm this path. Those installs are [runbook 09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md), and they are not in the admin console yet.
