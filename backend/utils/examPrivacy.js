function stripQuestion(question) {
  if (!question || typeof question !== 'object') return question;
  const { correct_answer, explanation, ...rest } = question;
  return {
    ...rest,
    options: Array.isArray(question.options)
      ? question.options.map((option) => {
          if (!option || typeof option !== 'object') return option;
          const { is_correct, ...safeOption } = option;
          return safeOption;
        })
      : question.options,
  };
}

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (_) {
    return value;
  }
}

function stripExamForTaker(examData) {
  const data = parseMaybeJson(examData);
  if (!data || typeof data !== 'object') return data;

  const clone = Array.isArray(data) ? data.map(stripQuestion) : { ...data };
  if (!Array.isArray(data) && Array.isArray(clone.questions)) {
    clone.questions = clone.questions.map(stripQuestion);
  }
  if (!Array.isArray(data) && clone.exam && typeof clone.exam === 'object') {
    clone.exam = {
      ...clone.exam,
      questions: Array.isArray(clone.exam.questions)
        ? clone.exam.questions.map(stripQuestion)
        : clone.exam.questions,
    };
  }
  return clone;
}

module.exports = { stripExamForTaker, stripQuestion };
