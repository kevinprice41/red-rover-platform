import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ExperienceDocument, LogLine, NetworkInstall } from "../../shared/model";
import { ActivityLog, type Action } from "../components";
import { NetworkDiagram, type DiagramModel } from "./NetworkDiagram";

type AccountChoice = {
  entityId: string;
  accountName: string;
  accountId: string | null;
  clientId: string;
  environmentId: string;
  solutions: string[];
  phase: string;
  vpcId: string | null;
};

type PlanProps = {
  empty?: boolean;
  environmentEntityId?: string;
  accountName?: string;
  accountId?: string | null;
  clientId?: string;
  environmentId?: string;
  bedrockAvailable?: boolean;
  bedrockListed?: boolean;
  eksListed?: boolean;
  region?: string;
  install?: NetworkInstall | null;
};

const STEPS = ["Account", "Address", "Exposure", "Second network", "Hybrid", "Bedrock", "Release", "Review"] as const;
const CIDR16 = /^([0-9]{1,3}\.){2}0\.0\/16$/;
const TEMPLATE_NAME = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const ZONE = /^[a-z]{2}-[a-z]+-\d[a-z]$/;
const IPV4 = /^([0-9]{1,3}\.){3}[0-9]{1,3}$/;
const PREFIX = /^([0-9]{1,3}\.){3}[0-9]{1,3}\/([0-9]|[1-2][0-9]|3[0-2])$/;
const DX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function NetworkPage({ document, onAction }: { document: ExperienceDocument; onAction: Action }) {
  const accounts = (document.slots.accounts.props.accounts || []) as AccountChoice[];
  const plan = document.slots.plan.props as PlanProps;
  const activity = document.slots.activity.props as { lines: LogLine[] };
  const [step, setStep] = useState(plan.install ? 7 : 0);
  const [draft, setDraft] = useState(() => draftFrom(plan, document.region));
  const [reviewed, setReviewed] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const installPhase = plan.install?.phase || null;
  const assembling = installPhase === "creating-change-set" || installPhase === "executing" || installPhase === "installed";
  const [built, setBuilt] = useState(assembling ? 0 : 8);

  useEffect(() => {
    if (!assembling) {
      setBuilt(8);
      return;
    }
    setBuilt(0);
    let next = 0;
    const timer = window.setInterval(() => {
      next += 1;
      setBuilt(next);
      if (next >= 8) window.clearInterval(timer);
    }, 280);
    return () => window.clearInterval(timer);
  }, [assembling, installPhase]);

  const diagram = useMemo(
    () => diagramState(draft, plan.install || null, step, plan, built, assembling && built < 8),
    [draft, plan, step, built, assembling],
  );

  if (plan.empty || !plan.environmentEntityId) {
    return (
      <>
        <header className="directory-head">
          <div>
            <p className="kicker">Network</p>
            <h1>Client <em>networks</em>.</h1>
            <p className="lede">Choose a vended account whose record includes network. The form collects the decisions, and the diagram grows as those pieces are chosen.</p>
          </div>
        </header>
        {accounts.length === 0 ? (
          <section className="empty-roster">
            <h2>No account is ready</h2>
            <p>Vend an environment, include network on its solutions, and deploy the catalog role. Then return here.</p>
          </section>
        ) : (
          <div className="table-scroll">
            <table className="account-table">
              <thead>
                <tr><th>Account</th><th>Client</th><th>Environment</th><th>Network</th></tr>
              </thead>
              <tbody>
                {accounts.map((row) => (
                  <tr key={row.entityId}>
                    <td>
                      <button type="button" className="account-open" onClick={() => onAction("selectEnvironment", { entityId: row.entityId })}>
                        <span className="account-name">{row.accountName}</span>
                        <span className="account-mail">{row.accountId}</span>
                      </button>
                    </td>
                    <td>{row.clientId}</td>
                    <td>{row.environmentId}</td>
                    <td>{row.vpcId || (row.phase === "none" ? "Not started" : row.phase)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <details className="fold"><summary>Activity</summary><ActivityLog lines={activity.lines} /></details>
      </>
    );
  }

  const install = plan.install || null;
  const busy = install ? ["preparing", "publishing", "creating-change-set", "executing"].includes(install.phase) : false;
  const namesReady = TEMPLATE_NAME.test(plan.clientId || "") && TEMPLATE_NAME.test(plan.environmentId || "");

  async function save() {
    return onAction("saveNetworkPlan", {
      environmentEntityId: plan.environmentEntityId,
      ...draft,
      workloadPort: Number(draft.workloadPort),
      second: draft.secondOn ? draft.second : null,
      vpn: draft.vpnOn ? draft.vpn : null,
      directConnect: draft.dxOn ? draft.directConnect : null,
    });
  }

  function advance() {
    const problem = stepProblem(step, draft, plan, document.region);
    if (problem) {
      setFieldError(problem);
      return;
    }
    setFieldError(null);
    if (step === 5) {
      void save().then((saved) => {
        if (saved === false) return;
        setStep(6);
      });
      return;
    }
    setStep(step + 1);
  }

  return (
    <div className="network-screen">
      <div className="wizard-top">
        <button className="btn" type="button" onClick={() => onAction("selectEnvironment", { entityId: "" })}>All networks</button>
        <p className="kicker">{plan.accountName} · step {step + 1} of {STEPS.length}</p>
      </div>
      <ol className="steps network-steps" aria-label="Network setup">
        {STEPS.map((title, index) => (
          <li key={title} data-state={index < step ? "done" : index === step ? "current" : "upcoming"}>
            <button type="button" disabled={index > step} onClick={() => { setFieldError(null); setStep(index); }}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              {title}
            </button>
          </li>
        ))}
      </ol>

      <div className="network-layout">
        <section className="prompt network-form">
          {install?.error ? <p className="banner" data-tone="error">{install.error}</p> : null}
          {fieldError ? <p className="banner" data-tone="error" role="alert">{fieldError}</p> : null}

          {step === 0 ? (
            <>
              <h2>Which account gets this network?</h2>
              <p className="hint">The client and environment names come from the deployment record. The catalog role in this account runs the stack. The network template needs both names to be at least three characters.</p>
              {!namesReady ? (
                <p className="banner" data-tone="error" role="alert">
                  {plan.accountName} cannot take this network. Client id and environment name need at least three characters.
                </p>
              ) : null}
              <dl className="record facts-card">
                <div><dt>Account</dt><dd>{plan.accountId}</dd></div>
                <div><dt>Client</dt><dd>{plan.clientId}</dd></div>
                <div><dt>Environment</dt><dd>{plan.environmentId}</dd></div>
                <div><dt>Region</dt><dd>{plan.region}</dd></div>
                <div><dt>Solutions</dt><dd>{accounts.find((row) => row.entityId === plan.environmentEntityId)?.solutions.join(", ") || "network"}</dd></div>
              </dl>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <h2>Where does the VPC sit?</h2>
              <p className="hint">The template carves one aligned /16 across two Availability Zones. Edge, application, endpoint, and data subnets all come out of this prefix.</p>
              <Field label="VPC CIDR" hint="Aligned /16, such as 10.64.0.0/16">
                <input value={draft.vpcCidr} onChange={(event) => setDraft({ ...draft, vpcCidr: event.target.value })} />
              </Field>
              <div className="grid-2">
                <Field label="Availability Zone A" hint={`Must be in ${document.region}`}>
                  <input value={draft.zoneA} onChange={(event) => setDraft({ ...draft, zoneA: event.target.value })} />
                </Field>
                <Field label="Availability Zone B" hint="Must differ from Zone A">
                  <input value={draft.zoneB} onChange={(event) => setDraft({ ...draft, zoneB: event.target.value })} />
                </Field>
              </div>
              <Field label="Network name" hint="Optional short slug. Leave empty to use the environment name.">
                <input value={draft.networkName} placeholder="Optional" onChange={(event) => setDraft({ ...draft, networkName: event.target.value })} />
              </Field>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <h2>How is this network reached?</h2>
              <p className="hint">Private keeps the edge addresses reserved. Public gateway attaches the internet gateway. NAT, when on, sits in those edge subnets and gives only the application tier a default route.</p>
              <div className="choice-grid two">
                <Choice
                  pressed={draft.exposure === "private"}
                  title="Private"
                  copy="Internal load balancer. No internet gateway and no NAT."
                  onClick={() => setDraft({ ...draft, exposure: "private", enableNat: false })}
                />
                <Choice
                  pressed={draft.exposure === "public-gateway"}
                  title="Public gateway"
                  copy="Internet gateway on the edge subnets. A public name is a later DNS step."
                  onClick={() => setDraft({ ...draft, exposure: "public-gateway" })}
                />
              </div>
              <Choice
                pressed={draft.enableNat}
                disabled={draft.exposure !== "public-gateway"}
                title="NAT gateways"
                copy={draft.exposure === "public-gateway" ? "One NAT per edge subnet. Application tables get the default route. Data and endpoint tables do not." : "NAT needs a public gateway, because the NAT sits in an edge subnet with a route to the internet gateway."}
                onClick={() => setDraft({ ...draft, enableNat: !draft.enableNat })}
              />
            </>
          ) : null}

          {step === 3 ? (
            <>
              <h2>Is there a second network?</h2>
              <p className="hint">A second VPC is peered to the first and needs its own /16. Bedrock endpoints stay on the first network, because private DNS does not cross the peering.</p>
              <div className="choice-grid two">
                <Choice pressed={!draft.secondOn} title="One network" copy="Only the primary VPC." onClick={() => setDraft({ ...draft, secondOn: false })} />
                <Choice pressed={draft.secondOn} title="Add a second network" copy="Peered VPC with its own exposure and NAT." onClick={() => setDraft({ ...draft, secondOn: true })} />
              </div>
              {draft.secondOn ? (
                <>
                  <div className="grid-2">
                    <Field label="Second CIDR" hint="Aligned /16, different from the first">
                      <input value={draft.second.cidr} onChange={(event) => setDraft({ ...draft, second: { ...draft.second, cidr: event.target.value } })} />
                    </Field>
                    <Field label="Second name" hint="Short lowercase slug">
                      <input value={draft.second.name} onChange={(event) => setDraft({ ...draft, second: { ...draft.second, name: event.target.value } })} />
                    </Field>
                  </div>
                  <div className="choice-grid two">
                    <Choice
                      pressed={draft.second.exposure === "private"}
                      title="Private"
                      copy="No internet gateway on the second network."
                      onClick={() => setDraft({ ...draft, second: { ...draft.second, exposure: "private", enableNat: false } })}
                    />
                    <Choice
                      pressed={draft.second.exposure === "public-gateway"}
                      title="Public gateway"
                      copy="Its own internet gateway. Peering does not share the first gateway."
                      onClick={() => setDraft({ ...draft, second: { ...draft.second, exposure: "public-gateway" } })}
                    />
                  </div>
                  <Choice
                    pressed={draft.second.enableNat}
                    disabled={draft.second.exposure !== "public-gateway"}
                    title="NAT on the second network"
                    copy="Same rule as the first network. NAT requires that network’s public gateway."
                    onClick={() => setDraft({ ...draft, second: { ...draft.second, enableNat: !draft.second.enableNat } })}
                  />
                </>
              ) : null}
            </>
          ) : null}

          {step === 4 ? (
            <>
              <h2>Does anything on premises need this VPC?</h2>
              <p className="hint">VPN and Direct Connect attach a virtual private gateway. Routes land on the application tables only. AWS generates the VPN keys. Direct Connect uses a gateway that already exists.</p>
              <div className="choice-grid">
                <Choice
                  pressed={!draft.vpnOn && !draft.dxOn}
                  title="No on-premises path"
                  copy="The VPC stays reachable only from its own network, and from the second VPC when that peering is on."
                  onClick={() => setDraft({ ...draft, vpnOn: false, dxOn: false, enableHybridDns: false })}
                />
                <div className="choice-grid two">
                  <Choice pressed={draft.vpnOn} title="Site-to-Site VPN" copy="Customer gateway on the public internet." onClick={() => setDraft({ ...draft, vpnOn: !draft.vpnOn })} />
                  <Choice pressed={draft.dxOn} title="Direct Connect" copy="Associate an existing Direct Connect gateway." onClick={() => setDraft({ ...draft, dxOn: !draft.dxOn })} />
                </div>
              </div>
              {draft.vpnOn ? (
                <>
                  <Field label="Customer gateway IP" hint="Public IPv4 of the VPN device">
                    <input value={draft.vpn.customerGatewayIp} onChange={(event) => setDraft({ ...draft, vpn: { ...draft.vpn, customerGatewayIp: event.target.value } })} />
                  </Field>
                  <div className="grid-2">
                    <Field label="Customer ASN" hint="Must differ from the VPN gateway ASN">
                      <input value={draft.vpn.customerGatewayBgpAsn} onChange={(event) => setDraft({ ...draft, vpn: { ...draft.vpn, customerGatewayBgpAsn: Number(event.target.value) } })} />
                    </Field>
                    <Field label="VPN gateway ASN" hint="Amazon side of the BGP session">
                      <input value={draft.vpn.vpnGatewayAsn} onChange={(event) => setDraft({ ...draft, vpn: { ...draft.vpn, vpnGatewayAsn: Number(event.target.value) } })} />
                    </Field>
                  </div>
                  <div className="choice-grid two">
                    <Choice pressed={draft.vpn.routing === "bgp"} title="BGP routing" copy="The tunnel learns prefixes from the customer device." onClick={() => setDraft({ ...draft, vpn: { ...draft.vpn, routing: "bgp" } })} />
                    <Choice pressed={draft.vpn.routing === "static"} title="Static routing" copy="You supply the on-premises prefix." onClick={() => setDraft({ ...draft, vpn: { ...draft.vpn, routing: "static" } })} />
                  </div>
                  {draft.vpn.routing === "static" ? (
                    <Field label="Destination CIDR" hint="On-premises prefix for the static route">
                      <input value={draft.vpn.destinationCidr} onChange={(event) => setDraft({ ...draft, vpn: { ...draft.vpn, destinationCidr: event.target.value } })} />
                    </Field>
                  ) : null}
                </>
              ) : null}
              {draft.dxOn ? (
                <Field label="Direct Connect gateway id" hint="Existing gateway. This install does not create the physical connection.">
                  <input value={draft.directConnect.gatewayId} onChange={(event) => setDraft({ ...draft, directConnect: { ...draft.directConnect, gatewayId: event.target.value } })} />
                </Field>
              ) : null}
              <Field label="Hybrid client prefix" hint="Optional. On-premises addresses that may reach the APIs, such as 192.168.0.0/16">
                <input value={draft.hybridClientCidr} placeholder="Optional" onChange={(event) => setDraft({ ...draft, hybridClientCidr: event.target.value })} />
              </Field>
              <Choice
                pressed={draft.enableHybridDns}
                title="Hybrid DNS resolver"
                copy="Inbound Route 53 Resolver on the endpoint subnets. Needs the client prefix and VPN or Direct Connect."
                onClick={() => setDraft({ ...draft, enableHybridDns: !draft.enableHybridDns })}
              />
            </>
          ) : null}

          {step === 5 ? (
            <>
              <h2>Should this VPC reach Bedrock privately?</h2>
              <p className="hint">
                {plan.bedrockAvailable
                  ? "The network template creates two interface endpoints on the primary endpoint subnets: Bedrock Runtime and the Bedrock control plane. Private DNS stays in this VPC. NAT is not a path to Bedrock. The gateway role and model profiles are a later EKS step."
                  : "Bedrock needs EKS on this account. The endpoints can be created with the VPC, and the gateway runs on the cluster later."}
              </p>
              <div className="choice-grid">
                <Choice
                  pressed={!draft.enableBedrock}
                  title="No Bedrock endpoints"
                  copy="The endpoint subnets keep the platform APIs only."
                  onClick={() => setDraft({ ...draft, enableBedrock: false, bedrockFips: false })}
                />
                <Choice
                  pressed={draft.enableBedrock && !draft.bedrockFips}
                  disabled={!plan.bedrockAvailable}
                  title="Standard endpoints"
                  copy="com.amazonaws.<region>.bedrock-runtime and bedrock. Private DNS. An ENI in each Availability Zone."
                  onClick={() => setDraft({ ...draft, enableBedrock: true, bedrockFips: false })}
                />
                <Choice
                  pressed={draft.enableBedrock && draft.bedrockFips}
                  disabled={!plan.bedrockAvailable}
                  title="FIPS endpoints"
                  copy="bedrock-runtime-fips and bedrock-fips. Only a Region that publishes those service names accepts this."
                  onClick={() => setDraft({ ...draft, enableBedrock: true, bedrockFips: true })}
                />
              </div>
            </>
          ) : null}

          {step === 6 ? (
            <>
              <h2>Where should the templates be published?</h2>
              <p className="hint">Nested stacks need https URLs. The console publishes network, crypto, document store, account baseline, and tenant root, then waits for you to confirm the tenant can read that prefix.</p>
              <div className="grid-2">
                <Field label="Release bucket" hint="Bucket the publisher can write">
                  <input value={draft.releaseBucket} onChange={(event) => setDraft({ ...draft, releaseBucket: event.target.value })} />
                </Field>
                <Field label="Prefix" hint="Such as tenant-platform/0.1.0">
                  <input value={draft.releasePrefix} onChange={(event) => setDraft({ ...draft, releasePrefix: event.target.value })} />
                </Field>
              </div>
              <ol className="release-steps">
                <li data-state={install?.s3PrefixListId ? "done" : "current"}>
                  <b>Resolve inputs</b>
                  <small>S3 prefix list and the flow-log bucket.</small>
                  <button className="btn" type="button" disabled={busy} onClick={async () => {
                    const saved = await save();
                    if (saved === false) return;
                    await onAction("prepareNetwork", { entityId: entityOf(plan) });
                  }}>Resolve network inputs</button>
                </li>
                <li data-state={install?.tenantRootTemplateUrl ? "done" : install?.s3PrefixListId ? "current" : "upcoming"}>
                  <b>Publish templates</b>
                  <small>Five Phase A files, including tenant root.</small>
                  <button className="btn" type="button" disabled={busy || !install?.s3PrefixListId} onClick={() => onAction("publishNetworkTemplates", { entityId: install?.entityId })}>Publish templates</button>
                </li>
                <li data-state={install?.releaseReadable ? "done" : install?.tenantRootTemplateUrl ? "current" : "upcoming"}>
                  <b>Confirm read</b>
                  <small>The bucket policy is not changed here.</small>
                  <button className="btn" type="button" disabled={busy || !install?.tenantRootTemplateUrl || install.releaseReadable} onClick={() => onAction("confirmNetworkRead", { entityId: install?.entityId })}>
                    {install?.releaseReadable ? "Release read confirmed" : "Confirm release read"}
                  </button>
                </li>
              </ol>
              {install?.s3PrefixListId ? <p className="hint">Prefix list {install.s3PrefixListId}. Flow logs {install.flowLogBucketArn}.</p> : null}
            </>
          ) : null}

          {step === 7 ? (
            <>
              <h2>{install?.phase === "installed" ? "The network is in the account." : "Review the change set."}</h2>
              <p className="hint">
                {install?.phase === "installed"
                  ? `VPC ${install.vpcId}${install.secondVpcId ? ` is peered to ${install.secondVpcId}` : ""}.`
                  : "Phase A creates the VPC, the secrets key, both document stores, and the account baseline. Review the change set before it runs."}
              </p>
              <dl className="record facts-card">
                <div><dt>CIDR</dt><dd>{draft.vpcCidr}</dd></div>
                <div><dt>Exposure</dt><dd>{draft.exposure}{draft.enableNat ? " with NAT" : ""}</dd></div>
                <div><dt>Second network</dt><dd>{draft.secondOn ? draft.second.cidr : "None"}</dd></div>
                <div><dt>Bedrock</dt><dd>{draft.enableBedrock ? (draft.bedrockFips ? "FIPS endpoints" : "Standard endpoints") : "Off"}</dd></div>
                <div><dt>VPC</dt><dd>{install?.vpcId || "Not created"}</dd></div>
                {install?.secondVpcId ? <div><dt>Second VPC</dt><dd>{install.secondVpcId}</dd></div> : null}
              </dl>
              <div className="prompt-nav">
                <button className="btn primary" type="button" disabled={busy || !install?.releaseReadable} onClick={() => onAction("openNetworkChangeSet", { entityId: install?.entityId })}>
                  {busy && install?.phase === "creating-change-set" ? "Creating change set…" : "Create change set"}
                </button>
              </div>
              {install?.phase === "change-set-ready" ? (
                <>
                  <ul className="changes">
                    {install.changes.map((change) => (
                      <li key={`${change.action}-${change.logicalId}`}><b>{change.action}</b><span>{change.resourceType} {change.logicalId}</span></li>
                    ))}
                  </ul>
                  <Choice pressed={reviewed} title="I reviewed this change set" copy="Execute only after the nested stacks look right." onClick={() => setReviewed(!reviewed)} />
                  <button className="btn primary" type="button" disabled={!reviewed || busy} onClick={() => onAction("executeNetworkChangeSet", { entityId: install.entityId })}>Execute change set</button>
                </>
              ) : null}
            </>
          ) : null}

          {step < 7 ? (
            <div className="prompt-nav">
              <button className="btn" type="button" disabled={step === 0} onClick={() => { setFieldError(null); setStep(step - 1); }}>Back</button>
              <button className="btn primary" type="button" disabled={step === 0 && !namesReady} onClick={advance}>Continue</button>
            </div>
          ) : (
            <div className="prompt-nav">
              <button className="btn" type="button" onClick={() => setStep(6)}>Back</button>
            </div>
          )}
        </section>

        <NetworkDiagram state={diagram} onFocus={(next) => { if (next <= step) { setFieldError(null); setStep(next); } }} />
      </div>
      <details className="fold"><summary>Activity</summary><ActivityLog lines={activity.lines} /></details>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      <small>{hint}</small>
    </label>
  );
}

function Choice({
  pressed,
  disabled,
  title,
  copy,
  onClick,
}: {
  pressed: boolean;
  disabled?: boolean;
  title: string;
  copy: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="choice" aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <b>{title}</b>
      <small>{copy}</small>
    </button>
  );
}

type Draft = ReturnType<typeof draftFrom>;

function draftFrom(plan: PlanProps, region: string) {
  const install = plan.install;
  return {
    vpcCidr: install?.vpcCidr || "10.64.0.0/16",
    zoneA: install?.zoneA || `${region}a`,
    zoneB: install?.zoneB || `${region}b`,
    networkName: install?.networkName || "",
    exposure: install?.exposure || "private",
    enableNat: install?.enableNat || false,
    workloadPort: install?.workloadPort || 443,
    secondOn: Boolean(install?.second),
    second: install?.second || { cidr: "10.80.0.0/16", name: "internal", exposure: "private" as const, enableNat: false, workloadPort: 443 },
    vpnOn: Boolean(install?.vpn),
    vpn: install?.vpn || { customerGatewayIp: "", customerGatewayBgpAsn: 65000, vpnGatewayAsn: 64512, routing: "bgp" as const, destinationCidr: "", destinationCidrExtra: "" },
    dxOn: Boolean(install?.directConnect),
    directConnect: install?.directConnect || { gatewayId: "", acceptRoleArn: "" },
    hybridClientCidr: install?.hybridClientCidr || "",
    enableHybridDns: install?.enableHybridDns || false,
    enableBedrock: install?.enableBedrock || Boolean(plan.bedrockListed),
    bedrockFips: install?.bedrockFips || false,
    releaseBucket: install?.releaseBucket || "red-rover-releases",
    releasePrefix: install?.releasePrefix || "tenant-platform/0.1.0",
  };
}

function entityOf(plan: PlanProps): string {
  return `net_${plan.clientId}_${plan.environmentId}`;
}

function stepProblem(step: number, draft: Draft, plan: PlanProps, region: string): string | null {
  if (step === 0) {
    const clientId = plan.clientId || "";
    const environmentId = plan.environmentId || "";
    if (!TEMPLATE_NAME.test(clientId) || !TEMPLATE_NAME.test(environmentId)) {
      return "The network template needs a client id and an environment name of at least three characters.";
    }
  }
  if (step === 1) {
    if (!CIDR16.test(draft.vpcCidr.trim())) return "Use an aligned /16, such as 10.64.0.0/16.";
    if (!ZONE.test(draft.zoneA) || !ZONE.test(draft.zoneB) || draft.zoneA === draft.zoneB) return "Choose two different Availability Zones.";
    if (!draft.zoneA.startsWith(region) || !draft.zoneB.startsWith(region)) return `Both zones must be in ${region}.`;
  }
  if (step === 3 && draft.secondOn) {
    if (!CIDR16.test(draft.second.cidr) || draft.second.cidr === draft.vpcCidr) return "The second network needs its own aligned /16.";
  }
  if (step === 4) {
    if (draft.vpnOn && !IPV4.test(draft.vpn.customerGatewayIp)) return "Use the public IPv4 address of the VPN device.";
    if (draft.vpnOn && draft.vpn.customerGatewayBgpAsn === draft.vpn.vpnGatewayAsn) return "The customer ASN and the VPN gateway ASN must differ.";
    if (draft.vpnOn && draft.vpn.routing === "static" && !PREFIX.test(draft.vpn.destinationCidr)) return "Static VPN needs the on-premises prefix.";
    if (draft.dxOn && !DX.test(draft.directConnect.gatewayId)) return "Use the existing Direct Connect gateway id.";
    if (draft.hybridClientCidr && !PREFIX.test(draft.hybridClientCidr)) return "Use a hybrid prefix such as 192.168.0.0/16.";
    if (draft.enableHybridDns && (!draft.hybridClientCidr || (!draft.vpnOn && !draft.dxOn))) return "Hybrid DNS needs the client prefix and VPN or Direct Connect.";
  }
  if (step === 5 && draft.enableBedrock && !plan.bedrockAvailable) return "Bedrock needs EKS on this account.";
  return null;
}

function diagramState(
  draft: Draft,
  install: NetworkInstall | null,
  step: number,
  plan: PlanProps,
  built: number,
  assembling: boolean,
): DiagramModel {
  const show = (stage: number, ready: boolean) => (assembling ? built >= stage && ready : ready);
  const addressed = step >= 1 || Boolean(install);
  const exposed = step >= 2 || Boolean(install);
  return {
    account: plan.accountId || install?.accountId || "Account",
    region: plan.region || install?.region || "",
    cidr: show(1, addressed) ? draft.vpcCidr : "",
    zones: [draft.zoneA, draft.zoneB],
    vpc: show(1, addressed),
    tiers: show(2, addressed),
    exposureDecided: show(3, exposed),
    gateway: show(3, draft.exposure === "public-gateway" && exposed),
    nat: show(4, draft.enableNat && exposed),
    endpoints: show(5, addressed),
    bedrock: show(6, draft.enableBedrock && (step >= 5 || Boolean(install))),
    bedrockFips: draft.bedrockFips,
    hybridDns: show(7, draft.enableHybridDns && (step >= 4 || Boolean(install))),
    hybrid: show(7, step >= 4 && (draft.vpnOn || draft.dxOn))
      ? [draft.vpnOn ? "VPN" : "", draft.dxOn ? "Direct Connect" : ""].filter(Boolean).join(" · ")
      : null,
    second: show(8, draft.secondOn && (step >= 3 || Boolean(install)))
      ? { cidr: draft.second.cidr, exposure: draft.second.exposure, nat: draft.second.enableNat }
      : null,
    phaseA: show(8, step >= 6 || Boolean(install)),
    activeStep: step,
    assembling,
    built,
  };
}
