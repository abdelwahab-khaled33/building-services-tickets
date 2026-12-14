import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const terminal = createInterface({ input: stdin, output: stdout });

function askSecret(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    let value = '';
    const onData = (buffer) => {
      for (const character of buffer.toString('utf8')) {
        if (character === '\u0003') process.exit(1);
        if (character === '\r' || character === '\n') {
          stdin.removeListener('data', onData);
          stdin.setRawMode(false);
          stdout.write('\n');
          resolve(value);
        } else if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1);
        } else {
          value += character;
        }
      }
    };
    stdin.on('data', onData);
  });
}

try {
  const existing = await pool.query("SELECT 1 FROM accounts WHERE role = 'supervisor' LIMIT 1");
  if (existing.rowCount) throw new Error('يوجد حساب مشرف بالفعل.');

  const name = (await terminal.question('اسم المشرف الأول: ')).trim();
  const email = (await terminal.question('البريد الإلكتروني: ')).trim().toLowerCase();
  terminal.close();
  const password = await askSecret('كلمة المرور (١٢ حرفًا على الأقل): ');
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12) {
    throw new Error('أدخل اسمًا صحيحًا وبريدًا إلكترونيًا صالحًا وكلمة مرور من ١٢ حرفًا على الأقل.');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    "INSERT INTO accounts (name, email, role, password_hash, active, must_change_password) VALUES ($1, $2, 'supervisor', $3, TRUE, FALSE)",
    [name, email, passwordHash],
  );
  console.log(`تم إنشاء حساب المشرف ${email}.`);
} finally {
  terminal.close();
  await pool.end();
}
