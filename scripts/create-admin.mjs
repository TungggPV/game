import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { RESERVED_ADMIN, createAccount, makeAccount, readAccount, verifyPassword } from "../server/account.mjs";

const destination = resolve(process.argv[2] || "releases/Tai-khoan-admin-Hao-Quang-Giap.txt");
const prior = await readFile(destination, "utf8").catch((error) => {
  if (error.code !== "ENOENT") throw error;
  return null;
});
const existing = await readAccount(RESERVED_ADMIN);
if (existing) {
  const password = prior?.split("\n")[1]?.slice("Mật khẩu: ".length).trim();
  if (existing.account.role !== "admin" || !password || !await verifyPassword(password, existing.account.credential)) {
    throw new Error("The admin account already exists and its password could not be verified from the local file.");
  }
} else {
  const password = prior?.split("\n")[1]?.slice("Mật khẩu: ".length).trim() || randomBytes(24).toString("base64url");
  if (!prior) {
    await writeFile(destination,
      `Tài khoản: ${RESERVED_ADMIN}\nMật khẩu: ${password}\n\nMở Tài khoản trong sảnh trên web hoặc iOS. Đổi mật khẩu sau khi đăng nhập.\n`,
      { flag: "wx", mode: 0o600 });
  }
  await createAccount(await makeAccount(RESERVED_ADMIN, password, "admin"));
}
console.log(`Verified admin ${RESERVED_ADMIN}. Credentials saved to ${destination}`);
