/** 37.5 → „37,5“ */
export const amountText = (quantity: number): string =>
  quantity.toLocaleString("de-AT", { maximumFractionDigits: 3 });

/** The same for a field to type in: without the dot of the thousands. */
export const typedAmount = (quantity: number): string =>
  String(quantity).replace(".", ",");
