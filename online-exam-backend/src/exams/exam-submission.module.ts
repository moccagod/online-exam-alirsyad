import { Module } from '@nestjs/common';
import { ExamSubmissionService } from './exam-submission.service';
import { ExamSubmissionController } from './exam-submission.controller';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [SupabaseModule],
  providers: [ExamSubmissionService],
  controllers: [ExamSubmissionController],
  exports: [ExamSubmissionService],
})
export class ExamSubmissionModule {}
