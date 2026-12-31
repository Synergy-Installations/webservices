import { Link } from "@com.synergy/frontend-shared-internationalization/routing";
import { Mail, MapPin, Phone } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Card } from "../../shared/page/Card";
import { focusRing, linkClasses } from "../../shared/page/classes";
import {
  addressLine,
  mailHref,
  mapsHref,
  SYNERGIE_CONTACT,
  telHref,
} from "./contactLinks";
import { useT } from "../../shared/language/useT";

export interface Contact {
  name: string;
  phone: string;
  email: string;
  address: string;
}

const ContactLine = ({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: LucideIcon;
  /** For screen readers: what the link does. */
  label: string;
  value: string;
  href: string | null;
}) => {
  const classes = "flex min-h-[44px] items-center gap-3 rounded-lg px-2 -mx-2";
  const content = (
    <>
      <Icon className="h-5 w-5 shrink-0 text-gray-500" aria-hidden />
      <span className="sr-only">{label}: </span>
      <span className="min-w-0 break-words">{value}</span>
    </>
  );
  return href ? (
    <a
      href={href}
      {...(href.startsWith("https:") && {
        target: "_blank",
        rel: "noreferrer",
      })}
      className={`${classes} font-medium text-cyan-700 hover:bg-gray-50 hover:underline ${focusRing}`}
    >
      {content}
    </a>
  ) : (
    <p className={classes}>{content}</p>
  );
};

const ContactBlock = ({
  heading,
  contact,
}: {
  heading?: string;
  contact: Contact;
}) => {
  const t = useT();
  const { name, phone, email, address } = contact;
  return (
    <div>
      {heading && (
        <h3 className="text-sm font-medium text-gray-600">{heading}</h3>
      )}
      {name && <p className="mb-1 font-semibold text-gray-900">{name}</p>}
      {phone && (
        <ContactLine
          icon={Phone}
          label={t("Anrufen")}
          value={phone}
          href={telHref(phone)}
        />
      )}
      {email && (
        <ContactLine
          icon={Mail}
          label={t("E-Mail schreiben")}
          value={email}
          href={mailHref(email)}
        />
      )}
      {address && (
        <ContactLine
          icon={MapPin}
          label={t("Auf der Karte ansehen")}
          value={addressLine(address)}
          href={mapsHref(address)}
        />
      )}
    </div>
  );
};

/**
 * „Kontakt“: the office sees the customer. Everyone else first sees how to
 * reach the company (SYNERGIE, unless the project belongs to another one),
 * then the details of the customer.
 */
export const ContactCard = ({
  customer,
  company = SYNERGIE_CONTACT,
  isOffice,
  isCustomer,
  contactId,
  className,
}: {
  customer: Contact;
  /** Whom to ask. */
  company?: Omit<Contact, "address">;
  isOffice: boolean;
  isCustomer: boolean;
  /** Its page in „Kontakte“, for who may open it. */
  contactId?: string;
  className?: string;
}) => {
  const t = useT();
  const hasCustomer = Object.values(customer).some(Boolean);
  return (
    <Card
      title={t(isOffice ? "Kontakt" : "Fragen? Wir sind für Sie da")}
      icon={Phone}
      className={className}
    >
      {!isOffice && <ContactBlock contact={{ ...company, address: "" }} />}
      {hasCustomer ? (
        <div className={isOffice ? "" : "mt-3 border-t border-gray-100 pt-3"}>
          <ContactBlock
            heading={t(
              isOffice ? undefined : isCustomer ? "Ihre Angaben" : "Kunde"
            )}
            contact={customer}
          />
        </div>
      ) : (
        isOffice && (
          <p className="text-sm text-gray-600">
            {t(
              "Noch keine Kontaktdaten. Sie können sie bei „Alle Angaben“ eintragen."
            )}
          </p>
        )
      )}
      {contactId && (
        <Link
          href={`/dashboard/kontakte/${contactId}`}
          className={`mt-2 inline-block py-1 text-sm ${linkClasses}`}
        >
          {t("Alles zu diesem Kontakt")}
        </Link>
      )}
    </Card>
  );
};

export default ContactCard;
