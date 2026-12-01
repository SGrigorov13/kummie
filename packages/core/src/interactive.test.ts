import { describe, expect, it } from "vitest";
import { parseArticle, articleProblems } from "./article";
import {
  pollOpen,
  pollPercentages,
  pollProblems,
  pollResultsVisible,
  quizOutcome,
  quizProblems,
  type Quiz,
} from "./interactive";

const L = (bg: string, en: string) => ({ bg, en });

describe("polls", () => {
  const poll = {
    question: L("Кой албум чакаш?", "Which album are you waiting for?"),
    options: [L("Първи", "First"), L("Втори", "Second")],
    opensAt: new Date("2027-01-01T00:00:00Z"),
    closesAt: new Date("2027-01-08T00:00:00Z"),
  };

  it("needs both languages, 2–6 answers and an end after the start", () => {
    expect(pollProblems(poll)).toEqual([]);
    expect(pollProblems({ ...poll, options: [L("Само един", "")], closesAt: poll.opensAt })).toEqual([
      { code: "option_count" },
      { code: "option", detail: "1" },
      { code: "dates" },
    ]);
  });

  it("shows results after voting or once closed; percentages add up to 100", () => {
    expect(pollOpen(poll, new Date("2027-01-03T00:00:00Z"))).toBe(true);
    expect(pollResultsVisible(poll, false, new Date("2027-01-03T00:00:00Z"))).toBe(false);
    expect(pollResultsVisible(poll, true, new Date("2027-01-03T00:00:00Z"))).toBe(true);
    expect(pollResultsVisible(poll, false, new Date("2027-01-08T00:00:00Z"))).toBe(true);
    expect(pollPercentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(pollPercentages([0, 0])).toEqual([0, 0]);
  });
});

describe("quizzes", () => {
  const quiz: Quiz = {
    title: L("Коя група да слушаш?", "Which group should you listen to?"),
    intro: L("Три въпроса.", "Three questions."),
    questions: [
      {
        text: L("Ден?", "Day?"),
        answers: [
          { text: L("Спокоен", "Calm"), outcome: 0 },
          { text: L("Бърз", "Fast"), outcome: 1 },
        ],
      },
      {
        text: L("Песен?", "Song?"),
        answers: [
          { text: L("Балада", "Ballad"), outcome: 0 },
          { text: L("Денс", "Dance"), outcome: 1 },
        ],
      },
    ],
    outcomes: [
      { title: L("Спокойни", "Calm"), text: L("Текст", "Text"), link: "/bg/groups" },
      { title: L("Енергични", "Energetic"), text: L("Текст", "Text"), link: "" },
    ],
  };

  it("checks both languages, outcomes and links", () => {
    expect(quizProblems(quiz)).toEqual([]);
    const broken: Quiz = {
      ...quiz,
      outcomes: [...quiz.outcomes, { title: L("Трети", ""), text: L("", ""), link: "javascript:alert(1)" }],
    };
    expect(quizProblems(broken)).toEqual([
      { code: "outcome", detail: "3" },
      { code: "outcome_link", detail: "3" },
      { code: "outcome_unused", detail: "3" },
    ]);
  });

  it("picks the most frequent outcome, ties to the earlier one", () => {
    expect(quizOutcome(quiz, [1, 1])).toBe(1);
    expect(quizOutcome(quiz, [0, 1])).toBe(0);
  });
});

describe("polls in articles", () => {
  const id = "0b5e8a4c-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  it("reads a poll block, and refuses it on Chingu Desk", () => {
    expect(parseArticle(`{{poll:${id}}}`)).toEqual([{ t: "poll", id }]);
    const draft = {
      section: "teen" as const,
      title: L("З", "T"),
      lead: L("У", "L"),
      body: L(`{{poll:${id}}}`, "Text"),
      slug: L("z", "t"),
      coverImageId: null,
      coverAlt: L("", ""),
    };
    expect(articleProblems(draft)).toEqual([{ code: "teen_interactive", locale: "bg" }]);
    expect(articleProblems({ ...draft, section: "magazine" })).toEqual([]);
  });
});
