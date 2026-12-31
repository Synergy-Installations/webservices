import { SignIn } from "@clerk/nextjs";
import AppSignIn from "@com.synergy/frontend-ui/app/AppSignIn";
import { CompanySign } from "../../../_components/CompanySign";
import { companyOfPage } from "../../../../lib/address/page";

export default function Page() {
  const company = companyOfPage();
  return (
    <AppSignIn>
      <div className="flex flex-col items-center py-24">
        {company && <CompanySign address={company} />}
        <SignIn />
      </div>
    </AppSignIn>
  );
}
