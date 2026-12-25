import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
const manifest = JSON.parse(readFileSync('reference/manifest.json', 'utf8'))
for (const [path, expected] of Object.entries(manifest)) {
  assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), expected, path)
}
assert.equal(Object.keys(manifest).length, 18)
console.log('Verified 17 local asset files and the approved HTML reference.')
