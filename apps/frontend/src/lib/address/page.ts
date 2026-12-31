/** For pages and layouts: what the middleware found out about the address. */
import { headers } from "next/headers";
import {
  ADDRESS_HEADER,
  type CompanyAddressInfo,
  readAddress,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { siblingOrigin } from "./companyPages";

/** The company whose address this is; null on the website of the operator. */
export const companyOfPage = (): CompanyAddressInfo | null =>
  readAddress(headers().get(ADDRESS_HEADER));

/** „https://synergie.cc“, while developing „http://localhost:3000“. */
export const operatorWebsite = (): string =>
  siblingOrigin({
    host: headers().get("host") ?? "",
    protocol:
      headers().get("x-forwarded-proto")?.split(",")[0].trim() === "http"
        ? "http"
        : "https",
  });
