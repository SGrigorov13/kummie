import {
  AdminPoll,
  AdminPollList,
  AdminQuiz,
  AdminQuizList,
  IdParams,
  PollInput,
  QuizInput,
} from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  InteractiveError,
  pollForStaff,
  pollsForStaff,
  quizzesForStaff,
  savePoll,
  saveQuiz,
  setPollStatus,
  setQuizStatus,
} from "../interactive/service";
import { audit, requireStaff, type AdminDeps } from "./context";

const ApiError = z.object({
  error: z.string(),
  message: z.string(),
  problems: z.array(z.object({ code: z.string(), detail: z.string().optional() })).optional(),
});
const errors = { 404: ApiError, 409: ApiError };

/** Admin → Анкети и куизове (M4 part 4, D-087): Magazine only. Roles admin and content. */
export function interactiveAdminRoutes({ db }: AdminDeps): FastifyPluginAsyncZod {
  const canEdit = requireStaff(db, ["admin", "content"]);
  const staffId = (request: { staff: { id: string } | null }) => request.staff?.id ?? null;

  return async (app) => {
    app.setErrorHandler((error, _request, reply) => {
      if (error instanceof InteractiveError)
        return reply.code(error.code === "not_found" ? 404 : 409).send({
          error: `interactive_${error.code}`,
          message: error.message,
          ...(error.problems.length ? { problems: error.problems } : {}),
        });
      throw error;
    });

    app.get("/admin-api/polls", { preHandler: canEdit, schema: { response: { 200: AdminPollList } } }, () =>
      pollsForStaff(db),
    );
    app.post(
      "/admin-api/polls",
      { preHandler: canEdit, schema: { body: PollInput, response: { 200: AdminPoll, ...errors } } },
      async (request) => {
        const id = await savePoll(db, null, request.body, staffId(request));
        await audit(db, staffId(request), "poll.created", "poll", id);
        return pollForStaff(db, id);
      },
    );
    app.put(
      "/admin-api/polls/:id",
      {
        preHandler: canEdit,
        schema: { params: IdParams, body: PollInput, response: { 200: AdminPoll, ...errors } },
      },
      async (request) => {
        await savePoll(db, request.params.id, request.body, staffId(request));
        await audit(db, staffId(request), "poll.saved", "poll", request.params.id);
        return pollForStaff(db, request.params.id);
      },
    );
    for (const [action, publish] of [
      ["publish", true],
      ["unpublish", false],
    ] as const) {
      app.post(
        `/admin-api/polls/:id/${action}`,
        { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminPoll, ...errors } } },
        async (request) => {
          await setPollStatus(db, request.params.id, publish, staffId(request));
          await audit(db, staffId(request), `poll.${action}ed`, "poll", request.params.id);
          return pollForStaff(db, request.params.id);
        },
      );
    }

    app.get("/admin-api/quizzes", { preHandler: canEdit, schema: { response: { 200: AdminQuizList } } }, () =>
      quizzesForStaff(db),
    );
    app.post(
      "/admin-api/quizzes",
      { preHandler: canEdit, schema: { body: QuizInput, response: { 200: AdminQuiz, ...errors } } },
      async (request) => {
        const quiz = await saveQuiz(db, null, request.body, staffId(request));
        await audit(db, staffId(request), "quiz.created", "quiz", quiz.id);
        return quiz;
      },
    );
    app.put(
      "/admin-api/quizzes/:id",
      {
        preHandler: canEdit,
        schema: { params: IdParams, body: QuizInput, response: { 200: AdminQuiz, ...errors } },
      },
      async (request) => {
        const quiz = await saveQuiz(db, request.params.id, request.body, staffId(request));
        await audit(db, staffId(request), "quiz.saved", "quiz", request.params.id);
        return quiz;
      },
    );
    for (const [action, publish] of [
      ["publish", true],
      ["unpublish", false],
    ] as const) {
      app.post(
        `/admin-api/quizzes/:id/${action}`,
        { preHandler: canEdit, schema: { params: IdParams, response: { 200: AdminQuiz, ...errors } } },
        async (request) => {
          const quiz = await setQuizStatus(db, request.params.id, publish, staffId(request));
          await audit(db, staffId(request), `quiz.${action}ed`, "quiz", request.params.id);
          return quiz;
        },
      );
    }
  };
}
