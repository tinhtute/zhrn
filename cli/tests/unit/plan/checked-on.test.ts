// gate reminds, and only reminds, when the judge is a newer version than the one models.json was checked on.
import { expect, test } from 'bun:test'
import { PLAN, planText, repo, type Result } from './contract-fixture'

const POLICY = '{"judges":["opus","fable"],"checkedOn":{"opus":"claude-opus-5-6","fable":"claude-opus-4-1"}}'

async function gate(model: string, policy: string | null = POLICY): Promise<Result> {
  const r = repo()
  if (policy !== null) r.put('models.json', policy)
  const base = policy === null ? r.git('rev-parse', 'HEAD') : r.commit('chore: policy')
  r.put(PLAN, planText(['lane: high-risk', 'base: ' + base + ' rc=0', 'phase: build', 'p: build 1 output,unit,integration\ttest -f app.txt']))
  r.commit('docs(plan): add alpha')
  const result = await r.verb('gate', 'build', '--verdict', 'APPROVED', '--mode', 'full', '--judge', 'independent', '--judge-model', model)
  expect(r.read()).toContain('v: build 1 APPROVED full independent ' + model + ' ')
  return result
}

test('a newer version of the family gets one line and the same exit code', async () => {
  for (const model of ['claude-opus-5-7', 'claude-opus-5-10', 'claude-opus-6', 'claude-opus-5-7-20270301']) {
    const { code, err } = await gate(model)
    expect(code).toBe(0)
    expect(err).toBe(`note: the agent instructions were last checked on claude-opus-5-6, ${model} is newer; audit them, then update checkedOn in models.json\n`)
  }
})

test('a major version outranks any minor one', async () => {
  const policy = '{"checkedOn":{"opus":"claude-opus-6"}}'
  expect(await gate('claude-opus-5-99', policy)).toMatchObject({ code: 0, err: '' })
  expect((await gate('claude-opus-7', policy)).err).toContain('last checked on claude-opus-6,')
})

test('silent for the same or an older version, a bare name, another family and a policy it cannot use', async () => {
  for (const model of ['claude-opus-5-6', 'claude-opus-5-6-20261201', 'claude-opus-5-5', 'claude-opus-4', 'opus', 'claude-fable-5-3', 'claude-haiku-9'])
    expect(await gate(model)).toMatchObject({ code: 0, err: '' })
  for (const policy of [null, 'not json', 'null', '{"judges":["opus"]}', '{"checkedOn":{"opus":"opus"}}', '{"checkedOn":{"opus":7}}'])
    expect(await gate('claude-opus-9-9', policy)).toMatchObject({ code: 0, err: '' })
})
