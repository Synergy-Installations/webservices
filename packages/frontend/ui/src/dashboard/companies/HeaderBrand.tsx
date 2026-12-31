"use client";

import Image from "next/image";
import { ImageLoader } from "@com.synergy/frontend-ui/ImageLoader";
import { useGetMeQuery } from "@com.synergy/frontend-backend-dashboard/meApi";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { CompanyMark } from "./CompanyMark";

export interface HeaderCompany {
  id: string;
  name: string;
  logo?: string;
}

/**
 * Logo and name at the top left. SYNERGIE looks as always, unless it
 * uploaded a logo.
 */
export const HeaderBrand = ({
  byAddress,
}: {
  /** The company of the address, known before anybody is. */
  byAddress?: HeaderCompany | null;
}) => {
  const me = useGetMeQuery().data?.data;
  const company = me
    ? { ...me.company, logo: me.look?.logo }
    : (byAddress ?? null);
  if (company && (company.logo || !isOperatorId(company.id))) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <CompanyMark company={company} className="h-9 w-9" />
        <span className="hidden max-w-[12rem] truncate text-lg font-semibold sm:block lg:hidden xl:block">
          {company.name}
        </span>
      </span>
    );
  }
  return (
    <>
      <div className="">
        <Image
          loader={ImageLoader}
          src="/frontend/landingPage/icons/Synergie-montagen-icon.svg"
          width={42}
          height={25}
          alt="Logo"
        />
      </div>
      <div className="self-center inline-flex gap-1 text-xl font-semibold sm:text-2xl dark:text-white truncate">
        Synergie
        <span className="hidden xs:block lg:hidden xl:block">Webservices</span>
      </div>
    </>
  );
};

export default HeaderBrand;
