import mongoose from "mongoose";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { Cohort } from "./models/index.ts";

const cfg = loadConfig();
await mongoose.connect(process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/cohort_analytics");
await Cohort.syncIndexes();
const port = Number(process.env.PORT ?? 4000);
createApp({ cfg }).listen(port, () => console.log(`API on :${port}`));
