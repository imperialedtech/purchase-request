import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getObject } from "../storage";
import type { PrPdfData } from "./pr-document";

/** Entity logo for PDFs: the uploaded logo, else the bundled white IET logo (printed on a dark header). */
export async function loadLogo(entity: { code: string; logoKey: string | null }): Promise<{ logo: PrPdfData["logo"]; onDark: boolean }> {
  if (entity.logoKey) {
    try {
      const data = await getObject(entity.logoKey);
      const format = data[0] === 0x89 ? "png" : "jpg";
      return { logo: { data, format }, onDark: false };
    } catch {
      /* fall through */
    }
  }
  if (entity.code === "IET") {
    try {
      const data = await readFile(path.join(process.cwd(), "public/brand/iet-logo-white.png"));
      return { logo: { data, format: "png" }, onDark: true };
    } catch {
      /* no logo */
    }
  }
  return { logo: null, onDark: true };
}
