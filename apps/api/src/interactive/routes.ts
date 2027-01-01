import { PollList, PollView, PollVoteInput, QuizList, QuizView, ContentLocale } from "@kummie/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { customerFromRequest, type AccountDeps } from "../accounts/context";
import { browserWriteGuard } from "../http/browser-guard";
import { getPoll, getQuiz, InteractiveError, listPolls, listQuizzes, vote } from "./service";

const ApiError = z.object({ error: z.string(), message: z.string() });
const Locale = z.object({ locale: ContentLocale.default("bg") });
const Id = z.object({ id: z.uuid() });

/** Magazine polls and quizzes for readers (M4 part 4): members vote once; quizzes store nothing. */
export function interactiveRoutes(deps: AccountDeps): FastifyPluginAsyncZod {
  const { db } = deps;
  return async (app) => {
    app.addHook("preValidation", browserWriteGuard(deps.allowedOrigins));

    app.get("/polls", { schema: { querystring: Locale, response: { 200: PollList } } }, async (request) => {
      const customer = await customerFromRequest(db, request);
      return listPolls(db, request.query.locale, customer?.id ?? null);
    });

    app.get(
      "/polls/:id",
      { schema: { params: Id, querystring: Locale, response: { 200: PollView, 404: ApiError } } },
      async (request, reply) => {
        const customer = await customerFromRequest(db, request);
        const poll = await getPoll(db, request.params.id, request.query.locale, customer?.id ?? null);
        if (!poll) return reply.code(404).send({ error: "not_found", message: "No such poll" });
        return poll;
      },
    );

    app.post(
      "/polls/:id/vote",
      {
        config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
        schema: {
          params: Id,
          querystring: Locale,
          body: PollVoteInput,
          response: { 200: PollView, 401: ApiError, 404: ApiError, 409: ApiError },
        },
      },
      async (request, reply) => {
        const customer = await customerFromRequest(db, request);
        if (!customer) return reply.code(401).send({ error: "sign_in", message: "Polls are for members" });
        try {
          await vote(db, request.params.id, customer.id, request.body.option);
        } catch (error) {
          if (!(error instanceof InteractiveError)) throw error;
          return reply
            .code(error.code === "not_found" ? 404 : 409)
            .send({ error: `poll_${error.code}`, message: error.message });
        }
        const poll = await getPoll(db, request.params.id, request.query.locale, customer.id);
        if (!poll) return reply.code(404).send({ error: "not_found", message: "No such poll" });
        return poll;
      },
    );

    app.get("/quizzes", { schema: { querystring: Locale, response: { 200: QuizList } } }, (request) =>
      listQuizzes(db, request.query.locale),
    );

    app.get(
      "/quizzes/:id",
      { schema: { params: Id, querystring: Locale, response: { 200: QuizView, 404: ApiError } } },
      async (request, reply) => {
        const quiz = await getQuiz(db, request.params.id, request.query.locale);
        if (!quiz) return reply.code(404).send({ error: "not_found", message: "No such quiz" });
        return quiz;
      },
    );
  };
}
