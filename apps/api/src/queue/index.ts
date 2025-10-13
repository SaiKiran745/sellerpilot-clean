import { Queue, Worker, QueueEvents, JobsOptions, QueueOptions } from "bullmq";
import IORedis from "ioredis";

const connection = new IORedis(
  process.env.REDIS_URL || "redis://localhost:6379",
);

export const myQueue = new Queue("my-queue", { connection });

export const addJob = async (name: string, data: any, opts?: JobsOptions) => {
  return myQueue.add(name, data, opts);
};

export const initWorker = () => {
  const worker = new Worker(
    "my-queue",
    async (job: any) => {
      console.log("Processing job:", job.name, job.data);
      // Do some work here
    },
    { connection },
  );

  worker.on("completed", (job: any, rv: any) => {
    console.log(`Job ${job.id} completed with result`, rv);
  });

  worker.on("failed", (job: any, err: any) => {
    console.error(`Job ${job?.id} failed with`, err);
  });

  const events = new QueueEvents("my-queue", { connection });
  events.on("completed", ({ jobId }: any) => {
    console.log(`Job ${jobId} has been completed`);
  });

  return { worker, events };
};
export const addPublishJob = async (data: any) => {
  return addJob("publish", data);
};
