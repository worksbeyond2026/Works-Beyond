import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/portal/server/auth/auth";

export const { GET, POST } = toNextJsHandler(auth);
