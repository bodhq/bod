import type { ComponentPropsWithoutRef } from "react";

type GridProps = {
  layout?: "fields" | "filters";
} & (
  | ({ as?: "div" } & Omit<ComponentPropsWithoutRef<"div">, "className">)
  | ({ as: "fieldset" } & Omit<ComponentPropsWithoutRef<"fieldset">, "className">)
);

// pro souvisejici pole nejvyse ve dvou sloupcich, samostatne filtry pouzivaji celou sirku.
// spolecny popisek nebo zakaz uprav patri na fieldset. akce vedle filtru patri do PanelToolbar.
export function FormGrid({ layout = "fields", ...props }: GridProps) {
  if (props.as === "fieldset") {
    const { as: Fieldset, ...attributes } = props;
    return <Fieldset {...attributes} className="ui-form-grid" data-layout={layout} />;
  }
  const { as: Container = "div", ...attributes } = props;
  return <Container {...attributes} className="ui-form-grid" data-layout={layout} />;
}
