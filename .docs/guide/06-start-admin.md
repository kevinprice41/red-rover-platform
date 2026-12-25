# 6. Start the admin console

Session: Identity Center administrator in the management account. Previous: [Identity Center administrator](05-identity-center.md). Next: [Vend the first environment](07-vend-environment.md).

The console vends the customer environment, proves the foundation release, and installs the network. It does not create the landing zone.

## Sign in to AWS first

The Red Rover console currently uses the credential chain of the process that starts the server. Sign in as the Identity Center administrator before you switch to Live.

```bash
aws login
aws sts get-caller-identity
```

The caller should be the Identity Center administrator role in the management account.

## Run the console

Node 24 is pinned in `admin/app/.node-version`.

```bash
cd admin/app
fnm install
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173).

![Environments page](images/admin-environments.png)

## What you should see

- **Environments**, **Network**, and **Foundation proof** in the header
- Home Region `us-east-1` unless you recorded another Region
- **Rehearsal** selected
- Banner: rehearsal writes the operator record and does not call AWS

Rehearsal is for walking the screens. It does not create accounts. Use it once if you want to see the prompts, then switch to **Live** only when you intend to change AWS.

![No accounts yet](images/admin-environments-empty.png)

## Live mode

1. Confirm `aws sts get-caller-identity` is the Identity Center administrator.
2. Choose **Live**.
3. Read the banner. Live mode calls AWS with this machine’s credential chain. Account Factory creates a real account.

If the page says the session expired, run `aws login` again and reload.

Do not put access keys in the page. Do not switch to Live while signed in as root.

## Pages you will use

| Page | Use |
| --- | --- |
| Environments | Register Customers once, vend the first account, record operators, deploy the catalog role |
| Foundation proof | Prove the release in the vended account and a customer-owned account |
| Network | Install Phase A after the catalog role exists and `network` is on the record |

Next: [Vend the first environment](07-vend-environment.md).
