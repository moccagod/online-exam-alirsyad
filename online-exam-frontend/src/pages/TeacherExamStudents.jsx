import { useState, useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import SearchBar from "../components/Users/SearchBar";
import Pagination from "../components/Paginate";
import Swal from "sweetalert2";
import withReactContent from "sweetalert2-react-content";
import TeacherExamStudentsTable from "../components/Exams/TeacherExamStudentsTable";
import { FaDownload, FaFileExcel, FaUpload, FaUserGraduate } from "react-icons/fa";
import api from "../api/axiosConfig";

const MySwal = withReactContent(Swal);

const TeacherExamStudents = () => {
  const { examId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [submissions, setSubmissions] = useState([]);
  const [examTitle, setExamTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState({ total: 0 });
  const [excelFile, setExcelFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [excelBusy, setExcelBusy] = useState(false);
  const fileInputRef = useRef(null);

  const search = searchParams.get("search") || "";
  const sort = searchParams.get("sort") || "created_at";
  const order = searchParams.get("order") || "desc";
  const page = Number(searchParams.get("page")) || 1;
  const pageSize = 10;

  // === Fetch Student Submissions ===
  const fetchStudentSubmissions = async () => {
    setLoading(true);
    try {
      const res = await api.get(
        `/teacher-exams/${examId}/students`,
        {
          params: { search, sort, order, page, limit: pageSize },
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
          },
        }
      );

      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      const metaInfo = res.data?.meta || { total: 0 };
      setSubmissions(list);
      setMeta(metaInfo);
      setExamTitle(metaInfo.exam?.title || list[0]?.exam?.title || "");
    } catch (err) {
      console.error("Fetch error:", err);
      MySwal.fire({
        title: "Error",
        text: "Gagal mengambil data siswa yang mengerjakan ujian.",
        icon: "error",
        confirmButtonText: "OK",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudentSubmissions();
  }, [search, sort, order, page]);

  const downloadScores = async () => {
    setExcelBusy(true);
    try {
      const response = await api.get(`/teacher-exams/${examId}/students/export`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `nilai-${(examTitle || examId).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      MySwal.fire("Gagal", err.response?.data?.message || "Gagal mengunduh nilai ujian.", "error");
    } finally {
      setExcelBusy(false);
    }
  };

  const sendScoreWorkbook = async (file, save = false) => {
    setExcelBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post(
        `/teacher-exams/${examId}/students/import?save=${save ? 1 : 0}`,
        form,
      );
      setImportPreview(data);
      if (save) {
        await MySwal.fire("Berhasil", `${data.rows.length} nilai essay berhasil disimpan.`, "success");
        setExcelFile(null);
        setImportPreview(null);
        fetchStudentSubmissions();
      }
    } catch (err) {
      MySwal.fire("Gagal", err.response?.data?.message || "Berkas nilai gagal diproses.", "error");
    } finally {
      setExcelBusy(false);
    }
  };

  const chooseScoreWorkbook = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      MySwal.fire("Berkas tidak valid", "Pilih berkas Excel dengan ekstensi .xlsx.", "warning");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      MySwal.fire("Berkas terlalu besar", "Ukuran berkas maksimal 20 MB.", "warning");
      return;
    }
    setExcelFile(file);
    setImportPreview(null);
    sendScoreWorkbook(file, false);
  };

  return (
    <Sidebar pageTitle={examTitle || "Daftar Siswa Ujian"}>
      <div className="module-shell">
          {/* Header */}
          <div className="module-header">
            <div className="module-title-wrap">
              <div className="module-icon">
                <FaUserGraduate className="text-lg" />
              </div>
              <h3 className="module-title">
                Daftar Siswa yang Mengikuti Ujian{" "}
                {examTitle ? <span className="text-emerald-600">: {examTitle}</span> : ""}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadScores}
                disabled={excelBusy}
                className="module-action-btn inline-flex items-center gap-2 bg-white text-emerald-700 border border-emerald-200 disabled:opacity-50"
              >
                <FaDownload /> Unduh nilai
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={excelBusy}
                className="module-action-btn inline-flex items-center gap-2 bg-emerald-600 text-white disabled:opacity-50"
              >
                <FaUpload /> Unggah nilai essay
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx"
                onChange={chooseScoreWorkbook}
                className="sr-only"
              />
            </div>
          </div>

          {importPreview && (
            <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h4 className="flex items-center gap-2 font-semibold text-slate-900">
                    <FaFileExcel className="text-emerald-600" /> Pratinjau impor nilai essay
                  </h4>
                  <p className="mt-1 text-sm text-slate-600">
                    {importPreview.rows?.length || 0} perubahan ditemukan
                    {importPreview.mode === "pg_only" ? " · Nilai akhir tetap 100% dari PG" : " · Nilai akhir akan dihitung ulang"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setExcelFile(null); setImportPreview(null); }} className="module-action-btn bg-slate-100 text-slate-700">
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={excelBusy || !excelFile || importPreview.errors?.length > 0 || !importPreview.rows?.length}
                    onClick={() => sendScoreWorkbook(excelFile, true)}
                    className="module-action-btn bg-emerald-600 text-white disabled:bg-slate-300"
                  >
                    Simpan nilai
                  </button>
                </div>
              </div>
              {importPreview.errors?.length > 0 && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  <p className="font-semibold">Berkas belum dapat disimpan</p>
                  <ul className="mt-1 list-disc pl-5">{importPreview.errors.map((error) => <li key={error}>{error}</li>)}</ul>
                </div>
              )}
              {importPreview.rows?.length > 0 && (
                <div className="mt-4 max-h-72 overflow-auto rounded-xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-emerald-50 text-emerald-800"><tr><th className="p-2 text-left">NIS</th><th className="p-2 text-left">Nama</th><th className="p-2 text-center">Essay lama</th><th className="p-2 text-center">Essay baru</th><th className="p-2 text-center">Nilai akhir</th></tr></thead>
                    <tbody>{importPreview.rows.map((row) => <tr key={row.submission_id} className="border-t"><td className="p-2">{row.userid}</td><td className="p-2">{row.name}</td><td className="p-2 text-center">{row.old_essay_score ?? "-"}</td><td className="p-2 text-center font-semibold">{row.new_essay_score}</td><td className="p-2 text-center">{row.old_final_score ?? "-"} → {row.new_final_score ?? "Belum dinilai"}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* === Table Section === */}
          <div className="mt-6 bg-white rounded-2xl shadow-md border border-gray-100 p-4 overflow-x-auto">
            <SearchBar value={search} />

          {loading ? (
            <div className="mt-6 animate-pulse space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-6 bg-gray-200 rounded"></div>
              ))}
            </div>
          ) : submissions.length === 0 ? (
            <div className="text-center text-gray-600 py-10">
              Tidak ada data ujian yang ditemukan.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <TeacherExamStudentsTable
                  data={submissions}
                  searchParams={searchParams}
                  setSearchParams={setSearchParams}
                  onRefresh={fetchStudentSubmissions}
                />
              </div>

              {/* Pagination Info */}
              <div className="flex flex-col sm:flex-row items-center justify-between mt-6 gap-3">
                <div className="text-sm text-gray-600">
                  {meta.total > 0 && (
                    <span>
                      Menampilkan{" "}
                      <strong>{(page - 1) * pageSize + 1}</strong> hingga{" "}
                      <strong>{Math.min(page * pageSize, meta.total)}</strong>{" "}
                      dari <strong>{meta.total}</strong> entri
                    </span>
                  )}
                </div>
                <Pagination
                  current={page}
                  total={meta.total}
                  pageSize={pageSize}
                  onPageChange={(p) =>
                    setSearchParams({ search, sort, order, page: p.toString() })
                  }
                />
              </div>
            </>
          )}
        </div>
      </div>
    </Sidebar>
  );
};

export default TeacherExamStudents;
  
