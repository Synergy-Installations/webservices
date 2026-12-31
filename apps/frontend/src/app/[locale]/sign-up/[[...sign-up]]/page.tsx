import { SignUp } from "@clerk/nextjs";
import { CompanySign } from "../../../_components/CompanySign";
import { companyOfPage } from "../../../../lib/address/page";

export default function Page() {
  const company = companyOfPage();
  return (
    <div className="flex flex-col items-center py-24">
      {company && <CompanySign address={company} />}
      <SignUp />
    </div>
  );
}
