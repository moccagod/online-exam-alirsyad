import { Component, lazy, Suspense } from "react";

export function incident(stage) {
  const code = Date.now().toString(36).toUpperCase();
  const ua = navigator.userAgent;
  const browser = /Android.*Chrome/.test(ua)
    ? "Chrome Android"
    : /iPhone/.test(ua)
      ? "iPhone"
      : /Chrome/.test(ua)
        ? "Chrome"
        : "Lainnya";
  console.error("Gangguan portal ujian", { code, stage, browser });
  void fetch((import.meta.env.VITE_API_BASE_URL || "/api") + "/auth/incident", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "omit",
    keepalive: true,
    body: JSON.stringify({ code, stage, browser }),
  }).catch(() => {});
  return code;
}

/** @extends {Component<{children: import("react").ReactNode}>} */
class Recovery extends Component {
  constructor(props) {
    super(props);
  }
  state = { code: null };
  static getDerivedStateFromError() {
    return {
      code: incident(
        location.pathname.includes("exam")
          ? "halaman ujian"
          : "login/dashboard",
      ),
    };
  }
  render() {
    if (!this.state.code) return this.props.children;
    return (
      <main className="p-6">
        <h1>Halaman gagal dimuat</h1>
        <p>Kode kejadian {this.state.code}</p>
        <button onClick={() => location.reload()}>Coba lagi</button>
      </main>
    );
  }
}

const App = lazy(() => import("../App.tsx"));

function PortalLoading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-950 bg-[radial-gradient(ellipse_at_top,#164e42_0%,transparent_65%)] px-5 py-8">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl shadow-slate-950/30 sm:p-8">
        <div className="flex items-center gap-4">
          <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-emerald-50">
            <img src="/img/logo.png" alt="" className="size-11 object-contain" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
              Portal Ujian CBT
            </p>
            <h1 className="mt-1 text-xl font-bold text-slate-900">SMK Al Irsyad</h1>
          </div>
        </div>
        <div role="status" className="mt-6 flex items-center gap-3 border-t border-slate-200 pt-5 text-sm font-medium text-slate-600">
          <span aria-hidden="true" className="size-4 shrink-0 rounded-full border-2 border-emerald-100 border-t-emerald-600 motion-safe:animate-spin" />
          <span>Memuat portal ujian…</span>
        </div>
      </div>
    </main>
  );
}

export default function RecoveryBoundary() {
  return (
    <Recovery>
      <Suspense fallback={<PortalLoading />}>
        <App />
      </Suspense>
    </Recovery>
  );
}
