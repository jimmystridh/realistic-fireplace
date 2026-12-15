import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'

const result = await build({
  entryPoints: ['web/main.js'],
  bundle: true,
  write: false,
  outfile: 'player.js',
  minify: true,
  loader: { '.glsl': 'text' },
  target: 'chrome85',
})
const license = await readFile('node_modules/three/LICENSE', 'utf8')
const physicsLicense = await readFile('node_modules/cannon-es/LICENSE', 'utf8')
const html = (await readFile('web/index.html', 'utf8'))
  .replace('/* style */', () => result.outputFiles.find((f) => f.path.endsWith('.css')).text)
  .replace(
    '/* player */',
    () =>
      '/* ' +
      license +
      ' */\n' +
      physicsLicense +
      '\n' +
      result.outputFiles.find((f) => f.path.endsWith('.js')).text,
  )
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', html)
