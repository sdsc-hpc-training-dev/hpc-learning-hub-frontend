"use client";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { UserRound, LockKeyhole, Bell } from "lucide-react";
import { useSession } from "@/features/auth/SessionProvider";
import { useLearnerProfile } from "./LearnerProfileProvider";
import { type LearnerProfile, type ProfilePatch } from "./api";
import {
  groups,
  validName,
  normalizeName,
  vocabularyVersion,
  type Choices,
} from "./vocabulary";
import {
  Options,
  Preferences,
  questions,
  message,
  icons,
  selectedLabels,
  answersFor,
  labels,
} from "./Preferences";

// eslint-disable-next-line max-lines-per-function -- Keep the link fragment and explicit confirmation in one component.
function Confirmation({
  profile,
  refresh,
}: Readonly<{
  profile: LearnerProfile;
  refresh: () => void;
}>) {
  const { privateRequest } = useSession();
  const [link, setLink] = useState<{ addressVersion: number; proof: string }>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const proof = params.get("confirm");
    if (proof) {
      setLink({ addressVersion: Number(params.get("version")), proof });
      history.replaceState(history.state, "", location.pathname);
    }
  }, []);
  if (!privateRequest || !profile.additionalEmail) return null;
  if (profile.additionalVerified) return <p>Additional email confirmed.</p>;
  async function send() {
    if (!privateRequest || busy) return;
    setBusy(true);
    try {
      await privateRequest(
        link ? "/me/profile/verification/confirm" : "/me/profile/verification",
        {
          method: "POST",
          body: JSON.stringify(
            link ?? { addressVersion: profile.addressVersion },
          ),
        },
      );
      if (link) refresh();
      else
        setStatus(
          "Check your inbox. The confirmation link expires in one hour.",
        );
    } catch {
      setStatus(
        link
          ? "This link can’t be used. Request another confirmation link."
          : "We couldn’t send a link. Please try again later.",
      );
      setLink(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <p>Unconfirmed: {profile.additionalEmail}</p>
      <button
        type="button"
        disabled={busy}
        className="text-link"
        onClick={() => void send()}
      >
        {link ? "Confirm additional email" : "Send confirmation link"}
      </button>
      <p role="status">{status}</p>
    </div>
  );
}

function validEmail(value: string) {
  if (!value) return true;
  const parts = value.split("@");
  if (value.length > 254 || parts.length !== 2 || /\s/.test(value) || !parts[0])
    return false;
  const domain = parts[1].split(".");
  return domain.length > 1 && domain.every(Boolean);
}
function action(step: number) {
  if (step < 0) return "Save changes";
  if (step === 0) return "Continue";
  return step === 5 ? "Finish" : "Next";
}
function duration(step: number, answered: boolean) {
  if (!step) return 3825;
  return answered ? 2775 : 2100;
}
function ProfileReview({ profile }: Readonly<{ profile: LearnerProfile }>) {
  const names = new Map<string, string>(
    groups.map((g, i) => [g, labels.at(i) ?? g]),
  );
  return (
    <>
      {profile.previousName && (
        <p>
          Your previous name was <bdi>{profile.previousName}</bdi>. Please enter
          a preferred name with 3 to 50 letters and spaces.
        </p>
      )}
      {profile.preferencesAvailable && !!profile.previousChoices?.length && (
        <section>
          <h3>Review your earlier choices</h3>
          <p>
            Some options have changed. Your earlier answers stay on file unless
            you replace them in that section.
          </p>
          <ul>
            {profile.previousChoices.map(({ group, values }) => (
              <li key={group}>
                {names.get(group) ?? group}:{" "}
                {values.join(", ") || "No longer available"}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Reminders({ deadline }: Readonly<{ deadline: string | null }>) {
  return (
    <details>
      <summary>
        <Bell size={16} aria-hidden /> Account reminders
      </summary>
      <p>
        Sign in at least once every 12 months to keep your account and saved
        work. We’ll send reminders 30, 7, 2 and 1 day before deletion.
      </p>
      {deadline ? (
        <p>Scheduled deletion: {new Date(deadline).toUTCString()}</p>
      ) : (
        <p>Your inactivity deadline is unavailable.</p>
      )}
    </details>
  );
}
// eslint-disable-next-line complexity, max-lines-per-function -- Account editing and onboarding share a single validated form and draft.
function ProfileForm({
  profile,
  save,
  refresh,
}: Readonly<{
  profile: LearnerProfile;
  save: (patch: ProfilePatch) => Promise<LearnerProfile>;
  refresh: () => void;
}>) {
  const router = useRouter();
  const [name, setName] = useState(profile.displayName ?? "");
  const [email, setEmail] = useState(profile.additionalEmail ?? "");
  const [touched, touch] = useState(false);
  const [choices, change] = useState<Choices>(profile.preferences);
  const [step, move] = useState(profile.setupComplete ? -1 : 0);
  const [feedback, show] = useState<{ text: string[]; delay: number }>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [success, notify] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const normalized = normalizeName(name);
  const valid = validName(normalized);
  const first = normalized.split(" ")[0];
  const emailOK = validEmail(email.trim());
  const optional =
    profile.preferencesAvailable &&
    profile.vocabularyVersion === vocabularyVersion;
  const group = groups[step - 1];
  const Icon = icons.at(step) ?? UserRound;
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => {
      if (step === 5 || !optional) {
        window.location.assign("/my-learning");
        return;
      }
      move(step + 1);
      show(undefined);
    }, feedback.delay);
    return () => {
      clearTimeout(timer);
    };
  }, [feedback, step, optional]);
  useEffect(() => {
    if (step > 0 && !feedback) heading.current?.focus();
  }, [step, feedback]);
  function editedChoices() {
    if (step >= 0 || !optional) return {};
    const preferences = Object.fromEntries(
      groups
        .filter(
          (g) =>
            JSON.stringify(answersFor(choices, g)) !==
            JSON.stringify(answersFor(profile.preferences, g)),
        )
        .map((g) => [g, answersFor(choices, g)]),
    );
    return Object.keys(preferences).length
      ? { preferences, vocabularyVersion }
      : {};
  }
  async function saveContact() {
    const updated = await save({
      displayName: normalized,
      additionalEmail: email.trim() || null,
      ...editedChoices(),
    });
    setName(updated.displayName ?? "");
    setEmail(updated.additionalEmail ?? "");
    if (step < 0) {
      notify("Changes saved.");
      router.push("/my-learning");
      return false;
    }
    if (
      !updated.preferencesAvailable ||
      updated.vocabularyVersion !== vocabularyVersion
    ) {
      window.location.assign("/my-learning");
      return false;
    }
    return true;
  }
  const blocked = busy || Boolean(feedback) || !valid || !emailOK;
  async function advance(skip = false) {
    if (blocked) return;
    setBusy(true);
    fail("");
    notify("");
    try {
      if (step <= 0) {
        if (!(await saveContact())) return;
      } else if (!skip) {
        await save({
          preferences: { [group]: answersFor(choices, group) },
          vocabularyVersion,
        });
      } else
        change({ ...choices, [group]: answersFor(profile.preferences, group) });
      const answers = step > 0 && !skip ? selectedLabels(group, choices) : [];
      show({
        text: message(step, first, answers),
        delay: duration(step, !!answers.length),
      });
    } catch {
      fail(
        "Your changes weren’t saved. Check the details and try again, or reload to see the latest version.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="pilot-welcome">
        <div className="section-shell">
          {step < 0 ? (
            <h1>My Account</h1>
          ) : (
            <>
              <strong>Your account is ready!</strong>
              <h1>We’d love to know more about you.</h1>
              <p>Let’s start with your name.</p>
            </>
          )}
        </div>
      </section>
      <form
        className="section-shell pilot-profile"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void advance();
        }}
      >
        {feedback ? (
          <div role="status" className="pilot-ack" data-step={step}>
            <Icon size={56} aria-hidden />
            <h2>{feedback.text[0]}</h2>
            <p>{feedback.text[1]}</p>
            <span aria-hidden>...</span>
          </div>
        ) : (
          <fieldset disabled={busy}>
            {step <= 0 ? (
              <>
                <h2>
                  <UserRound size={23} aria-hidden /> Contact details
                </h2>
                <ProfileReview profile={profile} />
                <div className="pilot-contact">
                  <label>
                    Preferred name
                    <input
                      required
                      autoComplete="nickname"
                      value={name}
                      onBlur={() => {
                        touch(true);
                      }}
                      onChange={(e) => {
                        touch(true);
                        setName(e.target.value);
                      }}
                      aria-invalid={touched && !valid}
                      aria-describedby="name-error"
                    />
                    <span id="name-error" role="alert">
                      {touched && !valid
                        ? "Use 3 to 50 characters, letters and spaces only."
                        : ""}
                    </span>
                  </label>
                  <label>
                    UC San Diego email <LockKeyhole aria-hidden size={16} />
                    <input
                      readOnly
                      value={profile.email ?? ""}
                      placeholder="Not supplied"
                    />
                  </label>
                  <label>
                    Additional email (optional)
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                      }}
                      aria-invalid={!emailOK}
                      aria-describedby="email-error contact-policy"
                    />
                    <span id="email-error" role="alert">
                      {!emailOK ? "Enter a valid email address." : ""}
                    </span>
                  </label>
                </div>
                <p id="contact-policy">
                  Account reminders go to your current UC San Diego email, if
                  provided, and to your additional email once you confirm it.
                  Neither address replaces CILogon for sign-in.
                </p>
                {step < 0 && (
                  <>
                    <Confirmation profile={profile} refresh={refresh} />
                    {optional && (
                      <Preferences choices={choices} change={change} />
                    )}
                    <Reminders deadline={profile.inactivityDeadline} />
                  </>
                )}
              </>
            ) : (
              <>
                <strong>Question {step} of 5 · Optional</strong>
                <progress value={step} max={5} aria-label="Question progress" />
                <h2 tabIndex={-1} ref={heading}>
                  {questions(first)[step - 1]}
                </h2>
                <Options group={group} choices={choices} change={change} />
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <span role="status">{success}</span>
            <div className="pilot-actions">
              {step > 0 && (
                <>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      move(step - 1);
                      fail("");
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => void advance(true)}
                  >
                    Skip for now
                  </button>
                </>
              )}
              <button
                type="submit"
                disabled={blocked}
                className="button button--gold"
              >
                {action(step)}
              </button>
              {step < 0 && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => {
                    setName(profile.displayName ?? "");
                    setEmail(profile.additionalEmail ?? "");
                    change(profile.preferences);
                    fail("");
                    notify("");
                    touch(false);
                    router.push("/my-learning");
                  }}
                >
                  Cancel
                </button>
              )}
            </div>
          </fieldset>
        )}
      </form>
    </>
  );
}
export default function LearnerProfilePanel() {
  const { profile, save, failed, retry } = useLearnerProfile();
  if (failed)
    return (
      <div role="alert">
        We couldn’t load your profile. <button onClick={retry}>Retry</button>
      </div>
    );
  if (!profile || !save || !retry)
    return <p role="status">Loading your profile...</p>;
  return <ProfileForm profile={profile} save={save} refresh={retry} />;
}
