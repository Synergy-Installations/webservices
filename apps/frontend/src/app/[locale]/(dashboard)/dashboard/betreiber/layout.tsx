import { OperatorPage } from "@com.synergy/frontend-ui/operator/OperatorPage";

/** Draws every section itself, so that nothing typed is lost between them. */
export default function Layout({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element {
  return <OperatorPage>{children}</OperatorPage>;
}
