// Syntax-only parse of one file with the project's TypeScript. No type check.
const ts = require("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/menu/repo/node_modules/typescript");
const fs = require("fs");
const file = process.argv[2];
const src = fs.readFileSync(file, "utf8");
const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const diags = sf.parseDiagnostics || [];
if (diags.length) { for (const d of diags) { const p = sf.getLineAndCharacterOfPosition(d.start); console.log(`${file}:${p.line + 1}:${p.character + 1} ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`); } process.exit(1); }
console.log(`${file}: parses cleanly (${src.split("\n").length} lines)`);
