import express from "express";
import { connect } from "./config/database";
import { app as gymApp } from "./server/app";

await connect();

const app = express();
app.disable("x-powered-by");
app.use(gymApp);

export default app;
