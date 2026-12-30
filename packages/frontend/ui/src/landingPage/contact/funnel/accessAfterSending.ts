/**
 * What happens with the login after a questionnaire is sent:
 * - "dashboard": logged in with the address that was entered.
 * - "stay": logged in with another address, e.g. the office for a customer.
 *   The login is never ended, and the other person gets no code they did not
 *   ask for; the visitor goes on to the confirmation page.
 * - "login": not logged in, so the address gets a code.
 */
export function accessAfterSending(
  ownAddresses: readonly string[] | null,
  entered: string
): "dashboard" | "stay" | "login" {
  if (!ownAddresses) return "login";
  const plain = (address: string) => address.trim().toLowerCase();
  return ownAddresses.some((address) => plain(address) === plain(entered))
    ? "dashboard"
    : "stay";
}
