import { ClerkProvider } from "@clerk/nextjs";
import type { CompanyAddressInfo } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { lookVariables } from "@com.synergy/frontend-backend-dashboard/companies/look";

/**
 * Everything under the address of a company: its colours, and nothing of the
 * website of the operator (company data for Google, cookie banner,
 * tracking). Without tracking there is nothing to agree to.
 */
export const CompanyDocument = ({
  address,
  host,
  website,
  locale,
  children,
}: {
  address: CompanyAddressInfo;
  host: string;
  /** „https://synergie.cc“: where people sign in for an own domain. */
  website: string;
  locale: string;
  children: React.ReactNode;
}) => {
  const page = (
    <html
      lang={locale}
      className="scroll-smooth"
      style={lookVariables(address.look) as React.CSSProperties}
    >
      <body className="relative">{children}</body>
    </html>
  );
  if (!address.isOwnDomain) return <ClerkProvider>{page}</ClerkProvider>;
  // Only questionnaires: nobody signs in, and Clerk does not know the domain.
  if (!address.dashboard) return page;
  return (
    <ClerkProvider
      isSatellite
      domain={host}
      signInUrl={`${website}/${locale}/sign-in`}
      signUpUrl={`${website}/${locale}/sign-up`}
    >
      {page}
    </ClerkProvider>
  );
};

export default CompanyDocument;
