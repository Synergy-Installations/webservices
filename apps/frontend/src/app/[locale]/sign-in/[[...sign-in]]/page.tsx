import { SignIn } from "@clerk/nextjs";
import AppSignIn from "@com.synergy/frontend-ui/app/AppSignIn";

export default function Page() {
  return (
    <AppSignIn>
      <div className="flex justify-center py-24">
        <SignIn />
      </div>
    </AppSignIn>
  );
}
