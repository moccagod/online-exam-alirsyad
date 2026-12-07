import { MigrationInterface, QueryRunner } from 'typeorm';

export class ImportEssayScores1796000000000 implements MigrationInterface {
  name = 'ImportEssayScores1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      create or replace function exam_import_essay_scores(
        p_exam uuid,
        p_operator uuid,
        p_changes jsonb
      ) returns void
      language plpgsql
      security invoker
      set search_path = public
      as $$
      declare
        item record;
      begin
        if p_operator is null then
          raise exception 'Operator tidak valid';
        end if;

        for item in
          select * from jsonb_to_recordset(p_changes) as x(
            id uuid,
            old_answers jsonb,
            old_score real,
            answers jsonb,
            score real
          )
        loop
          update exam_submissions
          set answers = item.answers,
              score = item.score,
              updated_at = now(),
              updated_by = p_operator
          where id = item.id
            and exam_id = p_exam
            and answers is not distinct from item.old_answers
            and score is not distinct from item.old_score;

          if not found then
            raise exception 'Nilai berubah. Buka pratinjau kembali.';
          end if;
        end loop;
      end
      $$;

      revoke all on function exam_import_essay_scores(uuid, uuid, jsonb)
        from public, anon, authenticated;
      grant execute on function exam_import_essay_scores(uuid, uuid, jsonb)
        to service_role;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      drop function if exists exam_import_essay_scores(uuid, uuid, jsonb);
    `);
  }
}
