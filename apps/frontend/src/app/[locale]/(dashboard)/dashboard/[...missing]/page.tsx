import { notFound } from "next/navigation";

/** Every address below /dashboard without a page of its own. */
export default function Page(): never {
  notFound();
}
