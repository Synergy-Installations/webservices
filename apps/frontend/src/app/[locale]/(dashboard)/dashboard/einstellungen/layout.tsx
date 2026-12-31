import { SettingsPage } from "@com.synergy/frontend-ui/settings/SettingsPage";

/** Draws every section itself, so that nothing typed is lost between them. */
export default function Layout({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element {
  return <SettingsPage>{children}</SettingsPage>;
}
