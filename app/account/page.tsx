"use client";

import { useEffect, useState } from "react";
import AccountPanel from "@/features/auth/AccountPanel";
import { useSession } from "@/features/auth/SessionProvider";
import LearnerProfilePanel from "@/features/my-learning/LearnerProfilePanel";

export default function AccountsPage() {
  const { status, account, privateRequest } = useSession();
  const [callbackStatus, setCallbackStatus] = useState<string | null>(null);
  useEffect(() => {
    setCallbackStatus(
      new URLSearchParams(window.location.search).get("status"),
    );
  }, []);
  if (!account || !privateRequest)
    return <AccountPanel status={status} reason={callbackStatus} />;
  return <LearnerProfilePanel key={account.id} />;
}
