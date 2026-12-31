import { PersonalPage } from "@com.synergy/frontend-ui/personal/PersonalPage";

/** Draws every section itself, so that nothing typed is lost between them. */
export default function Layout({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element {
  return <PersonalPage>{children}</PersonalPage>;
}
