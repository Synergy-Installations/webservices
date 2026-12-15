/** Who sends a plan. The same check runs in the browser and on the server. */
export interface PvContact {
  name: string;
  email: string;
  phone: string;
  /** Where the system will stand; optional. */
  address: string;
  message: string;
}

const LIMITS: Record<keyof PvContact, number> = {
  name: 200,
  email: 200,
  phone: 200,
  address: 200,
  message: 2000,
};

/** The field that is missing or wrong, else null. */
export function contactProblem(
  contact: PvContact
): "name" | "email" | "phone" | null {
  if (contact.name.trim().length < 2) return "name";
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(contact.email.trim())) {
    return "email";
  }
  return contact.phone.replace(/\D/g, "").length < 5 ? "phone" : null;
}

/** Contact details from a request: trimmed and cut, or null if incomplete. */
export function parseContact(input: unknown): PvContact | null {
  if (typeof input !== "object" || input === null) return null;
  const values = input as Record<string, unknown>;
  const read = (key: keyof PvContact): string => {
    const value = values[key];
    return typeof value === "string" ? value.trim().slice(0, LIMITS[key]) : "";
  };
  const contact: PvContact = {
    // A line break has no place in a subject line or an address.
    name: read("name").replace(/\s+/g, " "),
    email: read("email"),
    phone: read("phone").replace(/\s+/g, " "),
    address: read("address").replace(/\s+/g, " "),
    message: read("message"),
  };
  return contactProblem(contact) ? null : contact;
}
