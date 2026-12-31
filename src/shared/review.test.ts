import { describe, expect, it } from 'vitest'
import { groupOf, reviewOrder, riskOf, sanitizeReviewed } from './review'

describe('review order', () => {
  it('flags risky files in any language', () => {
    expect(riskOf('.github/workflows/ci.yml')).toBe('CI')
    expect(riskOf('api/Gemfile.lock')).toBe('dependencies')
    expect(riskOf('go.mod')).toBe('dependencies')
    expect(riskOf('db/migrate/001_add_role.rb')).toBe('migration')
    expect(riskOf('users/migrations/0002_role.py')).toBe('migration')
    expect(riskOf('app/policies/admin_policy.rb')).toBe('access')
    expect(riskOf('src/auth/login.go')).toBe('access')
    expect(riskOf('spec/policies/admin_policy_spec.rb')).toBeNull()
    expect(riskOf('docs/security.md')).toBeNull()
  })

  it('groups by what the path says', () => {
    expect(groupOf('app/models/cart.rb')).toBe('data')
    expect(groupOf('internal/handlers/cart.go')).toBe('entry')
    expect(groupOf('config/routes.rb')).toBe('entry')
    expect(groupOf('app/services/add_to_cart.rb')).toBe('logic')
    expect(groupOf('src/components/Cart.tsx')).toBe('ui')
    expect(groupOf('tests/test_cart.py')).toBe('tests')
    expect(groupOf('pkg/cart_test.go')).toBe('tests')
    expect(groupOf('README.md')).toBe('other')
  })

  it('orders from the data outwards and keeps every file', () => {
    const files = ['README.md', 'src/pages/Cart.tsx', 'app/services/add.rb', 'config/routes.rb', 'app/models/cart.rb', 'package.json', 'test/cart.test.ts']
    expect(reviewOrder(files.map((path) => ({ path }))).map((f) => f.path)).toEqual([
      'package.json', 'app/models/cart.rb', 'config/routes.rb', 'app/services/add.rb', 'src/pages/Cart.tsx', 'test/cart.test.ts', 'README.md'
    ])
  })

  it('keeps only string marks from config', () => {
    expect(sanitizeReviewed({ '/w': { 'a.ts': 'M:1', 'b.ts': 2 }, '/x': 'junk' })).toEqual({ '/w': { 'a.ts': 'M:1' } })
    expect(sanitizeReviewed([1])).toEqual({})
  })
})
