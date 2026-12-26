import type { ReactNode } from "react";

import { Skeleton } from "@bod/core";

import { Deadline } from "./Deadline";

// termin, obsah a akce drzi stejne sloupce i pri nacitani
type AssignmentRowProps =
  | { pending: true }
  | {
      pending?: false;
      due: string;
      overdue?: boolean;
      title: string;
      byline: string;
      children: ReactNode;
      actions: ReactNode;
    };

export function AssignmentRow(props: AssignmentRowProps) {
  return (
    <li className="ui-record-row assignment-card">
      {props.pending ? (
        <Skeleton count={2} />
      ) : (
        <Deadline due={props.due} overdue={props.overdue} />
      )}
      <div className="assignment-copy">
        {props.pending ? (
          <>
            <Skeleton variant="title" />
            <Skeleton />
          </>
        ) : (
          <>
            <h4 className="ui-item-title">{props.title}</h4>
            <p className="assignment-byline">{props.byline}</p>
            {props.children}
          </>
        )}
      </div>
      <div className="page-actions">
        {props.pending ? <Skeleton variant="control" /> : props.actions}
      </div>
    </li>
  );
}
