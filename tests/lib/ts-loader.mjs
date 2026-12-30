// A module hook: TypeScript through the compiler instead of node's type
// stripping, so an import that is only ever a type goes away.
import { readFile } from "node:fs/promises";
import ts from "typescript";

export async function load(url, context, next) {
  if (!url.startsWith("file:") || !/\.tsx?$/.test(url.split("?")[0])) return next(url, context);
  const source = ts.transpileModule(await readFile(new URL(url), "utf8"), {
    fileName: url,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  return { format: "module", source, shortCircuit: true };
}
