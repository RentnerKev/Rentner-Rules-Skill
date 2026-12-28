import { describe, expect, test } from 'bun:test'
import {
    mkdtempSync,
    mkdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const policy = readFileSync(
    new URL('../../../references/typescript/tooling.md', import.meta.url),
    'utf8',
).replace(/\r\n/g, '\n')

function example(language: string, position = 1) {
    const block = policy
        .split('```' + language + '\n')
        [position]?.split('```')[0]
    if (!block) throw new Error('Missing tooling example for ' + language)
    return block
}

const manifest = example('json')
const configuration = example('toml')
const lintConfiguration = example('toml', 2)
const unformatted =
    'export const settings={\nmessage:"Gude Rentner",\ntools:["bun","rustfmt"]\n};\n'
const formatted = [
    'export const settings = {',
    "    message: 'Gude Rentner',",
    "    tools: ['bun', 'rustfmt'],",
    '}',
    '',
].join('\n')

function fixture(check: (directory: string) => void) {
    const parent = resolve(tmpdir())
    const directory = mkdtempSync(join(parent, 'rentner-format-policy-'))
    try {
        writeFileSync(join(directory, 'package.json'), manifest)
        writeFileSync(
            join(directory, 'bunfig.toml'),
            'env = false\n\n' + configuration + '\n' + lintConfiguration,
        )
        mkdirSync(join(directory, 'src'))
        writeFileSync(join(directory, 'src', 'settings.ts'), unformatted)
        check(directory)
    } finally {
        if (
            dirname(directory) !== parent ||
            !basename(directory).startsWith('rentner-format-policy-')
        ) {
            throw new Error(
                'Refusing cleanup outside the owned temporary fixture',
            )
        }
        rmSync(directory, { recursive: true, force: true })
    }
}

function run(directory: string, script: string) {
    return Bun.spawnSync([process.execPath, '--no-env-file', 'run', script], {
        cwd: directory,
        stdout: 'pipe',
        stderr: 'pipe',
    })
}

describe('documented native Bun formatter', () => {
    test('check rejects formatting differences without writing', () => {
        fixture((directory) => {
            expect(run(directory, 'format:check').exitCode).toBe(1)
            expect(
                readFileSync(join(directory, 'src', 'settings.ts'), 'utf8'),
            ).toBe(unformatted)
        })
    })

    test('format applies the style and excludes synthetic generated files', () => {
        fixture((directory) => {
            const generated = join(directory, 'src', 'generated', 'nested')
            mkdirSync(generated, { recursive: true })
            const sentinel = 'export const = // synthetic protected fixture\n'
            const protectedFiles = [
                join(generated, 'binding.ts'),
                join(directory, 'src', 'routeTree.gen.ts'),
                join(directory, 'src', 'binding.generated.ts'),
            ]
            for (const file of protectedFiles) writeFileSync(file, sentinel)

            const result = run(directory, 'format')
            expect(result.stderr.toString()).not.toContain('error:')
            expect(result.exitCode).toBe(0)
            expect(
                readFileSync(join(directory, 'src', 'settings.ts'), 'utf8'),
            ).toBe(formatted)
            for (const file of protectedFiles)
                expect(readFileSync(file, 'utf8')).toBe(sentinel)
            expect(run(directory, 'format:check').exitCode).toBe(0)
        })
    })

    test('check reports invalid owned source as an error without writing', () => {
        fixture((directory) => {
            const invalid = 'export const =\n'
            const source = join(directory, 'src', 'settings.ts')
            writeFileSync(source, invalid)
            expect(run(directory, 'format:check').exitCode).toBe(2)
            expect(readFileSync(source, 'utf8')).toBe(invalid)
        })
    })

    test('protected path patterns cover root and nested paths without accessing them', () => {
        const { fmt } = Bun.TOML.parse(configuration)
        const ignores = fmt.ignorePatterns.map(
            (pattern: string) => new Bun.Glob(pattern),
        )
        const paths = [
            'drizzle',
            'drizzle/entry.sql',
            'src/drizzle',
            'src/drizzle/meta/snapshot.json',
            '.env',
            'web/.env.production',
            'node_modules',
            'node_modules/package/index.ts',
            'web/node_modules/package/index.ts',
            'vendor',
            'vendor/package/index.ts',
            'core/target',
            'target/debug/output.json',
            'core/target/debug/output.json',
            'dist',
            'dist/index.js',
            'web/build',
            'web/build/index.js',
            'out',
            'out/index.js',
            'web/.output',
            'web/.output/index.js',
            'coverage',
            'coverage/report.json',
            'src/generated',
            'src/generated/binding.ts',
            'web/src/routeTree.gen.ts',
            'src/binding.generated.ts',
        ]
        for (const path of paths) {
            expect(ignores.some((ignore: Bun.Glob) => ignore.match(path))).toBe(
                true,
            )
        }
        expect(
            ignores.some((ignore: Bun.Glob) => ignore.match('src/settings.ts')),
        ).toBe(false)
    })
})

describe('documented native Bun linter', () => {
    const source = (directory: string) => join(directory, 'src', 'settings.ts')

    test('accepts clean source with the documented configuration', () => {
        fixture((directory) => {
            writeFileSync(source(directory), formatted)
            const result = run(directory, 'lint')
            expect(result.stderr.toString()).not.toContain('error:')
            expect(result.exitCode).toBe(0)
        })
    })

    test('rejects documented rule violations without writing', () => {
        fixture((directory) => {
            const invalid = [
                "import { useEffect } from 'react'",
                'export function useSettings(value: any, active: boolean) {',
                '    if (active) useEffect(() => console.info(value), [])',
                '}',
                '',
            ].join('\n')
            writeFileSync(source(directory), invalid)
            const result = run(directory, 'lint')
            const output = result.stdout.toString() + result.stderr.toString()
            expect(result.exitCode).toBe(1)
            for (const rule of [
                '@typescript-eslint/no-explicit-any',
                'react-hooks/rules-of-hooks',
                'react-hooks/exhaustive-deps',
            ])
                expect(output).toContain(rule)
            expect(readFileSync(source(directory), 'utf8')).toBe(invalid)
        })
    })

    test('enabled categories include rules that need types', () => {
        fixture((directory) => {
            writeFileSync(
                join(directory, 'tsconfig.json'),
                JSON.stringify({
                    compilerOptions: { strict: true, noEmit: true, types: [] },
                    include: ['src'],
                }),
            )
            writeFileSync(
                source(directory),
                'async function save(): Promise<void> {}\nexport function start(): void {\n    save()\n}\n',
            )
            const result = run(directory, 'lint')
            const output = result.stdout.toString() + result.stderr.toString()
            expect(result.exitCode).toBe(1)
            expect(output).toContain('no-floating-promises')
        })
    })

    test('skips synthetic generated files', () => {
        fixture((directory) => {
            writeFileSync(source(directory), formatted)
            mkdirSync(join(directory, 'src', 'generated'))
            for (const path of ['generated/binding.ts', 'routeTree.gen.ts'])
                writeFileSync(join(directory, 'src', path), 'debugger\n')
            expect(run(directory, 'lint').exitCode).toBe(0)
        })
    })
})
