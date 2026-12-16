import { defineHandler } from "nitro";
import { handleHosted } from "../../../server/hosted";

export default defineHandler((event) => handleHosted(event.req));
