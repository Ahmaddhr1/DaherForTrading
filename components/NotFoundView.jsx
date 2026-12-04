"use client";
// The 404 page. Two looks: full-screen in the Invento navy (any unknown
// address), or a calm card inside the dashboard so the menu stays put.
// The logo's tall amber bar has tipped over - the page that should be
// there isn't.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, LayoutDashboard } from "lucide-react";
import { useT } from "@/core/shared/i18n/LangProvider";
import { Button } from "@/components/ui/button";

function FallenLogo({ onDark }) {
  const bar = onDark ? "#FFFFFF" : "currentColor";
  return (
    <svg viewBox="10 20 230 116" className="nf-logo h-auto w-48 sm:w-56" aria-hidden="true">
      <rect x="20" y="86" width="26" height="46" rx="7" fill={bar} />
      <rect x="58" y="58" width="26" height="74" rx="7" fill={bar} />
      {/* the tall amber bar, tipped over and lying on the floor */}
      <rect className="nf-fallen" x="126" y="106" width="102" height="26" rx="7" fill="#E8A33D" />
      <line x1="12" y1="132.75" x2="238" y2="132.75" stroke={bar} strokeOpacity="0.25" strokeWidth="1.5" />
    </svg>
  );
}

export default function NotFoundView({ inDashboard = false }) {
  const t = useT();
  const router = useRouter();
  const goBack = () => (window.history.length > 1 ? router.back() : router.push("/dashboard"));

  const body = (
    <div className="flex flex-col items-center gap-6 text-center">
      <FallenLogo onDark={!inDashboard} />
      <div className="space-y-2">
        <p className={`text-sm font-semibold tracking-[0.2em] ${inDashboard ? "text-amber-600" : "text-[#E8A33D]"}`} style={{ fontFamily: "var(--font-space-grotesk, sans-serif)" }}>
          404
        </p>
        <h1 className={`text-xl sm:text-2xl font-bold sm:text-3xl ${inDashboard ? "" : "text-white"}`} style={{ fontFamily: "var(--font-space-grotesk, sans-serif)" }}>
          {t("This page doesn't exist")}
        </h1>
        <p className={`mx-auto max-w-sm text-sm ${inDashboard ? "text-gray-500 dark:text-gray-400" : "text-white/70"}`}>
          {t("The link may be mistyped, or what it pointed to was deleted or isn't part of this edition.")}
        </p>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
        <Button
          variant="outline"
          onClick={goBack}
          className={`flex items-center gap-2 ${inDashboard ? "" : "border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"}`}
          data-keep-label
        >
          <ArrowLeft className="rtl-flip h-4 w-4" /> {t("Go back")}
        </Button>
        <Link href="/dashboard">
          <Button className={`flex w-full items-center gap-2 ${inDashboard ? "" : "bg-[#E8A33D] text-[#0B0B35] hover:bg-[#f0b553]"}`} data-keep-label>
            <LayoutDashboard className="h-4 w-4" /> {t("Go to the dashboard")}
          </Button>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      {inDashboard ? (
        <div className="flex min-h-[70vh] items-center justify-center px-4 py-12">{body}</div>
      ) : (
        <main className="flex min-h-screen items-center justify-center bg-[#0B0B35] px-4 py-12">{body}</main>
      )}
      <style jsx global>{`
        /* Starts standing (rotated -90deg around its bottom-left corner),
           tips over to the right, and bounces once on the floor. */
        .nf-fallen {
          transform-box: view-box;
          transform-origin: 126px 132px;
          animation: nf-tip 1s cubic-bezier(0.55, 0, 0.85, 0.35) 0.3s backwards;
        }
        @keyframes nf-tip {
          0% {
            transform: rotate(-90deg);
          }
          70% {
            transform: rotate(0deg);
          }
          82% {
            transform: rotate(-7deg);
          }
          100% {
            transform: rotate(0deg);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .nf-fallen {
            animation: none;
          }
        }
      `}</style>
    </>
  );
}
