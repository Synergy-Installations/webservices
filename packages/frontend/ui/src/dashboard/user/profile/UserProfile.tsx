"use client";

import { UserProfile as UserProfileClerk } from "@clerk/nextjs";
import { useLocale } from "next-intl";

/** „Anmeldung und Sicherheit“ of Clerk: password, connected accounts. */
export const UserProfile = () => {
  // Has to be where the page is, or its own tabs lead nowhere.
  const path = `/${useLocale()}/dashboard/user/profile`;
  return (
    <div className="pt-12 h-screen flex items-center justify-center">
      <UserProfileClerk
        path={path}
        fallback={
          <div className="animate-pulse flex flex-col items-center space-y-4">
            <div className="w-24 h-24 bg-gray-300 rounded-full"></div>
            <div className="w-48 h-6 bg-gray-300 rounded"></div>
            <div className="w-32 h-6 bg-gray-300 rounded"></div>
          </div>
        }
      />
    </div>
  );
};

export default UserProfile;
