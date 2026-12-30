import { notFound, redirect } from "next/navigation";
import {
  contactFileUrl,
  isContactFormPath,
} from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";

/**
 * Where the mail about the contact form links to: whoever is not logged in
 * logs in first (middleware), then the file opens. The route checks who may.
 */
export default function Page({
  searchParams,
}: {
  searchParams: { file?: string | string[] };
}) {
  const { file } = searchParams;
  if (typeof file !== "string" || !isContactFormPath(file)) notFound();
  redirect(contactFileUrl(file));
}
