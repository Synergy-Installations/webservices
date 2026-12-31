import { SignIn } from "@clerk/nextjs";
import AppSignIn from "@com.synergy/frontend-ui/app/AppSignIn";
import { CompanySign } from "../../../_components/CompanySign";
import { companyOfPage } from "../../../../lib/address/page";

export default function Page({ params }: { params: { locale: string } }) {
  const company = companyOfPage();
  return (
    <AppSignIn locale={params.locale}>
      <div className="flex flex-col items-center py-24">
        {company && <CompanySign address={company} />}
        <SignIn />
      </div>
    </AppSignIn>
  );
}
