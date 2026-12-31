/** Reads and writes the „Firmendaten“ of the company. Server only. */
import CompanySettings, {
  COMPANY_SETTINGS_ID,
} from "../db/models/companySettings";
import { dbConnect } from "../db/utils/mongodb";
import { Company, readCompany } from "./company";
import { ownDocumentId } from "./perCompany";

/** Empty fields as long as nobody filled them in. */
export async function loadCompany(): Promise<Company> {
  await dbConnect();
  return readCompany(
    await CompanySettings.findById(ownDocumentId(COMPANY_SETTINGS_ID)).lean()
  );
}

/** Stores the (checked) data and returns what it replaced. */
export async function saveCompany(next: Company): Promise<Company> {
  await dbConnect();
  return readCompany(
    await CompanySettings.findOneAndUpdate(
      { _id: ownDocumentId(COMPANY_SETTINGS_ID) },
      { $set: { ...next, updatedAt: new Date() } },
      { upsert: true, new: false }
    ).lean()
  );
}
