"use client";

import type { QuizView } from "@kummie/contracts";
import { quizOutcome } from "@kummie/core";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/lib/locale";

/**
 * A Magazine quiz (M4 part 4): runs entirely in the browser — the answers are never sent or stored.
 * The result is the outcome picked most often (`quizOutcome` in @kummie/core).
 */
export function QuizRunner({ quiz }: { quiz: QuizView }) {
  const t = useT();
  const [picks, setPicks] = useState<number[] | null>(null);
  const step = picks?.length ?? -1;

  if (picks === null)
    return (
      <div className="stack">
        <p className="lede">{quiz.intro}</p>
        <p className="muted">{t("quiz.private")}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => setPicks([])}>
            {t("quiz.start")}
          </button>
        </div>
      </div>
    );

  if (step >= quiz.questions.length) {
    const outcome = quiz.outcomes[quizOutcome(quiz, picks)];
    return (
      <section className="panel stack" aria-live="polite">
        <p className="label">{t("quiz.result")}</p>
        <h2>{outcome?.title}</h2>
        <p>{outcome?.text}</p>
        <div className="row">
          {outcome?.link ? (
            outcome.link.startsWith("/") ? (
              <Link className="btn" href={outcome.link}>
                {t("quiz.more")}
              </Link>
            ) : (
              <a className="btn" href={outcome.link} target="_blank" rel="noopener noreferrer nofollow">
                {t("quiz.more")}
              </a>
            )
          ) : null}
          <button type="button" className="btn btn--secondary" onClick={() => setPicks([])}>
            {t("quiz.again")}
          </button>
        </div>
      </section>
    );
  }

  const question = quiz.questions[step];
  return (
    <section className="panel stack" aria-live="polite">
      <p className="label">{t("quiz.question", { n: step + 1, total: quiz.questions.length })}</p>
      <h2 className="h3">{question?.text}</h2>
      <div className="stack">
        {question?.answers.map((answer, i) => (
          <button
            key={i}
            type="button"
            className="btn btn--secondary"
            onClick={() => setPicks([...picks, i])}
          >
            {answer.text}
          </button>
        ))}
      </div>
    </section>
  );
}
