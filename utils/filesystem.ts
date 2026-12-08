import { mkdir, stat } from "node:fs/promises";
/** Also handles Bun reporting EEXIST for existing Windows/OneDrive directories. */
export async function ensureDirectory(directory: string): Promise<void> {
  try {
    await mkdir(directory, { recursive: true });
  } catch (error: unknown) {
    if (
      (error as NodeJS.ErrnoException).code !== "EEXIST" ||
      !(await stat(directory)).isDirectory()
    ) {
      throw error;
    }
  }
}
