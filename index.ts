import { connect } from "./config/database";
import { app } from "./api/app";

await connect();

export default app;
