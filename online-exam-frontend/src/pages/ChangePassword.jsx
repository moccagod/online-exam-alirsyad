import { useState } from "react";
import Sidebar from "../components/Sidebar";
import api from "../api/axiosConfig";
import Swal from "sweetalert2";
import { FaLock } from "react-icons/fa";

export default function ChangePassword() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const next = newPassword.trim();
    if (next.length < 8 || new TextEncoder().encode(next).length > 72 || next === currentPassword.trim()) {
      await Swal.fire("Password belum sesuai", "Password baru harus minimal 8 karakter, maksimal 72 byte, dan berbeda dari password saat ini.", "warning");
      return;
    }
    if (newPassword !== confirmation) {
      await Swal.fire("Konfirmasi tidak sama", "Ulangi password baru dengan tepat.", "warning");
      return;
    }
    setSaving(true);
    try {
      await api.put("/users/me/password", { current_password: currentPassword, new_password: newPassword });
      localStorage.removeItem("token");
      await Swal.fire("Password berhasil diubah", "Semua sesi akun ini telah berakhir. Silakan login kembali.", "success");
      window.location.replace("/");
    } catch (error) {
      await Swal.fire("Gagal mengubah password", error.response?.data?.message || "Silakan coba lagi.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sidebar pageTitle="Ganti Password">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="rounded-xl bg-emerald-100 p-3 text-emerald-700"><FaLock /></div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Ganti Password</h1>
            <p className="text-sm text-slate-500">Setelah berhasil, Anda perlu login kembali di semua perangkat.</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-5">
          <label className="block text-sm font-medium text-slate-700">Password saat ini
            <input type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-emerald-500" />
          </label>
          <label className="block text-sm font-medium text-slate-700">Password baru
            <input type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-emerald-500" />
          </label>
          <label className="block text-sm font-medium text-slate-700">Konfirmasi password baru
            <input type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-emerald-500" />
          </label>
          <p className="text-xs text-slate-500">Minimal 8 karakter, maksimal 72 byte, dan berbeda dari password saat ini.</p>
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">{saving ? "Menyimpan..." : "Simpan Password"}</button>
        </form>
      </div>
    </Sidebar>
  );
}
