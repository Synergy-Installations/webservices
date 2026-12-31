/**
 * The operator (SYNERGIE) is a company like every other and the only one that
 * always exists. Documents without `tenantId` are from the time before there
 * were several companies and belong to it.
 *
 * Also for the browser. Everything else about companies on the server:
 * companyContext.ts.
 */
export const OPERATOR_ID = "synergie";

/** Website and dashboard of the operator. */
export const OPERATOR_ORIGIN = "https://synergie.cc";

export const isOperatorId = (companyId: string | null | undefined): boolean =>
  companyId === OPERATOR_ID;
