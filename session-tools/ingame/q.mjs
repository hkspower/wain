// q.mjs "<expression>": ask the open game one question.
import { connect } from "./lib.mjs";
const { page } = await connect();
console.log(JSON.stringify(await page.evaluate(process.argv[2]), null, 0)); process.exit(0);
