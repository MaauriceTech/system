// Vercel serverless entry: every request is rewritten here (see vercel.json).
// The TypeScript source is compiled to dist/ by the build command first.
import { buildServer } from '../dist/buildServer.js';

const { app } = buildServer();

export default app;
