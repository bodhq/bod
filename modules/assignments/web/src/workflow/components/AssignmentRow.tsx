import type { ReactNode } from "react";

import { NavigationButton, Skeleton, ValueText } from "@bod/core";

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
      group?: string | null;
      onOpen: () => void;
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
            <div className="assignment-heading">
              <h4 className="ui-item-title">
                <NavigationButton
                  size="default"
                  className="assignment-title"
                  aria-haspopup="dialog"
                  onClick={props.onOpen}
                >
                  {props.group && <ValueText kind="group">{props.group}</ValueText>}
                  <span>{props.title}</span>
                </NavigationButton>
              </h4>
              {props.byline && (
                <span className="assignment-byline">
                  <ValueText>{props.byline}</ValueText>
                </span>
              )}
            </div>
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
