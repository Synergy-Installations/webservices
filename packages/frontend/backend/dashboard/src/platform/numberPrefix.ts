/**
 * What an invoice number may begin with („RE“ in „RE-2027-0004“). In a file
 * of its own, so that the list of functions needs nothing of the invoices.
 */
export const isNumberPrefix = (prefix: string): boolean =>
  /^[A-Za-z0-9]{0,8}$/.test(prefix.trim());
