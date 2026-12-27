// Creates the .env files from the examples without overwriting existing ones (works on Windows too).
import { copyFileSync, existsSync } from 'node:fs'

for (const folder of ['backend', 'frontend']) {
  const target = `${folder}/.env`
  if (existsSync(target)) console.log(`${target} already exists, left unchanged`)
  else {
    copyFileSync(`${folder}/.env.example`, target)
    console.log(`Created ${target}`)
  }
}
