import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectImage } from '../src/middleware/upload.js'
import { loginSchema, registerSchema } from '../src/validation/auth.js'

const valid = { fullName: 'Ada Lovelace', username: 'Ada_1', email: ' ADA@example.com ', password: 'engine123', confirmPassword: 'engine123' }

test('normalises username and email', () => {
  const data = registerSchema.parse(valid)
  assert.equal(data.username, 'ada_1')
  assert.equal(data.email, 'ada@example.com')
})

test('rejects weak, mismatched and malformed input', () => {
  for (const bad of [
    { password: 'short1', confirmPassword: 'short1' },
    { password: 'lettersonly', confirmPassword: 'lettersonly' },
    { confirmPassword: 'engine124' },
    { username: 'no spaces' },
    { email: 'not-an-email' },
    { fullName: ' ' },
  ]) assert.equal(registerSchema.safeParse({ ...valid, ...bad }).success, false, JSON.stringify(bad))
})

test('login requires both fields', () => {
  assert.equal(loginSchema.safeParse({ identifier: '', password: 'x' }).success, false)
})

test('photo check uses file contents', () => {
  assert.equal(detectImage(Buffer.from('89504e470d0a1a0a00', 'hex')).mime, 'image/png')
  assert.throws(() => detectImage(Buffer.from('<svg onload=alert(1)>')))
})
