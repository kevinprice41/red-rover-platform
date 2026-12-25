# Administration

Operator console for vending a customer environment, proving the foundation release, and installing the client network. It is another way to run the same steps as the platform runbooks. Those runbooks stay in `.docs/modules`. Operator scripts for those steps live in [`.docs/setup`](../setup/README.md). Templates stay in `modules/`.

Start from the [documentation hub](../README.md). The console architecture is [architecture.md](architecture.md). The network slice is [plan.md](plan.md).

![Deployed administration console](../visuals/admin-deploy.svg)

The environments page lists every vended account. Vend account walks the setup one prompt at a time: the Customers home, the client, the mailbox, the break-glass operator, the solutions, then the account, operator access, and the catalog role. A diagram on the side connects each piece as it becomes ready. Opening an account resumes at the first unfinished step.

The network page lists accounts whose record includes `network` and whose catalog role is in place. The stepper collects the VPC decisions, and an architecture diagram beside the form grows as those decisions are made. Bedrock endpoints can be added when the account has EKS. The install is Phase A: the VPC, the secrets key, both document stores, and the account baseline. Client id and environment name need at least three characters, because the Phase A templates require that.

This slice covers three instructions:

| Runbook | What the console does |
| --- | --- |
| [Register the Customers OU and vend a customer environment](../modules/control-tower/runbooks/06-customer-environment.md) | Resolve baselines, register Customers once, resolve Account Factory, vend one account, verify its parent, tag the deployment record, record the Identity Center assignment, deploy the catalog execution role in that account |
| [Install the foundation proof](../modules/deployment-foundation/runbooks/07-foundation-proof.md) | Publish the proof release, install it in the vended account and in an independent account, upgrade both, then delete both proof stacks |
| [Install tenant platform (Phase A)](../modules/tenant-platform/runbooks/08-install-tenant-platform.md) | Collect the network decisions, resolve the S3 prefix list and flow-log bucket, publish the Phase A templates, confirm the tenant can read that prefix, review the change set, then install `red-rover-tenant-platform` |

EKS, DNS, certificates, and load-balancer association are not in this console yet. Those stay on [runbook 09](../modules/tenant-platform/runbooks/09-install-tenant-eks.md). The Web ACL can be created with the network when the external gateway asks for WAF.

## How it sits on the design system

The console follows [the console architecture](architecture.md): a domain module owns the provisioning record and is the only caller of AWS, a Hono backend for frontend returns an experience document, and a React page host mounts versioned components.

The browser never receives AWS credentials. Live mode uses the credential chain of the process that starts the server — the same Identity Center administrator session the runbooks require.

## Scripts and the deployed console

The runbook scripts stay the CLI, customer-owned, and break-glass path. A deployed console does not shell out to those scripts.

| Path | Who runs it | How AWS is called |
| --- | --- | --- |
| Runbook scripts | Operator or customer administrator on a workstation | `bash .docs/setup/...` for steps 2–8, then `bash modules/tenant-platform/scripts/09-install-tenant-eks/...` |
| Console, local or deployed | Operator in the browser | Backend domain code reads the YAML and calls AWS |

The procedure is the same: same templates, same order, same change-set review. The runtime is different. Nested stacks still need `https` URLs, so both paths publish templates to S3 before the change set.

## Templates

The console does not copy templates into its own source, and it does not shell out to the runbook scripts. Locally it reads the YAML from `modules/`.

When the console is deployed, ship the Phase A files beside the server and set `ADMIN_TEMPLATE_ROOT` to that directory, to `modules/tenant-platform/iac`, or to a copy of the modules tree. Nested stacks still need `https` URLs, so the console publishes `network.yaml`, `crypto.yaml`, `document-store.yaml`, `account-baseline.yaml`, `tenant-root.yaml`, and `edge-waf.yaml` to the release prefix before the change set. The operator confirms the tenant can read that prefix. The console does not change the bucket policy.

![Release and change set](../visuals/release-and-console.svg)

## Run it

Node 24 is pinned in `admin/app/.node-version`. With [fnm](https://github.com/Schniz/fnm) on your PATH, entering `app` selects that version.

```bash
cd admin/app
fnm install
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. The console starts in **rehearsal**. Rehearsal walks the runbooks and writes a local record. It does not call AWS.

`npm run check` runs the rehearsal path headlessly: one Customers OU, one vended account, two foundation stack ids, the same release on both paths, deletion with the account still enrolled, then a public-gateway network with NAT, WAF, Postgres, and an internal VPC.

## Live mode

Switch the nav to Live only when you intend to change AWS. The server then uses the default credential chain in `AWS_REGION` (default `us-east-1`).

| Work | Session |
| --- | --- |
| Steps 1–6 of the customer-environment runbook | Identity Center administrator in the management account |
| Catalog role, foundation role, the vended proof stack, and the tenant network | `AWSControlTowerExecution` in the new account, assumed from that management session |
| Customer-owned proof | A named profile (`customer-owned` unless you change it) for an account outside the organization |

The network stack itself runs as `RedRoverTenantPlatformExecution`.

Set `AWS_PROFILE` before `npm run dev` if the administrator session is a profile. Do not put access keys in the page.

The Customers OU is created once. A second environment is a second account in that same OU. There is no production OU.

## Record

Rehearsal state is `admin/app/data/rehearsal.json`. Live state is `admin/app/data/live.json`. Both are local operator notes, not the AWS source of truth. AWS remains the source of truth in live mode; the file remembers the handoff the runbooks ask you to write down.
