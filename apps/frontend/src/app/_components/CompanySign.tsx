import type { CompanyAddressInfo } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { logoPath } from "@com.synergy/frontend-backend-dashboard/companies/logoAddress";

/** Above the sign-in under the address of a company: where people are. */
export const CompanySign = ({ address }: { address: CompanyAddressInfo }) => {
  const logo = logoPath(address.id, address.look.logo);
  return (
    <div className="mb-6 flex flex-col items-center gap-3 px-4 text-center">
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt=""
          className="max-h-16 max-w-[14rem] object-contain"
        />
      )}
      <p className="text-xl font-semibold text-gray-900">{address.name}</p>
    </div>
  );
};

export default CompanySign;
