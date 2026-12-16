import Link from "next/link";
import { ArrowRight } from "lucide-react";
import "./pilot-entry.css";

export default function AccountPanel({
  status,
  reason,
}: Readonly<{
  status: string;
  reason: string | null;
}>) {
  if (status === "checking")
    return (
      <p className="section-shell" role="status">
        Checking your account...
      </p>
    );
  if (status === "disabled")
    return (
      <section className="section-shell section">
        <h1>Accounts are not available.</h1>
        <Link href="/materials" className="text-link">
          Browse the Training Library
        </Link>
      </section>
    );
  return <Invitation issue={reason ?? status} />;
}
function Invitation({ issue }: Readonly<{ issue: string }>) {
  return (
    <>
      <section className="pilot-welcome">
        <div className="section-shell">
          <h1>
            Welcome to the new <span>HPC Learning Experience.</span>
          </h1>
          <p>
            Explore training materials, save your favorites, and pick up where
            you left off.
          </p>
        </div>
      </section>
      <section className="section-shell pilot-entry">
        <div>
          <h2>New here? We’ve got you covered.</h2>
          <p>
            Sign in through CILogon and we’ll create your Learning Hub account
            automatically. Yep, that’s it!
          </p>
          {issue === "unavailable" && (
            <p role="alert">
              Sign-in is temporarily unavailable. Please try again later.
            </p>
          )}
          {issue === "denied" && (
            <p role="alert">Sign-in was not completed. Please try again.</p>
          )}
          {issue === "expired" && (
            <p role="alert">Your session expired. Please sign in again.</p>
          )}
        </div>
        <div>
          <a className="button button--gold" href="/api/v1/auth/cilogon/login">
            Sign in with CILogon <ArrowRight aria-hidden size={20} />
          </a>
          <p>
            Or{" "}
            <Link className="text-link" href="/materials">
              continue as a guest
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
