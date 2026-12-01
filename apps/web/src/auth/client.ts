import { configureAuth } from "../../vendor/ward/ward-auth-react.js";
import { apiUrl } from "../lib/api-client";

export const authClient = configureAuth({ basePath: apiUrl("/auth").toString() });
