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

const STEPS = [
  "Account",
  "External gateway",
  "Ports",
  "Egress",
  "VPN",
  "WAF",
  "Internal network",
  "Connectivity",
  "Bedrock",
  "Release",
  "Review",
] as const;
const LAST = STEPS.length - 1;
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
  const [step, setStep] = useState(plan.install ? LAST : 0);
  const [draft, setDraft] = useState(() => draftFrom(plan, document.region));
  const [reviewed, setReviewed] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const installPhase = plan.install?.phase || null;
  const assembling = installPhase === "creating-change-set" || installPhase === "executing" || installPhase === "installed";
  const [built, setBuilt] = useState(assembling ? 0 : LAST);

  useEffect(() => {
    if (!assembling) {
      setBuilt(LAST);
      return;
    }
    setBuilt(0);
    let next = 0;
    const timer = window.setInterval(() => {
      next += 1;
      setBuilt(next);
      if (next >= LAST) window.clearInterval(timer);
    }, 240);
    return () => window.clearInterval(timer);
  }, [assembling, installPhase]);

  const diagram = useMemo(
    () => diagramState(draft, plan.install || null, step, plan, built, assembling && built < LAST),
    [draft, plan, step, built, assembling],
  );

  if (plan.empty || !plan.environmentEntityId) {
    return (
      <>
        <header className="directory-head">
          <div>
            <p className="kicker">Network</p>
            <h1>Client <em>networks</em>.</h1>
            <p className="lede">Choose a vended account whose record includes network. The stepper asks the network questions, and the diagram grows as those pieces are chosen.</p>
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
  const external = draft.exposure === "public-gateway";

  async function save() {
    return onAction("saveNetworkPlan", {
      environmentEntityId: plan.environmentEntityId,
      ...draft,
      workloadPort: Number(draft.workloadPort),
      postgresPort: Number(draft.postgresPort),
      wafRateLimit: Number(draft.wafRateLimit),
      second: draft.secondOn ? { ...draft.second, exposure: "private", enableNat: false } : null,
      vpn: draft.vpnOn ? draft.vpn : null,
      directConnect: draft.dxOn ? draft.directConnect : null,
      enableWaf: external && draft.enableWaf,
      connectIngress: draft.secondOn && draft.connectIngress,
      connectEgress: draft.secondOn && draft.connectEgress,
    });
  }

  function advance() {
    const problem = stepProblem(step, draft, plan, document.region);
    if (problem) {
      setFieldError(problem);
      return;
    }
    setFieldError(null);
    if (step === 8) {
      void save().then((saved) => {
        if (saved === false) return;
        setStep(9);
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
              <h2>Is an external gateway required?</h2>
              <p className="hint">Yes creates a VPC on the Well-Architected layout: edge, application, endpoint, and data subnets across two zones, an internet gateway, and the security groups that connect those tiers. No keeps the same private tiers and reserves the edge addresses.</p>
              <div className="choice-grid two">
                <Choice
                  pressed={!external}
                  title="No external gateway"
                  copy="Private VPC. No internet gateway. Internal load balancer later."
                  onClick={() => setDraft({ ...draft, exposure: "private", enableNat: false, enableWaf: false })}
                />
                <Choice
                  pressed={external}
                  title="External gateway"
                  copy="Internet gateway on the edge subnets. Public ingress is TCP 443. A public name is a later DNS step."
                  onClick={() => setDraft({ ...draft, exposure: "public-gateway", enableWaf: true })}
                />
              </div>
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
              <h2>Which ports may cross between subnets?</h2>
              <p className="hint">The recommended set is already on. Edge to application uses the workload port. Application on EKS reaches ClickHouse and Postgres in the data subnet. Endpoint traffic stays on 443.</p>
              <Field label="Workload port" hint="Recommended 443. Edge security groups open this port toward the application group.">
                <input value={draft.workloadPort} onChange={(event) => setDraft({ ...draft, workloadPort: Number(event.target.value) })} />
              </Field>
              <Choice
                pressed={draft.enableClickHouse}
                title="ClickHouse on the data subnet"
                copy="Recommended. Application group to data group on 8123, 8443, and 9000. Data nodes keep 9000 and 9009 for replication."
                onClick={() => setDraft({ ...draft, enableClickHouse: !draft.enableClickHouse })}
              />
              <Choice
                pressed={draft.enablePostgres}
                title="Postgres on the data subnet"
                copy="Recommended. Application group to data group on the Postgres port."
                onClick={() => setDraft({ ...draft, enablePostgres: !draft.enablePostgres })}
              />
              {draft.enablePostgres ? (
                <Field label="Postgres port" hint="Recommended 5432">
                  <input value={draft.postgresPort} onChange={(event) => setDraft({ ...draft, postgresPort: Number(event.target.value) })} />
                </Field>
              ) : null}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <h2>Is internet egress required?</h2>
              <p className="hint">NAT gateways sit in the edge subnets and need the internet gateway. Only the application tables get the default route. Data and endpoint tables stay without a default route. AWS API calls stay on VPC endpoints either way.</p>
              <div className="choice-grid two">
                <Choice
                  pressed={!draft.enableNat}
                  title="No NAT"
                  copy="The application tier has no default route to the internet."
                  onClick={() => setDraft({ ...draft, enableNat: false })}
                />
                <Choice
                  pressed={draft.enableNat}
                  disabled={!external}
                  title="Create NAT gateways"
                  copy={external ? "One NAT per edge subnet. Application tables send 0.0.0.0/0 to the NAT in the same zone." : "NAT needs the external gateway, because the NAT sits in an edge subnet with a route to the internet gateway."}
                  onClick={() => setDraft({ ...draft, enableNat: true })}
                />
              </div>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <h2>Is VPN access required?</h2>
              <p className="hint">
                {draft.secondOn
                  ? "VPN attaches to the internal network, so that network is reachable through the virtual private gateway."
                  : "VPN attaches a virtual private gateway to this VPC. If you later add an internal network, the VPN moves there."}
                {" "}AWS generates the VPN keys. Direct Connect uses a gateway that already exists.
              </p>
              <div className="choice-grid">
                <Choice
                  pressed={!draft.vpnOn && !draft.dxOn}
                  title="No VPN"
                  copy="The VPC stays reachable from its own network, and from the internal network only when connectivity is on."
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
              <h2>Install WAF on the ingress?</h2>
              <p className="hint">
                {external
                  ? "The Web ACL is created with the network. The later Ingress step associates it with the internet-facing load balancer. Logging redacts authorization and cookie headers."
                  : "WAF sits on internet ingress. This network has no external gateway, so the Web ACL stays off."}
              </p>
              {external ? (
                <>
                  <div className="choice-grid two">
                    <Choice pressed={!draft.enableWaf} title="No WAF" copy="Internet ingress still stops at the edge security group." onClick={() => setDraft({ ...draft, enableWaf: false, enableShieldAdvanced: false })} />
                    <Choice pressed={draft.enableWaf} title="Install WAF" copy="Regional Web ACL for the public path." onClick={() => setDraft({ ...draft, enableWaf: true })} />
                  </div>
                  {draft.enableWaf ? (
                    <>
                      <Field label="Rate limit" hint="Requests per five minutes per IP. Default 2000.">
                        <input value={draft.wafRateLimit} onChange={(event) => setDraft({ ...draft, wafRateLimit: Number(event.target.value) })} />
                      </Field>
                      <Choice pressed={draft.enableIpReputation} title="Amazon IP reputation" copy="Managed rule group for known bad addresses." onClick={() => setDraft({ ...draft, enableIpReputation: !draft.enableIpReputation })} />
                      <Choice pressed={draft.enableCommonRules} title="Common rule set" copy="Managed rule group for common web exploits." onClick={() => setDraft({ ...draft, enableCommonRules: !draft.enableCommonRules })} />
                      <Choice pressed={draft.enableKnownBadInputs} title="Known bad inputs" copy="Managed rule group for exploit payloads." onClick={() => setDraft({ ...draft, enableKnownBadInputs: !draft.enableKnownBadInputs })} />
                      <Choice pressed={draft.enableShieldAdvanced} title="Shield Advanced later" copy="Records the intent. Association happens after the load balancer exists, and needs a Shield Advanced subscription." onClick={() => setDraft({ ...draft, enableShieldAdvanced: !draft.enableShieldAdvanced })} />
                    </>
                  ) : null}
                </>
              ) : (
                <p className="hint">Continue. There is no internet ingress to protect.</p>
              )}
            </>
          ) : null}

          {step === 6 ? (
            <>
              <h2>Is an internal isolated network required?</h2>
              <p className="hint">Yes adds a second set of subnets as its own VPC. That network has no internet gateway. VPN, when on, attaches here. NAT stays on the external network, because a NAT gateway needs an internet gateway. Isolated means this network does not share the external internet path unless you connect them on the next step.</p>
              <div className="choice-grid two">
                <Choice pressed={!draft.secondOn} title="No internal network" copy="Only the first VPC." onClick={() => setDraft({ ...draft, secondOn: false, connectIngress: false, connectEgress: false })} />
                <Choice pressed={draft.secondOn} title="Internal isolated network" copy="Private subnets, no internet gateway. Reachable through VPN when VPN is on." onClick={() => setDraft({ ...draft, secondOn: true })} />
              </div>
              {draft.secondOn ? (
                <div className="grid-2">
                  <Field label="Internal CIDR" hint="Aligned /16, different from the first">
                    <input value={draft.second.cidr} onChange={(event) => setDraft({ ...draft, second: { ...draft.second, cidr: event.target.value } })} />
                  </Field>
                  <Field label="Internal name" hint="Short lowercase slug">
                    <input value={draft.second.name} onChange={(event) => setDraft({ ...draft, second: { ...draft.second, name: event.target.value } })} />
                  </Field>
                </div>
              ) : null}
            </>
          ) : null}

          {step === 7 ? (
            <>
              <h2>Should the internal network connect to the external subnets?</h2>
              <p className="hint">
                {draft.secondOn
                  ? "Connectivity peers the two networks and opens the workload port between the application groups. Leave both off to keep the internal network isolated."
                  : "There is no internal network, so there is nothing to connect."}
              </p>
              {draft.secondOn ? (
                <>
                  <Choice
                    pressed={draft.connectIngress}
                    title="Ingress from the external network"
                    copy="The external application group may reach the internal application group on the workload port."
                    onClick={() => setDraft({ ...draft, connectIngress: !draft.connectIngress })}
                  />
                  <Choice
                    pressed={draft.connectEgress}
                    title="Egress to the external network"
                    copy="The internal application group may reach the external application group on the workload port. Internet egress then uses the external NAT when NAT is on."
                    onClick={() => setDraft({ ...draft, connectEgress: !draft.connectEgress })}
                  />
                </>
              ) : (
                <p className="hint">Continue. The stack has one network.</p>
              )}
            </>
          ) : null}

          {step === 8 ? (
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

          {step === 9 ? (
            <>
              <h2>Where should the templates be published?</h2>
              <p className="hint">Nested stacks need https URLs. The console publishes network, crypto, document store, account baseline, tenant root, and the WAF template, then waits for you to confirm the tenant can read that prefix.</p>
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
                  <small>Phase A files, including tenant root and the WAF template.</small>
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

          {step === 10 ? (
            <>
              <h2>{install?.phase === "installed" ? "The network is in the account." : "Review the change set."}</h2>
              <p className="hint">
                {install?.phase === "installed"
                  ? `VPC ${install.vpcId}${install.secondVpcId ? ` and internal network ${install.secondVpcId}` : ""}.`
                  : "Phase A creates the VPC, the optional internal network, the Web ACL when WAF is on, the secrets key, both document stores, and the account baseline. Review the change set before it runs."}
              </p>
              <dl className="record facts-card">
                <div><dt>CIDR</dt><dd>{draft.vpcCidr}</dd></div>
                <div><dt>External gateway</dt><dd>{external ? "Yes" : "No"}{draft.enableNat ? " with NAT" : ""}</dd></div>
                <div><dt>Ports</dt><dd>{portSummary(draft)}</dd></div>
                <div><dt>VPN</dt><dd>{draft.vpnOn || draft.dxOn ? [draft.vpnOn ? "VPN" : "", draft.dxOn ? "Direct Connect" : ""].filter(Boolean).join(" · ") : "Off"}</dd></div>
                <div><dt>WAF</dt><dd>{draft.enableWaf && external ? `On · ${draft.wafRateLimit}/5 min` : "Off"}</dd></div>
                <div><dt>Internal network</dt><dd>{draft.secondOn ? draft.second.cidr : "None"}</dd></div>
                <div><dt>Connectivity</dt><dd>{draft.secondOn ? connectivitySummary(draft) : "None"}</dd></div>
                <div><dt>Bedrock</dt><dd>{draft.enableBedrock ? (draft.bedrockFips ? "FIPS endpoints" : "Standard endpoints") : "Off"}</dd></div>
                <div><dt>VPC</dt><dd>{install?.vpcId || "Not created"}</dd></div>
                {install?.secondVpcId ? <div><dt>Internal VPC</dt><dd>{install.secondVpcId}</dd></div> : null}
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

          {step < LAST ? (
            <div className="prompt-nav">
              <button className="btn" type="button" disabled={step === 0} onClick={() => { setFieldError(null); setStep(step - 1); }}>Back</button>
              <button className="btn primary" type="button" disabled={step === 0 && !namesReady} onClick={advance}>Continue</button>
            </div>
          ) : (
            <div className="prompt-nav">
              <button className="btn" type="button" onClick={() => setStep(9)}>Back</button>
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
    enableClickHouse: install?.enableClickHouse ?? true,
    enablePostgres: install?.enablePostgres ?? true,
    postgresPort: install?.postgresPort || 5432,
    secondOn: Boolean(install?.second),
    second: install?.second || { cidr: "10.80.0.0/16", name: "internal", exposure: "private" as const, enableNat: false, workloadPort: 443 },
    vpnOn: Boolean(install?.vpn),
    vpn: install?.vpn || { customerGatewayIp: "", customerGatewayBgpAsn: 65000, vpnGatewayAsn: 64512, routing: "bgp" as const, destinationCidr: "", destinationCidrExtra: "" },
    dxOn: Boolean(install?.directConnect),
    directConnect: install?.directConnect || { gatewayId: "", acceptRoleArn: "" },
    hybridClientCidr: install?.hybridClientCidr || "",
    enableHybridDns: install?.enableHybridDns || false,
    enableWaf: install?.enableWaf || false,
    wafRateLimit: install?.wafRateLimit || 2000,
    enableShieldAdvanced: install?.enableShieldAdvanced || false,
    enableIpReputation: install?.enableIpReputation ?? true,
    enableCommonRules: install?.enableCommonRules ?? true,
    enableKnownBadInputs: install?.enableKnownBadInputs ?? true,
    connectIngress: install?.connectIngress || false,
    connectEgress: install?.connectEgress || false,
    enableBedrock: install?.enableBedrock || Boolean(plan.bedrockListed),
    bedrockFips: install?.bedrockFips || false,
    releaseBucket: install?.releaseBucket || "red-rover-releases",
    releasePrefix: install?.releasePrefix || "tenant-platform/0.1.0",
  };
}

function entityOf(plan: PlanProps): string {
  return `net_${plan.clientId}_${plan.environmentId}`;
}

function portSummary(draft: Draft): string {
  const ports = [`${draft.workloadPort} edge to application`];
  if (draft.enableClickHouse) ports.push("ClickHouse 8123/8443/9000");
  if (draft.enablePostgres) ports.push(`Postgres ${draft.postgresPort}`);
  return ports.join(" · ");
}

function connectivitySummary(draft: Draft): string {
  if (!draft.connectIngress && !draft.connectEgress) return "Isolated";
  return [draft.connectIngress ? "Ingress" : "", draft.connectEgress ? "Egress" : ""].filter(Boolean).join(" · ");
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
  if (step === 2) {
    if (!Number.isInteger(Number(draft.workloadPort)) || Number(draft.workloadPort) < 1 || Number(draft.workloadPort) > 65535) return "Use a workload port from 1 to 65535.";
    if (draft.enablePostgres && (!Number.isInteger(Number(draft.postgresPort)) || Number(draft.postgresPort) < 1 || Number(draft.postgresPort) > 65535)) return "Use a Postgres port from 1 to 65535.";
  }
  if (step === 4) {
    if (draft.vpnOn && !IPV4.test(draft.vpn.customerGatewayIp)) return "Use the public IPv4 address of the VPN device.";
    if (draft.vpnOn && draft.vpn.customerGatewayBgpAsn === draft.vpn.vpnGatewayAsn) return "The customer ASN and the VPN gateway ASN must differ.";
    if (draft.vpnOn && draft.vpn.routing === "static" && !PREFIX.test(draft.vpn.destinationCidr)) return "Static VPN needs the on-premises prefix.";
    if (draft.dxOn && !DX.test(draft.directConnect.gatewayId)) return "Use the existing Direct Connect gateway id.";
    if (draft.hybridClientCidr && !PREFIX.test(draft.hybridClientCidr)) return "Use a hybrid prefix such as 192.168.0.0/16.";
    if (draft.enableHybridDns && (!draft.hybridClientCidr || (!draft.vpnOn && !draft.dxOn))) return "Hybrid DNS needs the client prefix and VPN or Direct Connect.";
  }
  if (step === 5 && draft.enableWaf && draft.exposure === "public-gateway" && Number(draft.wafRateLimit) < 100) return "Use a WAF rate limit of at least 100.";
  if (step === 6 && draft.secondOn) {
    if (!CIDR16.test(draft.second.cidr) || draft.second.cidr === draft.vpcCidr) return "The internal network needs its own aligned /16.";
  }
  if (step === 8 && draft.enableBedrock && !plan.bedrockAvailable) return "Bedrock needs EKS on this account.";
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
  const portsReady = step >= 2 || Boolean(install);
  const ports: string[] = [];
  if (portsReady) {
    ports.push(`Edge → application ${draft.workloadPort}`);
    if (draft.enableClickHouse) ports.push("Application → ClickHouse 8123/8443/9000");
    if (draft.enablePostgres) ports.push(`Application → Postgres ${draft.postgresPort}`);
  }
  return {
    account: plan.accountId || install?.accountId || "Account",
    region: plan.region || install?.region || "",
    cidr: show(1, addressed) ? draft.vpcCidr : "",
    zones: [draft.zoneA, draft.zoneB],
    vpc: show(1, addressed),
    tiers: show(1, addressed),
    exposureDecided: show(1, addressed),
    gateway: show(1, draft.exposure === "public-gateway" && addressed),
    ports: show(2, portsReady) ? ports : [],
    nat: show(3, draft.enableNat && addressed),
    endpoints: show(1, addressed),
    waf: show(5, draft.enableWaf && draft.exposure === "public-gateway" && (step >= 5 || Boolean(install))),
    wafRateLimit: draft.wafRateLimit,
    bedrock: show(8, draft.enableBedrock && (step >= 8 || Boolean(install))),
    bedrockFips: draft.bedrockFips,
    hybridDns: show(4, draft.enableHybridDns && (step >= 4 || Boolean(install))),
    hybrid: show(4, (step >= 4 || Boolean(install)) && (draft.vpnOn || draft.dxOn))
      ? [draft.vpnOn ? "VPN" : "", draft.dxOn ? "Direct Connect" : ""].filter(Boolean).join(" · ")
      : null,
    hybridOnInternal: Boolean(draft.secondOn && (draft.vpnOn || draft.dxOn)),
    second: show(6, draft.secondOn && (step >= 6 || Boolean(install)))
      ? { cidr: draft.second.cidr, name: draft.second.name }
      : null,
    connectIngress: draft.connectIngress && (step >= 7 || Boolean(install)),
    connectEgress: draft.connectEgress && (step >= 7 || Boolean(install)),
    phaseA: show(9, step >= 9 || Boolean(install)),
    activeStep: step,
    assembling,
    built,
  };
}
