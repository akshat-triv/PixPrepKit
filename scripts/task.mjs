import { readFileSync as read } from 'node:fs'
const text = (file) => read(file, 'utf8').trim()
const id = process.argv[2] || '1.0'
if (!/^1\.[0-8]$/.test(id)) throw new Error('Use a task ID between 1.0 and 1.8')
const part = +id.slice(-1)
const sections = text('docs/TOOL-SPECS.md').split(/\n(?=## (?:A\.|[1-8]\. )[^#])/)
if (sections.length !== 10) throw new Error('Check TOOL-SPECS section headings')
console.log(text('docs/tasks/' + id + '.md'))
console.log('\n' + sections[part + 1])
console.log(
  '\nRun npm run verify and update docs/PROGRESS.md and docs/PLAN.md. Continue to the next unfinished task.',
)
