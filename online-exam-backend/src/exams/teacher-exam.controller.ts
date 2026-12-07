import {
  Controller,
  Get,
  Query,
  InternalServerErrorException,
  HttpException,
  UseGuards,
  Param,
  Patch,
  Delete,
  Body,
  Req,
  Res,
  Post,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { TeacherExamsService } from './teacher-exam.service';

@Controller('teacher-exams')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.ADMIN, Role.GURU)
export class TeacherExamsController {
  constructor(private readonly teacherExamService: TeacherExamsService) {}

  /**
   * 🔹 GET /teacher-exams
   * Daftar ujian yang sudah pernah dikerjakan siswa + unscored_count
   */
  @Get()
  async getSubmittedExams(
    @Query('search') search = '',
    @Query('sort') sort = 'created_at',
    @Query('order') order: 'asc' | 'desc' = 'desc',
    @Query('page') page = '1',
    @Query('limit') limit = '10',
    @Req() req: any,
  ) {
    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    try {
      return await this.teacherExamService.getSubmittedExamsByTeacher(
        search,
        sort,
        order,
        pageNumber,
        limitNumber,
        req.user,
      );
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  /**
   * 🔹 GET /teacher-exams/submission/:submissionId
   * Detail jawaban ujian siswa
   */
  @Get('submission/:submissionId')
  async getSubmissionDetail(@Param('submissionId') submissionId: string, @Req() req: any) {
    try {
      return await this.teacherExamService.getSubmissionDetail(submissionId, req.user);
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  /**
   * 🔹 PATCH /teacher-exams/submission/:submissionId/scoring
   * Simpan hasil penilaian guru
   */
  @Patch('submission/:submissionId/scoring')
  async updateSubmissionScore(
    @Param('submissionId') submissionId: string,
    @Body() body: {
      scores: { question_id: string; is_correct?: boolean | null; essay_score?: number | null }[];
      totalScore?: number;
      essayScores?: { question_id: string; score: number | null }[];
    },
    @Req() req: any,
  ) {
    try {
      return await this.teacherExamService.updateSubmissionScore(
        submissionId,
        body.scores,
        body.totalScore,
        body.essayScores,
        req.user,
      );
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  /**
   * DELETE /teacher-exams/submission/:submissionId
   * Batalkan submission siswa agar bisa mengerjakan ulang.
   */
  @Delete('submission/:submissionId')
  async cancelSubmission(@Param('submissionId') submissionId: string, @Req() req: any) {
    try {
      return await this.teacherExamService.cancelSubmission(submissionId, req.user);
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }

  @Get(':examId/students/export')
  async exportStudentScores(
    @Param('examId') examId: string,
    @Req() req: any,
    @Res() response: Response,
  ) {
    const file = await this.teacherExamService.exportStudentScores(examId, req.user);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="nilai-ujian-${examId}.xlsx"`,
    );
    response.send(file);
  }

  @Post(':examId/students/import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  async importStudentScores(
    @Param('examId') examId: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('save') save: string,
    @Req() req: any,
  ) {
    if (!file?.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('Pilih berkas Excel dengan ekstensi .xlsx.');
    }
    return this.teacherExamService.importStudentScores(
      examId,
      req.user,
      file.buffer,
      save === '1',
    );
  }

  /**
   * 🔹 GET /teacher-exams/:examId/students
   * Ambil daftar siswa yang mengerjakan ujian tertentu
   */
  @Get(':examId/students')
  async getStudentsByExam(
    @Param('examId') examId: string,
    @Query('search') search = '',
    @Query('page') page = '1',
    @Query('limit') limit = '10',
    @Req() req: any,
  ) {
    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    try {
      return await this.teacherExamService.getStudentsByExam(
        examId,
        search,
        pageNumber,
        limitNumber,
        req.user,
      );
    } catch (err: any) {
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException(err.message);
    }
  }
}
