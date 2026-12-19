import type { ComponentProps } from "react";
import type { ExperienceDocument, LogLine } from "../../shared/model";
import { AcceptanceRecord, ActivityLog, ProofPath, ReleasePublisher, type Action } from "../components";

export function ProofPage({ document, onAction }: { document: ExperienceDocument; onAction: Action }) {
  const publisher = document.slots.publisher.props as ComponentProps<typeof ReleasePublisher>;
  const vended = document.slots.vended.props as ComponentProps<typeof ProofPath>;
  const owned = document.slots.owned.props as ComponentProps<typeof ProofPath>;
  const acceptance = document.slots.acceptance.props as ComponentProps<typeof AcceptanceRecord>;
  const activity = document.slots.activity.props as { lines: LogLine[] };
  return (
    <>
      <header className="mast">
        <p className="kicker">Foundation proof</p>
        <h1>Prove the release <em>both ways</em>.</h1>
        <p className="lede">
          The same template URLs install in the vended account and in an account you already own. Different stack ids, one release. Then upgrade both, and delete only the proof stacks.
        </p>
      </header>
      <ReleasePublisher {...publisher} onAction={onAction} />
      <div className="proof">
        <ProofPath {...vended} onAction={onAction} />
        <ProofPath {...owned} onAction={onAction} />
      </div>
      <AcceptanceRecord {...acceptance} />
      <ActivityLog lines={activity.lines} />
    </>
  );
}
