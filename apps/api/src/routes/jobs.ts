import { Router } from "express";
import { z } from "zod";
import { queues } from "../queue";

export const jobsRouter = Router();

// GET /api/jobs/:id  → single job status
jobsRouter.get("/:id", async (req, res, next) => {
  try {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const job = await queues.getQueue().getJob(id);
    if (!job) return res.status(404).json({ error: "Not Found" });
    const state = await job.getState();

    res.json({
      id: job.id,
      state, // waiting | active | completed | failed | delayed
      returnvalue: job.returnvalue ?? null,
      failedReason: job.failedReason ?? null,
      attemptsMade: job.attemptsMade,
      data: job.data,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/jobs  → quick list by state (debug helper)
jobsRouter.get("/", async (_req, res, next) => {
  try {
    const q = queues.getQueue();
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      q.getWaiting(0, 50),
      q.getActive(0, 50),
      q.getCompleted(0, 50),
      q.getFailed(0, 50),
      q.getDelayed(0, 50),
    ]);

    res.json({
      waiting: waiting.map((j) => ({ id: j.id, data: j.data })),
      active: active.map((j) => ({ id: j.id, data: j.data })),
      completed: completed.map((j) => ({ id: j.id, data: j.data })),
      failed: failed.map((j) => ({
        id: j.id,
        data: j.data,
        failedReason: j.failedReason,
      })),
      delayed: delayed.map((j) => ({ id: j.id, data: j.data })),
    });
  } catch (err) {
    next(err);
  }
});
