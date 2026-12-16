"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import SignOutButton from "@/features/auth/SignOutButton";
import { BookOpen, User } from "lucide-react";
import { useSession } from "@/features/auth/SessionProvider";
import FeedbackLink from "@/features/feedback/FeedbackLink";
import { utilityFeedbackLabel } from "@/features/feedback/links";
import BugReportMenu from "./BugReportMenu";

interface NavLink {
  key: string;
  href: string;
  label: string;
}

const NAV_LINKS: NavLink[] = [
  { key: "home", href: "/", label: "Start Here" },
  { key: "catalog", href: "/materials", label: "Training Library" },
  { key: "learning", href: "/learning-paths", label: "Learning Paths" },
  { key: "events", href: "/events", label: "Events" },
  { key: "programs", href: "/programs", label: "Programs & Series" },
];

function isCurrent(pathname: string, href: string): "page" | undefined {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"))
    ? "page"
    : undefined;
}

// eslint-disable-next-line max-lines-per-function
export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const { status } = useSession();

  const closeMenus = () => {
    setMenuOpen(false);
  };

  return (
    <header className="site-header">
      <div className="site-utility">
        <nav className="site-utility__shell" aria-label="About and feedback">
          <Link
            href="/about"
            aria-current={isCurrent(pathname, "/about")}
            onClick={closeMenus}
          >
            About Us
          </Link>
          <Suspense
            fallback={<Link href="/feedback">{utilityFeedbackLabel}</Link>}
          >
            <FeedbackLink
              label={utilityFeedbackLabel}
              onNavigate={closeMenus}
            />
          </Suspense>
          <BugReportMenu onOpen={closeMenus} />
        </nav>
      </div>
      <div className="header-shell">
        <div className="site-brand-lockup">
          <a
            className="site-school-brand"
            href="https://hsdsc.ucsd.edu/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image
              src="/brand/hsdsc-blue-gold.png"
              alt="UC San Diego Halicioglu School of Data Science and Computing"
              width={657}
              height={205}
              priority
              unoptimized
            />
          </a>
          <Link
            className="site-brand"
            href="/"
            aria-label="HPC Learning Hub home"
          >
            <Image
              src="/SDSC-logo.svg"
              alt="San Diego Supercomputer Center"
              width={170}
              height={48}
              priority
            />
          </Link>
          <Link href="/" className="site-name">
            HPC Learning Hub
          </Link>
        </div>
        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => {
            setMenuOpen(!menuOpen);
          }}
        >
          Menu
        </button>
        <nav
          className={`primary-nav ${menuOpen ? "is-open" : ""}`}
          id="primary-navigation"
          aria-label="Primary navigation"
        >
          {NAV_LINKS.map(({ key, href, label }) => (
            <Link
              key={key}
              href={href}
              aria-current={isCurrent(pathname, href)}
              onClick={closeMenus}
            >
              {label}
            </Link>
          ))}
          {status === "signed-in" && (
            <div className="nav-account-actions">
              <Link
                href="/my-learning"
                onClick={closeMenus}
                aria-current={isCurrent(pathname, "/my-learning")}
              >
                <BookOpen size={18} aria-hidden /> My Learning
              </Link>
              <Link
                href="/account"
                onClick={closeMenus}
                aria-current={isCurrent(pathname, "/account")}
              >
                <User size={18} aria-hidden /> My Account
              </Link>
              <SignOutButton />
            </div>
          )}
          {status !== "disabled" &&
          status !== "checking" &&
          status !== "signed-in" ? (
            <div className="nav-account-actions">
              <Link
                href="/account"
                onClick={closeMenus}
                aria-current={isCurrent(pathname, "/account")}
              >
                Sign in
              </Link>
            </div>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
