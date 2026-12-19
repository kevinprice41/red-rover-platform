export type DiagramModel = {
  account: string;
  region: string;
  cidr: string;
  zones: [string, string];
  vpc: boolean;
  tiers: boolean;
  exposureDecided: boolean;
  gateway: boolean;
  nat: boolean;
  endpoints: boolean;
  bedrock: boolean;
  bedrockFips: boolean;
  hybridDns: boolean;
  hybrid: string | null;
  second: { cidr: string; exposure: string; nat: boolean } | null;
  phaseA: boolean;
  activeStep: number;
  assembling: boolean;
  built: number;
};

const PLATFORM_ENDPOINTS = [
  "S3 gateway",
  "KMS",
  "Secrets Manager",
  "CloudWatch Logs",
  "ECR API",
  "ECR Docker",
  "EKS",
  "EKS Auth",
  "EC2",
  "STS",
  "ELB",
  "SSM",
  "SSM messages",
  "EC2 messages",
];

export function NetworkDiagram({
  state,
  onFocus,
}: {
  state: DiagramModel;
  onFocus: (step: number) => void;
}) {
  const runtime = state.bedrockFips ? "bedrock-runtime-fips" : "bedrock-runtime";
  const control = state.bedrockFips ? "bedrock-fips" : "bedrock";

  return (
    <figure
      className="netmap"
      data-assembling={state.assembling ? "true" : "false"}
      data-built={state.built}
      data-step={state.activeStep}
      aria-label="Network architecture"
    >
      <figcaption>
        <button type="button" className="net-jump" onClick={() => onFocus(0)}>
          Account {state.account}
        </button>
        <span>{state.region || "Region"}</span>
      </figcaption>

      <div className="net-region">
        <p className="net-region-label">Region {state.region || "not chosen"}</p>

        <div className={`net-path${state.exposureDecided ? " is-on" : ""}`} data-active={state.activeStep === 2 ? "true" : "false"}>
          {state.exposureDecided ? (
            <>
              <button type="button" className="net-node internet is-on" onClick={() => onFocus(2)}>
                {state.gateway ? "Internet" : "Private clients"}
              </button>
              <span className="net-wire" aria-hidden="true" />
              <button
                type="button"
                className={`net-node igw${state.gateway ? " is-on" : " is-reserved"}`}
                onClick={() => onFocus(2)}
              >
                {state.gateway ? "Internet gateway" : "Edge reserved"}
              </button>
              <span className="net-wire" aria-hidden="true" />
            </>
          ) : (
            <div className="net-slot">Internet path appears after exposure is chosen</div>
          )}
        </div>

        <div className={`net-vpc${state.vpc ? " is-on" : ""}`} data-active={state.activeStep === 1 ? "true" : "false"}>
          <header>
            <button type="button" className="net-jump" onClick={() => onFocus(1)}>
              VPC {state.cidr || "CIDR not chosen"}
            </button>
            <small>Four tiers carved from this /16. Data holds ClickHouse and the graph. Application holds the APIs.</small>
          </header>

          {state.vpc ? (
            <div className="net-zones">
              {state.zones.map((zone, index) => (
                <section className="net-zone" key={zone} style={{ animationDelay: `${index * 90}ms` }}>
                  <b>{zone}</b>
                  <Tier
                    kind="edge"
                    on={state.tiers}
                    title="Edge"
                    detail={state.gateway ? "Public subnet" : "Addresses reserved"}
                    extra={state.nat ? "NAT gateway" : state.gateway ? "Internet route" : null}
                    delay={index * 90}
                    onClick={() => onFocus(2)}
                  />
                  <Tier
                    kind="app"
                    on={state.tiers}
                    title="Application"
                    detail="API, system, admin"
                    extra={state.nat ? "Default route to NAT" : "No default route"}
                    gateway={state.endpoints ? "S3 gateway" : null}
                    delay={index * 90 + 40}
                    onClick={() => onFocus(1)}
                  />
                  <div
                    className={`tier endpoint${state.endpoints ? " is-on" : ""}`}
                    data-active={state.activeStep === 5 ? "true" : "false"}
                    style={{ animationDelay: `${index * 90 + 80}ms` }}
                  >
                    <button type="button" className="net-jump" onClick={() => onFocus(state.bedrock ? 5 : 1)}>
                      Endpoints
                    </button>
                    <small>Private subnet · no default route</small>
                    {state.endpoints ? (
                      <ul className="endpoint-chips">
                        {PLATFORM_ENDPOINTS.map((name, chip) => (
                          <li key={name} style={{ animationDelay: `${chip * 28}ms` }}>{name}</li>
                        ))}
                        {state.hybridDns ? <li className="is-new">Hybrid DNS</li> : null}
                      </ul>
                    ) : null}
                  </div>
                  <Tier
                    kind="data"
                    on={state.tiers}
                    title="Data"
                    detail="ClickHouse, graph"
                    extra="No default route"
                    gateway={state.endpoints ? "S3 gateway" : null}
                    delay={index * 90 + 120}
                    onClick={() => onFocus(1)}
                  />
                </section>
              ))}
            </div>
          ) : (
            <p className="net-empty">Choose the /16 and the two Availability Zones. The VPC, both zones, and the four tiers grow from that choice.</p>
          )}

          {state.bedrock ? (
            <div className="bedrock-row" data-active={state.activeStep === 5 ? "true" : "false"}>
              <button type="button" className="bedrock-node is-on" onClick={() => onFocus(5)}>
                <b>Bedrock Runtime</b>
                <small>{runtime} · private DNS · ENI in both zones</small>
              </button>
              <button type="button" className="bedrock-node is-on" onClick={() => onFocus(5)}>
                <b>Bedrock control plane</b>
                <small>{control} · private DNS · ENI in both zones</small>
              </button>
            </div>
          ) : state.endpoints && state.activeStep >= 5 ? (
            <p className="net-empty">Bedrock endpoints are off. The endpoint subnets keep the platform APIs only.</p>
          ) : null}

          {state.hybrid ? (
            <button type="button" className="net-node hybrid is-on" onClick={() => onFocus(4)}>
              Virtual private gateway · {state.hybrid}
            </button>
          ) : null}
        </div>

        {state.second ? (
          <div className="net-peer-block" data-active={state.activeStep === 3 ? "true" : "false"}>
            <span className="net-peer-wire" aria-hidden="true">Peering</span>
            <button type="button" className="net-peer is-on" onClick={() => onFocus(3)}>
              <b>Peered VPC {state.second.cidr}</b>
              <small>
                {state.second.exposure === "public-gateway" ? "Own internet gateway" : "Private"}
                {state.second.nat ? " · NAT" : ""}
                {state.bedrock ? " · Bedrock stays on the first VPC" : ""}
              </small>
              <span className="peer-tiers">
                <i>Edge</i><i>Application</i><i>Endpoints</i><i>Data</i>
              </span>
            </button>
          </div>
        ) : null}

        {state.phaseA ? (
          <div className="phase-a" data-active={state.activeStep >= 6 ? "true" : "false"}>
            <p>Phase A also creates</p>
            <ul>
              <li>Secrets key</li>
              <li>Environment store</li>
              <li>Design-assets store</li>
              <li>Account baseline</li>
            </ul>
          </div>
        ) : null}
      </div>
    </figure>
  );
}

function Tier({
  kind,
  on,
  title,
  detail,
  extra,
  gateway,
  delay,
  onClick,
}: {
  kind: string;
  on: boolean;
  title: string;
  detail: string;
  extra: string | null;
  gateway?: string | null;
  delay: number;
  onClick: () => void;
}) {
  return (
    <div className={`tier ${kind}${on ? " is-on" : ""}`} style={{ animationDelay: `${delay}ms` }}>
      <button type="button" className="net-jump" onClick={onClick}>
        {title}
      </button>
      <small>{detail}</small>
      {extra ? <em>{extra}</em> : null}
      {gateway ? <em>{gateway}</em> : null}
    </div>
  );
}
