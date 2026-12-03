export const roleMenus: Record<string, string[]> = {
  SISWA: ['dashboard', 'ujian', 'exam_submissions', 'ganti_password'],
  GURU: ['dashboard', 'exam', 'subject', 'teacher_exam', 'laporan', 'ganti_password'],
  ADMIN: ['dashboard', 'exam', 'subject', 'classes', 'user_management', 'teacher_exam', 'laporan', 'ganti_password'],
};

export const menus = [
  {
    name: 'ganti_password',
    title: 'Ganti Password',
    icon: 'FaLock',
    path: '/ganti-password',
  },
  {
    name: 'dashboard',
    title: 'Dashboard',
    icon: 'FaHome',
    path: '/dashboard',
  },
  {
    name: 'ujian',
    title: 'Ujian',
    icon: 'FaClipboardList',
    path: '/student/exam',
  },
  {
    name: 'exam',
    title: 'Daftar Ujian Sekolah',
    icon: 'FaQuestionCircle',
    path: '/exam',
  },
  {
    name: 'exam_submissions',
    title: 'Hasil Ujian Siswa',
    icon: 'FaFileAlt',
    path: '/exam-submissions',
  },
  {
    name: 'teacher_exam',
    title: 'Skor Ujian',
    icon: 'FaCheckCircle',
    path: '/teacher-exam',
  },
  {
    name: 'subject',
    title: 'Mapel & Pengajaran',
    icon: 'FaBook',
    path: '/subjects',
  },
  {
    name: 'classes',
    title: 'Kelas',
    icon: 'FaSchool',
    path: '/classes',
  },
  {
    name: 'user_management',
    title: 'Pengelolaan Pengguna',
    icon: 'FaUsers',
    path: '/user-management',
  },
  {
    name: 'laporan',
    title: 'Laporan',
    icon: 'FaChartBar',
    path: '/laporan',
    children: [
      {
        name: 'report_exam',
        title: 'Report Ujian',
        path: '/laporan/ujian',
      },
      {
        name: 'report_submission',
        title: 'Report Submission',
        path: '/laporan/submission',
      },
      {
        name: 'report_subject',
        title: 'Report Mapel',
        path: '/laporan/mapel',
      },
      {
        name: 'report_student',
        title: 'Report Nilai Siswa',
        path: '/laporan/nilai-siswa',
      },
    ],
  },
];
