"use client";
import { SubmitPage } from "../../submits/detail/SubmitPage";

/* eslint-disable-next-line */
export interface VaultsListSidecarProps {
  children?: React.ReactNode;
  params: { id: string; vaultId?: string };
}

/**
 * Frame of a page inside one folder. Like a file manager: the folders have
 * their own page, inside a folder there is a way back instead of a list.
 */
export const VaultsListSidecar = ({
  children,
  params,
}: VaultsListSidecarProps) => (
  <SubmitPage submitId={params.id}>{children}</SubmitPage>
);

export default VaultsListSidecar;
