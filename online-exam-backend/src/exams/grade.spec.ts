import { grade } from './grade';

describe('grade', () => {
  const questions = [
    { id: 'pg-1', type: 'multiple_choice', answer: 'A' },
    { id: 'pg-2', type: 'multiple_choice', answer: 'B' },
    { id: 'essay-1', type: 'essay', answer: 'Panduan' },
  ];

  it('uses the raw PG score when essay weight is zero', () => {
    const result = grade(
      questions,
      [
        { question_id: 'pg-1', answer: 'A' },
        { question_id: 'pg-2', answer: 'X' },
        { question_id: 'essay-1', answer: 'Jawaban belum dinilai' },
      ],
      { mc_weight: 100, essay_weight: 0 },
    );

    expect(result.totalScore).toBe(50);
  });

  it('keeps a weighted result pending while an answered essay is unscored', () => {
    const result = grade(
      questions,
      [
        { question_id: 'pg-1', answer: 'A' },
        { question_id: 'pg-2', answer: 'B' },
        { question_id: 'essay-1', answer: 'Jawaban belum dinilai' },
      ],
      { mc_weight: 60, essay_weight: 40 },
    );

    expect(result.totalScore).toBeNull();
  });

  it('uses an imported aggregate essay score for a weighted result', () => {
    const result = grade(
      questions,
      [
        { question_id: 'pg-1', answer: 'A', is_correct: true },
        { question_id: 'pg-2', answer: 'B', is_correct: true },
        { question_id: 'essay-1', answer: 'Jawaban' },
        { question_id: '__essay_score__', answer: '80' },
      ],
      { mc_weight: 60, essay_weight: 40 },
      true,
    );

    expect(result.totalScore).toBe(92);
    expect(result.scoredAnswers).toContainEqual({
      question_id: '__essay_score__',
      answer: '80',
      is_correct: null,
    });
  });
});
