import {assignedExams} from './teacher-assignments';
import { grade, gradingWeights } from "./grade";
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseClient } from '@supabase/supabase-js';
import { ExamSubmission } from './entities/exam-submission.entity';
import { Exam } from './entities/exam.entity';
import { Questionnaire } from 'src/questionnaires/entities/questionnaire.entity';
import * as XLSX from 'xlsx';

@Injectable()
export class TeacherExamsService {
  constructor(private readonly supabase: SupabaseClient) {}

  private normalizeAnswers(value: unknown): any[] {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    return [];
  }

  private normalizeRelation<T = any>(value: T | T[] | null | undefined): T | null {
    if (Array.isArray(value)) return value[0] || null;
    return value || null;
  }

  private getStoredEssayScores(answers: any[], essayQuestionIds: string[]) {
    const scores = new Map<string, number>();

    for (const answer of answers) {
      const questionId = String(answer?.question_id);
      if (!essayQuestionIds.includes(questionId)) continue;

      const score = this.clampScore(answer?.essay_score);
      if (score !== null) scores.set(questionId, score);
    }

    // Backward compatibility for the previous single essay-score draft.
    const meta = answers.find((answer) => String(answer?.question_id) === '__essay_score__');
    const legacyScore = this.clampScore(meta?.answer);
    if (legacyScore !== null) {
      for (const questionId of essayQuestionIds) {
        if (!scores.has(questionId)) scores.set(questionId, legacyScore);
      }
    }

    return scores;
  }

  private clampScore(value: unknown) {
    if (value == null || value === "") return null;
    const score = Number(value);
    if (!Number.isFinite(score)) return null;
    return Math.max(0, Math.min(100, Math.round(score)));
  }

  private getAggregateEssayScore(answersValue: unknown, questions: any[]) {
    const essayIds = (questions || [])
      .filter((question) => question.type !== 'multiple_choice')
      .map((question) => String(question.id));
    if (!essayIds.length) return null;

    const answers = this.normalizeAnswers(answersValue);
    const aggregate = answers.find(
      (answer) => String(answer?.question_id) === '__essay_score__',
    );
    const aggregateScore = this.clampScore(aggregate?.answer);
    if (aggregateScore !== null) return aggregateScore;

    const scores = essayIds.map((questionId) => {
      const answer = answers.find(
        (item) => String(item?.question_id) === questionId,
      );
      if (!String(answer?.answer ?? '').trim()) return 0;
      return this.clampScore(answer?.essay_score);
    });
    if (scores.some((score) => score === null)) return null;
    return Math.round(
      scores.reduce<number>((sum, score) => sum + Number(score), 0) /
        scores.length,
    );
  }

  private buildScoreRow(submission: any, exam: any, questions: any[], student: any) {
    const hasEssay = questions.some(
      (question) => question.type !== 'multiple_choice',
    );
    const multipleChoiceScore = this.getMultipleChoicePreviewScore(
      submission.answers,
      questions,
    );
    const essayScore = this.getAggregateEssayScore(submission.answers, questions);
    const pgOnly = Number(exam?.essay_weight ?? 50) === 0;
    const essayPending =
      hasEssay && !pgOnly && (submission.score === null || submission.score === undefined);

    return {
      ...submission,
      exam,
      student,
      multiple_choice_score: multipleChoiceScore,
      essay_score: essayScore,
      score_mode: pgOnly ? 'pg_only' : 'weighted',
      score_status: essayPending ? 'essay_pending' : 'scored',
      is_multiple_choice_only_score: pgOnly,
      essay_pending: essayPending,
    };
  }

  private getMultipleChoicePreviewScore(answersValue: unknown, questions: any[]) {
    const multipleChoiceIds = (questions || [])
      .filter((question) => question.type === 'multiple_choice')
      .map((question) => String(question.id));

    if (!multipleChoiceIds.length) return null;

    const answers = this.normalizeAnswers(answersValue);
    const correctCount = multipleChoiceIds.filter((questionId) => {
      const answer = answers.find((item) => String(item?.question_id) === questionId);
      return answer?.is_correct === true;
    }).length;

    return Math.round((correctCount / multipleChoiceIds.length) * 100);
  }

  private sortRows(rows: any[], sort: string, order: 'asc' | 'desc') {
    const direction = order === 'asc' ? 1 : -1;

    return rows.sort((left, right) => {
      const leftValue = this.getSortValue(left, sort);
      const rightValue = this.getSortValue(right, sort);

      if (leftValue == null && rightValue == null) return 0;
      if (leftValue == null) return -1 * direction;
      if (rightValue == null) return 1 * direction;

      if (typeof leftValue === 'number' && typeof rightValue === 'number') {
        return (leftValue - rightValue) * direction;
      }

      return String(leftValue).localeCompare(String(rightValue), 'id', {
        numeric: true,
        sensitivity: 'base',
      }) * direction;
    });
  }

  private getSortValue(row: any, sort: string) {
    if (sort === 'subject') return row.subject?.name;
    if (sort === 'created_at' || sort === 'submitted_at') return row.latest_submission_at;
    return row?.[sort];
  }

  private async assertTeacherCanAccessExam(examId: string, user?: any) {
    const { data: exam, error } = await this.supabase
      .from('exams')
      .select('id, title, subject_id, assigned_teacher_id, multiple_choice_weight, essay_weight, subject:subjects(id, name, class_id, teacher_id)')
      .eq('id', examId)
      .is('deleted_at', null)
      .single();

    if (error || !exam) throw new NotFoundException('Exam not found');
    if (String(user?.role || '').toUpperCase() !== 'GURU') return exam;

    const subject = Array.isArray(exam.subject) ? exam.subject[0] : exam.subject;
    if ((exam.assigned_teacher_id ?? subject?.teacher_id) !== user.sub) {
      throw new ForbiddenException('Anda tidak memiliki akses ke ujian ini');
    }

    return exam;
  }

  /**
   * 🔹 Ambil daftar ujian yang sudah pernah dikerjakan siswa
   * ✅ Tambahkan jumlah submission yang belum di-scoring (unscored_count)
   */
  async getSubmittedExamsByTeacher(
    search = '',
    sort = 'created_at',
    order: 'asc' | 'desc' = 'desc',
    page = 1,
    limit = 10,
    user?: any,
  ) {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    try {
      let allowedExamIds: string[] | null = null;
      if (String(user?.role || '').toUpperCase() === 'GURU') {
        allowedExamIds = (await assignedExams(this.supabase,user.sub)).map(e=>e.id);
        if (!allowedExamIds.length) {
          return { data: [], meta: { total: 0, page, limit, totalPages: 0 } };
        }
      }

      let query = this.supabase
        .from('exam_submissions')
        .select(`
          id,
          exam_id,
          score,
          created_at,
          exams!inner(
            id,
            title,
            type,
            date,
            duration,
            subject_id,
            deleted_at,
            subjects(id, name, class_id, teacher_id),
            target_classes:exam_target_classes(class_id,class:classes(id,name))
          )
        `);

      if (allowedExamIds) {
        query = query.in('exam_id', allowedExamIds);
      }

      const { data: submissions, error } = await query.order('created_at', { ascending: false });
      if (error) throw new InternalServerErrorException(error.message);

      const grouped = (submissions || []).reduce((acc: Record<string, any>, submission: any) => {
        const exam = this.normalizeRelation(submission.exams);
        if (!exam || exam.deleted_at) return acc;

        const rawSubject = this.normalizeRelation(exam.subjects);
        const targetNames = (exam.target_classes || []).map((target: any) => {
          const classRow = this.normalizeRelation(target.class);
          return classRow?.name || target.class_id;
        }).filter(Boolean);
        const subject = rawSubject ? { ...rawSubject, class_id: targetNames.join(', ') || rawSubject.class_id } : rawSubject;
        if (!acc[exam.id]) {
          acc[exam.id] = {
            ...exam,
            subject,
            submission_count: 0,
            unscored_count: 0,
            latest_submission_at: submission.created_at,
          };
        }

        acc[exam.id].submission_count += 1;
        if (submission.score === null || submission.score === undefined) {
          acc[exam.id].unscored_count += 1;
        }
        if (new Date(submission.created_at).getTime() > new Date(acc[exam.id].latest_submission_at).getTime()) {
          acc[exam.id].latest_submission_at = submission.created_at;
        }

        return acc;
      }, {});

      const keyword = search.trim().toLowerCase();
      const filtered = Object.values(grouped).filter((exam: any) => {
        if (!keyword) return true;
        return [exam.title, exam.type, exam.subject?.name, exam.subject?.class_id].some((value) =>
          String(value ?? '').toLowerCase().includes(keyword),
        );
      });

      const sorted = this.sortRows(filtered, sort, order);
      const paginated = sorted.slice(from, to + 1);

      return {
        data: paginated,
        meta: {
          total: sorted.length,
          page,
          limit,
          totalPages: Math.ceil(sorted.length / limit),
        },
      };
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  /**
   * 🔹 Ambil daftar siswa yang sudah submit ujian tertentu
   * ✅ Urutkan submission belum di-scoring (score null) ke atas
   */
  async getStudentsByExam(
    examId: string,
    search = '',
    page = 1,
    limit = 10,
    user?: any,
  ) {
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    try {
      const exam = await this.assertTeacherCanAccessExam(examId, user);

      // 1️⃣ Ambil semua submissions untuk exam tertentu
      const { data: submissions, error: subError } = await this.supabase
        .from('exam_submissions')
        .select('*')
        .eq('exam_id', examId);

      if (subError) throw new InternalServerErrorException(subError.message);
      if (!submissions || !submissions.length)
        return { data: [], meta: { total: 0, page, limit, totalPages: 0, exam } };

      // 2️⃣ Ambil semua student terkait
      const { data: questions, error: questionError } = await this.supabase
        .from('exam_version_questions')
        .select('id, type')
        .eq('exam_id', examId)
        .is('deleted_at', null);

      if (questionError) throw new InternalServerErrorException(questionError.message);

      const studentIds = submissions.map(s => s.student_id);
      const { data: students, error: stuError } = await this.supabase
        .from('users')
        .select('*')
        .in('id', studentIds);

      if (stuError) throw new InternalServerErrorException(stuError.message);

      // 3️⃣ Gabungkan submissions dengan student
      let combined = submissions.map((sub) =>
        this.buildScoreRow(
          sub,
          exam,
          questions || [],
          students.find((student) => student.id === sub.student_id) || null,
        ),
      );

      // 4️⃣ Filter berdasarkan nama student / userid jika ada search
      if (search.trim()) {
        const keyword = search.toLowerCase();
        combined = combined.filter(c =>
          c.student?.name.toLowerCase().includes(keyword) ||
          (c.student?.userid && String(c.student.userid).toLowerCase().includes(keyword)),
        );
      }

      // 5️⃣ Urutkan: score null pertama, lalu score ascending, lalu created_at descending
      combined.sort((a, b) => {
        if (a.score === null && b.score !== null) return -1;
        if (a.score !== null && b.score === null) return 1;
        if (a.score !== null && b.score !== null) {
          if (a.score !== b.score) return a.score - b.score;
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

      // 6️⃣ Pagination
      const total = combined.length;
      const paginated = combined.slice(from, to + 1);

      return {
        data: paginated,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          exam,
        },
      };
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  private async getScoreWorkbookData(examId: string, user?: any) {
    const currentExam = await this.assertTeacherCanAccessExam(examId, user);
    const weights = await gradingWeights(this.supabase, examId);
    const exam = {
      ...currentExam,
      multiple_choice_weight: weights.mc_weight,
      essay_weight: weights.essay_weight,
    };
    const [submissionResult, questionResult] = await Promise.all([
      this.supabase
        .from('exam_submissions')
        .select('*')
        .eq('exam_id', examId),
      this.supabase
        .from('exam_version_questions')
        .select('id, type, answer')
        .eq('exam_id', examId)
        .is('deleted_at', null),
    ]);
    if (submissionResult.error)
      throw new InternalServerErrorException(submissionResult.error.message);
    if (questionResult.error)
      throw new InternalServerErrorException(questionResult.error.message);

    const submissions = submissionResult.data || [];
    const studentIds = [...new Set(submissions.map((item) => item.student_id))];
    let students: any[] = [];
    if (studentIds.length) {
      const studentResult = await this.supabase
        .from('users')
        .select('id, userid, name')
        .in('id', studentIds);
      if (studentResult.error)
        throw new InternalServerErrorException(studentResult.error.message);
      students = studentResult.data || [];
    }

    const questions = questionResult.data || [];
    const rows = submissions
      .map((submission) =>
        this.buildScoreRow(
          submission,
          exam,
          questions,
          students.find((student) => student.id === submission.student_id) || null,
        ),
      )
      .sort((left, right) =>
        String(left.student?.userid || '').localeCompare(
          String(right.student?.userid || ''),
          'id',
          { numeric: true, sensitivity: 'base' },
        ),
      );
    return { exam, questions, rows };
  }

  async exportStudentScores(examId: string, user?: any) {
    const { exam, rows } = await this.getScoreWorkbookData(examId, user);
    const data = rows.map((row) => ({
      'ID Submission': row.id,
      NIS: String(row.student?.userid || ''),
      Nama: row.student?.name || '',
      'Nilai PG': row.multiple_choice_score ?? '',
      'Nilai Essay': row.essay_score ?? '',
      'Nilai Akhir': row.score ?? '',
      Status: row.essay_pending
        ? 'Essay belum dinilai'
        : row.score_mode === 'pg_only'
          ? 'PG 100%'
          : 'Selesai',
    }));
    const scoreSheet = XLSX.utils.json_to_sheet(data.length ? data : [{
      'ID Submission': '', NIS: '', Nama: '', 'Nilai PG': '',
      'Nilai Essay': '', 'Nilai Akhir': '', Status: 'Belum ada submission',
    }]);
    scoreSheet['!cols'] = [38, 18, 32, 14, 16, 16, 24].map((wch) => ({ wch }));
    const guideSheet = XLSX.utils.aoa_to_sheet([
      [`Impor nilai essay — ${exam.title}`],
      ['Isi hanya kolom Nilai Essay dengan bilangan bulat 0 sampai 100.'],
      ['Kolom lain dipakai untuk pencocokan dan akan dihitung ulang oleh sistem.'],
      ['Baris dengan Nilai Essay kosong akan dilewati.'],
      ['Jangan mengubah ID Submission atau NIS.'],
    ]);
    guideSheet['!cols'] = [{ wch: 100 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, scoreSheet, 'Nilai');
    XLSX.utils.book_append_sheet(workbook, guideSheet, 'Petunjuk');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  async importStudentScores(
    examId: string,
    user: any,
    file: Buffer,
    save: boolean,
  ) {
    const { exam, questions, rows: submissions } =
      await this.getScoreWorkbookData(examId, user);
    const errors: string[] = [];
    const essayQuestions = questions.filter(
      (question) => question.type !== 'multiple_choice',
    );
    if (!essayQuestions.length) errors.push('Ujian ini tidak memiliki soal essay.');

    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(file, { type: 'buffer' });
    } catch {
      throw new BadRequestException('Berkas Excel tidak dapat dibaca.');
    }
    const sheet = workbook.Sheets.Nilai || workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new BadRequestException('Lembar Nilai tidak ditemukan.');
    const inputRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: true,
    });
    const readCell = (row: Record<string, unknown>, name: string) => {
      const key = Object.keys(row).find(
        (item) => item.trim().toLowerCase() === name.toLowerCase(),
      );
      return key ? row[key] : undefined;
    };
    if (inputRows.length) {
      const keys = Object.keys(inputRows[0]).map((key) => key.trim().toLowerCase());
      if (!keys.includes('nis') || !keys.includes('nilai essay')) {
        errors.push('Kolom NIS dan Nilai Essay wajib tersedia.');
      }
    } else {
      errors.push('Lembar Nilai kosong.');
    }

    const seen = new Set<string>();
    const changes: any[] = [];
    const previewRows: any[] = [];
    inputRows.forEach((input, index) => {
      const excelRow = index + 2;
      const rawScore = readCell(input, 'Nilai Essay');
      if (rawScore === '' || rawScore === null || rawScore === undefined) return;
      const score = Number(rawScore);
      if (!Number.isInteger(score) || score < 0 || score > 100) {
        errors.push(`Baris ${excelRow}: Nilai Essay harus bilangan bulat 0–100.`);
        return;
      }

      const submissionId = String(readCell(input, 'ID Submission') ?? '').trim();
      const userid = String(readCell(input, 'NIS') ?? '').trim();
      const submission = submissionId
        ? submissions.find((item) => String(item.id) === submissionId)
        : submissions.find(
            (item) => String(item.student?.userid ?? '').trim() === userid,
          );
      if (!submission) {
        errors.push(`Baris ${excelRow}: submission/NIS tidak ditemukan pada ujian ini.`);
        return;
      }
      if (userid && String(submission.student?.userid ?? '').trim() !== userid) {
        errors.push(`Baris ${excelRow}: ID Submission dan NIS tidak cocok.`);
        return;
      }
      if (seen.has(String(submission.id))) {
        errors.push(`Baris ${excelRow}: siswa yang sama muncul lebih dari sekali.`);
        return;
      }
      seen.add(String(submission.id));

      const currentAnswers = this.normalizeAnswers(submission.answers);
      const answersWithAggregate = [
        ...currentAnswers.filter(
          (answer) => String(answer?.question_id) !== '__essay_score__',
        ),
        {
          question_id: '__essay_score__',
          answer: String(score),
          is_correct: null,
        },
      ];
      const calculated = grade(
        questions,
        answersWithAggregate,
        {
          mc_weight: Number(exam.multiple_choice_weight ?? 100),
          essay_weight: Number(exam.essay_weight ?? 0),
        },
        true,
      );
      const oldEssayScore = this.getAggregateEssayScore(
        submission.answers,
        questions,
      );
      previewRows.push({
        row: excelRow,
        submission_id: submission.id,
        userid: submission.student?.userid,
        name: submission.student?.name,
        old_essay_score: oldEssayScore,
        new_essay_score: score,
        old_final_score: submission.score,
        new_final_score: calculated.totalScore,
      });
      changes.push({
        id: submission.id,
        old_answers: submission.answers,
        old_score: submission.score,
        answers: calculated.scoredAnswers,
        score: calculated.totalScore,
      });
    });
    if (!previewRows.length && !errors.length)
      errors.push('Tidak ada Nilai Essay yang akan diimpor.');

    if (save) {
      if (errors.length) {
        throw new BadRequestException(errors.join(' '));
      }
      const { error } = await this.supabase.rpc('exam_import_essay_scores', {
        p_exam: examId,
        p_operator: user?.sub,
        p_changes: changes,
      });
      if (error) throw new BadRequestException(error.message);
    }
    return {
      rows: previewRows,
      errors,
      saved: save && !errors.length,
      mode: Number(exam.essay_weight ?? 0) === 0 ? 'pg_only' : 'weighted',
    };
  }

  /**
   * 🔹 Ambil detail ujian yang disubmit siswa
   */
  async getSubmissionDetail(submissionId: string, user?: any) {
    try {
      // ambil submission dulu
      const { data: submission, error } = await this.supabase
        .from('exam_submissions')
        .select('*')
        .eq('id', submissionId)
        .single();

      if (error || !submission) throw new NotFoundException(`Submission not found`);
      await this.assertTeacherCanAccessExam(submission.exam_id, user);

      // ambil student manual
      const { data: student } = await this.supabase
        .from('users')
        .select('*')
        .eq('id', submission.student_id)
        .single();

      // ambil exam manual + subject
      const { data: examRaw } = await this.supabase
        .from('exams')
        .select('*')
        .eq('id', submission.exam_id)
        .single();

      let subject = null;

      if (examRaw?.subject_id) {
        const { data: subj } = await this.supabase
          .from('subjects') // <- ubah jika nama tabel beda
          .select('*')
          .eq('id', examRaw.subject_id)
          .single();
        
        subject = subj;
      }

      const weights = await gradingWeights(this.supabase,submission.exam_id);
      const exam = {
        ...examRaw,
        multiple_choice_weight: weights.mc_weight, essay_weight: weights.essay_weight,
        subject,
      };

      const submissionAnswers = this.normalizeAnswers(submission.answers);
      const answerByQuestionId = new Map(
        submissionAnswers.map((answer) => [String(answer.question_id), answer]),
      );

      const { data: questions, error: questionError } = await this.supabase
        .from('exam_version_questions')
        .select('*')
        .eq('exam_id', submission.exam_id)
        .is('deleted_at', null)
        .order('index', { ascending: true });

      if (questionError) throw new InternalServerErrorException(questionError.message);

      const essayQuestionIds = (questions || [])
        .filter((question) => question.type !== 'multiple_choice')
        .map((question) => String(question.id));
      const essayScoreByQuestionId = this.getStoredEssayScores(submissionAnswers, essayQuestionIds);

      const mappedQuestions = (questions || []).map(q => {
        const ans = answerByQuestionId.get(String(q.id));
        return {
          ...q,
          student_answer: ans?.answer ?? '',
          is_correct: ans?.is_correct ?? (q.type === 'multiple_choice' ? false : null),
          essay_score: q.type !== 'multiple_choice' ? (essayScoreByQuestionId.get(String(q.id)) ?? null) : null,
        };
      });

      return {
        ...submission,
        exam,
        student,
        questions: mappedQuestions,
      };

    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  async cancelSubmission(submissionId: string, user?: any) {
    try {
      const { data: submission, error } = await this.supabase
        .from('exam_submissions')
        .select('id, exam_id, student_id, session_id')
        .eq('id', submissionId)
        .single();

      if (error || !submission) throw new NotFoundException('Submission not found');
      await this.assertTeacherCanAccessExam(submission.exam_id, user);

      const { error: jobDeleteError } = await this.supabase
        .from('exam_submission_jobs')
        .delete()
        .eq('submission_id', submissionId);

      if (jobDeleteError) throw new InternalServerErrorException(jobDeleteError.message);

      const { error: submissionDeleteError } = await this.supabase
        .from('exam_submissions')
        .delete()
        .eq('id', submissionId);

      if (submissionDeleteError) throw new InternalServerErrorException(submissionDeleteError.message);

      if (submission.session_id) {
        const { error: sessionDeleteError } = await this.supabase
          .from('exam_sessions')
          .delete()
          .eq('id', submission.session_id);

        if (sessionDeleteError) throw new InternalServerErrorException(sessionDeleteError.message);
      }

      return {
        message: 'Submission canceled successfully',
        submission_id: submissionId,
        exam_id: submission.exam_id,
        student_id: submission.student_id,
      };
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }


  /**
   * ✅ Simpan hasil penilaian guru + total skor
   */
  async updateSubmissionScore(
    submissionId: string,
    scores: { question_id: string; is_correct?: boolean | null; essay_score?: number | null }[],
    totalScore?: number,
    essayScores?: { question_id: string; score: number | null }[],
    user?: any,
  ) {
    try {
      if (!Array.isArray(scores) || scores.length === 0) {
        throw new BadRequestException('Data penilaian tidak boleh kosong');
      }

      const { data: submission, error } = await this.supabase
        .from('exam_submissions')
        .select('answers, score, exam_id')
        .eq('id', submissionId)
        .single();

      if (error || !submission) throw new NotFoundException('Submission not found');
      await this.assertTeacherCanAccessExam(submission.exam_id, user);

      const existingAnswers = this.normalizeAnswers(submission.answers);

      const scoreByQuestionId = new Map(
        scores.map((score) => [
          String(score.question_id),
          score.is_correct === null || score.is_correct === undefined ? null : Boolean(score.is_correct),
        ]),
      );
      const essayScoreByQuestionId = new Map<string, number | null>();

      for (const item of essayScores || []) {
        essayScoreByQuestionId.set(String(item.question_id), this.clampScore(item.score));
      }

      for (const item of scores || []) {
        if (item.essay_score !== undefined) {
          essayScoreByQuestionId.set(String(item.question_id), this.clampScore(item.essay_score));
        }
      }

      const updatedAnswers = existingAnswers
        .filter((answer) => String(answer?.question_id) !== '__essay_score__')
        .map(a => {
        const questionId = String(a.question_id);
        return {
          ...a,
          ...(scoreByQuestionId.has(questionId) ? { is_correct: scoreByQuestionId.get(questionId) } : {}),
          ...(essayScoreByQuestionId.has(questionId) ? { essay_score: essayScoreByQuestionId.get(questionId) } : {}),
        };
        });
      const existingQuestionIds = new Set(existingAnswers.map((answer) => String(answer.question_id)));

      for (const [questionId, isCorrect] of scoreByQuestionId.entries()) {
        if (!existingQuestionIds.has(questionId)) {
          updatedAnswers.push({
            question_id: questionId,
            answer: '',
            is_correct: isCorrect,
          });
        }
      }

      const { data: questions, error: questionError } = await this.supabase
        .from('exam_version_questions')
        .select('id, type, answer')
        .eq('exam_id', submission.exam_id)
        .is('deleted_at', null);

      if (questionError) throw new InternalServerErrorException(questionError.message);

      const {scoredAnswers: answersForStorage, totalScore: calculatedScore} = grade(
        questions || [], updatedAnswers, await gradingWeights(this.supabase,submission.exam_id), true
      );
      if (calculatedScore === null) throw new BadRequestException('Nilai esai yang terisi belum lengkap');

      const { data, error: updateError } = await this.supabase
        .from('exam_submissions')
        .update({
          answers: answersForStorage,
          score: calculatedScore,
        })
        .eq('id', submissionId)
        .select()
        .single();

      if (updateError) throw new InternalServerErrorException(updateError.message);

      return {
        message: 'Scoring updated successfully',
        submission_id: submissionId,
        score: data?.score,
      };
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }
}
