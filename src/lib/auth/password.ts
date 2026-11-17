import "server-only";
import { compare } from "bcryptjs";
import { getEnv } from "@/lib/env";
// Public dummy hash; avoids a cheap early return for an incorrect account name.
const DUMMY_HASH =
  "$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
export async function verifyCredentials(
  email: string,
  password: string,
): Promise<boolean> {
  const env = getEnv();
  const matchesAccount = email === env.ADMIN_EMAIL;
  const matchesPassword = await compare(
    password,
    matchesAccount ? env.ADMIN_PASSWORD_HASH : DUMMY_HASH,
  );
  return matchesAccount && matchesPassword;
}
