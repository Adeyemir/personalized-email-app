import { password } from "@inquirer/prompts";
import { hash } from "bcryptjs";
const value = await password({
  message: "Admin password (12+ characters, at most 72 UTF-8 bytes):",
  mask: "*",
});
if (value.length < 12 || Buffer.byteLength(value, "utf8") > 72) {
  throw new Error("Use at least 12 characters and at most 72 UTF-8 bytes.");
}
const confirm = await password({ message: "Confirm password:", mask: "*" });
if (value !== confirm) throw new Error("Passwords do not match");
const hashed = await hash(value, 12);
console.log("For .env.local (dollar signs escaped for Next.js):");
console.log(`ADMIN_PASSWORD_HASH='${hashed.replaceAll("$", "\\$")}'`);
console.log("For a hosted environment variable, use the unescaped value:");
console.log(hashed);
