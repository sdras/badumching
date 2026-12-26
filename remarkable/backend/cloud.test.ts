import { describe, expect, it } from 'vitest'
import { plannerLink } from './cloud'

const project = 'https://planner.example.org'
const token = 'example-test-token'
const direct = project + '/auth/v1/verify?token=' + token + '&type=magiclink&redirect_to=https://example.org'

describe('Paper Pro magic link helper', () => {
  it('accepts direct links and Gmail wrappers for the configured project and drops redirects', () => {
    for (const input of [direct, 'https://www.google.com/url?q=' + encodeURIComponent(direct)]) {
      expect(plannerLink(input + '\n', project + '/')).toBe(project + '/auth/v1/verify?type=magiclink&token=' + token)
    }
    expect(plannerLink(project + '/auth/v1/verify?type=email&token_hash=' + token, project))
      .toBe(project + '/auth/v1/verify?type=email&token=' + token)
  })
  it('rejects unrelated projects, recovery URLs and bad input without exposing the link', () => {
    for (const input of ['garbage', direct.replace(project, project + '.invalid'), direct.replace('magiclink', 'recovery'),
      direct.replace('https:', 'http:'), direct.replace('/verify', '/redirect'), direct.replace(token, '')]) {
      expect(() => plannerLink(input, project)).toThrow(/^Expected a magic link for the Supabase project configured on this tablet\.$/)
    }
  })
})
