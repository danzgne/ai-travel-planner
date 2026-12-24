import express, { type Response } from "express";
import { z } from "zod";
import { requireRole } from "../auth/require-role.ts";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { isUuid } from "../ids.ts";
import { tagRequest } from "../obs/http.ts";
import type { Logger } from "../obs/logger.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import type { Store, StoredPost } from "../store/types.ts";

const length = (max: number) =>
  z
    .string(`Use 1 to ${max} characters.`)
    .trim()
    .min(1, `Use 1 to ${max} characters.`)
    .max(max, `Use 1 to ${max} characters.`);
const postBody = z.object({
  kind: z.enum(["moment", "promotional"], "Use moment or promotional."),
  text: length(1000),
  placeId: z.string().nullable().default(null),
});
const commentBody = z.object({ text: length(500) });
const decisionBody = z.object({ approved: z.boolean("Send true or false.") });

const postView = ({ authorId, ...post }: StoredPost, viewerId: string) => ({
  ...post,
  mine: authorId === viewerId,
});

type PostParam = { postId: string };

/** Posts live apart from the place data: nothing here is ever read by the agent or its tools. */
export function postsRouter(store: Store, data: Dataset, now: () => Date, logger: Logger) {
  const router = express.Router();
  const signedIn = requireUser(store, now);
  const isAdmin = requireRole(store, "admin");

  /** The post when everyone can see it, or undefined. */
  const publicPost = async (postId: string, viewerId: string) => {
    const post = isUuid(postId) ? await store.post(postId, viewerId) : undefined;
    return post?.status === "approved" ? post : undefined;
  };

  router.get("/posts", signedIn, async (_req, res) => {
    const userId = res.locals.userId as string;
    res.json({ posts: (await store.posts(userId)).map((post) => postView(post, userId)) });
  });

  router.post("/posts", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = postBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const { kind, placeId } = parsed.data;
    if (placeId !== null && !data.place(placeId)) {
      return sendIssues(res, [{ path: ["placeId"], message: "Use the id of a place." }]);
    }
    if (kind === "promotional" && (await store.roleOf(userId)) !== "business") {
      return sendProblem(res, "not-allowed", "Only a business account can promote.");
    }
    const status = kind === "promotional" ? "pending" : "approved";
    const post = await store.createPost({ ...parsed.data, authorId: userId, status }, now());
    logger.log("info", "post.created", tagRequest(res, { postId: post.id }), { kind, status });
    res.status(201).json(postView(post, userId));
  });

  const like = (liked: boolean) => async (req: express.Request<PostParam>, res: Response) => {
    const userId = res.locals.userId as string;
    const { postId } = req.params;
    if (!(await publicPost(postId, userId))) return sendNotFound(res);
    await store.setLike(postId, userId, liked);
    const post = await store.post(postId, userId);
    if (!post) return sendNotFound(res);
    res.json(postView(post, userId));
  };
  router.put<PostParam>("/posts/:postId/like", signedIn, like(true));
  router.delete<PostParam>("/posts/:postId/like", signedIn, like(false));

  router.get<PostParam>("/posts/:postId/comments", signedIn, async (req, res) => {
    const { postId } = req.params;
    if (!(await publicPost(postId, res.locals.userId as string))) return sendNotFound(res);
    res.json({ comments: await store.comments(postId) });
  });

  router.post<PostParam>("/posts/:postId/comments", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    const { postId } = req.params;
    if (!(await publicPost(postId, userId))) return sendNotFound(res);
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = commentBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    res.status(201).json(await store.addComment(postId, userId, parsed.data.text, now()));
  });

  router.get("/admin/posts", signedIn, isAdmin, async (_req, res) => {
    const userId = res.locals.userId as string;
    const posts = await store.posts(userId, "pending");
    res.json({ posts: posts.map((post) => postView(post, userId)) });
  });

  router.post<PostParam>("/admin/posts/:postId/decision", signedIn, isAdmin, async (req, res) => {
    const { postId } = req.params;
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = decisionBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const status = parsed.data.approved ? "approved" : "rejected";
    if (!isUuid(postId) || !(await store.decidePost(postId, status))) return sendNotFound(res);
    logger.log("info", "post.decided", tagRequest(res, { postId }), { status });
    const post = await store.post(postId, res.locals.userId as string);
    if (!post) return sendNotFound(res);
    res.json(postView(post, res.locals.userId as string));
  });

  return router;
}
